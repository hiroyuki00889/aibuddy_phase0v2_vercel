import { getClerkUserId } from "../lib/clerkAuth.js";
import { PERSONA_PROMPTS } from "../lib/personas.js";
import { isValidBirthday, normalizeName, readProfile, TONES, updateProfile } from "../lib/profileStore.js";

// 設定（呼び方など）
// GET：設定を返す
// PATCH：{ name: "呼び方" } 保存 / { name: null } 空にする（次の会話でもう一度聞く）
//        { skip_name: true } 「今はいいや」 / { fresh_start: false } 「また一から」のあいさつを出し終えた
//        { persona } 話し方タイプ / { tone } 口調 / { memory_enabled } 記憶のオン・オフ
//        { birthday: "MM-DD" または null } / { birthday_greeted: "2026" } お祝いのあいさつをした年
export default async function handler(req, res) {
  const userId = await getClerkUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    if (req.method === "GET") {
      return res.status(200).json({ profile: await readProfile(userId) });
    }

    if (req.method === "PATCH") {
      const body = req.body || {};
      const changes = {};

      if ("name" in body) {
        const name = normalizeName(body.name);
        Object.assign(changes, name
          ? { name, introduced: true, name_asked: true }
          : { name: null, name_asked: false });
      }
      if (body.skip_name === true) {
        Object.assign(changes, { introduced: true, name_asked: true });
      }
      if (body.fresh_start === false) {
        changes.fresh_start = false;
      }
      if (typeof body.persona === "string" && Object.hasOwn(PERSONA_PROMPTS, body.persona)) {
        changes.persona = body.persona;
      }
      if (TONES.includes(body.tone)) {
        changes.tone = body.tone;
      }
      if (typeof body.memory_enabled === "boolean") {
        changes.memory_enabled = body.memory_enabled;
      }
      if (body.birthday === null || isValidBirthday(body.birthday)) {
        Object.assign(changes, { birthday: body.birthday, birthday_greeted: null });
      }
      if (typeof body.birthday_greeted === "string" && /^\d{4}$/.test(body.birthday_greeted)) {
        changes.birthday_greeted = body.birthday_greeted;
      }

      if (Object.keys(changes).length === 0) {
        return res.status(400).json({ error: "nothing to update" });
      }
      return res.status(200).json({ profile: await updateProfile(userId, changes) });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
