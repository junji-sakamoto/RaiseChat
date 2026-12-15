import { useId } from "react";

/** 見出し、入力欄、説明またはエラーの組み合わせ */
export function Field({
  name,
  label,
  type = "text",
  autoComplete = "off",
  hint,
  error,
  defaultValue,
}: {
  name: string;
  label: string;
  type?: "text" | "password";
  autoComplete?: string;
  hint?: string;
  error?: string;
  /** 最初に入れておく値 */
  defaultValue?: string;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        defaultValue={defaultValue}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? noteId : undefined}
        className="mt-1 w-full rounded border border-slate-300 px-3 py-2 aria-invalid:border-red-600"
      />
      {(error || hint) && (
        <p
          id={noteId}
          role={error ? "alert" : undefined}
          className={`mt-1 text-sm ${error ? "text-red-700" : "text-slate-500"}`}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
