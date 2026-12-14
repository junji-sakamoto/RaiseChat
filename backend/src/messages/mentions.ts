// 書き方のルールは frontend/src/messages/mentions.ts にもある。変えたら両方を直す

/** @ユーザーID。前後に半角の英数字が続くもの(メールアドレスなど)は除く */
const MENTION = /(?<![A-Za-z0-9_@])@([a-z0-9_]{3,20})(?![A-Za-z0-9_@])/g;

/** メンションとして扱わない部分。前後の文字がつながらないよう、空白に置き換えて使う */
const IGNORED = [
  // ``` や ~~~ で囲んだコード。閉じていなければ最後まで
  /^ {0,3}(`{3,}(?=[^`\n]*$)|~{3,})[\s\S]*?(?:^ {0,3}\1|$(?![\s\S]))/gm,
  // ` で囲んだコード
  /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g,
  // URL。https://example.com/@name のように、@ を含むものがある
  /https?:\/\/[\x21-\x7e]+/g,
];

/** 本文に書かれた、メンションの相手のユーザーID(要件 M-8)。実在するかは確かめない */
export function mentionedLoginIds(body: string): string[] {
  const text = IGNORED.reduce((rest, part) => rest.replace(part, " "), body);
  return [...new Set([...text.matchAll(MENTION)].map(([, loginId]) => loginId))];
}
