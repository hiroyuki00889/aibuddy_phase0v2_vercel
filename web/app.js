const chatEl = document.getElementById("chat");
const inputEl = document.getElementById("input");
const sendBtn = document.getElementById("sendBtn");
const endBtn = document.getElementById("endBtn");

// 壁打ち追加UI
const summarizeBtn = document.getElementById("summarizeBtn");
const wallDurationBox = document.getElementById("wallDurationBox");
const wallMinutesInput = document.getElementById("wallMinutesInput");
// 整理&GO！の残り時間エリア
const wallTimerBox = document.getElementById("wallTimerBox");
const wallMinutesValue = document.getElementById("wallMinutesValue");
// タイマー利用有無の切り替え（既定はOFF＝タイマーなし）
const wallTimerToggleBox = document.getElementById("wallTimerToggleBox");
const wallTimerToggle = document.getElementById("wallTimerToggle");

// フリートークの話し方タイプ（ペルソナ）選択UI
const personaPickerBox = document.getElementById("personaPickerBox");
const personaPickerBtn = document.getElementById("personaPickerBtn");
const personaPickerIcon = document.getElementById("personaPickerIcon");
const personaPickerName = document.getElementById("personaPickerName");
const personaDropdown = document.getElementById("personaDropdown");
const personaOptions = document.querySelectorAll(".personaOption");

// Phase1: モード切替（5分壁打ち / フリートーク）
const modeWallBtn = document.getElementById("modeWallBtn");
const modeFreeBtn = document.getElementById("modeFreeBtn");
const timerText = document.getElementById("timerText");
const progressBar = document.getElementById("progressBar");

const modal = document.getElementById("modal");
const closingTextEl = document.getElementById("closingText");
const resetBtn = document.getElementById("resetBtn");
const closeBtn = document.getElementById("closeBtn");

// マイページ関連DOM
const aboutBtn = document.getElementById("aboutBtn");
const myPageBtn = document.getElementById("myPageBtn");
const myPageModal = document.getElementById("myPageModal");
const myPageCloseBtn = document.getElementById("myPageCloseBtn");
const myPageMenuItems = document.querySelectorAll(".myPageMenuItem");
const myPagePanels = document.querySelectorAll(".myPagePanel");

// //***変更箇所**** ここから：お問い合わせフォーム関連DOM
const contactForm = document.getElementById("contactForm");
const contactType = document.getElementById("contactType");
const contactEmail = document.getElementById("contactEmail");
const contactMessage = document.getElementById("contactMessage");
const contactSubmitBtn = document.getElementById("contactSubmitBtn");
const contactStatus = document.getElementById("contactStatus");
// //***変更箇所**** ここまで

const API_BASE = "";

// //***変更箇所**** ここから：Clerkログイン成功後にauth.jsから呼ばれる
window.onAibuddyAuthReady = boot;
// //***変更箇所**** ここまで

let messages = [];
let mode = "free"; // 最初に開くのはフリートーク

//Phase2の軽い記憶を保持
let latestMemory = null;

// 設定（呼び方など）。サーバーに保存し、記憶を消しても残る
let profile = null;

// //***変更箇所**** ここから：mybo！が画面に出す決まった文言（話し方タイプ別）
// フリートークでは選んでいる話し方タイプに合わせる。整理&GO！は道具なので casual の文言を使う
// 新しく決まった文言を足すときは、3タイプそれぞれに書く
const PERSONA_TEXTS = {
  gentle: {
    nameAskFirst: `はじめまして。mybo！です。
これから、あなたのペースでゆっくり話せたらうれしいな。
よかったら、なんて呼んだらいいか教えてくれる？`,
    nameAskAgain: `あらためてだけど、なんて呼んだらいいかな？
急がなくて大丈夫だよ。`,
    nameHint: "あとからでも、マイページの「設定」でいつでも変えられるからね。",
    nameSaved: (n) => `${n}、だね。教えてくれてありがとう。
これからよろしくね、${n}。`,
    nameSkipped: "うん、大丈夫だよ。呼び方は、決めたくなったときにマイページの「設定」から教えてね。",
    freshStart: (n) => n
      ? `${n}、おかえりなさい。
前に話したことは忘れてしまったけれど、${n}って呼ぶのはそのままにしているよ。
また、ここからゆっくり話していこうね。`
      : `おかえりなさい。
前に話したことは忘れてしまったけれど、また、ここからゆっくり話していこうね。`,
    memoryIntro: (n, summary, note) => `おかえりなさい${n ? `、${n}` : ""}。今日はどんな一日だった？

前回は「${summary}」

${note}よかったら、続きから話そうか。
もちろん、別の話でも大丈夫だよ。`,
    birthday: (n) => `${n ? `${n}、` : ""}お誕生日おめでとう。
今日があなたにとって、やさしい一日になりますように。`,
    recalling: "この前の話を思い出しているから、少しだけ待っていてね…",
    limit: "今日はたくさんお話しできたね。また明日、続きを聞かせてね。",
    error: "ごめんね、今はうまく話せないみたい。少しだけ時間をおいて、もう一度話しかけてみてね。",
    start: "今日はどんなことでも、ゆっくり聞かせてね。"
  },
  casual: {
    nameAskFirst: `はじめまして、mybo！だよ！
これからいろいろ話せたらうれしいな。
まずは、なんて呼んだらいい？`,
    nameAskAgain: "あらためてだけど、なんて呼んだらいい？",
    nameHint: "あとからマイページの「設定」で、いつでも変えられるよ。",
    nameSaved: (n) => `${n}だね！よろしく、${n}！`,
    nameSkipped: "OK！呼び方は、決めたくなったらマイページの「設定」からいつでも教えてね。",
    freshStart: (n) => n
      ? `${n}、おかえり！
前に話したことは忘れちゃったけど、${n}って呼ぶのはそのままにしてるよ。
また、ここから一緒に話そう！`
      : `おかえり！
前に話したことは忘れちゃったけど、また、ここから一緒に話そう！`,
    memoryIntro: (n, summary, note) => `おかえり${n ? `、${n}` : ""}！今日はどうだった？

前回は「${summary}」

${note}続きから話す？
別の話でも全然OK！`,
    birthday: (n) => `${n ? `${n}、` : ""}誕生日おめでとう！！
今日はいい日にしよう！`,
    recalling: "この前の話を思い出してるから、ちょっと待ってね…",
    limit: "今日はたくさん話せたね！また明日、続きを聞かせて！",
    error: "ごめん、今ちょっとうまく話せないみたい。少し待って、もう一回送ってみて！",
    start: "なんでも話して？"
  },
  forward: {
    nameAskFirst: `はじめまして、mybo！だよ。
これから一緒に、いろんなことを前に進めていこう。
まずは呼び方を決めよう。なんて呼んだらいい？`,
    nameAskAgain: "あらためて、呼び方を決めておこう。なんて呼んだらいい？",
    nameHint: "あとからマイページの「設定」で変えられるよ。",
    nameSaved: (n) => `${n}だね。よし、これからよろしく、${n}！`,
    nameSkipped: "了解。呼び方は、決めたくなったらマイページの「設定」から教えて。",
    freshStart: (n) => n
      ? `${n}、おかえり。
前の話は忘れたけど、${n}って呼ぶのはそのままだよ。
ここから、また新しく始めよう。`
      : `おかえり。
前の話は忘れたけど、ここから、また新しく始めよう。`,
    memoryIntro: (n, summary, note) => `おかえり${n ? `、${n}` : ""}。今日はどうだった？

前回は「${summary}」

${note}続きから進める？
別の話でも、もちろんいいよ。`,
    birthday: (n) => `${n ? `${n}、` : ""}誕生日おめでとう。
新しい一年も、一緒に前へ進んでいこう！`,
    recalling: "この前の話を思い出してる。少しだけ待ってて…",
    limit: "今日はここまで。たくさん話せたね。また明日、続きをやろう。",
    error: "ごめん、今はうまく話せないみたいだ。少し時間をおいて、もう一度送ってみて。",
    start: "さあ、今日は何から話そうか？"
  }
};

