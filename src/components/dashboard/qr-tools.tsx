"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { Qr, qrModules, qrPath } from "@/components/qr";

function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

const EDGE = 4; // the quiet zone the QR standard asks for

function saveSvg(link: string, slug: string) {
  const { path, size } = qrPath(link);
  const box = size + EDGE * 2;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-EDGE} ${-EDGE} ${box} ${box}" shape-rendering="crispEdges"><path fill="#fff" d="M${-EDGE} ${-EDGE}h${box}v${box}h-${box}z"/><path d="${path}"/></svg>`;
  download(new Blob([svg], { type: "image/svg+xml" }), `${slug}-qr.svg`);
}

function savePng(link: string, slug: string) {
  const rows = qrModules(link);
  const unit = Math.ceil(1600 / (rows.length + EDGE * 2));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = unit * (rows.length + EDGE * 2);
  const ink = canvas.getContext("2d")!;
  ink.fillStyle = "#fff";
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.fillStyle = "#000";
  rows.forEach((row, y) => row.forEach((on, x) => on && ink.fillRect((x + EDGE) * unit, (y + EDGE) * unit, unit, unit)));
  canvas.toBlob((blob) => blob && download(blob, `${slug}-qr.png`), "image/png");
}

export function QrTools({ link, slug }: { link: string; slug: string }) {
  const [copied, setCopied] = useState(false);
  const local = /^http:\/\//.test(link);
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 lg:px-8 lg:py-8">
      <h1 className="text-2xl">Your QR code</h1>
      {local && (
        <p className="rounded-md bg-yellow-pale px-4 py-3 text-sm">
          WeDesk is running on this computer, so this code only works on the same Wi-Fi. Print the poster after WeDesk is online at its real address.
        </p>
      )}
      <div className="grid gap-6 rounded-lg bg-white p-5 sm:grid-cols-[auto_minmax(0,1fr)] lg:p-6">
        <Qr value={link} label={`QR code for ${link}`} className="mx-auto w-64" />
        <div className="space-y-5">
          <div>
            <p className="text-sm text-soft">It opens your shop page</p>
            <p className="font-semibold [overflow-wrap:anywhere]">{link}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-line"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              }}
            >
              <Icon name="copy" />
              <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
            </button>
            <a href={`/s/${slug}`} target="_blank" className="btn btn-line">
              <Icon name="out" />
              Open my page
            </a>
          </div>
          <div>
            <h2 className="text-lg">Put it on your counter</h2>
            <p className="mt-1 text-sm">The poster has your name, your colour and short steps in three languages.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/poster?size=a4" className="btn">
                <Icon name="print" />
                A4 poster
              </Link>
              <Link href="/poster?size=a5" className="btn">
                <Icon name="print" />
                A5 for the counter
              </Link>
            </div>
          </div>
          <div>
            <h2 className="text-lg">Only the code</h2>
            <p className="mt-1 text-sm">For your own board, visiting card or sticker.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-line" onClick={() => savePng(link, slug)}>
                <Icon name="save" />
                PNG picture
              </button>
              <button type="button" className="btn btn-line" onClick={() => saveSvg(link, slug)}>
                <Icon name="save" />
                SVG for printers
              </button>
            </div>
          </div>
        </div>
      </div>
      <p className="text-sm text-soft">
        The code never changes, whatever you edit in your shop. Look at your poster now and then: if somebody sticks another code over it, customers would send their papers to a stranger.
      </p>
    </div>
  );
}
