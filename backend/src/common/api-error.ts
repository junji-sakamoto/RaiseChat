/** 利用者に見せてよいエラー。投げると、決まった形の返事になる(api-error.filter.ts) */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly options: {
      fields?: Record<string, string>;
      headers?: Record<string, string>;
    } = {},
  ) {
    super(message);
  }
}
