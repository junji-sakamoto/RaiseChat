import type { ChannelMember } from "../api/types";
import { optionId } from "./mentions";

/** メンションの候補。キー操作は、入力欄(MessageForm)が受け持つ */
export function MentionList({
  id,
  candidates,
  activeId,
  onChoose,
}: {
  id: string;
  candidates: ChannelMember[];
  /** 選ばれている候補 */
  activeId: string;
  onChoose: (member: ChannelMember) => void;
}) {
  return (
    <div
      id={id}
      // 入力欄にカーソルを残したまま選ぶ形は、selectやdatalistでは作れない
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
      role="listbox"
      aria-label="メンションの候補"
      className="mb-2 rounded border border-slate-300 bg-white py-1 shadow"
    >
      {candidates.map((member) => (
        <div
          key={member.id}
          id={optionId(id, member.id)}
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
          role="option"
          tabIndex={-1}
          aria-selected={member.id === activeId}
          // 押しても、入力欄からカーソルが外れないようにする
          onMouseDown={(event) => {
            event.preventDefault();
            onChoose(member);
          }}
          className="cursor-pointer truncate px-3 py-1 hover:bg-slate-100 aria-selected:bg-slate-200"
        >
          <span className="font-medium">{member.displayName}</span>
          <span className="ml-2 text-sm text-slate-600">@{member.loginId}</span>
        </div>
      ))}
    </div>
  );
}
