import { messagesApi } from "../api/messages";
import type { Message } from "../api/types";
import { Modal } from "../components/Modal";
import { useAction } from "../forms/use-action";

/** 選べる絵文字と、読み上げに使う名前 */
const EMOJIS = [
  ["👍", "いいね"],
  ["👎", "よくない"],
  ["👏", "拍手"],
  ["🙏", "お願い、感謝"],
  ["🙌", "万歳"],
  ["👌", "OK"],
  ["💪", "がんばる"],
  ["👋", "手を振る"],
  ["🙋", "手を挙げる"],
  ["🙇", "おじぎ"],
  ["😀", "笑顔"],
  ["😂", "うれし泣き"],
  ["😊", "にっこり"],
  ["😍", "大好き"],
  ["🤔", "考え中"],
  ["😮", "びっくり"],
  ["😢", "悲しい"],
  ["😭", "大泣き"],
  ["😅", "苦笑い"],
  ["😴", "眠い"],
  ["❤️", "ハート"],
  ["🎉", "お祝い"],
  ["🔥", "炎"],
  ["✨", "きらきら"],
  ["💯", "100点"],
  ["✅", "完了"],
  ["❌", "ばつ"],
  ["👀", "見ています"],
  ["🚀", "ロケット"],
  ["☕", "休憩"],
] as const;

/** 付けるリアクションを選ぶ(要件 M-7) */
export function ReactionModal({
  messageId,
  onChange,
  onClose,
}: {
  messageId: string;
  onChange: (message: Message) => void;
  onClose: () => void;
}) {
  const { pending, error, run } = useAction(async (emoji: string) => {
    onChange(await messagesApi.react(messageId, emoji));
    onClose();
  });
  return (
    <Modal title="リアクションを選ぶ" onClose={onClose}>
      <ul className="grid grid-cols-6 gap-1">
        {EMOJIS.map(([emoji, name]) => (
          <li key={emoji}>
            <button
              type="button"
              onClick={() => void run(emoji)}
              disabled={pending}
              aria-label={name}
              title={name}
              className="w-full rounded py-1 text-2xl hover:bg-slate-100 disabled:opacity-60"
            >
              {emoji}
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </Modal>
  );
}
