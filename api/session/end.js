import { addMemory, listFacts, updateFacts } from "../../lib/memoryStore.js";
import { detectCrisis } from "../../lib/crisis.js";
import { readProfile } from "../../lib/profileStore.js";

// 「あなたのこと」に残さない繊細な話題（AIが指示を守らなかった場合の念のための除外）
const SENSITIVE_FACT_PATTERN =
  /病院|通院|入院|診断|治療|服薬|薬を|薬の|病気|病|症|障害|メンタル|心療|精神|カウンセリング|うつ|鬱|眠れ|不眠|体調|妊娠|宗教|信仰|政治|支持政党|性的|LGBT|前科|逮捕|死にたい|消えたい|自傷/;
import { MAX_SUMMARY_HISTORY_MESSAGES, trimHistory } from "../../lib/limits.js";
import { getClerkUserId } from "../../lib/clerkAuth.js";
import { getPersonaPrompt, getTonePrompt } from "../../lib/personas.js";
import { callChatCompletions } from "../../lib/openai.js";
import { reportError } from "../../lib/monitoring.js";

// 自動保存（「今日を閉じる」を押さずに終わった会話）で、記憶に残す最低限の発言数
const MIN_AUTO_SAVE_USER_MESSAGES = 2;
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// 自動保存では、保存した時刻ではなく実際に話していた時刻を記憶の日付にする（未来や不正な値は今にする）
function resolveCreatedAt(lastActiveAt) {
  const time = typeof lastActiveAt === "string" ? Date.parse(lastActiveAt) : NaN;
  return new Date(Number.isNaN(time) ? Date.now() : Math.min(time, Date.now())).toISOString();
}

