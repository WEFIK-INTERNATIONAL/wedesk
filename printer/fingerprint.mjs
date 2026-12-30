// One number for the whole source of a printing program. The build writes it into the program, and a test compares it with
// the one in public/, so nobody hands out a program that does not belong to this source. Usage: node fingerprint.mjs windows|android
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PARTS = {
  windows: ["app", "build.ps1", "render", "shared"],
  android: ["android/AndroidManifest.xml", "android/app", "android/build.sh", "android/core", "android/jni", "android/res"],
};

export function fingerprint(/** @type {keyof PARTS} */ system) {
  const files = PARTS[system]
    .flatMap((part) => (statSync(path.join(here, part)).isFile() ? [part] : readdirSync(path.join(here, part), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(here, path.join(f.parentPath, f.name)).replaceAll("\\", "/"))))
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

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(fingerprint(process.argv[2]));
