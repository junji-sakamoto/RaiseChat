import type { ChannelMember, Message } from "../api/types";

// 書き方のルールは backend/src/messages/mentions.ts にもある。変えたら両方を直す
const MENTION = /(?<![A-Za-z0-9_@])@([a-z0-9_]{3,20})(?![A-Za-z0-9_@])/g;

/** カーソルの直前で書きかけの @。日本語の表示名でも探せるよう、空白以外を受け付ける */
const TYPING = /(?<![A-Za-z0-9_@])@([^\s@]{0,30})$/;

const MAX_CANDIDATES = 8;

/** 書きかけのメンションの、@ の位置と、その後の文字。書きかけでなければ空 */
export function typingMention(
  body: string,
  caret: number,
): { start: number; query: string } | undefined {
  const match = TYPING.exec(body.slice(0, caret));
  return match ? { start: match.index, query: match[1] } : undefined;
}

/** ユーザーIDの先頭か、表示名の一部が合う人。自分は除く */
export function mentionCandidates(
  members: ChannelMember[],
  query: string,
  myId: string,
): ChannelMember[] {
  const text = query.toLowerCase();
  return members
    .filter(
      ({ id, loginId, displayName }) =>
        id !== myId &&
        (loginId.startsWith(text) || displayName.toLowerCase().includes(text)),
    )
    .slice(0, MAX_CANDIDATES);
}

/** 候補1件のid属性。選ばれている候補を、入力欄から指すのに使う */
export const optionId = (listId: string, memberId: string) =>
  `${listId}-${memberId}`;

/** Markdownを読み取った結果の木。使う項目だけを書く */
type Node = {
  type: string;
  value?: string;
  children?: Node[];
  data?: { hName: string; hProperties: Record<string, unknown> };
};

/**
 * 本文の @ユーザーID を、表示名に置き換える(react-markdownに渡すプラグイン)。
 * サーバーが宛先として保存したものだけを変える。コードは文字の部品ではないため、対象にならない。
 */
export function remarkMentions({
  mentions,
  myId,
}: {
  mentions: Message["mentions"];
  myId: string;
}) {
  const people = new Map(mentions.map((person) => [person.loginId, person]));

  function split(text: string): Node[] {
    const nodes: Node[] = [];
    let end = 0;
    for (const match of text.matchAll(MENTION)) {
      const person = people.get(match[1]);
      if (!person) continue;
      nodes.push({ type: "text", value: text.slice(end, match.index) });
      nodes.push({
        type: "mention",
        data: {
          hName: "span",
          hProperties: {
            className: person.id === myId ? "mention mention-me" : "mention",
            title: match[0],
          },
        },
        children: [{ type: "text", value: `@${person.displayName}` }],
      });
      end = match.index + match[0].length;
    }
    nodes.push({ type: "text", value: text.slice(end) });
    return nodes;
  }

  function visit(node: Node): void {
    node.children = node.children?.flatMap((child) => {
      if (child.type === "text") return split(child.value ?? "");
      // リンクの文字は、行き先を見誤らないよう、書かれたまま見せる
      if (child.type !== "link") visit(child);
      return [child];
    });
  }
  return visit;
}
