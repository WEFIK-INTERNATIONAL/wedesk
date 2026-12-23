"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ErrorCode } from "@/lib/errors";
import { sniff } from "@/lib/files";
import { MAX_FILE_BYTES, MAX_FILES, MAX_JOB_BYTES, PART_BYTES, type FileType } from "@/lib/limits";
import { inspectPdf } from "@/lib/pdf";

export type Upload = {
  id: string;
  name: string;
  size: number;
  type: FileType;
  pages: number | null;
  locked: boolean;
  sent: number;
  state: "waiting" | "uploading" | "retrying" | "done" | "failed";
};
export type Problem = { code: ErrorCode | "server" | "network"; name?: string };

const FRESH_MS = 50 * 60 * 1000; // the server keeps an unsent draft for an hour
const ATTEMPTS = 9; // about a minute and a half without a connection

/** The server's refusal, as opposed to a connection that dropped. */
class Refused extends Error {
  readonly code: Problem["code"];
  constructor(code: Problem["code"]) {
    super(code);
    this.code = code;
  }
}

/** XMLHttpRequest, because fetch still cannot report upload progress. */
function putPart(id: string, token: string, part: number, body: Blob, onProgress: (bytes: number) => void, register: (abort: () => void) => void) {
  return new Promise<{ received: number; done: boolean }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/uploads/${id}?part=${part}`);
    xhr.setRequestHeader("x-upload-token", token);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      if (xhr.status === 200) return resolve(JSON.parse(xhr.responseText));
      if (xhr.status >= 500 && xhr.status !== 507) return reject(new Error("server"));
      let code: Problem["code"] = "server";
      try {
        code = JSON.parse(xhr.responseText).error;
      } catch {}
      reject(new Refused(code));
    };
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(new Error("network"));
    register(() => xhr.abort());
    xhr.send(body);
  });
}

/** Waits a little longer each time, but continues the moment the phone is back online. */
const pause = (attempt: number) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      removeEventListener("online", done);
      resolve();
    };
    const timer = setTimeout(done, Math.min(1000 * 2 ** attempt, 15_000));
    addEventListener("online", done);
  });

/**
 * Uploads start the moment files are picked, one after another, while the customer is still choosing
 * settings. Finished files are remembered for this tab, because cheap phones often throw the page away
 * when the camera or file picker opens.
 */
export function useUploads(slug: string) {
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const token = useRef<string | null>(null);
  const blobs = useRef(new Map<string, File>());
  const line = useRef<Promise<void>>(Promise.resolve());
  const current = useRef<{ id: string; abort: () => void } | null>(null);
  const memory = `wedesk:draft:${slug}`;

  const patch = useCallback((id: string, change: Partial<Upload>) => setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...change } : u))), []);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(memory) ?? "null");
      if (saved && Date.now() - saved.at < FRESH_MS) {
        token.current = saved.token;
        setUploads(saved.uploads);
      }
    } catch {}
  }, [memory]);

  useEffect(() => {
    try {
      const done = uploads.filter((u) => u.state === "done");
      if (done.length && token.current) sessionStorage.setItem(memory, JSON.stringify({ token: token.current, at: Date.now(), uploads: done }));
      else sessionStorage.removeItem(memory);
    } catch {}
  }, [uploads, memory]);

  const send = useCallback(
    async (id: string) => {
      const file = blobs.current.get(id);
      const key = token.current;
      if (!file || !key) return;
      let part = 0;
      let attempt = 0;
      while (blobs.current.has(id)) {
        const from = part * PART_BYTES;
        try {
          patch(id, { state: "uploading", sent: from });
          const answer = await putPart(
            id,
            key,
            part,
            file.slice(from, from + PART_BYTES),
            (bytes) => patch(id, { state: "uploading", sent: Math.min(from + bytes, file.size) }),
            (abort) => (current.current = { id, abort }),
          );
          attempt = 0;
          part = answer.received;
          if (answer.done) {
            blobs.current.delete(id);
            patch(id, { state: "done", sent: file.size });
          }
        } catch (e) {
          if (!blobs.current.has(id)) return; // taken off the list
          if (e instanceof Refused) {
            blobs.current.delete(id);
            if (e.code === "draft_expired" || e.code === "not_found") {
              blobs.current.clear();
              token.current = null;
              setUploads([]);
              setProblems([{ code: "draft_expired" }]);
            } else {
              setUploads((list) => list.filter((u) => u.id !== id));
              setProblems((p) => [...p, { code: e.code, name: file.name }]);
            }
          } else if (++attempt >= ATTEMPTS) {
            patch(id, { state: "failed" });
            return;
          } else {
            patch(id, { state: "retrying", sent: from });
            await pause(attempt);
          }
        }
      }
    },
    [patch],
  );

  const add = useCallback(
    async (picked: File[]) => {
      const bad: Problem[] = [];
      const good: { file: File; type: FileType; pages: number | null; locked: boolean }[] = [];
      let bytes = uploads.reduce((n, u) => n + u.size, 0);
      for (const file of picked) {
        if (uploads.length + good.length >= MAX_FILES) {
          bad.push({ code: "too_many_files" });
          break;
        }
        try {
          if (file.size > MAX_FILE_BYTES) {
            bad.push({ code: "file_too_big", name: file.name });
            continue;
          }
          const type = sniff(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
          if (!type) {
            bad.push({ code: "bad_type", name: file.name });
            continue;
          }
          if (bytes + file.size > MAX_JOB_BYTES) {
            bad.push({ code: "job_too_big" });
            break;
          }
          bytes += file.size;
          const pdf = type === "pdf" ? await inspectPdf(new Uint8Array(await file.arrayBuffer())) : { pages: 1, locked: false };
          good.push({ file, type, ...pdf });
        } catch {
          bad.push({ code: "bad_type", name: file.name }); // a cloud file the phone could not fetch
        }
      }
      setProblems(bad);
      if (!good.length) return;

      let answer: { token: string; ids: string[] };
      try {
        const res = await fetch(`/api/s/${slug}/uploads`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            token: token.current,
            files: good.map(({ file, type, pages, locked }) => ({ name: file.name, size: file.size, type, pages, locked })),
          }),
        });
        const body = await res.json();
        if (!res.ok) {
          if (body.error === "draft_expired") {
            token.current = null;
            setUploads([]);
          }
          setProblems([...bad, { code: body.error }]);
          return;
        }
        answer = body;
      } catch {
        setProblems([...bad, { code: "network" }]);
        return;
      }
      token.current = answer.token;
      const added = good.map(({ file, type, pages, locked }, i): Upload => {
        const id = answer.ids[i]!;
        blobs.current.set(id, file);
        return { id, name: file.name, size: file.size, type, pages, locked, sent: 0, state: "waiting" };
      });
      setUploads((list) => [...list, ...added]);
      for (const u of added) line.current = line.current.then(() => send(u.id));
    },
    [slug, uploads, send],
  );

  const remove = useCallback((id: string) => {
    blobs.current.delete(id);
    if (current.current?.id === id) current.current.abort();
    setUploads((list) => list.filter((u) => u.id !== id));
    if (token.current) void fetch(`/api/uploads/${id}`, { method: "DELETE", headers: { "x-upload-token": token.current } }).catch(() => {});
  }, []);

  const retry = useCallback(
    (id: string) => {
      patch(id, { state: "waiting" });
      line.current = line.current.then(() => send(id));
    },
    [patch, send],
  );

  const clear = useCallback(() => {
    token.current = null;
    blobs.current.clear();
    setUploads([]);
  }, []);

  return { uploads, problems, setProblems, add, remove, retry, clear, token };
}
