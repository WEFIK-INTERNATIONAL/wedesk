import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";

/**
 * Private object store for customer files. Only the server ever talks to it.
 * With S3_* set it is any S3-compatible bucket, otherwise a folder on this machine.
 */
export type Storage = {
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  /** Resolves only once the object is confirmed gone. Removing a missing object is fine. */
  remove(key: string): Promise<void>;
  /** Resolves when the store is there and lets us in. */
  reach(): Promise<void>;
};

function disk(root: string): Storage {
  const at = (key: string) => path.join(root, key);
  return {
    async put(key, bytes) {
      await mkdir(path.dirname(at(key)), { recursive: true });
      await writeFile(at(key), bytes);
    },
    get: (key) => readFile(at(key)),
    async remove(key) {
      await rm(at(key), { force: true });
      if (await stat(at(key)).then(() => true, () => false)) throw new Error("file still on disk after delete");
    },
    async reach() {},
  };
}

function s3(): Storage {
  const env = (name: string) => {
    const value = process.env[name]?.trim(); // a line break copied along would break every signature
    if (!value) throw new Error(`${name} is missing. See SETUP.md.`);
    return value;
  };
  const base = `${env("S3_ENDPOINT").replace(/\/$/, "")}/${env("S3_BUCKET")}`;
  const client = new AwsClient({
    accessKeyId: env("S3_ACCESS_KEY_ID"),
    secretAccessKey: env("S3_SECRET_ACCESS_KEY"),
    region: env("S3_REGION"),
    service: "s3",
    retries: 2,
  });
  const call = (method: string, key: string, body?: Uint8Array) =>
    client.fetch(key ? `${base}/${key}` : base, {
      method,
      body: body as BodyInit | undefined,
      headers: body ? { "content-type": "application/octet-stream" } : undefined,
      signal: AbortSignal.timeout(30_000),
    });
  const fail = async (what: string, res: Response) =>
    new Error(`storage ${what} failed: ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);

  return {
    async put(key, bytes) {
      const res = await call("PUT", key, bytes);
      if (!res.ok) throw await fail("write", res);
    },
    async get(key) {
      const res = await call("GET", key);
      if (!res.ok) throw await fail("read", res);
      return new Uint8Array(await res.arrayBuffer());
    },
    async remove(key) {
      const res = await call("DELETE", key);
      if (!res.ok && res.status !== 404) throw await fail("delete", res);
      const after = await call("HEAD", key);
      if (after.status !== 404) throw new Error(`storage still answers ${after.status} after delete`);
    },
    async reach() {
      const res = await call("HEAD", "");
      if (!res.ok) throw await fail("check", res);
    },
  };
}

let current: Storage | undefined;
export const storage = () => (current ??= process.env.S3_ENDPOINT ? s3() : disk(path.join(process.env.DATA_DIR ?? ".data", "files")));

/** Tests swap in a store that fails on purpose. */
export const setStorage = (s: Storage | undefined) => void (current = s);
