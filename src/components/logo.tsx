/** A counter token with bites at the tear line, and the W from our own typeface. */
export function Mark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path fill="#ffd42a" d="M12 3h40a9 9 0 0 1 9 9v13.5a6.5 6.5 0 0 0 0 13V52a9 9 0 0 1-9 9H12a9 9 0 0 1-9-9V38.5a6.5 6.5 0 0 0 0-13V12a9 9 0 0 1 9-9Z" />
      <path fill="#17181c" d="M16.4 45.19 10 18.81H18.54L21.85 35.78L22.32 38.19H22.77L23.29 35.78L26.78 19.56H37.2L40.69 35.76L41.2 38.19H41.66L42.13 35.8L45.46 18.81H54L47.6 45.19H36L33.01 30.43L32.21 26.39H31.77L30.95 30.43L27.98 45.19Z" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Mark className="size-8" />
      <span className="wide text-lg leading-none">WeDesk</span>
    </span>
  );
}