// 口調で「敬語」を選んだときの文言。話し方タイプごとの距離感はそのままにする
const PERSONA_TEXTS_POLITE = {
  gentle: {
    nameAskFirst: `はじめまして。mybo！です。
これから、あなたのペースでゆっくり話せたらうれしいです。
よかったら、なんてお呼びしたらいいか教えてくれますか？`,
    nameAskAgain: `あらためてですが、なんてお呼びしたらいいですか？
急がなくて大丈夫ですよ。`,
    nameHint: "あとからでも、マイページの「設定」でいつでも変えられますからね。",
    nameSaved: (n) => `${n}、ですね。教えてくれてありがとうございます。
これからよろしくお願いします、${n}。`,
    nameSkipped: "はい、大丈夫ですよ。呼び方は、決めたくなったときにマイページの「設定」から教えてくださいね。",
    freshStart: (n) => `おかえりなさい${n ? `、${n}` : ""}。
前に話したことは忘れてしまいましたが${n ? `、${n}とお呼びするのはそのままにしています` : ""}。
また、ここからゆっくり話していきましょうね。`,
    memoryIntro: (n, summary, note) => `おかえりなさい${n ? `、${n}` : ""}。今日はどんな一日でしたか？

前回は「${summary}」

${note}よかったら、続きから話しましょうか。
もちろん、別の話でも大丈夫ですよ。`,
    birthday: (n) => `${n ? `${n}、` : ""}お誕生日おめでとうございます。
今日があなたにとって、やさしい一日になりますように。`,
    recalling: "この前の話を思い出しているので、少しだけ待っていてくださいね…",
    limit: "今日はたくさんお話しできましたね。また明日、続きを聞かせてください。",
    error: "ごめんなさい、今はうまく話せないみたいです。少し時間をおいて、もう一度話しかけてみてくださいね。",
    start: "今日はどんなことでも、ゆっくり聞かせてくださいね。"
  },
  casual: {
    nameAskFirst: `はじめまして、mybo！です！
これからいろいろ話せたらうれしいです。
まずは、なんて呼んだらいいですか？`,
    nameAskAgain: "あらためてですけど、なんて呼んだらいいですか？",
    nameHint: "あとからマイページの「設定」で、いつでも変えられますよ。",
    nameSaved: (n) => `${n}ですね！よろしくお願いします、${n}！`,
    nameSkipped: "OKです！呼び方は、決めたくなったらマイページの「設定」からいつでも教えてくださいね。",
    freshStart: (n) => `${n ? `${n}、` : ""}おかえりなさい！
前に話したことは忘れちゃいましたけど${n ? `、${n}って呼ぶのはそのままにしてますよ` : ""}。
また、ここから一緒に話しましょう！`,
    memoryIntro: (n, summary, note) => `おかえりなさい${n ? `、${n}` : ""}！今日はどうでしたか？

前回は「${summary}」

${note}続きから話しますか？
別の話でも全然OKですよ！`,
    birthday: (n) => `${n ? `${n}、` : ""}お誕生日おめでとうございます！！
今日はいい日にしましょうね！`,
    recalling: "この前の話を思い出してるので、ちょっと待ってくださいね…",
    limit: "今日はたくさん話せましたね！また明日、続きを聞かせてください！",
    error: "ごめんなさい、今ちょっとうまく話せないみたいです。少し待って、もう一度送ってみてください！",
    start: "なんでも話してくださいね！"
  },
  forward: {
    nameAskFirst: `はじめまして、mybo！です。
これから一緒に、いろんなことを前に進めていきましょう。
まずは呼び方を決めましょう。なんて呼んだらいいですか？`,
    nameAskAgain: "あらためて、呼び方を決めておきましょう。なんて呼んだらいいですか？",
    nameHint: "あとからマイページの「設定」で変えられます。",
    nameSaved: (n) => `${n}ですね。これからよろしくお願いします、${n}！`,
    nameSkipped: "了解です。呼び方は、決めたくなったらマイページの「設定」から教えてください。",
    freshStart: (n) => `${n ? `${n}、` : ""}おかえりなさい。
前の話は忘れましたが${n ? `、${n}と呼ぶのはそのままです` : ""}。
ここから、また新しく始めましょう。`,
    memoryIntro: (n, summary, note) => `おかえりなさい${n ? `、${n}` : ""}。今日はどうでしたか？

前回は「${summary}」

${note}続きから進めますか？
別の話でも、もちろんいいですよ。`,
    birthday: (n) => `${n ? `${n}、` : ""}お誕生日おめでとうございます。
新しい一年も、一緒に前へ進んでいきましょう！`,
    recalling: "この前の話を思い出しています。少しだけ待ってください…",
    limit: "今日はここまでです。たくさん話せましたね。また明日、続きをやりましょう。",
    error: "すみません、今はうまく話せないみたいです。少し時間をおいて、もう一度送ってください。",
    start: "さあ、今日は何から話しましょうか？"
  }
};

function personaTexts() {
  if (mode === "wall5") return PERSONA_TEXTS.casual;
  const texts = profile?.tone === "polite" ? PERSONA_TEXTS_POLITE : PERSONA_TEXTS;
  return texts[persona] || texts.casual;
}
// //***変更箇所**** ここまで

// 壁打ちタイマー（既定OFF：焦らず話したい人向け。ONにすると時間で区切って集中できる）
const WALL_TIMER_ENABLED_KEY = "aibuddy:wallTimerEnabled";

// フリートークでのmybo！の話し方タイプ（既定は「気さくで前向きなタイプ」）
const PERSONA_KEY = "aibuddy:persona";
let persona = localStorage.getItem(PERSONA_KEY) || "casual";

let wall = {
  isActive: false,
  endAt: 0,
  timerId: null,
  durationSeconds: 10 * 60,
  timerEnabled: localStorage.getItem(WALL_TIMER_ENABLED_KEY) === "true",

  // //***変更箇所**** ここから：回答用カウントダウン
  answerTimerId: null,
  answerEndAt: 0,
  answerActive: false,
  answerPromptShown: false,
  answerTimerEl: null,
  // //***変更箇所**** ここまで
};

function setTheme(theme) {
  document.body.classList.remove("theme-free", "theme-wall", "theme-dusk");
  if (theme === "wall") document.body.classList.add("theme-wall");
  else if (theme === "dusk") document.body.classList.add("theme-dusk");
  else document.body.classList.add("theme-free");
}

function applyThemeByMode() {
  if (mode === "wall5") setTheme("wall");
  else setTheme("free");
}

// //***変更箇所**** ここから：モード別に入力欄の文言を変更
function updateInputPlaceholder() {
  if (mode === "wall5") {
    inputEl.placeholder = "今まとめたいことを一文で…";
  } else {
    inputEl.placeholder = "今の気持ちを一言でも…";
  }
}
// //***変更箇所**** ここまで

// //***変更箇所**** ここから：options引数を追加
function addBubble(text, who, options = {}) {
// //***変更箇所**** ここまで
  if (mode === "wall5") {
    const row = document.createElement("div");
    row.className = `wallRow ${who}`;

    const label = document.createElement("div");
    label.className = "wallLabel";
    label.textContent = who === "ai" ? "AI" : "あなた";

    const content = document.createElement("div");
    content.className = "wallText";
    content.textContent = text;

    // //***変更箇所**** ここから：カウントダウンではなく回答時間のみ表示
    let timerEl = null;

    if (who === "ai" && options.answerLimitSeconds) {
      timerEl = document.createElement("div");
      timerEl.className = "wallAnswerTimer";
      timerEl.textContent = `回答目安 ${formatMMSS(options.answerLimitSeconds)}`;
      content.appendChild(timerEl);
    }
    // //***変更箇所**** ここまで

    row.appendChild(label);
    row.appendChild(content);

    chatEl.appendChild(row);
    chatEl.scrollTop = chatEl.scrollHeight;
    // //***変更箇所**** ここから：タイマー要素を返す
    return { row, timerEl };
    // //***変更箇所**** ここまで
  }

  const div = document.createElement("div");
  div.className = `bubble ${who}`;
  div.textContent = text;
  chatEl.appendChild(div);
  chatEl.scrollTop = chatEl.scrollHeight;

  return { row: div, timerEl: null };
}

// //***変更箇所**** ここから：つらさのサインがあったときに相談窓口を添える（1つの会話で1回まで）
const CRISIS_LINES = [
  { name: "#いのちSOS", detail: "24時間・無料", tel: "0120-061-338" },
  { name: "よりそいホットライン", detail: "24時間・無料", tel: "0120-279-338" },
  { name: "いのちの電話", detail: "毎日16〜21時・無料", tel: "0120-783-556" }
];

