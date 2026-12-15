import { messagesApi } from "../api/messages";
import type { Message } from "../api/types";
import { useUser } from "../auth/auth-context";
import { useAction } from "../forms/use-action";

/** マウスを重ねると出る説明。付けた人と、押したときにどうなるか */
function reactionTitle(names: string[], isMine: boolean) {
  const action = isMine ? "押すと、自分の分を外します" : "押すと、同じ絵文字を付けます";
  return `${names.join("、")} がリアクション。${action}`;
}

/** メッセージに付いたリアクション。押すと、自分の分を付けたり外したりする */
export function Reactions({
  message,
  onChange,
}: {
  message: Message;
  onChange: (message: Message) => void;
}) {
  const user = useUser();
  const { pending, error, run } = useAction(
    async (emoji: string, isMine: boolean) => {
      const send = isMine ? messagesApi.unreact : messagesApi.react;
      onChange(await send(message.id, emoji));
    },
  );
  return (
    <>
      {message.reactions.length > 0 && (
        <ul aria-label="リアクション" className="mt-1 flex flex-wrap gap-1">
          {message.reactions.map(({ emoji, users }) => {
            const isMine = users.some(({ id }) => id === user.id);
            return (
              <li key={emoji}>
                <button
                  type="button"
                  onClick={() => void run(emoji, isMine)}
                  disabled={pending}
                  aria-pressed={isMine}
                  title={reactionTitle(
                    users.map(({ displayName }) => displayName),
                    isMine,
                  )}
                  className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-sm hover:bg-slate-100 aria-pressed:border-blue-600 aria-pressed:bg-blue-50"
                >
                  {emoji} {users.length}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
}
