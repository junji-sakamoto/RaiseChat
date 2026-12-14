/** 重複不可の列に、同じ値を入れようとしたエラーか */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2002";
}
