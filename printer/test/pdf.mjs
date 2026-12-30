// Writes small PDF files for the tests. Each page: { box: [width, height], turn, draw, extra }, in points from the bottom left.
export function pdf(pages, { catalog = "", more = [] } = {}) {
  const first = 5 + more.length; // 1 catalog, 2 page tree, 3 and 4 fonts, then `more`
  const objects = [
    `<< /Type /Catalog /Pages 2 0 R ${catalog} >>`,
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>",
    ...more,
  ];
  for (const [i, { box = [595, 842], turn = 0, draw = "", extra = "" }] of pages.entries())
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${box.join(" ")}] /Rotate ${turn} /Resources << /Font << /F 3 0 R /T 4 0 R >> ${extra.includes("/XObject") ? extra : ""} >> /Contents ${first + i * 2 + 1} 0 R ${extra.includes("/XObject") ? "" : extra} >>`,
      `<< /Length ${Buffer.byteLength(draw, "latin1")} >>\nstream\n${draw}\nendstream`,
    );
  let text = "%PDF-1.6\n";
  const at = objects.map((o, i) => {
    const here = text.length;
    text += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return here;
  });
  const table = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Buffer.from(text, "latin1");
}

/** A filled rectangle. grey: 0 is black. Or three numbers for a colour. */
export const box = (x, y, w, h, grey = 0) => `${Array.isArray(grey) ? `${grey.join(" ")} rg` : `${grey} g`} ${x} ${y} ${w} ${h} re f\n`;
export const text = (x, y, size, words, font = "F") => `0 g BT /${font} ${size} Tf ${x} ${y} Td (${words}) Tj ET\n`;
/** A page full of text, like a form or a question paper. */
export const letter = (n) => text(60, 770, 20, `Page ${n}`) + Array.from({ length: 48 }, (_, i) => text(60, 735 - i * 14, 10, `Line ${i + 1}: the quick brown fox jumps over the lazy dog, 0123456789, and once more for the width of it.`, i % 2 ? "T" : "F")).join("");
