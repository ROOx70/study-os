import { z } from "zod";
import { AppError, type FieldErrors } from "./errors";

export function fieldErrorsFromZod(error: z.ZodError): FieldErrors {
  const result: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!result[key]) result[key] = issue.message;
  }
  return result;
}

export function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "请检查填写的内容。", {
      fieldErrors: fieldErrorsFromZod(result.error),
    });
  }
  return result.data;
}
