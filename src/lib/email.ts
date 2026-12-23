/**
 * Email is optional. Until it is set up nothing is sent, and the pages say so. APP_URL is part of being set up:
 * a link built from the request instead could be made to point at somebody else's site.
 */
export const emailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM && process.env.APP_URL);

export async function sendResetLink(to: string, link: string) {
  if (!emailReady()) {
    // On your own machine the link in the terminal is all you need. Never log it on a live server.
    if (process.env.NODE_ENV !== "production") console.log(`\nPassword reset link for ${to}:\n${link}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to,
      subject: "Reset your WeDesk password",
      text: `Someone asked to reset the password for your WeDesk shop.\n\nChoose a new password here. The link works once, for one hour:\n${link}\n\nIf this was not you, ignore this email. Your password has not changed.`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}`);
}
