import { attachmentUrl } from "../api/messages";
import type { Attachment } from "../api/types";

/**
 * メッセージの添付。画像は押すと別のタブで原寸を開き、動画はその場で再生する。
 * 読み込みで会話の位置がずれないよう、高さを決めておく
 */
export function Attachments({ attachments }: { attachments: Attachment[] }) {
  if (attachments.length === 0) return null;
  return (
    <ul aria-label="添付ファイル" className="mt-1 flex flex-wrap gap-2">
      {attachments.map(({ id, fileName, mimeType }) => {
        const url = attachmentUrl(id);
        return (
          <li key={id}>
            {mimeType.startsWith("image/") ? (
              <a href={url} target="_blank" rel="noreferrer">
                <img
                  src={url}
                  alt={fileName}
                  loading="lazy"
                  className="h-48 w-auto max-w-full rounded border border-slate-200 bg-slate-100 object-contain"
                />
              </a>
            ) : (
              // 利用者が送った動画には字幕のファイルがないため、字幕の指定は付けられない
              // oxlint-disable-next-line jsx-a11y/media-has-caption
              <video
                src={url}
                controls
                preload="metadata"
                aria-label={fileName}
                className="h-60 w-auto max-w-full rounded bg-black"
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
