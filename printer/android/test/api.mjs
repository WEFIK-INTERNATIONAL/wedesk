// Everything the app calls must exist on Android 8, the oldest one it can be installed on. Reads the finished program, so
// what the compiler has replaced for old phones does not count. Usage: node api.mjs dexdump api-versions.xml classes.dex
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const OLDEST = 26;
/** Only called after a look at Build.VERSION.SDK_INT. */
const GUARDED = ["android/net/nsd/NsdServiceInfo.getHostAddresses()", "android/app/Notification$Builder.setForegroundServiceBehavior(I)", "android/app/AlarmManager.canScheduleExactAlarms()"];
/** As old as Java, but the list only has it under the name of a class that nobody can use. */
const OLD = ["java/lang/StringBuilder.setLength(I)"];

const [, , dexdump, versions, dex] = process.argv;
const classes = new Map();
for (const [, name, attributes, body] of readFileSync(versions, "utf8").matchAll(/<class name="([^"]+)"([^>]*)>([\s\S]*?)<\/class>/g)) {
  const since = (a) => Number(/since="(\d+)/.exec(a)?.[1] ?? 1);
  const members = new Map([...body.matchAll(/<(?:method|field) name="([^"]+)"([^>]*)>/g)].map(([, n, a]) => [n.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replace(/\).*/, ")"), since(a)]));
  classes.set(name, { since: since(attributes), members, above: [...body.matchAll(/<(?:extends|implements) name="([^"]+)"/g)].map((m) => m[1]) });
}
const code = execFileSync(dexdump, ["-d", dex], { encoding: "utf8", maxBuffer: 1 << 28 });
const own = new Map();
for (const [, name, above, more] of code.matchAll(/Class descriptor\s+: 'L([^;]+);'[\s\S]*?Superclass\s+: 'L([^;]+);'([\s\S]*?)Static fields/g)) own.set(name, [above, ...[...more.matchAll(/'L([^;]+);'/g)].map((m) => m[1])]);

/** The Android version that brought this member, looking also at what the class is made from. undefined: not found. */
function since(name, member) {
  if (own.has(name)) return own.get(name).map((a) => since(a, member)).find((v) => v !== undefined);
  const c = classes.get(name);
  if (!c) return undefined;
  const here = c.members.has(member) ? [Math.max(c.since, c.members.get(member))] : [];
  return Math.min(...here, ...c.above.map((a) => since(a, member)).filter((v) => v !== undefined), Infinity) === Infinity ? undefined : Math.min(...here, ...c.above.map((a) => since(a, member)).filter((v) => v !== undefined));
}
const calls = new Set([...code.matchAll(/(?:invoke-\S+ \{[^}]*\}|[si](?:get|put)\S* [^/\n]*), L([^;]+);\.([^:]+):(\([^)]*\))?/g)].map(([, c, m, args]) => `${c}.${m}${args ?? ""}`));
const late = [], unknown = [];
for (const call of calls) {
  const [, name, member] = /^(.*?)\.([^.]*)$/.exec(call.replace(/\(.*/, (a) => a.replaceAll(".", "/")));
  if (own.has(name) && since(name, member) === undefined) continue; // our own
  const v = since(name, member);
  if (v === undefined) OLD.includes(call) || unknown.push(call);
  else if (v > OLDEST && !GUARDED.includes(call)) late.push(`${call} came with Android API ${v}`);
}
if (late.length || unknown.length) {
  console.error([...late, ...unknown.map((u) => `${u} is not known`)].join("\n"));
  process.exit(1);
}
console.log(`${calls.size} calls, all of them exist from Android 8 on`);
