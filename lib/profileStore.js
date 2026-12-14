import { redis } from "./redis.js";

// ユーザーの設定（呼び方など）。記憶とは別に保存し、「すべて忘れてもらう」でも消えない
// { name, introduced, name_asked, fresh_start }
//   introduced：初回の自己紹介を済ませたか
//   name_asked：呼び方を聞いて、答えた（または「今はいいや」を選んだ）か
//   fresh_start：記憶をすべて消した後、次の会話で一度だけ「また一から」のあいさつをするか
export const MAX_NAME_CHARS = 20;

function getProfileKey(userId) {
  return `aibuddy:user:${userId}:profile`;
}

export function normalizeName(value) {
  if (typeof value !== "string") return null;
  const name = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_CHARS);
  return name || null;
}

export async function readProfile(userId) {
  const profile = await redis.get(getProfileKey(userId));
  return {
    name: null,
    introduced: false,
    name_asked: false,
    fresh_start: false,
    ...(profile && typeof profile === "object" ? profile : {})
  };
}

export async function updateProfile(userId, changes) {
  const next = { ...(await readProfile(userId)), ...changes };
  await redis.set(getProfileKey(userId), next);
  return next;
}
