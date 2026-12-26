import { recordUsage, reportOpenAIError } from "./monitoring.js";

// OpenAIのChat Completionsを呼ぶ共通処理
// 成功時は利用者ごとの費用を記録し、失敗時はエラーを記録・通知する
// 戻り値：成功 { ok: true, data } / 失敗 { ok: false, status, errorText }
export async function callChatCompletions({ userId, endpoint, body }) {
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  if (!r.ok) {
    const errorText = await r.text();
    await reportOpenAIError({ endpoint, userId, status: r.status, bodyText: errorText });
    return { ok: false, status: r.status, errorText };
  }

  const data = await r.json();
  await recordUsage({ userId, endpoint, model: body.model, usage: data.usage });
  return { ok: true, data };
}

// 文章を「意味を表す数値の並び」に変える（関係する記憶を探すのに使う）
// 会話を待たせないよう時間を区切り、失敗したら null を返す
const EMBEDDING_MODEL = "text-embedding-3-large";
const EMBEDDING_DIMENSIONS = 512;
const EMBEDDING_TIMEOUT_MS = 2000;

export async function createEmbeddings({ userId, endpoint, input }) {
  const r = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
    body: JSON.stringify({ model: EMBEDDING_MODEL, dimensions: EMBEDDING_DIMENSIONS, input })
  });

  if (!r.ok) {
    await reportOpenAIError({ endpoint, userId, status: r.status, bodyText: await r.text() });
    return null;
  }

  const data = await r.json();
  await recordUsage({ userId, endpoint, model: EMBEDDING_MODEL, usage: data.usage });
  return data.data.map((d) => d.embedding);
}