function parseJsonSafely(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;

    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

export default async function handler(req, res) {
  const userId = await getClerkUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { messages, mode, persona, auto, conversation_id, last_active_at } = req.body || {};
    const isAuto = auto === true;

    if (!Array.isArray(messages)) {
      return res.status(400).json({ error: "messages must be an array" });
    }

    // //***変更箇所**** ここから：コスト対策（履歴件数制限）
    const trimmedMessages = trimHistory(messages, MAX_SUMMARY_HISTORY_MESSAGES);
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：整理&GO！の返答はJSON（{"reply": ...}）で履歴に入っているため本文だけに戻す
    // そのまま渡すと、AIが終了処理ではなく {"reply": ...} の形で会話の続きを返してしまうことがある
    const conversation = trimmedMessages.map((m) => {
      if (m?.role !== "assistant" || typeof m.content !== "string") return m;
      try {
        const parsed = JSON.parse(m.content);
        return typeof parsed?.reply === "string" ? { ...m, content: parsed.reply } : m;
      } catch {
        return m;
      }
    });
    // //***変更箇所**** ここまで

    const hadCrisis = conversation.some((m) => m?.role === "user" && detectCrisis(m.content));

    // 記憶がオフなら何も残さない（設定を読めないときは、勝手に残さないようエラーにする）
    const profile = await readProfile(userId);
    const memoryEnabled = profile?.memory_enabled !== false;
    if (isAuto && !memoryEnabled) {
      return res.status(200).json({ latest_memory: null, skipped: true });
    }

    // 自動保存では、短すぎる会話と、つらさのサインがあった会話は残さない
    // （本人が「今日を閉じる」を押していないので、次のあいさつで不意に引用しないようにする）
    if (isAuto) {
      const userCount = conversation.filter((m) => m?.role === "user").length;
      if (userCount < MIN_AUTO_SAVE_USER_MESSAGES || hadCrisis) {
        return res.status(200).json({ latest_memory: null, skipped: true });
      }
    }

    const isWall5 = mode === "wall5";

    const SYSTEM_PROMPT = `
あなたは「相棒AI」のセッション終了処理です。
会話の最後に、閉じる一言と、次回につなぐための超軽い記憶を作ります。

出力は必ずJSONのみ。
説明文や前置きは禁止です。

JSON形式:
{
  "closing_message": "string",
  "summary": "string",
  "next_action": "string",
  "companion_note": "string",
  "details": ["string"],
  "facts_add": ["string"],
  "facts_remove": ["string"]
}

ルール:
- closing_message:
  - 有意義な時間だったことが伝わるようにする
  - 雑談で心に残った気持ちを一言で表す
  - 次回も話したいと思えるような、前向きな内容にする
  - 壁打ちなら、少し前に進んだ感じを出してよい
  - フリートークなら、親しみを込めて
  -一言〜二文程度で短くまとめる

- summary:
  - 前回の会話内容を1〜3文で短くまとめる
  - 60〜140文字程度
  - 今回の中心話題や整理された内容が分かるようにする
  - 評価しない
  - 監視感を出さない
  - 次回「前回は「〜」」と引用して表示するので、文末は「〜という話」「〜したいと思っている」のような言い切りにする（「という話」は最後に1回だけ使う）
  - 「〜と整理しました」「〜について話しました」「〜が進みました」のような、終わった会話を報告する言い方はしない

- next_action:
  - 次にやる最小ステップを1つだけ
  - 15〜50文字程度
  - 抽象的すぎず、重すぎない
  - できなかった時に責められない言い方にする

- companion_note（フリートークの時だけ使う。壁打ちなら空文字""でよい）:
  - 次にやることの提案ではなく、相棒自身がこの会話について感じたこと・思ったことを1文だけ語る
  - 「〜だったね」「〜だなって思ったよ」のような、相棒自身の気持ちを表す言い方にする
  - 説教や評価、アドバイスにはしない
  - 30〜60文字程度

- details:
  - あとで「あの〇〇」と言えるように、会話に出てきた具体的なものを最大5つ
  - 作品のタイトル、人の名前、店や場所、商品名、日付や数字など、要約では落ちてしまう固有の言葉を優先する
  - mybo！が挙げた候補（おすすめの作品など）は、ユーザーが反応したものを優先し、なければ主なものを入れる
  - 1つ30文字以内で、「映画『〇〇』」「同僚の〇〇さん」のように何なのか分かる短い言い方にする
  - 会話に出てこなかったことは書かない。該当がなければ空の配列 []

- facts_add:
  - この会話で、ユーザー本人について新しく分かった、次に会ったときも覚えていてほしいことを最大3つ
  - 対象：仕事や学校、身近な人やペット（名前と関係）、好きなもの・苦手なもの、趣味、続けている目標や習慣
  - 「コーヒーが好き」「仕事はデザイナー」「猫のミケを飼っている」のような、主語なしの短い言い切り（1つ40文字以内）
  - ユーザー本人がはっきり言ったことだけ。推測、mybo！の発言、その日だけの予定や気分（「今日は疲れている」など）は書かない
  - 病気や体調、通院や薬、眠れないなどの心身の不調、宗教、政治、性に関すること、犯罪歴、つらい気持ちなど、繊細なことは本人が話していても書かない（例：「心療内科に通っている」「眠れない」は書かない）
  - 呼び方と誕生日は設定で決めてもらっているので書かない
  - 【すでに知っていること】と同じ内容は書かない。該当がなければ空の配列 []

- facts_remove:
  - 【すでに知っていること】のうち、この会話で変わったと分かったもの（例：転職した、引っ越した）のid（"F1"など）
  - 変わった後の内容は facts_add に書く。該当がなければ空の配列 []

- 壁打ちモードなら、整理結果と次の一手を重視
- フリートークなら、中心話題と相棒自身の感想を重視

`.trim();

    // 口調は、手前の例文につられないよう最後の指示でも念を押す（整理&GO！では使わない）
    const TONE_REMINDER = isWall5
      ? ""
      : {
          polite: "closing_messageとcompanion_noteは、すべての文を「です・ます」の敬語で書くこと（「〜だったね」ではなく「〜でしたね」、「〜なって思ったよ」ではなく「〜なと思いました」）。",
          casual: "closing_messageとcompanion_noteは、敬語を使わずタメ口で書くこと。"
        }[profile?.tone] ?? "";

    const MODE_CONTEXT = isWall5
      ? "現在は5分壁打ちモードの終了処理です。"
      : "現在はフリートークモードの終了処理です。";

    // //***変更箇所**** ここから：フリートークのclosing_message・companion_noteに選択中のペルソナを反映
    const PERSONA_CONTEXT = !isWall5
      ? `closing_messageとcompanion_noteの話し方は、今の会話で使っていた次のペルソナに合わせること（summaryとnext_actionは対象外。通常通り中立に書く）：\n\n${[getPersonaPrompt(persona), getTonePrompt(profile?.tone)].filter(Boolean).join("\n\n")}`
      : "";
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：その人について、すでに知っていること（重複と古い情報の判定に使う）
    const knownFacts = memoryEnabled ? await listFacts(userId).catch(() => []) : [];
    const FACTS_CONTEXT = [
      profile?.name ? `【ユーザーの呼び方】${profile.name}（closing_messageで自然に呼んでよい）` : "",
      `【すでに知っていること】\n${
        knownFacts.length ? knownFacts.map((f, i) => `F${i + 1}: ${f.text}`).join("\n") : "（まだなし）"
      }`
    ].filter(Boolean).join("\n\n");
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：OpenAI呼び出しを共通化（費用の記録・エラー通知）
    const r = await callChatCompletions({
      userId,
      endpoint: isAuto ? "session/auto" : "session/end",
      body: {
        model: "gpt-4.1-mini",
        temperature: 0.7,
        max_tokens: 700,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "system", content: MODE_CONTEXT },
          ...(PERSONA_CONTEXT ? [{ role: "system", content: PERSONA_CONTEXT }] : []),
          { role: "system", content: FACTS_CONTEXT },
          ...conversation,
          { role: "system", content: "以上の会話は終わりました。会話の続きは書かず、指定のJSON形式（closing_message・summary・next_action・companion_note・details・facts_add・facts_remove）だけを出力してください。" + TONE_REMINDER }
        ]
      }
    });
    // //***変更箇所**** ここまで

    if (!r.ok) {
      const t = r.errorText;
      return res.status(500).json({ error: `OpenAI error: ${t}` });
    }

    const data = r.data;
    const content = data.choices?.[0]?.message?.content ?? "";
    const parsed = parseJsonSafely(content);

    if ((!isAuto && !parsed?.closing_message) || !parsed?.summary || !parsed?.next_action) {
      return res.status(500).json({ error: "Failed to parse end session payload" });
    }

    if (!memoryEnabled) {
      return res.status(200).json({ closing_message: parsed.closing_message.trim(), latest_memory: null });
    }

    const memory = {
      // 同じ会話が二度届いても、記憶が重ならないようにする
      ...(UUID_PATTERN.test(conversation_id ?? "") ? { id: conversation_id } : {}),
      summary: parsed.summary.trim(),
      next_action: parsed.next_action.trim(),
      // //***変更箇所**** ここから：フリートーク向けの相棒自身の一言（ペルソナ反映）
      companion_note: typeof parsed.companion_note === "string" ? parsed.companion_note.trim() : "",
      // //***変更箇所**** ここまで
      // //***変更箇所**** ここから：要約では落ちる具体的な言葉（タイトル・名前など）を最大5つ
      details: Array.isArray(parsed.details)
        ? parsed.details
            .filter((d) => typeof d === "string" && d.trim())
            .map((d) => d.trim().slice(0, 40))
            .slice(0, 5)
        : [],
      // //***変更箇所**** ここまで
      mode: mode === "wall5" ? "wall5" : "free",
      created_at: isAuto ? resolveCreatedAt(last_active_at) : new Date().toISOString()
    };

    // //***変更箇所**** ここから：上書きせず、日付つきの記憶として積み重ねる
    const latestMemory = await addMemory(userId, memory);
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：その人について覚えていることを更新する
    // つらさのサインがあった会話からは、念のため新しく覚えない（失敗しても閉じる処理は続ける）
    try {
      const removeIds = (Array.isArray(parsed.facts_remove) ? parsed.facts_remove : [])
        .map((ref) => knownFacts[Number(String(ref).replace(/^F/i, "")) - 1]?.id)
        .filter(Boolean);
      const add = hadCrisis
        ? []
        : (Array.isArray(parsed.facts_add) ? parsed.facts_add : [])
            .filter((text) => typeof text === "string" && !SENSITIVE_FACT_PATTERN.test(text))
            .slice(0, 3);
      await updateFacts(userId, { add, removeIds });
    } catch (e) {
      console.error("updateFacts failed:", e);
    }
    // //***変更箇所**** ここまで

    return res.status(200).json({
      closing_message: (parsed.closing_message ?? "").trim(),
      latest_memory: latestMemory
    });
  } catch (e) {
    await reportError({ kind: "server_error", endpoint: "session/end", userId, message: e.stack || e.message });
    return res.status(500).json({ error: e.message });
  }
}