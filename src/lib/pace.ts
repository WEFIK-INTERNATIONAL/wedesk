/**
 * How long a page waits before it asks the server for news again: often right after something happened, then
 * less and less. Every question counts towards the free hosting plan, and running out stops the whole site.
 */
export const pace = (quietMs: number, shortest: number, longest: number) => Math.min(longest, Math.max(shortest, quietMs / 30));
