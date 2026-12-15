import { useState } from "react";
import { errorMessage } from "../api/client";
import { messagesApi } from "../api/messages";
import type { Attachment } from "../api/types";
import { fileProblem, MAX_ATTACHMENTS } from "./attachment-rules";

/** 入力欄に並べるファイル。アップロードが終わると attachment が入る */
export type PendingFile = {
  /** 画面の中だけで使う番号 */
  key: number;
  name: string;
  attachment?: Attachment;
  error?: string;
};

let nextKey = 0;

/**
 * 送信前の添付。選んだらすぐにアップロードし、送信のときはIDだけを渡す。
 * 外したものや、送らずに閉じたものは、サーバーが後で消す
 */
export function useAttachments(channelId: string) {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notice, setNotice] = useState<string>();

  const update = (key: number, values: Partial<PendingFile>) =>
    setFiles((current) =>
      current.map((file) => (file.key === key ? { ...file, ...values } : file)),
    );

  function add(selected: File[]) {
    const room = MAX_ATTACHMENTS - files.length;
    setNotice(
      selected.length > room
        ? `添付は${MAX_ATTACHMENTS}件までです`
        : undefined,
    );
    const added = selected.slice(0, Math.max(room, 0)).map((file) => {
      const pending: PendingFile = {
        key: nextKey++,
        name: file.name,
        error: fileProblem(file),
      };
      if (!pending.error) {
        messagesApi
          .upload(channelId, file)
          .then((attachment) => update(pending.key, { attachment }))
          .catch((error: unknown) =>
            update(pending.key, { error: errorMessage(error) }),
          );
      }
      return pending;
    });
    setFiles((current) => [...current, ...added]);
  }

  function remove(key: number) {
    setFiles((current) => current.filter((file) => file.key !== key));
    setNotice(undefined);
  }

  function clear() {
    setFiles([]);
    setNotice(undefined);
  }

  return {
    files,
    notice,
    add,
    remove,
    clear,
    /** アップロード中のものがある */
    uploading: files.some(({ attachment, error }) => !attachment && !error),
    /** 失敗したものがある。外すまで送れない */
    failed: files.some(({ error }) => error),
    ids: files.flatMap(({ attachment }) => (attachment ? [attachment.id] : [])),
  };
}
