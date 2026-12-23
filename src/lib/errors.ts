/** Everything that can go wrong for a customer. Each code has a sentence in every language. */
export const ERROR_CODES = [
  "not_found",
  "paused",
  "too_many_files",
  "file_too_big",
  "job_too_big",
  "bad_type",
  "storage_full",
  "rate_limited",
  "incomplete",
  "no_files",
  "draft_expired",
  "color_off",
  "bad_range",
  "bad_input",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  constructor(code: ErrorCode, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
