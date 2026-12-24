/** How to reach the people who run this site: CONTACT_EMAIL, or the company's website until that is set. */
export function ContactLink() {
  const email = process.env.CONTACT_EMAIL;
  return (
    <a className="link" href={email ? `mailto:${email}` : "https://www.wefik.in"}>
      {email || "wefik.in"}
    </a>
  );
}
