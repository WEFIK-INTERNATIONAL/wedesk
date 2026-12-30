// One number for the whole source of the program. The build writes it into the exe, and a test compares it with the
// exe in public/, so nobody ships a program that does not belong to this source.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export function fingerprint() {
  const files = ["build.ps1", ...["app", "render", "shared"].flatMap((dir) => readdirSync(path.join(here, dir), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(here, path.join(f.parentPath, f.name)).replaceAll("\\", "/")))]
    .filter((name) => !/\/(bin|obj)\//.test(name))
    .sort();
  const sum = createHash("sha256");
  for (const name of files) {
    const bytes = readFileSync(path.join(here, name));
    // Git may give Windows other line ends than Linux.
    sum.update(`${name}\n`).update(name.endsWith(".ico") ? bytes : bytes.toString("utf8").replaceAll("\r\n", "\n"));
  }
  return sum.digest("hex").slice(0, 16);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(fingerprint());
