import { deleteMemory, listMemories } from "../../lib/memoryStore.js";
import { getClerkUserId } from "../../lib/clerkAuth.js";

// マイページ「覚えていること」用：記憶の一覧（新しい順）と、1件ずつ・すべての削除
export default async function handler(req, res) {
  const userId = await getClerkUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    if (req.method === "GET") {
      const memories = await listMemories(userId);
      return res.status(200).json({ memories });
    }

    if (req.method === "DELETE") {
      const id = typeof req.query?.id === "string" ? req.query.id : "";
      if (!id) {
        return res.status(400).json({ error: "id is required (or all)" });
      }
      await deleteMemory(userId, id);
      return res.status(200).json({ deleted: id });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
