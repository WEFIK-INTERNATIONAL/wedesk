// The two printing programs in public/ and their source in printer/ must belong together.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fingerprint } from "../printer/fingerprint.mjs";
import { APP, PROGRAM } from "../src/lib/printer.ts";

const old = (file: string) => `public${file} was built from another source. printer/README.md says how to bring it up to date.`;

test("site, source and finished program for Windows are the same version", () => {
  assert.match(readFileSync("printer/app/WeDeskPrinter.csproj", "utf8"), new RegExp(`<Version>${PROGRAM.version}</Version>`));
  const exe = readFileSync(`public${PROGRAM.file}`);
  assert.equal(exe.subarray(0, 2).toString(), "MZ");
  assert.ok(exe.includes(Buffer.from(`${PROGRAM.version}+${fingerprint("windows")}`, "utf16le")), old(PROGRAM.file));
});

test("site, source and finished app for Android are the same version", { skip: !existsSync(`public${APP.file}`) && "it is not signed yet, so the site does not offer it" }, () => {
  assert.match(readFileSync("printer/android/AndroidManifest.xml", "utf8"), new RegExp(`versionName="${APP.version}"`));
  const apk = readFileSync(`public${APP.file}`);
  assert.equal(apk.subarray(0, 2).toString(), "PK");
  assert.ok(apk.includes(`source ${fingerprint("android")}`), old(APP.file));
});
