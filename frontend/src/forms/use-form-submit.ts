import { type SubmitEvent, useState } from "react";
import type { z } from "zod";
import { errorMessage, ApiError } from "../api/client";

export type FormErrors = { message?: string; fields?: Record<string, string> };

/**
 * 入力の確認、送信、エラーの受け取りをまとめたもの。
 * 同じルールをサーバーでも必ず確認する。ここでの確認は、早く知らせるために使う。
 */
export function useFormSubmit<Schema extends z.ZodType>(
  schema: Schema,
  submit: (values: z.output<Schema>, form: HTMLFormElement) => Promise<void>,
) {
  const [errors, setErrors] = useState<FormErrors>({});
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = schema.safeParse(Object.fromEntries(new FormData(form)));
    if (!result.success) {
      const fields: Record<string, string> = {};
      for (const issue of result.error.issues) {
        fields[issue.path.join(".")] ??= issue.message;
      }
      setErrors({ fields });
      return;
    }

    setErrors({});
    setPending(true);
    try {
      await submit(result.data, form);
    } catch (error) {
      setErrors(
        error instanceof ApiError && error.fields
          ? { fields: error.fields }
          : { message: errorMessage(error) },
      );
    } finally {
      setPending(false);
    }
  }

  return { errors, pending, handleSubmit };
}
