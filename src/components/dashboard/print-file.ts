import type { FileType } from "@/lib/limits";

let frame: HTMLIFrameElement | undefined;
let address: string | undefined;

/**
 * Opens the computer's own print dialog with the file in it. This is only a shortcut for
 * "open, then Ctrl+P": copies, colour and sides are still set in that dialog.
 * Resolves to false when the browser cannot do it, so the caller can open the file instead.
 */
export async function printFile(id: string, type: FileType): Promise<boolean> {
  if (type === "pdf" && !navigator.pdfViewerEnabled) return false;
  const res = await fetch(`/api/files/${id}`);
  if (!res.ok) throw new Error(await res.text());

  // The previous file is only let go now: the dialog may still have been reading it.
  frame?.remove();
  if (address) URL.revokeObjectURL(address);
  address = URL.createObjectURL(await res.blob());
  const f = (frame = document.createElement("iframe"));
  f.title = "File being printed";
  f.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";

  return new Promise((resolve) => {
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
    if (type === "pdf") f.src = address!;
    else f.srcdoc = `<style>@page{margin:8mm}html,body{margin:0;height:100%}img{display:block;margin:auto;max-width:100%;max-height:100%}</style><img src="${address}">`;
    document.body.append(f);
  });
}
