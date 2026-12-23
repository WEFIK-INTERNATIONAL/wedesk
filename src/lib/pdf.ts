/**
 * Counts pages and spots encryption without a PDF library (those weigh hundreds of KB,
 * which is a lot to ask of a cheap phone on slow data).
 *
 * The page tree's root node holds the total in /Count. It is either plain text in the
 * file or inside a compressed object stream, which the browser can inflate natively.
 *
 * ponytail: reads the largest /Count, so a file that had pages removed by an incremental
 * save can read high. Good enough for an estimate the shop confirms anyway.
 */
export async function inspectPdf(bytes: Uint8Array): Promise<{ pages: number | null; locked: boolean }> {
  const text = latin1(bytes);
  const locked = text.includes("/Encrypt");

  const chunks = [text];
  if (!locked) {
    for (const m of text.matchAll(/\/Type\s*\/ObjStm\b/g)) {
      const start = text.indexOf("stream", m.index);
      if (start < 0) continue;
      const from = start + (text.startsWith("stream\r\n", start) ? 8 : 7);
      const to = text.indexOf("endstream", from);
      if (to > from) chunks.push(await inflate(bytes.subarray(from, to)));
    }
  }

  let count = 0;
  let leaves = 0;
  for (const chunk of chunks) {
    for (const m of chunk.matchAll(/\/Type\s*\/Pages\b/g)) {
      const n = /\/Count\s+(\d+)/.exec(dictAround(chunk, m.index))?.[1];
      if (n) count = Math.max(count, Number(n));
    }
    leaves += chunk.match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0;
  }
  const pages = count || leaves;
  return { pages: pages > 0 && pages < 10_000 ? pages : null, locked };
}

const latin1 = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

/** The `<< ... >>` that directly encloses a position. */
function dictAround(text: string, at: number): string {
  let depth = 0;
  let start = at;
  while (start > 0) {
    if (text.startsWith(">>", start - 2)) {
      depth++;
      start -= 2;
    } else if (text.startsWith("<<", start - 2)) {
      start -= 2;
      if (depth-- === 0) break;
    } else start--;
  }
  depth = 0;
  let end = start;
  while (end < text.length) {
    if (text.startsWith("<<", end)) {
      depth++;
      end += 2;
    } else if (text.startsWith(">>", end)) {
      end += 2;
      if (--depth === 0) break;
    } else end++;
  }
  return text.slice(start, end);
}

async function inflate(data: Uint8Array): Promise<string> {
  try {
    const out: Uint8Array[] = [];
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
    const reader = stream.getReader();
    try {
      for (let r = await reader.read(); !r.done; r = await reader.read()) out.push(r.value);
    } catch {
      // Trailing line break after the compressed data. What came out before it is complete.
    }
    return out.map(latin1).join("");
  } catch {
    return ""; // Old browser or a filter other than Flate: page count stays unknown.
  }
}
