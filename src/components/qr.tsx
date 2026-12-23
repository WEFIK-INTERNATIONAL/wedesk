import type { CSSProperties } from "react";
import { encode } from "uqr";

/** Error correction Q: still scans with a quarter of the code scratched, faded or under tape. */
export const qrModules = (text: string) => encode(text, { ecc: "Q", border: 0 }).data;

/** One path for the whole code, so it prints sharply at any size. */
export function qrPath(text: string): { path: string; size: number } {
  const rows = qrModules(text);
  let path = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const from = x;
      while (row[x + 1]) x++;
      path += `M${from} ${y}h${x - from + 1}v1h-${x - from + 1}z`;
    }
  });
  return { path, size: rows.length };
}

type Props = { value: string; label: string; className?: string; style?: CSSProperties };

/** Always black on white with the quiet edge scanners need, whatever is behind it. */
export function Qr({ value, label, className, style }: Props) {
  const { path, size } = qrPath(value);
  return (
    <svg viewBox={`-3 -3 ${size + 6} ${size + 6}`} className={className} style={style} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect x="-3" y="-3" width={size + 6} height={size + 6} fill="#fff" />
      <path d={path} fill="#17181c" />
    </svg>
  );
}
