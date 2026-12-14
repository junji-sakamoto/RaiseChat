/** 重複不可の列に、同じ値を入れようとしたエラーか */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2002";
}

/** 変えようとした行が、条件に合わなかったエラーか */
export function isRecordNotFound(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2025";
}

/** 関係する相手の行が、すでに消えていたエラーか */
export function isForeignKeyViolation(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "P2003";
}
