import { redis } from "../../lib/redis.js";
import { getJstDateString } from "../../lib/rateLimit.js";
import { microUsdToUsd, sendAdminMail } from "../../lib/monitoring.js";

const TOP_USERS = 5;

// 毎朝（vercel.jsonのcrons）、前日（日本時間）のOpenAI費用とエラー件数をメールで送る
// VercelはCRON_SECRETを設定すると Authorization: Bearer <CRON_SECRET> を付けて呼ぶ
export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers["authorization"] !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const date = getJstDateString(new Date(Date.now() - 24 * 60 * 60 * 1000));

    const [day, errors, topUsers, userCount] = await Promise.all([
      redis.hgetall(`aibuddy:usage:day:${date}`),
      redis.hgetall(`aibuddy:errors:day:${date}`),
      redis.zrange(`aibuddy:usage:users:${date}`, 0, TOP_USERS - 1, { rev: true, withScores: true }),
      redis.zcard(`aibuddy:usage:users:${date}`)
    ]);

    const d = day || {};
    const usd = (v) => `$${microUsdToUsd(v).toFixed(4)}`;

    const topLines = [];
    for (let i = 0; i < topUsers.length; i += 2) {
      topLines.push(`  ${topLines.length + 1}. ${topUsers[i]}  ${usd(topUsers[i + 1])}`);
    }

    const errorLines = Object.entries(errors || {}).map(([kind, n]) => `  ${kind}: ${n}件`);

    const text = [
      `日付（日本時間）: ${date}`,
      "",
      "■ OpenAIの費用",
      `  合計: ${usd(d.cost_micro_usd)}`,
      `  会話（chat）: ${usd(d["cost_micro_usd:chat"])}（${d["calls:chat"] || 0}回）`,
      `  今日を閉じる（session/end）: ${usd(d["cost_micro_usd:session/end"])}（${d["calls:session/end"] || 0}回）`,
      `  自動保存（session/auto）: ${usd(d["cost_micro_usd:session/auto"])}（${d["calls:session/auto"] || 0}回）`,
      `  関係する記憶を探す（recall）: ${usd(d["cost_micro_usd:recall"])}（${d["calls:recall"] || 0}回）`,
      `  まとめ（summarize）: ${usd(d["cost_micro_usd:summarize"])}（${d["calls:summarize"] || 0}回）`,
      `  トークン: 入力 ${d.prompt_tokens || 0}（うちキャッシュ ${d.cached_tokens || 0}）/ 出力 ${d.completion_tokens || 0}`,
      "",
      `■ 利用者: ${userCount || 0}人`,
      "  費用の多い順:",
      ...(topLines.length ? topLines : ["  なし"]),
      "",
      "■ エラー",
      ...(errorLines.length ? errorLines : ["  なし"]),
      "",
      "OpenAIの残りクレジットはここでは分かりません。https://platform.openai.com/settings/organization/billing で確認してください。"
    ].join("\n");

    const sent = await sendAdminMail(`[mybo！] 日次レポート ${date}（${usd(d.cost_micro_usd)}）`, text);
    return res.status(sent ? 200 : 500).json({ ok: sent, date });
  } catch (e) {
    console.error("daily report failed:", e);
    return res.status(500).json({ error: e.message });
  }
}
