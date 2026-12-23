// Shared by the browser and the server. The server is the one that enforces them.

/** Files travel in parts so a dropped connection only repeats the last one. */
export const PART_BYTES = 1024 * 1024;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_JOB_BYTES = 25 * 1024 * 1024;
export const MAX_FILES = 5;
export const MAX_COPIES = 20;
export const MAX_NOTE = 300;

export const MIME = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
} as const;

export type FileType = keyof typeof MIME;

export const partCount = (size: number) => Math.ceil(size / PART_BYTES);
