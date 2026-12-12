import { describe, expect, it } from "vitest";
import { countUnread, type UnreadTarget } from "@/lib/unread";

const lastReadAt = new Date("2026-01-01T12:00:00Z");
const base: UnreadTarget = {
  authorId: "other",
  parentId: null,
  createdAt: new Date("2026-01-01T12:00:01Z"),
};

describe("countUnread", () => {
  it("最後に読んだ後の、他人の投稿を数える", () => {
    expect(countUnread([base, base], "me", lastReadAt)).toBe(2);
  });

  it("最後に読んだ時刻以前の投稿は数えない", () => {
    expect(countUnread([{ ...base, createdAt: lastReadAt }], "me", lastReadAt)).toBe(0);
  });

  it("自分の投稿は数えない", () => {
    expect(countUnread([{ ...base, authorId: "me" }], "me", lastReadAt)).toBe(0);
  });

  it("スレッドの返信は数えない", () => {
    expect(countUnread([{ ...base, parentId: "p1" }], "me", lastReadAt)).toBe(0);
  });
});
