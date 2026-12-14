import { z } from "zod";

/** URLに入るID。形が違う文字列をデータベースに渡すとエラーになるため、先に断る */
export const idSchema = z.uuid("IDの形式が正しくありません");
