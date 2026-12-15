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
      // スマホの幅でも左右に余白を残し、縦に長いときは中でスクロールする
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg p-4 backdrop:bg-slate-900/50 sm:p-6"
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
