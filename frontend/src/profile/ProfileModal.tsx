import { type ChangeEvent, useState } from "react";
import { profileApi } from "../api/profile";
import type { Me } from "../api/types";
import { useSetUser, useUser } from "../auth/auth-context";
import { Avatar } from "../components/Avatar";
import { Modal } from "../components/Modal";
import { Field } from "../forms/Field";
import { useAction } from "../forms/use-action";
import { useFormSubmit } from "../forms/use-form-submit";
import { AVATAR_ACCEPT, avatarProblem, profileSchema } from "./profile-schema";

/** プロフィール設定(要件 A-4)。アバターは選ぶとすぐに保存する */
export function ProfileModal({ onClose }: { onClose: () => void }) {
  const user = useUser();
  const setUser = useSetUser();
  const { errors, pending, handleSubmit } = useFormSubmit(
    profileSchema,
    async (values) => {
      setUser(await profileApi.update(values));
      onClose();
    },
  );

  return (
    <Modal title="プロフィール" onClose={onClose}>
      <AvatarPicker />
      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
        <Field
          name="displayName"
          label="表示名"
          hint="30文字まで"
          defaultValue={user.displayName}
          error={errors.fields?.displayName}
        />
        <Field
          name="statusEmoji"
          label="ステータスの絵文字"
          hint="1つだけ。Windowsでは「Windowsキー + .」で選べます。空にすると消えます"
          defaultValue={user.statusEmoji ?? ""}
          error={errors.fields?.statusEmoji}
        />
        <Field
          name="statusText"
          label="ステータスの文"
          hint="100文字まで。例: 会議中。空にすると消えます"
          defaultValue={user.statusText ?? ""}
          error={errors.fields?.statusText}
        />
        {errors.message && (
          <p role="alert" className="text-sm text-red-700">
            {errors.message}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-60"
        >
          {pending ? "保存中…" : "保存する"}
        </button>
      </form>
    </Modal>
  );
}

/** アバターの確認表示と、選ぶ、外す */
function AvatarPicker() {
  const user = useUser();
  const setUser = useSetUser();
  // 選んだときに画面で見つけた問題。保存の失敗は useAction が返す
  const [problem, setProblem] = useState<string>();
  const action = useAction(async (save: () => Promise<Me>) => {
    setUser(await save());
  });
  const { pending } = action;
  const error = problem ?? action.error;
  const save = (call: () => Promise<Me>) => {
    setProblem(undefined);
    void action.run(call);
  };

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // 同じファイルを選び直しても、変更として受け取れるようにする
    event.target.value = "";
    if (!file) return;
    const found = avatarProblem(file);
    if (found) {
      setProblem(found);
      return;
    }
    save(() => profileApi.setAvatar(file));
  }

  const button =
    "rounded border border-slate-300 px-3 py-1 text-sm hover:bg-slate-100";
  return (
    <div className="flex items-center gap-4">
      <Avatar user={user} size="lg" />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <label
            title="画像を選ぶと、すぐに保存されます"
            className={`${button} cursor-pointer has-disabled:cursor-default has-disabled:opacity-60`}
          >
            画像を選ぶ
            <input
              type="file"
              accept={AVATAR_ACCEPT}
              onChange={handleChange}
              disabled={pending}
              className="sr-only"
            />
          </label>
          {user.avatarUrl && (
            <button
              type="button"
              onClick={() => save(profileApi.removeAvatar)}
              disabled={pending}
              title="アバターを消して、名前の最初の1文字に戻します"
              className={`${button} disabled:opacity-60`}
            >
              外す
            </button>
          )}
        </div>
        <p
          role={error ? "alert" : undefined}
          className={`text-sm ${error ? "text-red-700" : "text-slate-500"}`}
        >
          {pending
            ? "保存中…"
            : (error ?? "JPEG、PNG、GIF、WebP。5MBまで")}
        </p>
      </div>
    </div>
  );
}
