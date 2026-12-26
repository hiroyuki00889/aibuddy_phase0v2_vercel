import { Resend } from "resend";
import { redis } from "./redis.js";
import { getJstDateString } from "./rateLimit.js";

// OpenAIの料金（USD / 100万トークン）。料金が変わったらここを直す
// トークン数も保存しているので、あとから計算し直すこともできる
const PRICES_PER_MILLION = {
  "gpt-5.4": { input: 2.5, cached: 0.25, output: 15 },
  "gpt-4.1-mini": { input: 0.4, cached: 0.1, output: 1.6 },
  "text-embedding-3-large": { input: 0.13, cached: 0.13, output: 0 },
  "gpt-4o-mini": { input: 0.15, cached: 0.075, output: 0.6 }
};

// 1日の合計費用がこの金額（USD）を超えたら1回だけ通知する
const DAILY_COST_ALERT_USD = Number(process.env.DAILY_COST_ALERT_USD) || 5;

// 同じ種類のエラー通知は、この間隔（秒）に1回までにする
const ALERT_INTERVAL_SECONDS = 60 * 60;

const USAGE_TTL_SECONDS = 400 * 24 * 60 * 60;

// 費用は小数の誤差を避けるため、マイクロドル（1USD = 1,000,000）の整数で保存する
export function calcCostMicroUsd(model, usage) {
  const price = PRICES_PER_MILLION[model];
  if (!price || !usage) return 0;

  const promptTokens = usage.prompt_tokens || 0;
  const cachedTokens = usage.prompt_tokens_details?.cached_tokens || 0;
  const completionTokens = usage.completion_tokens || 0;

  return Math.round(
    (promptTokens - cachedTokens) * price.input +
      cachedTokens * price.cached +
      completionTokens * price.output
  );
}

export function microUsdToUsd(microUsd) {
  return (Number(microUsd) || 0) / 1_000_000;
}

// OpenAIを1回呼ぶごとに、日別の合計・日別の利用者ランキング・利用者ごとの月別合計へ加算する
export async function recordUsage({ userId, endpoint, model, usage }) {
  try {
    const now = new Date();
    const date = getJstDateString(now);
    const month = date.slice(0, 7);

    const promptTokens = usage?.prompt_tokens || 0;
    const cachedTokens = usage?.prompt_tokens_details?.cached_tokens || 0;
    const completionTokens = usage?.completion_tokens || 0;
    const costMicroUsd = calcCostMicroUsd(model, usage);

    const dayKey = `aibuddy:usage:day:${date}`;
    const usersKey = `aibuddy:usage:users:${date}`;
    const userMonthKey = `aibuddy:user:${userId}:usage:${month}`;

    const p = redis.pipeline();
    p.hincrby(dayKey, "calls", 1);
    p.hincrby(dayKey, `calls:${endpoint}`, 1);
    p.hincrby(dayKey, "prompt_tokens", promptTokens);
    p.hincrby(dayKey, "cached_tokens", cachedTokens);
    p.hincrby(dayKey, "completion_tokens", completionTokens);
    p.hincrby(dayKey, `cost_micro_usd:${endpoint}`, costMicroUsd);
    p.hincrby(dayKey, "cost_micro_usd", costMicroUsd);
    p.expire(dayKey, USAGE_TTL_SECONDS);
    p.zincrby(usersKey, costMicroUsd, userId);
    p.expire(usersKey, USAGE_TTL_SECONDS);
    p.hincrby(userMonthKey, "calls", 1);
    p.hincrby(userMonthKey, "prompt_tokens", promptTokens);
    p.hincrby(userMonthKey, "completion_tokens", completionTokens);
    p.hincrby(userMonthKey, "cost_micro_usd", costMicroUsd);
    p.expire(userMonthKey, USAGE_TTL_SECONDS);
    const results = await p.exec();

    const dayTotalUsd = microUsdToUsd(results[6]);
    if (dayTotalUsd > DAILY_COST_ALERT_USD) {
      await sendAlertOnce(
        `daily_cost:${date}`,
        `[mybo！] 今日のOpenAI費用が$${DAILY_COST_ALERT_USD}を超えました`,
        [
          `日付（日本時間）: ${date}`,
          `今日の合計: $${dayTotalUsd.toFixed(4)}`,
          `呼び出し回数: ${results[0]}`,
          "",
          "想定より多い場合は、特定の利用者に偏っていないか確認してください。"
        ].join("\n"),
        24 * 60 * 60
      );
    }
  } catch (e) {
    console.error("recordUsage failed:", e);
  }
}

// OpenAIのエラー本文から、通知の種類を決める
function classifyOpenAIError(status, bodyText) {
  if (/insufficient_quota/.test(bodyText || "")) return "openai_quota";
  if (status === 429) return "openai_rate_limit";
  if (status === 401) return "openai_auth";
  return "openai_error";
}

const ALERT_SUBJECTS = {
  openai_quota: "【至急】OpenAIのクレジットが切れています",
  openai_auth: "【至急】OpenAIのAPIキーが無効です",
  openai_rate_limit: "OpenAIの利用制限（レート制限）に達しました",
  openai_error: "OpenAIの呼び出しでエラーが起きました",
  server_error: "APIでエラーが起きました"
};

// エラーを記録し、同じ種類のものは1時間に1回までメールで知らせる
export async function reportError({ kind, endpoint, userId, status, message }) {
  console.error(`[${kind}] ${endpoint} status=${status ?? "-"} user=${userId ?? "-"}: ${message}`);

  try {
    const date = getJstDateString(new Date());
    const errorsKey = `aibuddy:errors:day:${date}`;
    const p = redis.pipeline();
    p.hincrby(errorsKey, kind, 1);
    p.expire(errorsKey, USAGE_TTL_SECONDS);
    await p.exec();

    await sendAlertOnce(
      kind,
      `[mybo！] ${ALERT_SUBJECTS[kind] || ALERT_SUBJECTS.server_error}`,
      [
        `種類: ${kind}`,
        `API: ${endpoint}`,
        `ステータス: ${status ?? "-"}`,
        `利用者ID: ${userId ?? "-"}`,
        `日時: ${new Date().toISOString()}`,
        "",
        "内容:",
        String(message || "").slice(0, 2000),
        "",
        `同じ種類の通知は${ALERT_INTERVAL_SECONDS / 60}分に1回までです。件数は翌朝の日次レポートで確認できます。`
      ].join("\n"),
      ALERT_INTERVAL_SECONDS
    );
  } catch (e) {
    console.error("reportError failed:", e);
  }
}

export async function reportOpenAIError({ endpoint, userId, status, bodyText }) {
  await reportError({
    kind: classifyOpenAIError(status, bodyText),
    endpoint,
    userId,
    status,
    message: bodyText
  });
}

async function sendAlertOnce(dedupeKey, subject, text, intervalSeconds) {
  const first = await redis.set(`aibuddy:alert:sent:${dedupeKey}`, 1, {
    nx: true,
    ex: intervalSeconds
  });
  if (!first) return;

  await sendAdminMail(subject, text);
}

export async function sendAdminMail(subject, text) {
  const to = process.env.CONTACT_TO_EMAIL;
  if (!process.env.RESEND_API_KEY || !to) {
    console.error("admin mail skipped: RESEND_API_KEY or CONTACT_TO_EMAIL is not set");
    return false;
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: process.env.CONTACT_FROM_EMAIL || "mybo！ <onboarding@resend.dev>",
    to,
    subject,
    text
  });

  if (error) {
    console.error("admin mail failed:", error);
    return false;
  }
  return true;
}
