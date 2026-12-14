import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { addChannel, channelsApi } from "../api/channels";
import { Modal } from "../components/Modal";
import { Field } from "../forms/Field";
import { useFormSubmit } from "../forms/use-form-submit";
import { createChannelSchema } from "./channel-schema";

const TYPES = [
  {
    value: "PUBLIC",
    label: "# パブリック",
    hint: "メンバー全員が見つけて参加できます",
  },
  {
    value: "PRIVATE",
    label: "🔒 プライベート",
    hint: "招待した人だけが見られます",
  },
];

/** チャンネルの作成。オーナーにだけ表示する(権限はサーバーでも確認する) */
export function CreateChannelModal({
  workspaceId,
  onClose,
}: {
  workspaceId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { errors, pending, handleSubmit } = useFormSubmit(
    createChannelSchema,
    async (values) => {
      const channel = await channelsApi.create(workspaceId, values);
      await addChannel(queryClient, workspaceId, channel);
      onClose();
      await navigate(`/w/${workspaceId}/c/${channel.id}`);
    },
  );
  return (
    <Modal title="チャンネルを作る" onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Field
          name="name"
          label="名前"
          hint="50文字まで。例: 質問"
          error={errors.fields?.name}
        />
        <fieldset>
          <legend className="text-sm font-medium">種類</legend>
          {TYPES.map(({ value, label, hint }) => (
            <label key={value} className="mt-2 flex items-start gap-2">
              <input
                type="radio"
                name="type"
                value={value}
                defaultChecked={value === "PUBLIC"}
                className="mt-1.5"
              />
              <span>
                {label}
                <span className="block text-sm text-slate-500">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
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
          {pending ? "作成中…" : "作る"}
        </button>
      </form>
    </Modal>
  );
}
