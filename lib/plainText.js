// 画面はMarkdownを表示できないので、AIが指示に反して使ったときに普通の文字へ直す
export function toPlainText(text) {
  if (typeof text !== "string") return text;
  return text
    .replace(/^[ \t]*[-*•][ \t]+/gm, "・")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1");
}
