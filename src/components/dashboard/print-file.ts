import type { FileType } from "@/lib/limits";

/** Files of the job on the screen. Looking at one and then printing it downloads it once, not twice. */
const held = new Map<string, Promise<Blob>>();

export function fetchFile(id: string): Promise<Blob> {
  const known = held.get(id);
  if (known) return known;
  const file = fetch(`/api/files/${id}`).then(async (res) => {
    if (!res.ok) throw new Error(await res.text());
    return res.blob();
  });
  held.set(id, file);
  file.catch(() => {
    if (held.get(id) === file) held.delete(id); // so that the next press tries again
  });
  return file;
}

/** Once a job is closed or a file deleted, this computer has no business keeping it. */
export const forgetFile = (id: string) => void held.delete(id);

/** Puts the previous file away. */
let clear: (() => void) | undefined;

/**
 * Opens the computer's own print dialog with the file in it. This is only a shortcut for
 * "open, then Ctrl+P": copies, colour and sides are still set in that dialog.
 * Resolves to false when the browser cannot do it, so the caller can open the file instead.
 */
export async function printFile(id: string, type: FileType): Promise<boolean> {
  if (type === "pdf" && !navigator.pdfViewerEnabled) return false;
  const address = URL.createObjectURL(await fetchFile(id));
  clear?.(); // only now: until here the print window may still have been reading it
  const f = document.createElement("iframe");
  f.title = "File being printed";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";

  return new Promise((resolve) => {
    clear = () => {
      f.remove();
      URL.revokeObjectURL(address);
      resolve(true); // a second Print pressed before this one had loaded takes its place
    };
    f.onload = async () => {
      try {
        const page = f.contentWindow!;
        if (type !== "pdf") await page.document.images[0]!.decode();
        page.focus();
        page.print();
        resolve(true);
      } catch {
        resolve(false); // Firefox does not let a page print its PDF viewer
      }
    };
    if (type === "pdf") f.src = address;
    else f.srcdoc = `<style>@page{margin:8mm}html,body{margin:0;height:100%}img{display:block;margin:auto;max-width:100%;max-height:100%}</style><img src="${address}">`;
    document.body.append(f);
  });
}
