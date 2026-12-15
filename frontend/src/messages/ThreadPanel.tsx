import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { channelMembersQuery } from "../api/channels";
import { applyMessage, threadQuery } from "../api/messages";
import { useMarkRead } from "../channels/use-mark-read";
import { MessageItem } from "./MessageItem";
import { MessageList } from "./MessageList";

/** 右側のスレッド。元のメッセージ、返信、入力欄を表示する(要件 M-4) */
export function ThreadPanel({
  workspaceId,
  channelId,
  parentId,
  canSend,
  onClose,
  focusId,
}: {
  workspaceId: string;
  channelId: string;
  parentId: string;
  canSend: boolean;
  onClose: () => void;
  /** 検索結果から移動してきた返信 */
  focusId?: string;
}) {
  const queryClient = useQueryClient();
  const query = useInfiniteQuery(threadQuery(workspaceId, parentId));
  const { data: members } = useQuery(
    channelMembersQuery(workspaceId, channelId),
  );
  useMarkRead(
    workspaceId,
    channelId,
    query.data?.pages[0].messages[0]?.id,
    parentId,
  );
  const parent = query.data?.pages[0].parent;
  const header = parent && (
    <ul aria-label="元のメッセージ" className="mb-2 border-b border-slate-200 pb-2">
      <MessageItem
        message={parent}
        members={members}
        onChange={(message) =>
          applyMessage(queryClient, workspaceId, message, false)
        }
      />
    </ul>
  );

  return (
    <aside
      aria-label="スレッド"
      // スマホの幅では、会話の上に画面いっぱいに重ねる
      className="fixed inset-0 z-20 flex flex-col bg-white md:static md:z-auto md:w-96 md:shrink-0 md:border-l md:border-slate-200"
    >
      <div className="flex items-center min-h-14 justify-between border-b border-slate-200 px-4 py-2">
        <h2 className="font-bold">スレッド</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="スレッドを閉じる"
          title="スレッドを閉じて、会話だけの表示に戻します"
          className="rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"
        >
          閉じる
        </button>
      </div>
      <MessageList
        workspaceId={workspaceId}
        channelId={channelId}
        parentId={parentId}
        query={query}
        label="返信"
        header={header}
        empty={
          <div className="mb-auto py-2">
            {header}
            <p className="p-4 text-center text-sm text-slate-600">
              まだ返信はありません。
            </p>
          </div>
        }
        formLabel="返信を入力"
        submitLabel="返信する"
        canSend={canSend}
        focusId={focusId}
      />
    </aside>
  );
}
