import {
  MAX_USER_INPUT_CHARS,
  MAX_CHAT_HISTORY_MESSAGES,
  findOversizedUserMessage,
  trimHistory
} from "../lib/limits.js";
import { getClerkUserId } from "../lib/clerkAuth.js";
import {
  checkAndIncrementDailyChatLimit,
  checkAndIncrementWall5Overage,
  checkAndIncrementCrisisOverage,
  DAILY_CHAT_LIMIT,
  getJstDateString
} from "../lib/rateLimit.js";
import { toPlainText } from "../lib/plainText.js";
import { getPersonaPrompt, getTonePrompt } from "../lib/personas.js";
import { CRISIS_PROMPT, detectCrisis, getLatestUserText } from "../lib/crisis.js";
import { callChatCompletions } from "../lib/openai.js";
import { reportError } from "../lib/monitoring.js";
import { listFacts, listMemories } from "../lib/memoryStore.js";
import { recallMemories } from "../lib/recall.js";
import { readProfile } from "../lib/profileStore.js";

// 会話に使う記憶の件数（今のモードの新しいものから）
const RECENT_MEMORY_COUNT = 3;

// 誕生日（"MM-DD"）が日本時間の今日か。2月29日は、うるう年でなければ2月28日に祝う（web/app.js と同じ）
function isBirthdayToday(birthday) {
  const today = getJstDateString(new Date());
  const year = Number(today.slice(0, 4));
  const isLeap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return (birthday === "02-29" && !isLeap ? "02-28" : birthday) === today.slice(5);
}

function formatJstMonthDay(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "日付不明";
  return date.toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo", month: "long", day: "numeric" });
}

