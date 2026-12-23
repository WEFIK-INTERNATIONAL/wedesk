import type { FileType } from "./limits.ts";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** What the bytes really are, whatever the name or the browser says. */
export function sniff(bytes: Uint8Array): FileType | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (PNG.every((b, i) => bytes[i] === b)) return "png";
  // The PDF header may sit anywhere in the first 1024 bytes.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-") ? "pdf" : null;
}

// Control characters and the bidi overrides that can make "exe.fdp" read as "pdf.exe".
// Zero-width joiners stay: Hindi and Bengali names need them.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** A display-safe file name, still readable in any script. */
export function cleanName(name: string): string {
  const flat = name.normalize("NFC").replace(UNSAFE, "").replace(/[/\\]/g, "-").replace(/\s+/g, " ").trim();
  const chars = [...flat];
  if (chars.length <= 100) return flat || "file";
  const ext = /\.[a-z0-9]{1,5}$/i.exec(flat)?.[0] ?? "";
  return chars.slice(0, 100 - ext.length).join("") + ext;
}

/** "4821-1-Admit card.pdf", so a Downloads folder stays grouped by job. */
export function downloadName(code: string, position: number, name: string, type: FileType): string {
  const base = cleanName(name)
    .replace(/\.(pdf|jpe?g|png)$/i, "")
    .replace(/[<>:"|?*%]/g, "")
    .replace(/[. ]+$/, "");
  return `${code}-${position}-${base || "file"}.${type}`;
}

export function contentDisposition(mode: "inline" | "attachment", filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const utf8 = encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${mode}; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
