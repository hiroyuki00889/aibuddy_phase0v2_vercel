import { getClerkUserId } from "../lib/clerkAuth.js";
import { normalizeName, readProfile, updateProfile } from "../lib/profileStore.js";

// 設定（呼び方など）
// GET：設定を返す
// PATCH：{ name: "呼び方" } 保存 / { name: null } 空にする（次の会話でもう一度聞く）
//        { skip_name: true } 「今はいいや」 / { fresh_start: false } 「また一から」のあいさつを出し終えた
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
