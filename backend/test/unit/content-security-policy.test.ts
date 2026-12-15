import { expect, it } from "vitest";
import { contentSecurityPolicy } from "../../src/common/configure-app.js";

it("PC内に保存するときは、画像と動画もこのアプリからだけ読み込む", () => {
  const csp = contentSecurityPolicy(null);
  expect(csp).toContain("img-src 'self';");
  expect(csp).toContain("media-src 'self';");
  expect(csp).toContain("script-src 'self';");
});

it("Supabaseに保存するときは、そのサイトからの画像と動画だけを足す", () => {
  const csp = contentSecurityPolicy("https://example.supabase.co");
  expect(csp).toContain("img-src 'self' https://example.supabase.co;");
  expect(csp).toContain("media-src 'self' https://example.supabase.co;");
  // スクリプトや通信の出どころは広げない
  expect(csp).toContain("script-src 'self';");
  expect(csp).toContain("connect-src 'self';");
});
