import { type ReactNode, useEffect, useId, useRef } from "react";

/** 画面に重ねて表示する小さな画面。Escキーでも閉じる。閉じている間は、呼ぶ側が表示しない */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-auto w-full max-w-md rounded-lg p-6 backdrop:bg-slate-900/50"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          title="閉じます。Escキーでも閉じられます"
          className="rounded px-2 py-1 text-slate-600 hover:bg-slate-100"
        >
          閉じる
        </button>
      </div>
      <div className="mt-4">{children}</div>
    </dialog>
  );
}
