import { useState } from "react";

const SIZES = {
  sm: "size-6 text-xs",
  md: "size-9",
  lg: "size-20 text-3xl",
};

/**
 * アバター。画像がないときと、開けないとき(キックされた後など)は、名前の最初の1文字を出す。
 * 名前は横に書いてあるため、読み上げでは飛ばす
 */
export function Avatar({
  user,
  size = "md",
}: {
  user: { displayName: string; avatarUrl: string | null };
  size?: keyof typeof SIZES;
}) {
  // 開けなかったURL。URLが変われば、もう一度試す
  const [failedUrl, setFailedUrl] = useState<string>();
  const box = `${SIZES[size]} shrink-0 rounded`;

  if (user.avatarUrl && user.avatarUrl !== failedUrl) {
    const url = user.avatarUrl;
    return (
      <img
        src={url}
        alt=""
        onError={() => setFailedUrl(url)}
        className={`${box} object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${box} flex items-center justify-center bg-slate-300 font-bold`}
    >
      {[...user.displayName][0]}
    </span>
  );
}

/** 名前の横に出す、ステータスの絵文字。文はマウスを重ねると出る */
export function StatusEmoji({
  user,
}: {
  user: { statusEmoji: string | null; statusText: string | null };
}) {
  if (!user.statusEmoji && !user.statusText) return null;
  const label = [user.statusEmoji, user.statusText].filter(Boolean).join(" ");
  return (
    <span title={label} className="cursor-default">
      <span aria-hidden="true">{user.statusEmoji ?? "💬"}</span>
      <span className="sr-only">ステータス: {label}</span>
    </span>
  );
}
