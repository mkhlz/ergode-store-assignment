import { z } from 'zod';

/** An error whose message is safe to show to the user. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Checks untrusted input against a schema and returns only the known fields. */
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, `${issue.path.join('.') || 'request'}: ${issue.message}`);
  }
  return result.data;
}

export const id = z.coerce.number().int().positive().max(2_000_000_000);
