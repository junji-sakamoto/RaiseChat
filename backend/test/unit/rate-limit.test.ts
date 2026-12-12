import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RateLimiter } from "../../src/auth/rate-limit.js";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it("上限を超えると断り、時間が過ぎるとまた使える", () => {
  const limiter = new RateLimiter(2, 60_000);
  limiter.consume("a");
  limiter.consume("a");
  expect(() => limiter.consume("a")).toThrow(/試行回数/);
  expect(() => limiter.consume("b")).not.toThrow();

  vi.advanceTimersByTime(60_000);
  expect(() => limiter.consume("a")).not.toThrow();
});

it("成功した分は数えない", () => {
  const limiter = new RateLimiter(1, 60_000);
  limiter.consume("a");
  limiter.refund("a");
  expect(() => limiter.consume("a")).not.toThrow();
});
