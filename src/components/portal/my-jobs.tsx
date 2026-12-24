"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { useWords } from "@/components/words";
import type { CustomerJob } from "@/lib/jobs";
import { PAPER } from "@/lib/status";
import { recall, forget } from "./memory";
import { statusText } from "./status-text";

/** Cancelled, or collected and its files deleted since. Regular customers should not scroll past last week's numbers. */
const over = (job: CustomerJob) => ["cancelled", "expired"].includes(job.status) || (job.status === "completed" && Date.parse(job.expiresAt) < Date.now());

/** Somebody who scans the code a second time wants to know about the first time. */
export function MyJobs({ slug }: { slug: string }) {
  const { say } = useWords();
  const [jobs, setJobs] = useState<(CustomerJob & { token: string })[]>([]);

  useEffect(() => {
    let live = true;
    Promise.all(
      recall(slug)
        .slice(0, 4)
        .map(async (token) => {
          const res = await fetch(`/api/s/${slug}/jobs/${token}`).catch(() => null);
          if (res?.status === 404) forget(slug, token);
          return res?.ok ? { ...((await res.json()) as CustomerJob), token } : null;
        }),
    ).then((found) => {
      if (live) setJobs(found.filter((j) => j !== null && !over(j)) as typeof jobs);
    });
    return () => {
      live = false;
    };
  }, [slug]);

  if (!jobs.length) return null;
  return (
    <section aria-label={say("my_numbers")} className="animate-arrive">
      <h2 className="mb-2 text-sm font-semibold text-soft">{say("my_numbers")}</h2>
      <ul className="space-y-2">
        {jobs.map((job) => (
          <li key={job.token}>
            <Link href={`/s/${slug}/job/${job.token}`} className={`slip flex paper-${PAPER[job.status]}`}>
              <span className="stub-left digits flex items-center bg-(--paper) px-4 py-4 text-2xl">{job.code}</span>
              <span className="stub-right flex flex-1 items-center justify-between gap-2 bg-white py-3 pr-3 pl-4 font-semibold">
                {statusText(say, job.kind, job.status)}
                <Icon name="next" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
