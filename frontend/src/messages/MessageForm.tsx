import {
  type KeyboardEvent,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useAction } from "../forms/use-action";
import { messageBodySchema } from "./message-schema";

/**
 * 本文の入力欄。新しい投稿と編集で共通。Enterで送り、Shift + Enterで改行する。
 * 失敗したら入力を残し、ボタンを「再送」にする。
 */
export function MessageForm({
  label,
  submitLabel,
  initialBody = "",
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  initialBody?: string;
  onSubmit: (body: string) => Promise<void>;
  /** 渡すと、Escキーと「キャンセル」で取り消せる */
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initialBody);
  const [invalid, setInvalid] = useState<string>();
  const { pending, error, run } = useAction(async () => {
    await onSubmit(body);
    setBody("");
  });
  const input = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  const editing = onCancel !== undefined;
  const blank = body.trim() === "";
  const problem = invalid ?? error;

  // 編集を始めたら、すぐに続きを書けるようにする
  useEffect(() => {
    if (!editing || !input.current) return;
    input.current.focus();
    input.current.setSelectionRange(-1, -1);
  }, [editing]);

  function submit(event?: SubmitEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (pending || blank) return;
    const result = messageBodySchema.safeParse(body);
    setInvalid(result.error?.issues[0].message);
    if (result.success) void run();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 日本語の変換を確定するEnterや、取り消すEscには反応しない
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    } else if (event.key === "Escape" && onCancel) {
      onCancel();
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="flex items-end gap-2">
        <textarea
          ref={input}
          rows={1}
          value={body}
          // 送信中も文字の位置を保つため、disabledにはしない
          readOnly={pending}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-label={label}
          placeholder={label}
          aria-invalid={Boolean(problem)}
          aria-describedby={problem ? errorId : undefined}
          className="field-sizing-content max-h-60 min-w-0 flex-1 resize-none rounded border border-slate-300 px-3 py-2 aria-invalid:border-red-600"
        />
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="shrink-0 rounded border border-slate-300 bg-white px-4 py-2 hover:bg-slate-100"
          >
            キャンセル
          </button>
        )}
        <button
          type="submit"
          disabled={pending || blank}
          className="shrink-0 rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {error ? "再送" : submitLabel}
        </button>
      </div>
      {problem && (
        <p id={errorId} role="alert" className="mt-1 text-sm text-red-700">
          {problem}
        </p>
      )}
    </form>
  );
}
