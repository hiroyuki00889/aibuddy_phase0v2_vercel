import { deleteAllFacts, deleteFact, deleteMemory, listFacts, listMemories } from "../../lib/memoryStore.js";
import { getClerkUserId } from "../../lib/clerkAuth.js";
import { updateProfile } from "../../lib/profileStore.js";

// マイページ「覚えていること」用
// GET：会話ごとの記憶（memories）と、その人について覚えていること（facts）を新しい順で返す
// DELETE：?id=記憶のid / ?fact=覚えていることのid / ?id=all ですべて（両方。呼び方などの設定は残す）
export default async function handler(req, res) {
  const userId = await getClerkUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    if (req.method === "GET") {
      const [memories, facts] = await Promise.all([listMemories(userId), listFacts(userId)]);
      return res.status(200).json({ memories, facts });
    }

    if (req.method === "DELETE") {
      const id = typeof req.query?.id === "string" ? req.query.id : "";
      const factId = typeof req.query?.fact === "string" ? req.query.fact : "";

      if (id === "all") {
        await Promise.all([deleteMemory(userId, "all"), deleteAllFacts(userId)]);
        // 次の会話で一度だけ「また一から」のあいさつをする
        await updateProfile(userId, { fresh_start: true });
      } else if (id) {
        await deleteMemory(userId, id);
      } else if (factId) {
        await deleteFact(userId, factId);
      } else {
        return res.status(400).json({ error: "id or fact is required" });
      }
      return res.status(200).json({ deleted: id || factId });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