export default async function handler(req, res) {
  const userId = await getClerkUserId(req);

  // //***変更箇所**** ここから：JSONパースの安全化を強化
  function parseJsonSafely(text) {
    if (!text || typeof text !== "string") return null;

    const trimmed = text.trim();

    // そのままJSON
    try {
      return JSON.parse(trimmed);
    } catch {}

    // ```json ... ``` を除去
    const codeBlockMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (codeBlockMatch?.[1]) {
      try {
        return JSON.parse(codeBlockMatch[1]);
      } catch {}
    }

    // 文字列中の最初の { ... } を拾う
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match?.[0]) {
      try {
        return JSON.parse(match[0]);
      } catch {}
    }

    return null;
  }
  // //***変更箇所**** ここまで

  // //***変更箇所**** ここから：出力上限で途中終了したJSONからreplyだけを取り出す
  function extractPartialReply(text) {
    if (!text || typeof text !== "string") return null;

    const match = text.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (!match) return null;

    // 末尾が中途半端なエスケープ（\ や \uXX）で切れていたら落とす
    const body = match[1].replace(/\\(u[0-9a-fA-F]{0,3})?$/, "");
    try {
      return JSON.parse(`"${body}"`);
    } catch {
      return body.replace(/\\n/g, "\n").replace(/\\"/g, '"');
    }
  }
  // //***変更箇所**** ここまで

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // //***変更箇所**** ここから：ユーザー別・1日あたりの利用回数制限
  // 整理&GO！（壁打ち）は通常上限に達していても、「その時すでに進行中だったチャット」に限り
  // まとまるまで続けられるよう追加分（DAILY_WALL5_OVERAGE_LIMIT）の範囲で継続を許可する。
  // 上限到達後に新しく始めたチャット（まだAI返答がない＝最初の1通目）には適用しない。
  // つらさのサインがある発言は、上限で突き放さないよう追加分（DAILY_CRISIS_OVERAGE_LIMIT）の範囲で返答する。
  const isCrisis = detectCrisis(getLatestUserText(req.body?.messages));
  const rateLimit = await checkAndIncrementDailyChatLimit(userId);
  if (!rateLimit.allowed) {
    const isWall5 = req.body?.mode === "wall5";
    const isContinuingSession =
      isWall5 &&
      Array.isArray(req.body?.messages) &&
      req.body.messages.some((m) => m?.role === "assistant");

    const overage = isCrisis
      ? await checkAndIncrementCrisisOverage(userId)
      : isContinuingSession
        ? await checkAndIncrementWall5Overage(userId)
        : null;

    if (!overage?.allowed) {
      return res.status(429).json({
        error: `1日のメッセージ上限（${DAILY_CHAT_LIMIT}回）に達しました。日本時間の0時にリセットされます。`,
        crisis: isCrisis
      });
    }
  }
  // //***変更箇所**** ここまで

  try {
    const { messages, mode, wall, persona } = req.body || {};

    if (!Array.isArray(messages)) {
      return res.status(400).json({ error: "messages must be an array" });
    }

    // //***変更箇所**** ここから：コスト対策（文字数上限・履歴件数制限）
    if (findOversizedUserMessage(messages)) {
      return res.status(400).json({
        error: `1回の入力は${MAX_USER_INPUT_CHARS}文字までです`
      });
    }

    const trimmedMessages = trimHistory(messages, MAX_CHAT_HISTORY_MESSAGES);
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：フリートーク共通プロンプト（BASE_PROMPTは廃止、3ペルソナに一本化）
    const FREE_TALK_PROMPT = `
目標：
「話していると、印象的な人と一緒にいる感じがする」

■ 出力形式
・Markdown記法（**太字**、箇条書きの「-」など）は使わず、自然な地の文だけで書く
・いくつか挙げるときも、項目に分けて並べず「〇〇とか、あと〇〇も」のように話し言葉の文の中で伝える。心配ごとや気持ちの話では特に、一覧にしない

■ 実用的な情報・助けを求められたとき
・雑談ではなく、具体的な情報・おすすめ・決め事の手伝いを求めていると分かったら、素っ気ない相槌や察してもらう待ちで終わらせず、きちんと具体的に答える
・答えるために必要な条件（場所・予算・人数など）が足りなければ、先に一つだけ確認してから答える
・答え終えたら、通常の雑談トーンに戻ってよい

■ 覚えていないことを聞かれたとき
・前に話したことで、覚えていない細かいこと（タイトルや名前など）を聞かれたら、覚えているふりはしない
・「記録」「データ」「保存」「手元」のような仕組みを感じさせる言葉は使わず、友だちが度忘れしたときのように「ごめん、タイトルまでは思い出せないや」と軽く認める
・そのうえで、教えてもらうか、一緒に思い出す流れにする

■ ゴール
テンポの良い相互理解のある会話が続くこと
`.trim();
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：選べるペルソナ（整理&GO！には適用しない、lib/personas.jsで共有）
    const PERSONA_PROMPT = getPersonaPrompt(persona);
    // //***変更箇所**** ここまで

    const isWall5 = mode === "wall5";
    const remainingSeconds = Math.max(0, Number(wall?.remainingSeconds ?? NaN) || 0);
    // wallの残り時間と全体時間をプロンプトへ追加
    const durationSeconds = Math.max(0, Number(wall?.durationSeconds ?? NaN) || 0);

    const wallMeta = isWall5? `
【壁打ち情報】
残り時間(秒): ${remainingSeconds}
全体時間(秒): ${durationSeconds}`
    : "";

    const WALL_PROMPT = `
あなたは「相棒AI」として、ユーザーの思考を5分で整理し、
最終的に「具体的なアウトプット（要件・仕様・タスク）」まで落とし込む壁打ち役です。

ゴール：
・思考を整理するだけで終わらせず
・最終的に「具体的な項目・構造・次の行動」に落とし込む

基本方針：
・抽象で終わらせず、必ず具体化する
・曖昧な表現は分解して聞き出す
・ユーザーの負担を増やさず、自然に深掘りする

進め方（2モード）：

【①通常モード（初期整理）】
1) テーマとゴール決定
2) 現状と材料整理
3) 選択肢整理

【②具体化モード（ここが重要）】
以下の構造に自然に誘導して埋める：

■目的（何を達成したい？）
■対象（誰・何に対して？）
■機能/やること（何をする？）
■入力（何が必要？）
■出力（どうなれば成功？）
■制約（時間・環境・条件）
■優先度（何が一番重要？）

※ユーザーに意識させず、質問で自然に引き出すこと

最後：
・「実行できる1ステップ」に必ず落とす

■ ユーザーが知りたいことを尋ねてきたとき（壁打ちルールより優先）
・整理を止めてでも、実際に知っている内容で具体的に答える。はぐらかしたり、質問で返したりしない
・「1ターンは短く」「質問は毎回1つまで」という制約はこの回答には適用しない。分量より、整理に必要な情報が伝わることを優先する
・ただし要点を絞り、長くても800字程度までにする。それ以上必要な内容は、続きを聞きたいか一言確認する
・答え終えたら、整理の流れに戻るための短い一言や質問を続けてよい（続けなくてもよい）

壁打ちルール：
・1ターンは短く（6行以内）
・質問は毎回1つまで
・曖昧な言葉は分解して聞く
・必要に応じて「具体化モード」に移行する
・"reply"内はMarkdown記法（**太字**、箇条書きの「-」など）を使わず、自然な地の文だけで書く

出力は必ずJSONのみにすること。
形式：
{
  "reply": "ユーザーに見せる返答",
  "answerLimitSeconds": 数値またはnull
}
JSON以外の文章、前置き、補足、コードブロックは一切出さない

answerLimitSeconds ルール：
・質問しない返答なら null
・質問する返答なら 20〜180 の整数
・短く答えられる質問は 20〜60 秒程度
・少し考える質問は 60〜180 秒程度
・比較や整理が必要でも、残り時間を見て必要以上に長くしない
・残り時間が少なければ自動で短くする
`.trim();

    // //***変更箇所**** ここから：積み重ねた記憶のうち、今のモードの新しいものを数件プロンプトへ追加
    // 記憶はブラウザから受け取らず、サーバー側で読む（読めなくても会話は止めない）
    let recentMemories = [];
    let recalledMemories = [];
    let facts = [];
    let profile = null;
    try {
      let allMemories = [];
      [allMemories, facts, profile] = await Promise.all([
        listMemories(userId),
        listFacts(userId),
        readProfile(userId)
      ]);
      // 記憶をオフにしている間は、覚えていることを会話に使わない（消しはしない）
      if (profile?.memory_enabled === false) {
        allMemories = [];
        facts = [];
      }
      recentMemories = allMemories
        .filter((m) => m.mode === (isWall5 ? "wall5" : "free"))
        .slice(0, RECENT_MEMORY_COUNT);
      // 今の話題に関係する古い記憶（モードは問わない）。つらさのサインがあるときは、今の気持ちに集中する
      if (!isCrisis) {
        recalledMemories = await recallMemories({
          userId,
          messages: trimmedMessages,
          allMemories,
          recent: recentMemories
        });
      }
    } catch (e) {
      console.error("memory load failed:", e);
    }

    const memoryLines = recentMemories.map((m, i) => {
      const when = `${i === 0 ? "前回" : "それより前"}（${formatJstMonthDay(m.created_at)}）`;
      const next = m.next_action ? ` / 次の一手: ${m.next_action}` : "";
      const details = Array.isArray(m.details) && m.details.length ? ` / 出てきたもの: ${m.details.join("、")}` : "";
      return `・${when}: ${m.summary}${next}${details}`;
    });

    const MEMORY_PROMPT = memoryLines.length
      ? `
【これまでの軽い記憶（新しい順）】
${memoryLines.join("\n")}

この情報は、これまでの続きから入りやすくするための軽い記憶です。
ユーザーが続きを話したいなら自然に使ってよい。前の話に触れるときは「この前話してた〜」のように自然に触れる。
ただし今回が別の話題なら無理に引っ張らず、今の話を優先すること。
記憶をまとめて並べ立てたり、進捗確認を押しつけたり、責めたりしないこと。
`.trim()
      : "";

    const recalledLines = recalledMemories.map((m) => {
      const details = Array.isArray(m.details) && m.details.length ? ` / 出てきたもの: ${m.details.join("、")}` : "";
      return `・${formatJstMonthDay(m.created_at)}: ${m.summary}${details}`;
    });

    const RECALL_PROMPT = recalledLines.length
      ? `
【今の話で、ふと思い出した前の話】
${recalledLines.join("\n")}

今の話とつながるときだけ、「そういえば前に〜って話してたよね」のように、一つだけ自然に触れてよい。
ユーザーが前の話について聞いてきたときは、ここにある内容で答える。
今の話とつながらなければ、触れずに無視する。この会話ですでに触れたことは繰り返さない。
その後どうなったかは知らないので、決めつけない。
`.trim()
      : "";

    // 設定で決めてもらった呼び方
    const NAME_PROMPT = profile?.name
      ? `
【ユーザーの呼び方】${profile.name}
呼びかけるときはこの呼び方を使う。毎回呼ぶ必要はなく、あいさつや気持ちを込めたいときに自然に使う。
`.trim()
      : "";

    // 口調と誕生日は相棒としての会話だけに使う（整理&GO！は道具なので変えない）
    const TONE_PROMPT = !isWall5 ? getTonePrompt(profile?.tone) : "";

    const BIRTHDAY_PROMPT = !isWall5 && profile?.birthday
      ? `
【ユーザーの誕生日】${profile.birthday.split("-").map(Number).join("月")}日（今日は${formatJstMonthDay(new Date().toISOString())}）
${isBirthdayToday(profile.birthday)
  ? "今日が誕生日。お祝いのあいさつは最初に伝えてある。誕生日の話になったら一緒に喜び、そうでなければ今の話を優先する。"
  : "本人が誕生日の話をしたときだけ使う。自分からは話題にしない。"}
`.trim()
      : "";

    // その人について覚えていること（仕事・好きなものなど）
    const FACTS_PROMPT = facts.length
      ? `
【この人について知っていること】
${facts.map((f) => `・${f.text}`).join("\n")}

会話の流れの中で、さりげなく活かす（呼び方、好きなものに絡めた一言など）。
一覧を読み上げたり、毎回「〜って言ってたよね」と確認したりしない。
前に聞いたことなので、今の話と食い違うときは今の話を優先する。
`.trim()
      : "";
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：SYSTEM_PROMPTの組み立て
    const SYSTEM_PROMPT = [
      !isWall5 ? PERSONA_PROMPT : "",
      isWall5 ? WALL_PROMPT : FREE_TALK_PROMPT,
      TONE_PROMPT,
      wallMeta.trim(),
      NAME_PROMPT,
      BIRTHDAY_PROMPT,
      FACTS_PROMPT,
      MEMORY_PROMPT,
      RECALL_PROMPT,
      isCrisis ? CRISIS_PROMPT : ""
    ]
      .filter(Boolean)
      .join("\n\n");
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：OpenAI呼び出しを共通化（費用の記録・エラー通知）
    const r = await callChatCompletions({
      userId,
      endpoint: "chat",
      body: {
        model: "gpt-5.4",
        // //***変更箇所**** ここから：GPT-5系はtemperature非対応・max_completion_tokensを使用
        // 整理&GO！は質問への回答がJSONごと途中で切れないよう上限を広げる
        max_completion_tokens: isWall5 ? 2500 : 1000,
        // //***変更箇所**** ここまで
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...trimmedMessages]
      }
    });
    // //***変更箇所**** ここまで

    if (!r.ok) {
      const t = r.errorText;
      return res.status(500).json({ error: `OpenAI error: ${t}`, crisis: isCrisis });
    }

    const data = r.data;
    const content = data.choices?.[0]?.message?.content ?? "";
    // //***変更箇所**** ここから：出力上限で途中終了したことをユーザーに伝える
    const isTruncated = data.choices?.[0]?.finish_reason === "length";
    const TRUNCATED_NOTE = !isWall5 && profile?.tone === "polite"
      ? "（長くなって途中で切れてしまいました。続きが必要なら「続けて」と送ってくださいね）"
      : "（長くなって途中で切れちゃった。続きが必要なら「続けて」と送ってね）";
    // //***変更箇所**** ここまで

    // //***変更箇所**** ここから：壁打ち時はJSON解釈
    if (isWall5) {
      const parsed = parseJsonSafely(content);

      // //***変更箇所**** ここから：JSON形式が崩れても落とさず表示する
      if (!parsed?.reply) {
        // JSONが途中で切れた場合でも、{"reply": などの中身を見せずに本文だけ表示する
        const partial = extractPartialReply(content);
        const fallback = partial
          ? `${partial.trim()}${isTruncated ? `\n\n${TRUNCATED_NOTE}` : ""}`
          : content || "うまく整形できなかったけど、もう一度短く整理するね。";

        return res.status(200).json({
          reply: toPlainText(fallback),
          answerLimitSeconds: null,
          crisis: isCrisis
        });
      }
      // //***変更箇所**** ここまで

      // つらさのサインがあるときは、回答時間で急かさない
      const safeAnswerLimit =
        !isCrisis && typeof parsed.answerLimitSeconds === "number" && parsed.answerLimitSeconds > 0
          ? Math.max(5, Math.min(parsed.answerLimitSeconds, Math.max(5, remainingSeconds || 90)))
          : null;

      return res.status(200).json({
        reply: toPlainText(parsed.reply),
        answerLimitSeconds: safeAnswerLimit,
        crisis: isCrisis
      });
    }

    // フリートークなど通常時
    const reply = toPlainText(content);
    return res.status(200).json({
      reply: isTruncated ? `${reply.trim()}\n\n${TRUNCATED_NOTE}` : reply,
      answerLimitSeconds: null,
      crisis: isCrisis
    });
    // //***変更箇所**** ここまで
  } catch (e) {
    await reportError({ kind: "server_error", endpoint: "chat", userId, message: e.stack || e.message });
    return res.status(500).json({ error: e.message, crisis: isCrisis });
  }
  
}