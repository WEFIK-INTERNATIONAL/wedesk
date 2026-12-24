import type { ReactNode } from "react";

/** A counter token with bites at the tear line, and the W from our own typeface. */
export function Mark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path fill="#ffd42a" d="M12 3h40a9 9 0 0 1 9 9v13.5a6.5 6.5 0 0 0 0 13V52a9 9 0 0 1-9 9H12a9 9 0 0 1-9-9V38.5a6.5 6.5 0 0 0 0-13V12a9 9 0 0 1 9-9Z" />
      <path fill="#17181c" d="M16.4 45.19 10 18.81H18.54L21.85 35.78L22.32 38.19H22.77L23.29 35.78L26.78 19.56H37.2L40.69 35.76L41.2 38.19H41.66L42.13 35.8L45.46 18.81H54L47.6 45.19H36L33.01 30.43L32.21 26.39H31.77L30.95 30.43L27.98 45.19Z" />
    </svg>
  );
}

export function Logo({ className = "", children }: { className?: string; children?: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Mark className="size-8" />
      <span className="flex items-baseline gap-1.5 leading-none">
        <span className="wide text-lg leading-none">WeDesk</span>
        {children}
      </span>
    </span>
  );
}

/** The mark of the company behind WeDesk, exactly as on wefik.in. */
export function WefikMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 155.41 89.43" className={className} aria-hidden="true">
      <path fill="#a3e635" d="M116.72,89.43l-1.61-0.92L75.3,65.68L37.2,86.14c-1.91,1.02-4.28,0.16-5.08-1.85L9.34,27.6L0.28,5.05C-1.11,1.59,3-1.46,5.91,0.86L60.8,44.65L82.4,61.87l32.83,26.37L116.72,89.43z" />
      <path fill="#51731a" d="M149.72,0.47c3.21-1.73,6.81,1.56,5.37,4.92l-13.3,31l-19.48,47.96c-0.99,2.44-4.08,3.19-6.08,1.48L91.49,64.67l-23.72-20.2L149.72,0.47z" />
    </svg>
  );
}
