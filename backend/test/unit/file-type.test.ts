import { describe, expect, it } from "vitest";
import { detectFileType } from "../../src/attachments/file-type.js";

const bytes = (...parts: (number[] | string)[]) =>
  Buffer.concat(
    parts.map((part) =>
      typeof part === "string" ? Buffer.from(part, "latin1") : Buffer.from(part),
    ),
  );

const mp4 = (brand: string) => bytes([0, 0, 0, 0x18], "ftyp", brand, [0, 0, 0, 0]);

describe("detectFileType", () => {
  it.each([
    ["JPEG", bytes([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"],
    ["PNG", bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a]), "image/png"],
    ["GIF87a", bytes("GIF87a"), "image/gif"],
    ["GIF89a", bytes("GIF89a"), "image/gif"],
    ["WebP", bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 "), "image/webp"],
    ["MP4", mp4("isom"), "video/mp4"],
    ["MP4(mp42)", mp4("mp42"), "video/mp4"],
    ["WebM", bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84], "webm"), "video/webm"],
  ])("%s を中身から判定する", (_name, data, expected) => {
    expect(detectFileType(data)).toBe(expected);
  });

  it.each([
    ["SVG(スクリプトを含められる)", bytes('<svg xmlns="http://www.w3.org/2000/svg">')],
    ["HTML", bytes("<!DOCTYPE html><script>alert(1)</script>")],
    ["文字だけのファイル", bytes("hello")],
    ["空のファイル", bytes()],
    ["WebPでないRIFF(WAVの音声)", bytes("RIFF", [1, 2, 3, 4], "WAVE")],
    ["QuickTimeの動画", mp4("qt  ")],
    ["iPhoneの写真(HEIC)", mp4("heic")],
    ["Matroska(mkv)", bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x88], "matroska")],
    ["PNGの先頭の一部だけ", bytes([0x89], "PNG")],
  ])("対象外の %s は断る", (_name, data) => {
    expect(detectFileType(data)).toBeNull();
  });
});
