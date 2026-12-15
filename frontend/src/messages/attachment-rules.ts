// backend/src/attachments/file-type.ts にも同じ上限がある。変えたら両方を直す。
// ここでは間違いを早く知らせるだけ。本当の判定は、サーバーが中身を見て行う

const MB = 1024 * 1024;

/** 添付できる種類と、種類ごとの上限(要件 M-6) */
const FILE_LIMITS: Record<string, number> = {
  "image/jpeg": 10 * MB,
  "image/png": 10 * MB,
  "image/gif": 10 * MB,
  "image/webp": 10 * MB,
  "video/mp4": 25 * MB,
  "video/webm": 25 * MB,
};

/** 1つのメッセージに付けられる数 */
export const MAX_ATTACHMENTS = 5;

/** ファイルを選ぶ画面で、対象の種類だけを表示する */
export const ACCEPT = Object.keys(FILE_LIMITS).join(",");

/** 添付のボタンにマウスを重ねると出る説明 */
export const ATTACHMENT_TITLE = `画像(${FILE_LIMITS["image/jpeg"] / MB}MBまで)や動画(${FILE_LIMITS["video/mp4"] / MB}MBまで)を添付します。1回に${MAX_ATTACHMENTS}つまで`;

/** 選んだファイルの問題。なければ undefined */
export function fileProblem(file: File): string | undefined {
  const limit = FILE_LIMITS[file.type];
  if (limit === undefined) {
    return "画像(JPEG、PNG、GIF、WebP)か動画(MP4、WebM)を選んでください";
  }
  if (file.size > limit) {
    const kind = file.type.startsWith("image/") ? "画像" : "動画";
    return `${kind}は${limit / MB}MBまでです`;
  }
  return undefined;
}
