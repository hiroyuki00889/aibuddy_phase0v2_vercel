import { deleteMemoriesByMode, readLatestMemory } from "../../lib/memoryStore.js";
import { readProfile } from "../../lib/profileStore.js";
import { getClerkUserId } from "../../lib/clerkAuth.js";

export default async function handler(req, res) {
  const userId = await getClerkUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  // //***変更箇所**** ここから：以前のマイページから記憶を削除する（mode=free / wall5 / all）
  // 今のマイページは /api/memory/entries を使う。更新前の画面を開いたままの人のために残している
  if (req.method === "DELETE") {
    const target = req.query?.mode;
    const modes = target === "all" ? ["free", "wall5"] : target === "free" || target === "wall5" ? [target] : null;

    if (!modes) {
      return res.status(400).json({ error: "mode must be free, wall5, or all" });
    }

    try {
      await Promise.all(modes.map((m) => deleteMemoriesByMode(userId, m)));
      return res.status(200).json({ deleted: modes });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }
  // //***変更箇所**** ここまで

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // //***変更箇所**** ここから：ユーザー別・modeごとに記憶を取得
    const mode = req.query?.mode === "wall5" ? "wall5" : "free";
    // 記憶をオフにしている間は、あいさつで前回の話に触れない
    const { memory_enabled: memoryEnabled } = await readProfile(userId);
    const latestMemory = memoryEnabled !== false ? await readLatestMemory(userId, mode) : null;
    // //***変更箇所**** ここまで

    return res.status(200).json({
      latest_memory: latestMemory
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}