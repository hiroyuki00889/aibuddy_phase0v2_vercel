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
