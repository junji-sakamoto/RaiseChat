import { Injectable, type PipeTransform } from "@nestjs/common";
import type { z } from "zod";
import { ApiError } from "./api-error.js";

/** 送られたデータが入力ルールに合うかを確かめる。使い方: @Body(new ZodPipe(schema)) */
@Injectable()
export class ZodPipe<Schema extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: Schema) {}

  transform(value: unknown): z.output<Schema> {
    // JSONとして送られていないと、本文が空になる
    if (value === undefined) {
      throw new ApiError(
        400,
        "INVALID_INPUT",
        "送信されたデータの形式が正しくありません",
      );
    }
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      // URLのIDのように、項目名がない入力もある
      if (issue.path.length > 0) fields[issue.path.join(".")] ??= issue.message;
    }
    throw new ApiError(400, "INVALID_INPUT", "入力内容を確認してください", {
      fields: Object.keys(fields).length > 0 ? fields : undefined,
    });
  }
}
