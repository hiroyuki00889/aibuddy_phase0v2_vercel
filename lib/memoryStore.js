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

export async function addMemory(userId, memory) {
  const entry = { id: randomUUID(), ...memory, mode: normalizeMode(memory.mode) };
  const memories = await listMemories(userId);
  await redis.set(getMemoriesKey(userId), [entry, ...memories].slice(0, MAX_MEMORIES));
  return entry;
}

// ユーザー自身の操作で記憶を消す（idを指定して1件 / "all"ですべて）
export async function deleteMemory(userId, id) {
  if (id === "all") {
    await redis.del(getMemoriesKey(userId));
    return;
  }
  const memories = await listMemories(userId);
  await redis.set(getMemoriesKey(userId), memories.filter((m) => m.id !== id));
}

// 以前のマイページ（モード単位で消す）から呼ばれた場合のため
export async function deleteMemoriesByMode(userId, mode) {
  const memories = await listMemories(userId);
  await redis.set(
    getMemoriesKey(userId),
    memories.filter((m) => m.mode !== normalizeMode(mode))
  );
}
// //***変更箇所**** ここまで
