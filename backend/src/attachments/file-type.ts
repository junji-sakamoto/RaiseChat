// frontend/src/messages/attachment-rules.ts にも同じ上限がある。変えたら両方を直す

const MB = 1024 * 1024;

/** 添付できる種類と、種類ごとの上限(要件 M-6) */
export const FILE_LIMITS = {
  "image/jpeg": 10 * MB,
  "image/png": 10 * MB,
  "image/gif": 10 * MB,
  "image/webp": 10 * MB,
  "video/mp4": 25 * MB,
  "video/webm": 25 * MB,
} as const;

export type FileType = keyof typeof FILE_LIMITS;

/** 受け取る大きさの上限。種類ごとの上限は、中身を見てから確かめる */
export const MAX_FILE_SIZE = 25 * MB;

/** 1つのメッセージに付けられる数 */
export const MAX_ATTACHMENTS = 5;

const ascii = (data: Buffer, start: number, text: string) =>
  data.toString("latin1", start, start + text.length) === text;

const startsWith = (data: Buffer, bytes: number[]) =>
  bytes.every((byte, index) => data[index] === byte);

// MP4の種類を表す印のうち、ブラウザで再生できるもの。
// iPhoneの写真(heic)やQuickTime(qt)など、同じ形式の別物は除く
const MP4_BRANDS = [
  "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
  "mp41", "mp42", "avc1", "dash", "mmp4", "M4V ",
];

/**
 * ファイルの先頭の決まった並び(マジックナンバー)から種類を判定する。
 * 拡張子やブラウザが送ってきた種類は書き換えられるため信じない。
 * 対象外の種類なら null。SVGのようにスクリプトを含められる形式は、ここで断る。
 */
export function detectFileType(data: Buffer): FileType | null {
  if (startsWith(data, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(data, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (ascii(data, 0, "GIF87a") || ascii(data, 0, "GIF89a")) return "image/gif";
  if (ascii(data, 0, "RIFF") && ascii(data, 8, "WEBP")) return "image/webp";
  if (
    ascii(data, 4, "ftyp") &&
    MP4_BRANDS.includes(data.toString("latin1", 8, 12))
  ) {
    return "video/mp4";
  }
  // WebMは、同じ作りのMatroska(mkv)と、先頭近くの「webm」の文字で見分ける
  if (
    startsWith(data, [0x1a, 0x45, 0xdf, 0xa3]) &&
    data.subarray(0, 64).includes("webm", 0, "latin1")
  ) {
    return "video/webm";
  }
  return null;
}
