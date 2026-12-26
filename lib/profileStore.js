import { redis } from "./redis.js";

// ユーザーの設定（呼び方など）。記憶とは別に保存し、「すべて忘れてもらう」でも消えない
// { name, introduced, name_asked, fresh_start, persona, tone, memory_enabled, birthday, birthday_greeted }
//   introduced：初回の自己紹介を済ませたか
//   name_asked：呼び方を聞いて、答えた（または「今はいいや」を選んだ）か
//   fresh_start：記憶をすべて消した後、次の会話で一度だけ「また一から」のあいさつをするか
//   persona：フリートークの話し方タイプ（未設定は null）
//   tone：口調。auto（話し方タイプにまかせる）/ casual（タメ口）/ polite（敬語）
//   memory_enabled：会話を覚え、覚えていることを会話に使うか
//   birthday："MM-DD"（年は聞かない）/ birthday_greeted：お祝いのあいさつをした年（"2026"など）
export const MAX_NAME_CHARS = 20;
export const TONES = ["auto", "casual", "polite"];

// "MM-DD" で、実在する日付だけ通す（2月29日も可）
export function isValidBirthday(value) {
  const match = typeof value === "string" && value.match(/^(\d{2})-(\d{2})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const day = Number(match[2]);
  return month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(2024, month, 0)).getUTCDate();
}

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
    persona: null,
    tone: "auto",
    memory_enabled: true,
    birthday: null,
    birthday_greeted: null,
    ...(profile && typeof profile === "object" ? profile : {})
  };
}

export async function updateProfile(userId, changes) {
  const next = { ...(await readProfile(userId)), ...changes };
  await redis.set(getProfileKey(userId), next);
  return next;
}