function addCrisisSupportCard() {
  if (chatEl.querySelector(".crisisCard")) return;

  const card = document.createElement("div");
  card.className = "crisisCard";
  card.setAttribute("role", "note");

  const title = document.createElement("p");
  title.className = "crisisTitle";
  title.textContent = "ひとりで抱えなくて大丈夫";
  card.appendChild(title);

  const lead = document.createElement("p");
  lead.textContent = "つらい気持ちは、専門の人に話してみることもできます。匿名で相談できます。";
  card.appendChild(lead);

  const list = document.createElement("ul");
  for (const line of CRISIS_LINES) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = `tel:${line.tel.replace(/-/g, "")}`;
    link.textContent = `${line.name} ${line.tel}`;
    item.appendChild(link);
    item.appendChild(document.createTextNode(`（${line.detail}）`));
    list.appendChild(item);
  }

  const chatItem = document.createElement("li");
  const chatLink = document.createElement("a");
  chatLink.href = "https://talkme.jp/";
  chatLink.target = "_blank";
  chatLink.rel = "noopener";
  chatLink.textContent = "あなたのいばしょ";
  chatItem.appendChild(chatLink);
  chatItem.appendChild(document.createTextNode("（チャット・24時間・無料）"));
  list.appendChild(chatItem);
  card.appendChild(list);

  const more = document.createElement("p");
  const moreLink = document.createElement("a");
  moreLink.href = "https://www.mhlw.go.jp/mamorouyokokoro/";
  moreLink.target = "_blank";
  moreLink.rel = "noopener";
  moreLink.textContent = "ほかの相談窓口（厚生労働省）";
  more.appendChild(moreLink);
  card.appendChild(more);

  const urgent = document.createElement("p");
  urgent.className = "crisisUrgent";
  urgent.textContent = "いま命の危険があるときは、迷わず119番に電話してください。";
  card.appendChild(urgent);

  chatEl.appendChild(card);
  chatEl.scrollTop = chatEl.scrollHeight;
}
// //***変更箇所**** ここまで

function setBusy(isBusy) {
  sendBtn.disabled = isBusy;
  inputEl.disabled = isBusy;
  endBtn.disabled = isBusy;
  // 返事が別のモードの会話に入らないよう、待っている間は切り替えも止める
  modeWallBtn.disabled = isBusy;
  modeFreeBtn.disabled = isBusy;
  sendBtn.textContent = isBusy ? "…" : "送信";
}

function getWallRemainingSeconds() {
  if (mode !== "wall5") return 0;
  if (!wall.isActive) return wall.durationSeconds;
  return Math.max(0, Math.ceil((wall.endAt - Date.now()) / 1000));
}

//memory取得API
async function apiGetLatestMemory(targetMode = mode) {
  const authHeaders = await window.getClerkAuthHeaders();

  // //***変更箇所**** ここから：現在のmodeをqueryで渡す（マイページでは対象モードを指定）
  const res = await fetch(`${API_BASE}/api/memory/latest?mode=${encodeURIComponent(targetMode)}`, {
  // //***変更箇所**** ここまでs
    method: "GET",
    cache: "no-store",
    headers: {
      ...authHeaders
    }
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text);
  }

  return await res.json();
}

// //***変更箇所**** ここから：設定（呼び方など）のAPI
async function apiGetProfile() {
  const authHeaders = await window.getClerkAuthHeaders();
  const res = await fetch(`${API_BASE}/api/profile`, {
    method: "GET",
    cache: "no-store",
    headers: { ...authHeaders }
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text);
  }

  return await res.json();
}

// 続けて変更しても互いに上書きしないよう、前の保存が終わってから次を送る
let profileUpdateQueue = Promise.resolve();
function apiUpdateProfile(changes) {
  const result = profileUpdateQueue.then(() => sendProfileUpdate(changes));
  profileUpdateQueue = result.catch(() => {});
  return result;
}

async function sendProfileUpdate(changes) {
  const authHeaders = await window.getClerkAuthHeaders();
  const res = await fetch(`${API_BASE}/api/profile`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify(changes)
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text);
  }

  return await res.json();
}
// //***変更箇所**** ここまで

async function apiChat() {
  const authHeaders = await window.getClerkAuthHeaders();

  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify({
      messages,
      mode,
      wall: mode === "wall5"
        ? {
            remainingSeconds: getWallRemainingSeconds(),
            durationSeconds: wall.durationSeconds
          }
        : undefined,
      // 記憶はサーバー側で読むので送らない
      persona
    })
  });

  if (!res.ok) {
    const text = await res.text();
    // //***変更箇所**** ここから：APIエラー内容を確認しやすくする（ステータスも保持）
    console.error("apiChat failed:", res.status, text);
    const err = new Error(`apiChat failed: ${res.status} ${text}`);
    err.status = res.status;
    try {
      err.crisis = JSON.parse(text)?.crisis === true;
    } catch {}
    throw err;
    // //***変更箇所**** ここまで
  }

  const data = await res.json();
  return data;
}

// //***変更箇所**** ここから：まとめ専用API
async function apiSummarize() {
  const authHeaders = await window.getClerkAuthHeaders();

  const res = await fetch(`${API_BASE}/api/summarize`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify({
      messages,
      mode
    })
  });

  if (!res.ok) {
    const text = await res.text();
    console.error("apiSummarize failed:", res.status, text);
    throw new Error(`apiSummarize failed: ${res.status} ${text}`);
  }

  return await res.json();
}
// //***変更箇所**** ここまで

// //***変更箇所**** ここから：AI返答を必ず文字列に整える
function normalizeReply(data) {
  const reply = data?.reply;

  if (typeof reply === "string") return reply;

  if (reply && typeof reply === "object") {
    return reply.reply || JSON.stringify(reply);
  }

  if (typeof data === "string") return data;

  return "";
}

// //***変更箇所**** ここから：AI文章を読みやすく改行
function formatAiReply(text) {
  if (!text || typeof text !== "string") return "";

  return text
    .replace(/。/g, "。\n")
    .replace(/？/g, "？\n")
    .replace(/！/g, "！\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
// //***変更箇所**** ここまで

function pushAssistantMessage(reply, answerLimitSeconds = null) {
  if (mode === "wall5") {
    messages.push({
      role: "assistant",
      content: JSON.stringify({
        reply,
        answerLimitSeconds
      })
    });
  } else {
    messages.push({ role: "assistant", content: reply });
  }
}
// //***変更箇所**** ここまで

//終了APIを分離
async function apiEndSession() {
  const authHeaders = await window.getClerkAuthHeaders();

  const res = await fetch(`${API_BASE}/api/session/end`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify({
      messages,
      mode,
      persona,
      conversation_id: conversation.id
    })
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text);
  }

  return await res.json();
}

// //***変更箇所**** ここから：「今日を閉じる」を押さなかった会話の自動保存
// 話している間は、この端末のブラウザにだけ途中の会話を置いておき、次に開いたときなどに要約して記憶に残す
const PENDING_KEY_PREFIX = "aibuddy:pending:";
const PENDING_MAX_MESSAGES = 30;
const PENDING_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const PENDING_MAX_ATTEMPTS = 3;
const AUTO_SAVE_TIMEOUT_MS = 12000;

// 今の会話。start は messages の何番目からがこの会話か（閉じた後に話し続けたとき用）
let conversation = { id: crypto.randomUUID(), start: 0 };

function beginConversation() {
  conversation = { id: crypto.randomUUID(), start: messages.length };
}

function removePending(id) {
  localStorage.removeItem(PENDING_KEY_PREFIX + id);
}

function savePending() {
  const userId = window.Clerk?.user?.id;
  if (!userId) return;
  // 記憶をオフにしているときは、端末にも置かない
  if (profile?.memory_enabled === false) return;
  // つらさのサインがあった会話は、自動では残さない（端末にも置かない）
  if (conversation.hadCrisis) {
    removePending(conversation.id);
    return;
  }
  const item = {
    userId,
    id: conversation.id,
    mode,
    persona,
    messages: messages.slice(conversation.start).slice(-PENDING_MAX_MESSAGES),
    lastActiveAt: new Date().toISOString(),
    attempts: 0
  };
  try {
    localStorage.setItem(PENDING_KEY_PREFIX + item.id, JSON.stringify(item));
  } catch (e) {
    console.error("pending save failed:", e);
  }
}

// この端末に残っている途中の会話（古い順）。別の人のもの・古すぎるもの・壊れたものは消す
function listPending() {
  const userId = window.Clerk?.user?.id;
  const keys = Object.keys(localStorage).filter((key) => key.startsWith(PENDING_KEY_PREFIX));
  const items = [];
  for (const key of keys) {
    let item = null;
    try {
      item = JSON.parse(localStorage.getItem(key));
    } catch {}
    const age = Date.now() - Date.parse(item?.lastActiveAt);
    if (!Array.isArray(item?.messages) || item.userId !== userId || !(age < PENDING_MAX_AGE_MS)) {
      localStorage.removeItem(key);
      continue;
    }
    items.push(item);
  }
  return items.sort((a, b) => a.lastActiveAt.localeCompare(b.lastActiveAt));
}

function clearAllPending() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PENDING_KEY_PREFIX))
    .forEach((key) => localStorage.removeItem(key));
}

