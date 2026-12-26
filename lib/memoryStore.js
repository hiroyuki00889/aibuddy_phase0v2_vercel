import { randomUUID } from "node:crypto";
import { redis } from "./redis.js";

// //***変更箇所**** ここから：記憶を上書きせず、日付つきで積み重ねる（新しい順の配列で保存）
// 1件：{ id, mode, summary, next_action, companion_note, created_at }
export const MAX_MEMORIES = 50;

function getMemoriesKey(userId) {
  return `aibuddy:user:${userId}:memories`;
}

// 以前の保存形式（モードごとに1件だけ・上書き）
function getLegacyMemoryKey(userId, mode) {
  return `aibuddy:user:${userId}:latest_memory:${mode}`;
}

function normalizeMode(mode) {
  return mode === "wall5" ? "wall5" : "free";
}

// 以前の形式で保存されている記憶があれば、新しい形式へ移して古いキーを消す
async function migrateLegacyMemories(userId) {
  const modes = ["free", "wall5"];
  const legacy = await Promise.all(modes.map((m) => redis.get(getLegacyMemoryKey(userId, m))));

  const entries = legacy
    .map((memory, i) =>
      memory?.summary ? { id: randomUUID(), ...memory, mode: memory.mode || modes[i] } : null
    )
    .filter(Boolean)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  // 記憶が無くても空の配列を保存して、次回から移行処理をしないようにする
  await redis.set(getMemoriesKey(userId), entries);
  await redis.del(...modes.map((m) => getLegacyMemoryKey(userId, m)));
  return entries;
}

// すべての記憶を新しい順で返す（mode指定でそのモードだけ）
export async function listMemories(userId, mode) {
  let memories = await redis.get(getMemoriesKey(userId));
  if (!Array.isArray(memories)) {
    memories = await migrateLegacyMemories(userId);
  }
  return mode ? memories.filter((m) => m.mode === normalizeMode(mode)) : memories;
}

export async function readLatestMemory(userId, mode = "free") {
  const memories = await listMemories(userId, mode);
  return memories[0] ?? null;
}

// 同じid（同じ会話）の記憶があれば置き換える。自動保存は後から届くことがあるので、話した日時の順に並べる
export async function addMemory(userId, memory) {
  const entry = { ...memory, id: memory.id || randomUUID(), mode: normalizeMode(memory.mode) };
  const memories = await listMemories(userId);
  const next = [entry, ...memories.filter((m) => m.id !== entry.id)]
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .slice(0, MAX_MEMORIES);
  await redis.set(getMemoriesKey(userId), next);
  return entry;
}

// 関係する記憶を探すためのベクトル（lib/recall.js）。{ "記憶のid|日時": base64 }
// 作り直せるので、記憶を消したときは丸ごと消す
function getVectorsKey(userId) {
  return `aibuddy:user:${userId}:memory_vectors`;
}

export async function readMemoryVectors(userId) {
  return (await redis.hgetall(getVectorsKey(userId))) ?? {};
}

export async function saveMemoryVectors(userId, { add = {}, remove = [] }) {
  if (remove.length) await redis.hdel(getVectorsKey(userId), ...remove);
  if (Object.keys(add).length) await redis.hset(getVectorsKey(userId), add);
}

// ユーザー自身の操作で記憶を消す（idを指定して1件 / "all"ですべて）
export async function deleteMemory(userId, id) {
  await redis.del(getVectorsKey(userId));
  if (id === "all") {
    await redis.del(getMemoriesKey(userId));
    return;
  }
  const memories = await listMemories(userId);
  await redis.set(getMemoriesKey(userId), memories.filter((m) => m.id !== id));
}

// 以前のマイページ（モード単位で消す）から呼ばれた場合のため
export async function deleteMemoriesByMode(userId, mode) {
  await redis.del(getVectorsKey(userId));
  const memories = await listMemories(userId);
  await redis.set(
    getMemoriesKey(userId),
    memories.filter((m) => m.mode !== normalizeMode(mode))
  );
}
// //***変更箇所**** ここまで

// //***変更箇所**** ここから：その人について覚えていること（呼び方・仕事・好きなものなど）
// 会話ごとの記憶とは別に保存する。1件：{ id, text, created_at }（新しい順）
export const MAX_FACTS = 30;
export const MAX_FACT_CHARS = 60;

function getFactsKey(userId) {
  return `aibuddy:user:${userId}:facts`;
}

export async function listFacts(userId) {
  const facts = await redis.get(getFactsKey(userId));
  return Array.isArray(facts) ? facts : [];
}

// 新しく分かったことを足し、古くなったもの（removeIds）を消す
export async function updateFacts(userId, { add = [], removeIds = [] }) {
  const facts = await listFacts(userId);
  const remaining = facts.filter((f) => !removeIds.includes(f.id));
  const known = new Set(remaining.map((f) => f.text));
  const now = new Date().toISOString();

  const added = add
    .filter((text) => typeof text === "string" && text.trim())
    .map((text) => text.trim().slice(0, MAX_FACT_CHARS))
    .filter((text) => !known.has(text))
    .map((text) => ({ id: randomUUID(), text, created_at: now }));

  if (added.length === 0 && remaining.length === facts.length) return facts;

  const next = [...added, ...remaining].slice(0, MAX_FACTS);
  await redis.set(getFactsKey(userId), next);
  return next;
}

export async function deleteFact(userId, id) {
  const facts = await listFacts(userId);
  await redis.set(getFactsKey(userId), facts.filter((f) => f.id !== id));
}

export async function deleteAllFacts(userId) {
  await redis.del(getFactsKey(userId));
}
// //***変更箇所**** ここまで
