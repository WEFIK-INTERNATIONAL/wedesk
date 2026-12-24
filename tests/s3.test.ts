// A tiny S3 server that recomputes every signature itself, on the address shape Supabase uses.
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { setStorage, storage } from "../src/lib/storage.ts";

const SECRET = "test-secret";
const objects = new Map<string, Buffer>();
let lieAboutDeleting = false;

const hmac = (key: string | Buffer, text: string) => createHmac("sha256", key).update(text).digest();
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

function signedCorrectly(req: IncomingMessage, body: Buffer): boolean {
  const m = /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=(\w{64})$/.exec(req.headers.authorization ?? "");
  if (!m) return false;
  const [, , day, region, names, signature] = m as unknown as string[];
  const sent = req.headers["x-amz-content-sha256"] as string;
  if (sent !== "UNSIGNED-PAYLOAD" && sent !== sha(body)) return false;
  const headers = names!.split(";").map((h) => `${h}:${String(req.headers[h]).trim()}\n`).join("");
  const canonical = [req.method, req.url, "", headers, names, sent].join("\n");
  const text = ["AWS4-HMAC-SHA256", req.headers["x-amz-date"], `${day}/${region}/s3/aws4_request`, sha(canonical)].join("\n");
  const key = hmac(hmac(hmac(hmac(`AWS4${SECRET}`, day!), region!), "s3"), "aws4_request");
  return hmac(key, text).toString("hex") === signature;
}

const server = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    if (!signedCorrectly(req, body)) return res.writeHead(403).end("SignatureDoesNotMatch");
    const key = req.url!;
    if (req.method === "HEAD" && key === "/storage/v1/s3/wedesk-private") return res.writeHead(200).end();
    if (req.method === "PUT") return objects.set(key, body), res.writeHead(200).end();
    if (req.method === "DELETE") {
      if (!lieAboutDeleting) objects.delete(key);
      return res.writeHead(204).end();
    }
    const found = objects.get(key);
    if (!found) return res.writeHead(404).end();
    res.writeHead(200).end(req.method === "HEAD" ? undefined : found);
  });
});
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
after(() => server.close());

function configure(secret: string) {
  process.env.S3_ENDPOINT = `http://127.0.0.1:${(server.address() as AddressInfo).port}/storage/v1/s3/`;
  process.env.S3_REGION = "ap-south-1";
  process.env.S3_BUCKET = "wedesk-private";
  process.env.S3_ACCESS_KEY_ID = "test-id";
  process.env.S3_SECRET_ACCESS_KEY = secret;
  setStorage(undefined);
}

test("stores, reads and deletes with valid signatures", async () => {
  configure(SECRET);
  const key = "shops/a/b/c/0";
  const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => i % 256);
  await storage().put(key, bytes);
  assert.deepEqual([...objects.keys()], ["/storage/v1/s3/wedesk-private/shops/a/b/c/0"]);
  assert.deepEqual(await storage().get(key), bytes);
  await storage().remove(key);
  assert.equal(objects.size, 0);
  await storage().remove(key); // already gone is fine
  await assert.rejects(storage().get(key), /404/);
});

test("the setup check finds a wrong key and a wrong bucket", async () => {
  configure(`${SECRET}\n`); // copied with a line break at the end
  await storage().reach();
  configure("wrong");
  await assert.rejects(storage().reach(), /403/);
  configure(SECRET);
  process.env.S3_BUCKET = "no-such-bucket";
  setStorage(undefined);
  await assert.rejects(storage().reach(), /404/);
});

test("a delete that did not happen is an error, not a success", async () => {
  configure(SECRET);
  await storage().put("k", Uint8Array.of(1));
  lieAboutDeleting = true;
  await assert.rejects(storage().remove("k"), /still answers 200/);
  lieAboutDeleting = false;
  await storage().remove("k");
});

test("wrong keys fail loudly", async () => {
  configure("wrong");
  await assert.rejects(storage().put("k", Uint8Array.of(1)), /403 SignatureDoesNotMatch/);
});
