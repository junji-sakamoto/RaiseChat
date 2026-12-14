import { memo, useMemo } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import type { Message } from "../api/types";
import { useUser } from "../auth/auth-context";
import { remarkMentions } from "./mentions";

type Plugins = NonNullable<Parameters<typeof Markdown>[0]["remarkPlugins"]>;

const plugins: Plugins = [
  // 「10~12時、13~15時」のような波線1つを、打ち消し線にしない
  [remarkGfm, { singleTilde: false }],
  // 1つの改行も、そのまま改行として見せる
  remarkBreaks,
];

const ExternalLink: Components["a"] = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

const Heading: Components["h1"] = ({ children }) => (
  <p>
    <strong>{children}</strong>
  </p>
);

const components: Components = {
  a: ExternalLink,
  // 外部の画像は自動で読み込まず、リンクにする。読んだことを画像の置き場所に知られないため
  img: ({ src, alt }) => (
    <ExternalLink href={typeof src === "string" ? src : undefined}>
      {alt || src}
    </ExternalLink>
  ),
  // 投稿の見出しが、画面の見出しに混ざらないよう、太字にする
  h1: Heading,
  h2: Heading,
  h3: Heading,
  h4: Heading,
  h5: Heading,
  h6: Heading,
  // 横に長い表は、その中だけで横に動かす
  table: ({ children }) => (
    <div className="overflow-x-auto">
      <table>{children}</table>
    </div>
  ),
};

/**
 * 本文をMarkdownとして表示し、メンションを相手の表示名で見せる(要件 M-5、M-8)。
 * react-markdownは、HTMLタグを文字として扱い、javascript: などの危険なリンクを無効にする。
 */
export const MessageBody = memo(function MessageBody({
  body,
  mentions,
}: {
  body: string;
  mentions: Message["mentions"];
}) {
  const { id: myId } = useUser();
  const remarkPlugins = useMemo<Plugins>(
    () => [...plugins, [remarkMentions, { mentions, myId }]],
    [mentions, myId],
  );
  return (
    <div className="message-body">
      <Markdown remarkPlugins={remarkPlugins} components={components}>
        {body}
      </Markdown>
    </div>
  );
});