// ここまでに話した内容を、自動保存の対象から外す（両方のモード）
function forgetOngoingConversations() {
  clearAllPending();
  beginConversation();
  for (const chat of Object.values(parkedChats)) {
    chat.conversation = { id: crypto.randomUUID(), start: chat.messages.length };
  }
}

async function autoSavePending(item) {
  // 短い会話は記憶に残さない（サーバー側でも確認している）
  if (item.messages.filter((m) => m.role === "user").length < 2) {
    removePending(item.id);
    return;
  }

  try {
    const authHeaders = await window.getClerkAuthHeaders();
    const res = await fetch(`${API_BASE}/api/session/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      signal: AbortSignal.timeout(AUTO_SAVE_TIMEOUT_MS),
      body: JSON.stringify({
        auto: true,
        conversation_id: item.id,
        last_active_at: item.lastActiveAt,
        messages: item.messages,
        mode: item.mode,
        persona: item.persona
      })
    });
    if (!res.ok) throw new Error(`auto save failed: ${res.status}`);
    removePending(item.id);
  } catch (e) {
    // 次に開いたときにもう一度試す。何度も失敗するものはあきらめる
    console.error(e);
    const attempts = (item.attempts || 0) + 1;
    if (attempts >= PENDING_MAX_ATTEMPTS) removePending(item.id);
    else localStorage.setItem(PENDING_KEY_PREFIX + item.id, JSON.stringify({ ...item, attempts }));
  }
}

async function autoSaveAll(items) {
  // 記憶は1つの配列に保存しているので、上書きし合わないよう順番に送る
  for (const item of items) await autoSavePending(item);
}

// 会話を始める前に呼ぶ。今のモードの分は、あいさつに使えるよう保存を待つ
async function flushPendingBeforeGreeting() {
  // もう片方のモードで続いている会話は、まだ終わっていないので保存しない
  const activeIds = Object.values(parkedChats).map((chat) => chat.conversation.id);
  const items = listPending().filter((item) => !activeIds.includes(item.id));
  const current = items.filter((item) => item.mode === mode);
  const others = items.filter((item) => item.mode !== mode);

  if (current.some((item) => item.messages.filter((m) => m.role === "user").length >= 2)) {
    const { row } = addBubble(personaTexts().recalling, "ai");
    try {
      await autoSaveAll(current);
    } finally {
      row.remove();
    }
  } else {
    await autoSaveAll(current);
  }

  autoSaveAll(others);
}

// ログアウト前に呼ぶ（auth.js）。共用の端末に会話を残さないよう、保存できなくても最後に消す
window.finishPendingConversations = async function () {
  try {
    await autoSaveAll(listPending());
  } finally {
    clearAllPending();
  }
};
// //***変更箇所**** ここまで

function buildMemoryIntro(memory) {
  if (!memory?.summary || !memory?.next_action) return "";

  // //***変更箇所**** ここから：モード別に前回要約と促し文を変更
  if (mode === "wall5") {
    return `前回の整理&GO！の続きから始められるよ。

前回の要約：
「${memory.summary}」

次の一手：
「${memory.next_action}」

この続きから始める？
それとも、今日は別テーマでする？`;
  }

  // //***変更箇所**** ここから：フリートークは「次の一手」ではなく相棒自身の一言（ペルソナ反映）を出す
  const noteBlock = memory.companion_note ? `${memory.companion_note}\n\n` : "";

  // 話し方タイプに合わせたあいさつ
  return personaTexts().memoryIntro(profile?.name, memory.summary, noteBlock);
  // //***変更箇所**** ここまで
}

// 初回利用時だけ「mybo！について」を自動表示する
const INTRO_SEEN_KEY = "aibuddy:seenIntro";

function maybeShowIntro() {
  if (localStorage.getItem(INTRO_SEEN_KEY)) return;
  openMyPage();
  switchMyPage("about");
  localStorage.setItem(INTRO_SEEN_KEY, "true");
}

//bootをasync化してmemory取得
async function boot() {
  // あいさつの準備ができるまで、送信とモードの切り替えを待ってもらう
  setBusy(true);
  try {
    await startConversation();
  } finally {
    setBusy(false);
  }
}

async function startConversation() {
  maybeShowIntro();
  applyThemeByMode();

  // //***変更箇所**** ここから：モード別入力文言を反映
  updateInputPlaceholder();
  // //***変更箇所**** ここまで

  latestMemory = null;

  // 「今日を閉じる」を押さずに終わった会話があれば、先に記憶に残す
  await flushPendingBeforeGreeting();

  // //***変更箇所**** ここから：記憶と設定（呼び方）を並べて読む。どちらかが失敗しても会話は始められるようにする
  const [memoryRes, profileRes] = await Promise.allSettled([apiGetLatestMemory(), apiGetProfile()]);

  if (memoryRes.status === "fulfilled") {
    latestMemory = memoryRes.value?.latest_memory ?? null;
  } else {
    console.error("memory load failed:", memoryRes.reason);
  }

  if (profileRes.status === "fulfilled") {
    profile = profileRes.value?.profile ?? null;
    syncPersonaWithProfile();
    updateEndCaption();
  } else {
    console.error("profile load failed:", profileRes.reason);
  }

  // 呼び方をまだ聞いていなければ、最初に聞く（初めての人には自己紹介として）
  if (profile && !profile.name && !profile.name_asked) {
    addNameIntroCard();
    return;
  }

  // 誕生日は、その年に一度だけお祝いしてから、いつものあいさつをする
  greetBirthdayIfToday();

  // 記憶をすべて消した後の、最初の会話だけ
  if (profile?.fresh_start) {
    profile.fresh_start = false;
    apiUpdateProfile({ fresh_start: false }).catch((e) => console.error("profile update failed:", e));
    addBubble(buildFreshStartGreeting(), "ai");
    if (mode === "wall5") addStartGreeting();
    return;
  }
  // //***変更箇所**** ここまで

  if (latestMemory) {
    addBubble(buildMemoryIntro(latestMemory), "ai");
    return;
  }

  addStartGreeting();
}

// 誕生日（"MM-DD"）が日本時間の今日か。2月29日は、うるう年でなければ2月28日に祝う（api/chat.js と同じ）
function getJstToday() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function isBirthdayToday(birthday) {
  const today = getJstToday();
  const isLeap = new Date(Date.UTC(Number(today.slice(0, 4)), 1, 29)).getUTCMonth() === 1;
  return (birthday === "02-29" && !isLeap ? "02-28" : birthday) === today.slice(5);
}

function greetBirthdayIfToday() {
  if (mode !== "free" || !profile?.birthday || !isBirthdayToday(profile.birthday)) return;
  const year = getJstToday().slice(0, 4);
  if (profile.birthday_greeted === year) return;

  profile.birthday_greeted = year;
  apiUpdateProfile({ birthday_greeted: year }).catch((e) => console.error("profile update failed:", e));
  addBubble(personaTexts().birthday(profile.name), "ai");
}

// //***変更箇所**** ここから：呼び方を聞くカード（初回の自己紹介 / 設定で空にした後）
function buildFreshStartGreeting() {
  return personaTexts().freshStart(profile?.name);
}

function addNameIntroCard() {
  const isFirstMeeting = !profile?.introduced;

  const card = document.createElement("form");
  card.className = "nameCard";
  card.noValidate = true;

  const lead = document.createElement("p");
  const texts = personaTexts();
  lead.textContent = isFirstMeeting ? texts.nameAskFirst : texts.nameAskAgain;
  card.appendChild(lead);

  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 20;
  input.placeholder = "呼んでほしい名前";
  input.autocomplete = "nickname";
  input.setAttribute("aria-label", "呼び方");
  card.appendChild(input);

  const actions = document.createElement("div");
  actions.className = "nameCardActions";

  const saveBtn = document.createElement("button");
  saveBtn.type = "submit";
  saveBtn.className = "btn";
  saveBtn.textContent = "この名前で呼んでね";
  actions.appendChild(saveBtn);

  const skipBtn = document.createElement("button");
  skipBtn.type = "button";
  skipBtn.className = "btn ghost";
  skipBtn.textContent = "今はいいや";
  actions.appendChild(skipBtn);

  card.appendChild(actions);

  const hint = document.createElement("p");
  hint.className = "nameCardHint";
  hint.textContent = texts.nameHint;
  card.appendChild(hint);

  card.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) {
      hint.textContent = "呼び方を入れてね。決めないときは「今はいいや」で大丈夫。";
      input.focus();
      return;
    }

    saveBtn.disabled = true;
    skipBtn.disabled = true;
    try {
      const data = await apiUpdateProfile({ name });
      profile = data?.profile ?? { ...profile, name };
      card.remove();
      addBubble(personaTexts().nameSaved(profile.name), "ai");
      addStartGreeting();
    } catch (err) {
      console.error("name save failed:", err);
      hint.textContent = "うまく保存できなかった。少し待って、もう一度試してね。";
      saveBtn.disabled = false;
      skipBtn.disabled = false;
    }
  });

  skipBtn.addEventListener("click", () => {
    apiUpdateProfile({ skip_name: true }).catch((e) => console.error("profile update failed:", e));
    profile = { ...profile, introduced: true, name_asked: true };
    card.remove();
    addBubble(personaTexts().nameSkipped, "ai");
    addStartGreeting();
  });

  chatEl.appendChild(card);
  chatEl.scrollTop = chatEl.scrollHeight;
}
// //***変更箇所**** ここまで

// 最初のあいさつ（前回の記憶がないとき）
function addStartGreeting() {
  if (mode === "wall5") {
    addBubble(
      // //***変更箇所**** ここから：機能名を変更、タイマーON/OFFで案内文を分岐
      wall.timerEnabled
        ? `【整理&GO！】考えを整理して、次にやることを1つ決めるよ。
時間は ${Math.floor(wall.durationSeconds / 60)} 分にしてある。
必要なら上で変更してから始めてね。
「何を整理したいか」を一文で教えて。`
        : `【整理&GO！】考えを整理して、次にやることを1つ決めるよ。
今はタイマーなしだから、焦らず自分のペースで話してね。
短時間で区切って集中したいときは、上の「タイマーを使う」をONにしてね。
「何を整理したいか」を一文で教えて。`,
      // //***変更箇所**** ここまで
      "ai"
    );
  } else {
    addBubble(personaTexts().start, "ai");
  }
}

function setMode(nextMode) {
  mode = nextMode;
  modeWallBtn?.classList.toggle("active", mode === "wall5");
  modeFreeBtn?.classList.toggle("active", mode === "free");

  applyThemeByMode();

  // モード切替時に入力文言も変更
  updateInputPlaceholder();

  // //***変更箇所**** ここから：時間UIは整理&GO！だけ表示
  const isWallMode = mode === "wall5";

  wallTimerToggleBox?.classList.toggle("hidden", !isWallMode);
  summarizeBtn?.classList.toggle("hidden", !isWallMode);
  // //***変更箇所**** ここから：話し方タイプ選択は整理&GO！のタイマー欄と同じ位置でフリートークのみ表示
  personaPickerBox?.classList.toggle("hidden", isWallMode);
  if (isWallMode) closePersonaDropdown();
  // //***変更箇所**** ここまで
  updateWallTimerVisibility();

  if (!isWallMode) {
    stopWallTimer();
    timerText.textContent = "--:--";
    progressBar.style.width = "0%";
    return;
  }

  const minutes = Math.max(1, Math.min(30, Number(wallMinutesInput?.value || 10)));
  wall.durationSeconds = minutes * 60;
  if (wallMinutesValue) wallMinutesValue.textContent = `${minutes}分`;

  timerText.textContent = formatMMSS(wall.durationSeconds);
  progressBar.style.width = "0%";
  // //***変更箇所**** ここまで
}

// //***変更箇所**** ここから：モードを行き来しても、それぞれの会話を続きから話せるようにする
// 表示していない方のモードの会話を置いておく場所（ページを開いている間だけ）
const parkedChats = {};

function parkCurrentChat() {
  const nodes = document.createDocumentFragment();
  const scrollTop = chatEl.scrollTop;
  nodes.append(...chatEl.childNodes);
  parkedChats[mode] = {
    nodes,
    scrollTop,
    messages,
    conversation,
    draft: inputEl.value,
    // 整理&GO！のタイマーは、離れている間は止めておく
    wallRemaining: wall.isActive ? getWallRemainingSeconds() : 0
  };
}

function resumeWallTimer(remainingSeconds) {
  wall.isActive = true;
  wall.endAt = Date.now() + remainingSeconds * 1000;
  tickWallTimer();
  wall.timerId = setInterval(tickWallTimer, 200);
}

async function switchMode(nextMode) {
  if (nextMode === mode) return;

  parkCurrentChat();
  setMode(nextMode);

  const parked = parkedChats[nextMode];
  delete parkedChats[nextMode];

  // 初めて開くモード。呼び方のカードが残ったまま、もう片方で答え終えていたときも始め直す
  const hasOldNameCard =
    parked?.nodes.querySelector(".nameCard") && (profile?.name || profile?.name_asked);
  if (!parked || hasOldNameCard) {
    inputEl.value = parked?.draft ?? "";
    await reset();
    return;
  }

  chatEl.replaceChildren(parked.nodes);
  chatEl.scrollTop = parked.scrollTop;
  messages = parked.messages;
  conversation = parked.conversation;
  inputEl.value = parked.draft;
  if (parked.wallRemaining > 0) resumeWallTimer(parked.wallRemaining);
  inputEl.focus();
}
// //***変更箇所**** ここまで

// タイマーON/OFFと現在のモードに応じて設定時間・カウントダウンUIの表示を切り替える
function updateWallTimerVisibility() {
  const showTimerUI = mode === "wall5" && wall.timerEnabled;
  wallDurationBox?.classList.toggle("hidden", !showTimerUI);
  wallTimerBox?.classList.toggle("hidden", !showTimerUI);
}

function startWallTimerIfNeeded() {
  if (mode !== "wall5") return;
  if (!wall.timerEnabled) return;
  if (wall.isActive) return;
  wall.isActive = true;
  wall.endAt = Date.now() + wall.durationSeconds * 1000;
  tickWallTimer();
  wall.timerId = setInterval(tickWallTimer, 200);
}

//session終了時とモード切替時に壁打ちタイマーを止める
function stopWallTimer() {
  wall.isActive = false;
  wall.endAt = 0;
  if (wall.timerId) {
    clearInterval(wall.timerId);
    wall.timerId = null;
  }
  // //***変更箇所**** ここから
  stopAnswerTimer();
  // //***変更箇所**** ここまで
}

function formatMMSS(totalSeconds) {
  const s = Math.max(0, totalSeconds);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

// 回答用カウントダウン
function stopAnswerTimer() {
  wall.answerActive = false;
  wall.answerEndAt = 0;
  wall.answerPromptShown = false;
  wall.answerTimerEl = null;

  if (wall.answerTimerId) {
    clearInterval(wall.answerTimerId);
    wall.answerTimerId = null;
  }
}

function getAnswerRemainingSeconds() {
  if (!wall.answerActive) return 0;
  return Math.max(0, Math.ceil((wall.answerEndAt - Date.now()) / 1000));
}

function tickAnswerTimer() {
  const remaining = getAnswerRemainingSeconds();

  if (remaining <= 0) {
    if (wall.answerTimerEl) {
      wall.answerTimerEl.classList.add("isOver");
      wall.answerTimerEl.textContent = "時間になったよ";
    }

    if (!wall.answerPromptShown) {
      wall.answerPromptShown = true;
      addBubble("時間になったよ。短く一言でも大丈夫。今の時点の答えを返してみよう。", "ai");
    }

    stopAnswerTimer();
  }
}

// //***変更箇所**** ここから：timerEl引数を追加
function startAnswerTimer(seconds, timerEl = null) {
// //***変更箇所**** ここまで
  if (mode !== "wall5") return;

  stopAnswerTimer();

  const safeSeconds = Math.max(5, Number(seconds) || 20);

  wall.answerActive = true;
  wall.answerPromptShown = false;
  wall.answerEndAt = Date.now() + safeSeconds * 1000;
  wall.answerTimerEl = timerEl;

  tickAnswerTimer();
  wall.answerTimerId = setInterval(tickAnswerTimer, 200);
}

function tickWallTimer() {
  const remaining = getWallRemainingSeconds();
  timerText.textContent = formatMMSS(remaining);
  const progress = 1 - remaining / wall.durationSeconds;
  progressBar.style.width = `${Math.max(0, Math.min(1, progress)) * 100}%`;

  if (remaining <= 0) {
    stopWallTimer();
    addBubble("時間になった。ここまでを短くまとめる？（『まとめて』でOK）", "ai");
  }
}

async function send() {
  const text = inputEl.value.trim();
  if (!text) return;

  // 回答を送ったら回答タイマーは止める
  if (mode === "wall5") {
    stopAnswerTimer();
  }

  // wall5 のときは最初の送信でタイマー開始
  startWallTimerIfNeeded();

  inputEl.value = "";
  addBubble(text, "user");
  messages.push({ role: "user", content: text });

  try {
    setBusy(true);
    
    const data = await apiChat();
    // //***変更箇所**** ここから：[object Object]防止と壁打ち履歴保存を共通化
    // //***変更箇所**** ここから：AI返答を改行整形
    const reply = formatAiReply(normalizeReply(data));
    // //***変更箇所**** ここまで
    const answerLimitSeconds = data?.answerLimitSeconds ?? null;

    const bubbleResult = addBubble(reply, "ai", {
    answerLimitSeconds: mode === "wall5" && wall.timerEnabled ? answerLimitSeconds : null
    });

    pushAssistantMessage(reply, answerLimitSeconds);
    // //***変更箇所**** ここまで
    if (data?.crisis) conversation.hadCrisis = true;
    savePending();

    // //***変更箇所**** ここから：壁打ち回答タイマーを開始
    if (mode === "wall5" && wall.timerEnabled && answerLimitSeconds) {
      startAnswerTimer(answerLimitSeconds, bubbleResult.timerEl);
    }
    // //***変更箇所**** ここまで

    if (data?.crisis) addCrisisSupportCard();

  } catch (e) {
    // //***変更箇所**** ここから：1日の利用上限時は専用メッセージを表示
    const message =
      e?.status === 429 ? personaTexts().limit : personaTexts().error;
    addBubble(message, "ai");
    if (e?.crisis) addCrisisSupportCard();
    // //***変更箇所**** ここまで
  } finally {
    setBusy(false);
    inputEl.focus();
  }
}

//終了時に memory を保存
async function endSession() {
  // //***変更箇所**** ここから
const closingRequest =
  mode === "wall5"
    ? "ここで壁打ちを終えたい。今までの内容を短くまとめて、次の一手を1つだけ出して。"
    : `ここで会話を終えたい。

雑談で心に残った気持ちを一言で表して。

・有意義な時間だったことが伝わるようにする
・一言〜二文程度で短くまとめる`;
// //***変更箇所**** ここまで

  messages.push({ role: "user", content: closingRequest });

  try {
    setBusy(true);
    const data = await apiEndSession();

    if (data?.latest_memory) {
      latestMemory = data.latest_memory;
    }

    // 記憶に残せたので、自動保存の対象から外す
    removePending(conversation.id);
    beginConversation();

    setTheme("dusk");

    closingTextEl.textContent = data?.closing_message || "今日はここまで。おつかれさま。";
    modal.classList.remove("hidden");
  } catch (e) {
    // 閉じる処理に失敗したときは、次に開いたときの自動保存に任せる
    messages.pop();
    setTheme("dusk");
    closingTextEl.textContent = "今日はここまで。おつかれさま。";
    modal.classList.remove("hidden");
    console.error(e);
  } finally {
    setBusy(false);
  }
}

//reset後に記憶込みで再起動　resetをasync化
async function reset() {
  chatEl.innerHTML = "";
  messages = [];
  beginConversation();
  modal.classList.add("hidden");

  // モード空間に戻す
  applyThemeByMode();

    // //***変更箇所**** ここから：回答タイマー停止を追加
  if (mode === "wall5") {
    stopWallTimer();
    const minutes = Math.max(1, Number(wallMinutesInput?.value || 10));
    wall.durationSeconds = minutes * 60;
    timerText.textContent = formatMMSS(wall.durationSeconds);
    progressBar.style.width = "0%";
  } else {
    stopAnswerTimer();
  }
  
  // //***変更箇所**** ここまで
  await boot();
  inputEl.focus();
}

let isComposing = false;

inputEl.addEventListener("compositionstart", () => {
  isComposing = true;
});

inputEl.addEventListener("compositionend", () => {
  isComposing = false;
});

sendBtn.addEventListener("click", send);

// 壁打ち用まとめるボタン
summarizeBtn?.addEventListener("click", async () => {
  if (mode !== "wall5") return;

  stopAnswerTimer();

  // //***変更箇所**** ここから：まとめ専用APIを使う
  addBubble("まとめる", "user");

  try {
    setBusy(true);

    const data = await apiSummarize();

    const reply = formatAiReply(
      [
        data?.summary ? `結論：\n${data.summary}` : "",
        Array.isArray(data?.keyPoints) && data.keyPoints.length
          ? `要点：\n${data.keyPoints.map(v => `・${v}`).join("\n")}`
          : "",
        data?.nextAction ? `次の一手：\n${data.nextAction}` : ""
      ]
        .filter(Boolean)
        .join("\n\n")
    );

    addBubble(reply, "ai", {
      answerLimitSeconds: null
    });

    messages.push({
      role: "user",
      content: "ここまでをまとめて"
    });

    pushAssistantMessage(reply, null);
  } catch (e) {
    addBubble("ごめんね、今はうまくまとめられなかった。もう一度だけ試してみて。", "ai");
    console.error(e);
  } finally {
    setBusy(false);
    inputEl.focus();
  }
  // //***変更箇所**** ここまで
});

// タイマー利用有無の切り替え
if (wallTimerToggle) {
  wallTimerToggle.checked = wall.timerEnabled;
}

wallTimerToggle?.addEventListener("change", () => {
  wall.timerEnabled = wallTimerToggle.checked;
  localStorage.setItem(WALL_TIMER_ENABLED_KEY, String(wall.timerEnabled));

  if (!wall.timerEnabled) {
    stopWallTimer();
    timerText.textContent = "--:--";
    progressBar.style.width = "0%";
  } else if (mode === "wall5") {
    const minutes = Math.max(1, Math.min(30, Number(wallMinutesInput?.value || 10)));
    wall.durationSeconds = minutes * 60;
    timerText.textContent = formatMMSS(wall.durationSeconds);
    progressBar.style.width = "0%";
  }

  updateWallTimerVisibility();
});

// 壁打ち時間変更
// //***変更箇所**** ここから：number入力からスライダー入力に変更
wallMinutesInput?.addEventListener("input", () => {
  const minutes = Math.max(1, Math.min(30, Number(wallMinutesInput.value) || 10));
  wallMinutesInput.value = String(minutes);
  wall.durationSeconds = minutes * 60;

  if (wallMinutesValue) {
    wallMinutesValue.textContent = `${minutes}分`;
  }

  if (!wall.isActive && mode === "wall5") {
    timerText.textContent = formatMMSS(wall.durationSeconds);
    progressBar.style.width = "0%";
  }
});
// //***変更箇所**** ここまで

// //***変更箇所**** ここから：Shift+Enterで改行、Enter単体で送信、変換中は送信しない
inputEl.addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  if (e.isComposing || isComposing || e.keyCode === 229) return;

  if (e.shiftKey) {
    return;
  }

  e.preventDefault();
  send();
});
// //***変更箇所**** ここまで

endBtn.addEventListener("click", endSession);

resetBtn.addEventListener("click", () => {
  reset();
});

closeBtn.addEventListener("click", () => {
  modal.classList.add("hidden");
  applyThemeByMode();
});

// //***変更箇所**** ここから：マイページモーダル制御
function openMyPage() {
  myPageModal?.classList.remove("hidden");

  // 「今日を閉じる」で新しく覚えた内容も出るよう、開くたびに読み直す
  if (document.getElementById("page-memory")?.classList.contains("active")) {
    factDetailsEl.open = false;
    loadMemoryPanel();
  }
  if (document.getElementById("page-settings")?.classList.contains("active")) {
    loadSettingsPanel();
  }
}

function closeMyPage() {
  myPageModal?.classList.add("hidden");
}

function switchMyPage(pageName) {
  myPageMenuItems.forEach((item) => {
    item.classList.toggle("active", item.dataset.page === pageName);
  });

  myPagePanels.forEach((panel) => {
    panel.classList.toggle("active", panel.id === `page-${pageName}`);
  });

  if (pageName === "memory") {
    factDetailsEl.open = false;
    loadMemoryPanel();
  }
  if (pageName === "settings") {
    loadSettingsPanel();
  }
}

// //***変更箇所**** ここから：設定（呼び方）
const nameSettingForm = document.getElementById("nameSettingForm");
const nameSettingInput = document.getElementById("nameSettingInput");
const settingsStatusEl = document.getElementById("settingsStatus");

const personaSettingEl = document.getElementById("personaSetting");
const toneSettingEl = document.getElementById("toneSetting");
const birthdayMonthEl = document.getElementById("birthdayMonth");
const birthdayDayEl = document.getElementById("birthdayDay");
const memorySettingEl = document.getElementById("memorySetting");
const endBtnCaptionEl = document.getElementById("endBtnCaption");

for (let i = 1; i <= 12; i++) birthdayMonthEl.add(new Option(`${i}月`, String(i).padStart(2, "0")));
for (let i = 1; i <= 31; i++) birthdayDayEl.add(new Option(`${i}日`, String(i).padStart(2, "0")));

function renderSettings() {
  nameSettingInput.value = profile?.name ?? "";
  personaSettingEl.value = persona;
  toneSettingEl.value = profile?.tone ?? "auto";
  const [month = "", day = ""] = (profile?.birthday ?? "").split("-");
  birthdayMonthEl.value = month;
  birthdayDayEl.value = day;
  memorySettingEl.checked = profile?.memory_enabled !== false;
}

function updateEndCaption() {
  endBtnCaptionEl.textContent = profile?.memory_enabled === false
    ? "会話を覚えずに、今日を終える"
    : "話した内容を覚えておいて、今日を終える";
}

// 選んだらすぐ保存する。失敗したら画面を保存済みの内容に戻す
async function saveSetting(changes, message) {
  settingsStatusEl.textContent = "保存しています…";
  try {
    const data = await apiUpdateProfile(changes);
    profile = data?.profile ?? { ...profile, ...changes };
    settingsStatusEl.textContent = message;
    return true;
  } catch (err) {
    console.error("settings save failed:", err);
    renderSettings();
    settingsStatusEl.textContent = "保存できませんでした。時間をおいて、もう一度お試しください。";
    return false;
  }
}

personaSettingEl.addEventListener("change", () => {
  setPersona(personaSettingEl.value);
  settingsStatusEl.textContent = "話し方のタイプを変えました。";
});

toneSettingEl.addEventListener("change", () => {
  saveSetting({ tone: toneSettingEl.value }, "口調を保存しました。次の返事から変わります。");
});

function saveBirthday() {
  const month = birthdayMonthEl.value;
  const day = birthdayDayEl.value;
  if (!month && !day) {
    saveSetting({ birthday: null }, "誕生日を消しました。");
    return;
  }
  if (!month || !day) {
    settingsStatusEl.textContent = "月と日の両方を選ぶと保存します。";
    return;
  }
  if (Number(day) > new Date(2024, Number(month), 0).getDate()) {
    settingsStatusEl.textContent = "その日付はないようです。もう一度選んでください。";
    return;
  }
  saveSetting({ birthday: `${month}-${day}` }, `誕生日を${Number(month)}月${Number(day)}日で保存しました。`);
}
birthdayMonthEl.addEventListener("change", saveBirthday);
birthdayDayEl.addEventListener("change", saveBirthday);

memorySettingEl.addEventListener("change", async () => {
  const enabled = memorySettingEl.checked;
  const saved = await saveSetting(
    { memory_enabled: enabled },
    enabled ? "会話を覚えるようにしました。" : "会話を覚えないようにしました。"
  );
  if (!saved) return;
  // 切り替える前に話したことは、後から自動で覚えない（オフの間に話したことも同じ）
  forgetOngoingConversations();
  updateEndCaption();
});

async function loadSettingsPanel() {
  settingsStatusEl.textContent = "読み込み中です…";
  try {
    const data = await apiGetProfile();
    profile = data?.profile ?? profile;
    renderSettings();
    settingsStatusEl.textContent = "";
  } catch (e) {
    console.error("settings load failed:", e);
    settingsStatusEl.textContent = "読み込めませんでした。時間をおいて、もう一度お試しください。";
  }
}

nameSettingForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = nameSettingInput.value.trim();
  settingsStatusEl.textContent = "保存しています…";
  try {
    const data = await apiUpdateProfile({ name: name || null });
    profile = data?.profile ?? profile;
    nameSettingInput.value = profile?.name ?? "";
    settingsStatusEl.textContent = profile?.name
      ? `保存しました。これからは「${profile.name}」と呼びます。`
      : "呼び方を空にしました。次に話すときに、もう一度聞きます。";
  } catch (err) {
    console.error("settings save failed:", err);
    settingsStatusEl.textContent = "保存できませんでした。時間をおいて、もう一度お試しください。";
  }
});
// //***変更箇所**** ここまで

// //***変更箇所**** ここから：覚えていること（記憶の確認と削除）
const memoryListEl = document.getElementById("memoryList");
const factListEl = document.getElementById("factList");
const factDetailsEl = document.getElementById("factDetails");
const memoryDeleteAllBtn = document.getElementById("memoryDeleteAllBtn");
const memoryStatusEl = document.getElementById("memoryStatus");

const MEMORY_MODE_LABELS = { wall5: "整理&GO！", free: "フリートーク" };

// //***変更箇所**** ここから：日付つきで積み重ねた記憶の一覧と、1件ずつの削除
async function apiListMemories() {
  const authHeaders = await window.getClerkAuthHeaders();
  const res = await fetch(`${API_BASE}/api/memory/entries`, {
    method: "GET",
    cache: "no-store",
    headers: { ...authHeaders }
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text);
  }

  return await res.json();
}

// query：{ id: 記憶1件のid または "all" } / { fact: あなたのこと1件のid }
async function apiDeleteMemory(query) {
  const authHeaders = await window.getClerkAuthHeaders();
  const res = await fetch(`${API_BASE}/api/memory/entries?${new URLSearchParams(query)}`, {
    method: "DELETE",
    headers: { ...authHeaders }
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(text);
  }

  return await res.json();
}

function setMemoryStatus(message) {
  memoryStatusEl.textContent = message;
}

function formatMemoryDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric" });
}

function addMemoryLine(parent, label, text) {
  if (!text) return;
  const p = document.createElement("p");
  const strong = document.createElement("strong");
  strong.textContent = `${label}：`;
  p.appendChild(strong);
  p.appendChild(document.createTextNode(text));
  parent.appendChild(p);
}

// //***変更箇所**** ここから：あなたのこと（その人について覚えていること）
function renderFactList(facts) {
  factListEl.innerHTML = "";

  if (facts.length === 0) {
    const empty = document.createElement("li");
    empty.className = "memoryEmpty";
    empty.textContent = "まだ覚えていることはありません。";
    factListEl.appendChild(empty);
    return;
  }

  for (const fact of facts) {
    const item = document.createElement("li");
    item.className = "factItem";

    const text = document.createElement("span");
    text.textContent = fact.text;
    item.appendChild(text);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn ghost memoryDeleteBtn";
    deleteBtn.textContent = "忘れてもらう";
    deleteBtn.addEventListener("click", () => deleteFact(fact));
    item.appendChild(deleteBtn);

    factListEl.appendChild(item);
  }
}

async function deleteFact(fact) {
  if (!confirm(`「${fact.text}」を消します。消した記憶は元に戻せません。よろしいですか？`)) return;

  setMemoryStatus("消しています…");
  try {
    await apiDeleteMemory({ fact: fact.id });
    await loadMemoryPanel();
    setMemoryStatus(`「${fact.text}」を忘れました。`);
  } catch (e) {
    console.error("fact delete failed:", e);
    setMemoryStatus("消せませんでした。時間をおいて、もう一度お試しください。");
  }
}
// //***変更箇所**** ここまで

function renderMemoryList(memories) {
  memoryListEl.innerHTML = "";

  if (memories.length === 0) {
    const empty = document.createElement("p");
    empty.className = "memoryEmpty";
    empty.textContent = "まだ覚えていることはありません。";
    memoryListEl.appendChild(empty);
  }

  for (const memory of memories) {
    const item = document.createElement("div");
    item.className = "memoryItem";

    const title = document.createElement("h4");
    title.textContent = MEMORY_MODE_LABELS[memory.mode] || MEMORY_MODE_LABELS.free;
    item.appendChild(title);

    const dateText = formatMemoryDate(memory.created_at);
    if (dateText) {
      const date = document.createElement("p");
      date.className = "memoryDate";
      date.textContent = `${dateText}に覚えたこと`;
      item.appendChild(date);
    }

    addMemoryLine(item, "話したこと", memory.summary);
    if (Array.isArray(memory.details) && memory.details.length) {
      addMemoryLine(item, "出てきたもの", memory.details.join("、"));
    }
    if (memory.mode === "wall5") {
      addMemoryLine(item, "次の一手", memory.next_action);
    } else {
      addMemoryLine(item, "mybo！のひとこと", memory.companion_note);
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn ghost memoryDeleteBtn";
    deleteBtn.textContent = "これを忘れてもらう";
    deleteBtn.addEventListener("click", () => deleteMemory(memory));
    item.appendChild(deleteBtn);

    memoryListEl.appendChild(item);
  }

}

async function loadMemoryPanel() {
  setMemoryStatus("読み込み中です…");
  memoryListEl.innerHTML = "";
  factListEl.innerHTML = "";
  memoryDeleteAllBtn.classList.add("hidden");

  try {
    const data = await apiListMemories();
    const memories = Array.isArray(data?.memories) ? data.memories : [];
    const facts = Array.isArray(data?.facts) ? data.facts : [];
    renderFactList(facts);
    renderMemoryList(memories);
    memoryDeleteAllBtn.classList.toggle("hidden", memories.length + facts.length < 2);
    setMemoryStatus(
      profile?.memory_enabled === false
        ? "今は「会話を覚える」がオフなので、ここにあることは会話に使っていません。"
        : ""
    );
  } catch (e) {
    console.error("memory panel load failed:", e);
    setMemoryStatus("読み込めませんでした。時間をおいて、もう一度お試しください。");
  }
}

// memory：記憶1件、または "all"
async function deleteMemory(memory) {
  const isAll = memory === "all";
  const label = isAll ? "すべての記憶（あなたのことも含む）" : "この記憶";
  const keepNote = isAll ? "呼び方は「設定」に残ります。" : "";
  if (!confirm(`${label}を消します。${keepNote}消した記憶は元に戻せません。よろしいですか？`)) return;

  setMemoryStatus("消しています…");
  try {
    await apiDeleteMemory({ id: isAll ? "all" : memory.id });
    // 冒頭のあいさつに使っている記憶を消したら、この後も使わないようにする
    if (isAll || memory.id === latestMemory?.id) {
      latestMemory = null;
    }
    // すべて消したときは、今話している内容も後から自動で覚えないようにする
    if (isAll) forgetOngoingConversations();
    await loadMemoryPanel();
    setMemoryStatus(`${label}を忘れました。`);
  } catch (e) {
    console.error("memory delete failed:", e);
    setMemoryStatus("消せませんでした。時間をおいて、もう一度お試しください。");
  }
}

memoryDeleteAllBtn?.addEventListener("click", () => deleteMemory("all"));
// //***変更箇所**** ここまで

aboutBtn?.addEventListener("click", () => {
  openMyPage();
  switchMyPage("about");
});

myPageBtn?.addEventListener("click", openMyPage);
myPageCloseBtn?.addEventListener("click", closeMyPage);

myPageModal?.addEventListener("click", (e) => {
  if (e.target === myPageModal) {
    closeMyPage();
  }
});

myPageMenuItems.forEach((item) => {
  item.addEventListener("click", () => {
    switchMyPage(item.dataset.page);
  });
});
// //***変更箇所**** ここまで

// //***変更箇所**** ここから：話し方タイプ（ペルソナ）選択（ヘッダーのmybo！アイコン→プルダウン）
const PERSONA_META = {
  gentle: { icon: "🌙", name: "じっくり寄り添うタイプ" },
  casual: { icon: "☀️", name: "気さくで前向きなタイプ" },
  forward: { icon: "🧭", name: "一緒に前へ進むタイプ" }
};

function renderPersonaSelection() {
  personaOptions.forEach((option) => {
    option.classList.toggle("active", option.dataset.persona === persona);
  });

  const meta = PERSONA_META[persona] || PERSONA_META.casual;
  if (personaPickerIcon) personaPickerIcon.textContent = meta.icon;
  if (personaPickerName) personaPickerName.textContent = meta.name;
}

// 選んだタイプはサーバーにも保存し、別の端末でも同じ話し方にする
let personaSynced = false;

function applyPersona(next) {
  persona = next;
  localStorage.setItem(PERSONA_KEY, persona);
  renderPersonaSelection();
}

function setPersona(next) {
  personaSynced = true;
  applyPersona(next);
  if (profile) profile.persona = next;
  apiUpdateProfile({ persona: next }).catch((e) => console.error("persona save failed:", e));
}

// ページを開いて最初に設定を読んだときだけ、サーバーの選択に合わせる
function syncPersonaWithProfile() {
  if (personaSynced) return;
  personaSynced = true;
  if (PERSONA_META[profile?.persona]) {
    applyPersona(profile.persona);
  } else if (PERSONA_META[localStorage.getItem(PERSONA_KEY)]) {
    // これまで端末だけに保存していた選択を、サーバーへ移す
    setPersona(localStorage.getItem(PERSONA_KEY));
  }
}

function openPersonaDropdown() {
  personaDropdown?.classList.remove("hidden");
  personaPickerBtn?.setAttribute("aria-expanded", "true");
}

function closePersonaDropdown() {
  personaDropdown?.classList.add("hidden");
  personaPickerBtn?.setAttribute("aria-expanded", "false");
}

personaPickerBtn?.addEventListener("click", () => {
  const isOpen = !personaDropdown?.classList.contains("hidden");
  if (isOpen) closePersonaDropdown();
  else openPersonaDropdown();
});

personaOptions.forEach((option) => {
  option.addEventListener("click", () => {
    setPersona(option.dataset.persona);
    closePersonaDropdown();
  });
});

document.addEventListener("click", (e) => {
  if (!personaPickerBox?.contains(e.target)) closePersonaDropdown();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closePersonaDropdown();
});

renderPersonaSelection();
// //***変更箇所**** ここまで

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeMyPage();
  }
});
// //***変更箇所**** ここまで

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeMyPage();
  }
});
// //***変更箇所**** ここまで

// //***変更箇所**** ここから：お問い合わせ送信処理
async function apiContact(payload) {
  const endpoint = `${API_BASE}/api/contact`;

  console.log("contact endpoint:", endpoint);

  let res;

  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch (networkError) {
    console.error("contact network error:", networkError);
    throw new Error(
      "サーバーに接続できませんでした。通信状態を確認してください。"
    );
  }

  const responseText = await res.text();
  let data = {};

  if (responseText) {
    try {
      data = JSON.parse(responseText);
    } catch (parseError) {
      console.error("contact response parse failed:", responseText);
      throw new Error(
        `サーバーから正しくない応答が返されました。（HTTP ${res.status}）`
      );
    }
  }

  if (!res.ok) {
    console.error("apiContact failed:", res.status, data);

    throw new Error(
      data?.error ||
      `お問い合わせの送信に失敗しました。（HTTP ${res.status}）`
    );
  }

  return data;
}

function setContactBusy(isBusy) {
  if (contactSubmitBtn) {
    contactSubmitBtn.disabled = isBusy;
    contactSubmitBtn.textContent = isBusy ? "送信中…" : "送信する";
  }

  if (contactType) contactType.disabled = isBusy;
  if (contactEmail) contactEmail.disabled = isBusy;
  if (contactMessage) contactMessage.disabled = isBusy;
}

function setContactStatus(message, status = "") {
  if (!contactStatus) {
    console.error("contactStatusが見つかりません:", message);
    return;
  }

  contactStatus.textContent = message;
  contactStatus.classList.remove("success", "error", "sending", "flash");

  if (status) {
    contactStatus.classList.add(status);
  } else if (message) {
    contactStatus.classList.add("sending");
  }

  if (message) {
    contactStatus.scrollIntoView({ behavior: "smooth", block: "nearest" });

    // //***変更箇所**** ここから：メッセージが見落とされないようフラッシュ表示
    void contactStatus.offsetWidth; // アニメーション再トリガー用
    contactStatus.classList.add("flash");
    // //***変更箇所**** ここまで
  }
}

async function submitContactForm(e) {
  e.preventDefault();

  console.log("contact submit started");

  const type = contactType?.value?.trim() || "";
  const email = contactEmail?.value?.trim() || "";
  const message = contactMessage?.value?.trim() || "";

  if (!type) {
    setContactStatus(
      "お問い合わせ種別を選択してください。",
      "error"
    );
    contactType?.focus();
    return;
  }

  if (!message || message.length < 5) {
    setContactStatus(
      "お問い合わせ内容を5文字以上で入力してください。",
      "error"
    );
    contactMessage?.focus();
    return;
  }

  if (message.length > 3000) {
    setContactStatus(
      "お問い合わせ内容は3000文字以内で入力してください。",
      "error"
    );
    contactMessage?.focus();
    return;
  }

  try {
    setContactBusy(true);
    setContactStatus("送信しています…");

    const result = await apiContact({
      type,
      email,
      message,
      mode,
      userAgent: navigator.userAgent
    });

    console.log("contact send success:", result);

    setContactStatus(
      "送信しました。お問い合わせありがとうございます。",
      "success"
    );

    if (contactType) contactType.value = "";
    if (contactEmail) contactEmail.value = "";
    if (contactMessage) contactMessage.value = "";
  } catch (error) {
    console.error("contact submit failed:", error);

    setContactStatus(
      error?.message ||
      "送信に失敗しました。時間をおいてもう一度お試しください。",
      "error"
    );
  } finally {
    setContactBusy(false);
  }
}

function initializeContactForm() {
  if (!contactForm) {
    console.error(
      "contactFormが見つかりません。index.htmlのidを確認してください。"
    );
    return;
  }

  contactForm.addEventListener("submit", submitContactForm);

  console.log("contact form initialized");
}

initializeContactForm();
// //***変更箇所**** ここまで

modeWallBtn?.addEventListener("click", () => {
  switchMode("wall5");
});

modeFreeBtn?.addEventListener("click", () => {
  switchMode("free");
});

setMode("free");