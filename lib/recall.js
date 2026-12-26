import { createEmbeddings } from "./openai.js";
import { readMemoryVectors, saveMemoryVectors } from "./memoryStore.js";

// 今の話題に関係する、古い記憶を思い出す
// 記憶と発言を「意味を表す数値の並び（ベクトル）」に変えて、近いものを選ぶ

// 一度に思い出す件数と、「関係がある」とみなす近さ
// 0.36は、短い日本語の発言30件と架空の記憶16件で試して決めた値（あいさつなどは多くが0.35以下）
export const MAX_RECALLED = 2;
const MIN_SIMILARITY = 0.36;
const MAX_QUERY_CHARS = 1000;

// 保存サイズを抑えるため、-127〜127の整数にしてbase64の文字列で持つ
export function encodeVector(values) {
  const max = Math.max(...values.map(Math.abs)) || 1;
  return Buffer.from(Int8Array.from(values, (v) => Math.round((v / max) * 127)).buffer).toString("base64");
}

function decodeVector(text) {
  return new Int8Array(Buffer.from(text, "base64"));
}

export function similarity(a, b) {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
}

// 同じ会話の記憶が置き換わったときに古いベクトルを使わないよう、日時も含めて見分ける
function vectorField(memory) {
  return `${memory.id}|${memory.created_at ?? ""}`;
}

function memoryText(memory) {
  const details = Array.isArray(memory.details) ? memory.details.join("、") : "";
  return [memory.summary, details].filter(Boolean).join("。");
}

// 直近2回の発言。「うん、そうだね」のような返事の後も、同じ話題を思い出したままにする
function getQueries(messages) {
  return messages
    .filter((m) => m?.role === "user" && typeof m.content === "string" && m.content.trim())
    .slice(-2)
    .map((m) => m.content.trim().slice(0, MAX_QUERY_CHARS));
}

// allMemories：保存しているすべての記憶 / recent：すでに会話に使う新しい記憶
// 思い出せなくても会話は止めないので、失敗したときは空の配列を返す
export async function recallMemories({ userId, messages, allMemories, recent }) {
  try {
    const recentIds = new Set(recent.map((m) => m.id));
    const candidates = allMemories.filter((m) => m.summary && !recentIds.has(m.id));
    const queries = getQueries(messages);
    if (candidates.length === 0 || queries.length === 0) return [];

    const saved = await readMemoryVectors(userId);
    const missing = candidates.filter((m) => !saved[vectorField(m)]);

    const vectors = await createEmbeddings({
      userId,
      endpoint: "recall",
      input: [...queries, ...missing.map(memoryText)]
    });
    if (!vectors) return [];

    const encoded = vectors.map(encodeVector);
    const queryVectors = encoded.slice(0, queries.length).map(decodeVector);
    const added = Object.fromEntries(
      missing.map((m, i) => [vectorField(m), encoded[queries.length + i]])
    );

    // もう無い記憶のベクトルは一緒に消す
    const valid = new Set(allMemories.map(vectorField));
    const stale = Object.keys(saved).filter((field) => !valid.has(field));
    await saveMemoryVectors(userId, { add: added, remove: stale });

    const all = { ...saved, ...added };
    return candidates
      .map((memory) => {
        const vector = decodeVector(all[vectorField(memory)]);
        return { memory, score: Math.max(...queryVectors.map((q) => similarity(q, vector))) };
      })
      .filter(({ score }) => score >= MIN_SIMILARITY)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RECALLED)
      .map(({ memory }) => memory);
  } catch (e) {
    console.error("recall failed:", e);
    return [];
  }
}
