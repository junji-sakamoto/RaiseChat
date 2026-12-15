import { useInfiniteQuery } from "@tanstack/react-query";
import { messagesQuery } from "../api/messages";
import { useMarkRead } from "../channels/use-mark-read";
import { MessageList } from "./MessageList";

/** 中央の会話と入力欄 */
export function Conversation({
  workspaceId,
  channelId,
  canSend,
  onOpenThread,
  focusId,
}: {
  workspaceId: string;
  channelId: string;
  /** DMの相手がキックされると false。過去の会話だけを読める */
  canSend: boolean;
  onOpenThread: (messageId: string) => void;
  /** 検索結果から移動してきたメッセージ */
  focusId?: string;
}) {
  const query = useInfiniteQuery(messagesQuery(workspaceId, channelId));
  useMarkRead(workspaceId, channelId, query.data?.pages[0].messages[0]?.id);
  return (
    <MessageList
      workspaceId={workspaceId}
      channelId={channelId}
      query={query}
      label="メッセージ"
      empty={
        <p className="m-auto p-6 text-center text-slate-600">
          まだメッセージがありません。最初のメッセージを送ってみましょう。
        </p>
      }
      formLabel="メッセージを入力"
      submitLabel="送信"
      canSend={canSend}
      onOpenThread={onOpenThread}
      focusId={focusId}
    />
  );
}
