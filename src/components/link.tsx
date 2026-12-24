"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { createPortal } from "react-dom";

/** A tap has been heard and the page is on its way. On a slow phone that takes a second or two. */
function Waiting() {
  const { pending } = useLinkStatus();
  return pending && createPortal(<span className="waiting-bar" aria-hidden="true" />, document.body);
}

/**
 * A link that waits for the tap. Next.js would ask the server for every page a visible link points to: 29 pages
 * nobody opened, on a shop page with 20 services. Each of those counts towards the free hosting plan.
 */
export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return (
    <NextLink prefetch={false} {...props}>
      {children}
      <Waiting />
    </NextLink>
  );
}
