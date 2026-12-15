import { memo, useState } from "react";
import { messagesApi } from "../api/messages";
import type { ChannelMember, Message } from "../api/types";
import { useUser } from "../auth/auth-context";
import { Avatar, StatusEmoji } from "../components/Avatar";
import { Modal } from "../components/Modal";
import { useAction } from "../forms/use-action";
import { Attachments } from "./Attachments";
import { MessageBody } from "./MessageBody";
import { MessageForm } from "./MessageForm";
import { ReactionModal } from "./ReactionModal";
import { Reactions } from "./Reactions";

const time = new Intl.DateTimeFormat("ja-JP", {
  hour: "2-digit",
  minute: "2-digit",
});

const dateTime = new Intl.DateTimeFormat("ja-JP", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** メッセージ1件。会話とスレッドで共通。編集と削除は、自分のものにだけ表示する(権限はサーバーでも確認する) */
export const MessageItem = memo(function MessageItem({
  message,
  members,
  onChange,
  onOpenThread,
  highlighted = false,
}: {
  message: Message;
  /** メンションの候補にする、チャンネルの参加者 */
  members: ChannelMember[] | undefined;
  /** 編集、削除、リアクションの結果を、会話に反映する */
  onChange: (message: Message) => void;
  /** 渡すと、返信のボタンと件数を表示する */
  onOpenThread?: (messageId: string) => void;
  /** 検索結果から移動してきたメッセージ。色を付けて目立たせる */
  highlighted?: boolean;
}) {
  const { author, body, createdAt, editedAt, isDeleted, replyCount } = message;
  const isMine = author.id === useUser().id;
  const [mode, setMode] = useState<"edit" | "delete" | "react">();
  const close = () => setMode(undefined);
  const button =
    "rounded border border-slate-300 bg-white px-2 py-0.5 text-sm hover:bg-slate-100";

  return (
    <li
      data-message-id={message.id}
      aria-current={highlighted ? "true" : undefined}
      className={`group relative flex gap-3 px-4 py-2 pointer-coarse:flex-wrap pointer-coarse:gap-y-1 ${highlighted ? "bg-amber-100" : "hover:bg-slate-50"}`}
    >
      <Avatar user={author} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="min-w-0 font-bold break-words">
            {author.displayName}
          </span>
          <StatusEmoji user={author} />
          <time
            dateTime={createdAt}
            title={`${dateTime.format(new Date(createdAt))} に送信`}
            className="text-xs text-slate-500"
          >
            {time.format(new Date(createdAt))}
          </time>
          {editedAt && !isDeleted && (
            <span
              title={`${dateTime.format(new Date(editedAt))} に編集`}
              className="text-xs text-slate-500"
            >
              (編集済み)
            </span>
          )}
        </p>
        {isDeleted ? (
          <p className="text-slate-500 italic">
            このメッセージは削除されました
          </p>
        ) : mode === "edit" ? (
          <MessageForm
            label="メッセージを編集"
            submitLabel="保存"
            initialBody={body}
            members={members}
            onCancel={close}
            onSubmit={async (next) => {
              if (next !== body) {
                onChange(await messagesApi.update(message.id, next));
              }
              close();
            }}
          />
        ) : (
          // 添付だけのメッセージでは、本文は空
          body !== "" && <MessageBody body={body} mentions={message.mentions} />
        )}
        {!isDeleted && <Attachments attachments={message.attachments} />}
        {!isDeleted && <Reactions message={message} onChange={onChange} />}
        {/* 元のメッセージが削除されても、返信は読める */}
        {onOpenThread && replyCount > 0 && (
          <button
            type="button"
            onClick={() => onOpenThread(message.id)}
            title="スレッドを開いて、返信を読みます"
            className="mt-1 rounded px-1 text-sm text-blue-700 hover:underline"
          >
            <span aria-hidden="true">💬 </span>
            {replyCount}件の返信
          </button>
        )}
      </div>
      {!isDeleted && mode !== "edit" && (
        // マウスを重ねられない端末(スマホなど)では、名前に重ならないよう本文の下にいつも表示する
        <div className="absolute top-1 right-4 flex gap-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:static pointer-coarse:basis-full pointer-coarse:flex-wrap pointer-coarse:pl-12 pointer-coarse:opacity-100">
          <button
            type="button"
            onClick={() => setMode("react")}
            title="絵文字を選んで、このメッセージに反応します"
            className={button}
          >
            リアクション
          </button>
          {onOpenThread && (
            <button
              type="button"
              onClick={() => onOpenThread(message.id)}
              title="スレッドを開いて、このメッセージに返信します"
              className={button}
            >
              返信
            </button>
          )}
          {isMine && (
            <>
              <button
                type="button"
                onClick={() => setMode("edit")}
                title="自分のメッセージを書き直します"
                className={button}
              >
                編集
              </button>
              <button
                type="button"
                onClick={() => setMode("delete")}
                title="自分のメッセージを削除します。確認画面が出ます"
                className={`${button} text-red-700`}
              >
                削除
              </button>
            </>
          )}
        </div>
      )}
      {mode === "react" && !isDeleted && (
        <ReactionModal
          messageId={message.id}
          onChange={onChange}
          onClose={close}
        />
      )}
      {mode === "delete" && !isDeleted && (
        <DeleteMessageModal
          message={message}
          onChange={onChange}
          onClose={close}
        />
      )}
    </li>
  );
});

function DeleteMessageModal({
  message,
  onChange,
  onClose,
}: {
  message: Message;
  onChange: (message: Message) => void;
  onClose: () => void;
}) {
  const { pending, error, run } = useAction(async () => {
    onChange(await messagesApi.delete(message.id));
  });
  return (
    <Modal title="メッセージを削除" onClose={onClose}>
      <p>このメッセージを削除します。元に戻せません。</p>
      <div className="mt-3 max-h-40 overflow-y-auto rounded border border-slate-200 p-3">
        <MessageBody body={message.body} mentions={message.mentions} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="mt-4 rounded bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-60"
      >
        削除する
      </button>
    </Modal>
  );
}
