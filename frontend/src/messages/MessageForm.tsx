import {
  type KeyboardEvent,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { ChannelMember } from "../api/types";
import { useUser } from "../auth/auth-context";
import { useAction } from "../forms/use-action";
import { MentionList } from "./MentionList";
import { mentionCandidates, optionId, typingMention } from "./mentions";
import { messageBodySchema, messageTextSchema } from "./message-schema";
import { ACCEPT, ATTACHMENT_TITLE } from "./attachment-rules";
import { useAttachments } from "./use-attachments";

/**
 * 本文の入力欄。新しい投稿と編集で共通。Enterで送り、Shift + Enterで改行する。
 * 失敗したら入力を残し、ボタンを「再送」にする。@ を入力すると、参加者の候補を出す。
 * channelId を渡すと、画像や動画を添付できる(新しい投稿だけ)。
 */
export function MessageForm({
  label,
  submitLabel,
  initialBody = "",
  members = [],
  channelId,
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  initialBody?: string;
  /** メンションの候補にする、チャンネルの参加者 */
  members?: ChannelMember[];
  /** 添付をアップロードするチャンネル。渡さなければ添付できない */
  channelId?: string;
  /** attachmentIds は、アップロードが終わった添付 */
  onSubmit: (body: string, attachmentIds: string[]) => Promise<void>;
  /** 渡すと、Escキーと「キャンセル」で取り消せる */
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initialBody);
  const [invalid, setInvalid] = useState<string>();
  const attachments = useAttachments(channelId ?? "");
  const { pending, error, run } = useAction(async () => {
    await onSubmit(body, attachments.ids);
    setBody("");
    attachments.clear();
  });
  const input = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  const listId = useId();
  const user = useUser();
  /** 入力した直後のカーソルの位置。空の間は候補を出さない */
  const [caret, setCaret] = useState<number>();
  const [activeIndex, setActiveIndex] = useState(0);
  const typing = caret === undefined ? undefined : typingMention(body, caret);
  const candidates = typing
    ? mentionCandidates(members, typing.query, user.id)
    : [];
  // 参加者が減ると、選んでいた位置に誰もいないことがある
  const active = candidates[Math.min(activeIndex, candidates.length - 1)];
  const editing = onCancel !== undefined;
  const hasFiles = attachments.ids.length > 0;
  // 添付があれば、本文は空でも送れる
  const blank = body.trim() === "" && !hasFiles;
  const waiting = attachments.uploading || attachments.failed;
  const problem = invalid ?? error ?? attachments.notice;

  // 編集を始めたら、すぐに続きを書けるようにする
  useEffect(() => {
    if (!editing || !input.current) return;
    input.current.focus();
    input.current.setSelectionRange(-1, -1);
  }, [editing]);

  function submit(event?: SubmitEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (pending || blank || waiting) return;
    const schema = hasFiles ? messageTextSchema : messageBodySchema;
    const result = schema.safeParse(body);
    setInvalid(result.error?.issues[0].message);
    if (result.success) void run();
  }

  /** 書きかけの @ を、選んだ人のIDに置き換える */
  function choose(member: ChannelMember) {
    if (!typing || caret === undefined || pending) return;
    const before = `${body.slice(0, typing.start)}@${member.loginId} `;
    flushSync(() => {
      setBody(before + body.slice(caret));
      setCaret(undefined);
    });
    input.current?.setSelectionRange(before.length, before.length);
  }

  /** 候補を出している間のキー操作。使ったら true */
  function handleCandidateKey(key: string): boolean {
    const move = (step: number) =>
      setActiveIndex(
        (candidates.indexOf(active) + step + candidates.length) %
          candidates.length,
      );
    if (key === "ArrowDown") move(1);
    else if (key === "ArrowUp") move(-1);
    else if (key === "Enter" || key === "Tab") choose(active);
    else if (key === "Escape") setCaret(undefined);
    else return false;
    return true;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 日本語の変換を確定するEnterや、取り消すEscには反応しない
    if (event.nativeEvent.isComposing) return;
    if (active && !event.shiftKey && handleCandidateKey(event.key)) {
      event.preventDefault();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape" && onCancel) {
      onCancel();
    }
  }

  return (
    <form onSubmit={submit}>
      {active && (
        <MentionList
          id={listId}
          candidates={candidates}
          activeId={active.id}
          onChoose={choose}
        />
      )}
      {attachments.files.length > 0 && (
        <ul aria-label="添付するファイル" className="mb-2 flex flex-wrap gap-2">
          {attachments.files.map(({ key, name, attachment, error: failure }) => (
            <li
              key={key}
              className={`flex max-w-full items-center gap-2 rounded border px-2 py-1 text-sm ${failure ? "border-red-600 text-red-700" : "border-slate-300"}`}
            >
              <span className="truncate">{name}</span>
              <span className="shrink-0 text-xs">
                {failure ?? (attachment ? "" : "アップロード中…")}
              </span>
              <button
                type="button"
                onClick={() => attachments.remove(key)}
                disabled={pending}
                aria-label={`${name} を外す`}
                title="送る前に、この添付を外します"
                className="shrink-0 rounded px-1 hover:bg-slate-200"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        {channelId && (
          // 見た目はボタンだが、押すとファイルを選ぶ画面が開く
          <label
            title={ATTACHMENT_TITLE}
            className="shrink-0 cursor-pointer rounded border border-slate-300 bg-white px-3 py-2 hover:bg-slate-100 has-focus-visible:outline-2 has-disabled:cursor-not-allowed has-disabled:opacity-60">
            添付
            <input
              type="file"
              multiple
              accept={ACCEPT}
              disabled={pending}
              onChange={(event) => {
                attachments.add([...(event.target.files ?? [])]);
                // 同じファイルをもう一度選べるようにする
                event.target.value = "";
              }}
              className="sr-only"
            />
          </label>
        )}
        <textarea
          ref={input}
          rows={1}
          value={body}
          // 送信中も文字の位置を保つため、disabledにはしない
          readOnly={pending}
          onChange={(event) => {
            setBody(event.target.value);
            setCaret(event.target.selectionStart);
            setActiveIndex(0);
          }}
          // 入力せずにカーソルを動かしたときや、ほかの場所へ移ったときは、候補を閉じる
          onSelect={({ currentTarget: { selectionStart, selectionEnd } }) =>
            setCaret((current) =>
              selectionStart === current && selectionEnd === current
                ? current
                : undefined,
            )
          }
          onBlur={() => setCaret(undefined)}
          onKeyDown={handleKeyDown}
          aria-label={label}
          placeholder={label}
          aria-autocomplete="list"
          aria-controls={active ? listId : undefined}
          aria-activedescendant={active && optionId(listId, active.id)}
          aria-invalid={Boolean(problem)}
          aria-describedby={problem ? errorId : undefined}
          className="field-sizing-content max-h-60 min-w-0 flex-1 resize-none rounded border border-slate-300 px-3 py-2 aria-invalid:border-red-600"
        />
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="shrink-0 rounded border border-slate-300 bg-white px-4 py-2 hover:bg-slate-100"
          >
            キャンセル
          </button>
        )}
        <button
          type="submit"
          disabled={pending || blank || waiting}
          title="Enterキーでも送れます。改行は Shift + Enter"
          className="shrink-0 rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {error ? "再送" : submitLabel}
        </button>
      </div>
      {problem && (
        <p id={errorId} role="alert" className="mt-1 text-sm text-red-700">
          {problem}
        </p>
      )}
    </form>
  );
}
