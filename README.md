# WeDesk

A digital front desk for print shops, cyber cafes and online-service centres.

The shop puts one QR code on its counter. Customers scan it, send files or ask for a service, and get a 4-digit number. The shop works through one list of numbered jobs. Customers need no app, no account and no phone number, and their files delete themselves.

## Run it

You need [Node.js](https://nodejs.org) 24. Nothing else.

```bash
npm install
```

```bash
npm run dev
```

Open <http://localhost:3000>, type a shop name and open your shop. The database and the uploaded files live in a folder called `.data`, which is never committed. Delete that folder to start again.

To try it with a real phone, connect the phone to the same Wi-Fi and scan the QR code on your dashboard. It already points to your computer's Wi-Fi address.

**Putting it online** needs a database, private file storage and hosting. [SETUP.md](SETUP.md) shows how to do that on free plans, and what to change when clients come. This project never creates or links an account by itself.

## What is inside

| Who | Where | What |
| --- | --- | --- |
| Customer | `/s/shop-name` | Shop page, send files, services and charges, number slip, check a number. English, Hindi, Bengali |
| Shop | `/dashboard` | Jobs, history and cash totals, services, QR code and poster, settings |
| Visitor | `/` | What WeDesk is, with a working demo |

```
src/app          pages and API routes
src/components   screens: portal (customer), dashboard (shop), landing
src/lib          everything that decides something: jobs, cleanup, auth, prices, hours
src/lib/i18n     customer texts, one file per language
drizzle          database migrations
tests            run with npm test
```

Start reading at `src/lib/jobs.ts`. It holds the life of a job from upload to deletion.

## Rules that must stay true

- **The shop comes from the login, never from the request.** Every dashboard page and action starts with `requireShop()`.
- **An expired file cannot be opened,** even before its bytes are deleted. Every read goes through `openFile()`.
- **A file counts as deleted only when the storage confirms it is gone.** Failures are recorded and tried again.
- **Four digits are not a secret.** Looking up a number shows its status and nothing else.
- **Government fee and shop charge are never merged** into one figure.
- **The status colours mean status.** Yellow is new, blue is being worked on, green is ready, grey is done, pink is cancelled. Words always stand next to them.
- **Asking the server costs something.** Running out of the free plan stops the whole site. Pages ask less often when nothing happens (`src/lib/pace.ts`), an unchanged job list is not sent again (`queueStamp()`), and links wait for the tap (`src/components/link.tsx`).
- `src/app/privacy/page.tsx` describes what the code does. Change them together.

## Commands

| Command | What it does |
| --- | --- |
| `npm test` | Tests on a throwaway in-memory database |
| `npm run typecheck` and `npm run lint` | Code checks |
| `npm run build` | Production build |
| `npm run db:generate` | Writes a migration after you change `src/lib/db/schema.ts` |
| `npm run db:migrate` | Updates the database at `DATABASE_URL`. Vercel runs it at every deployment |
| `npm run reset-link -- owner@example.com` | Prints a password reset link for a shop owner |

The typeface is [Anek](https://github.com/EkType/Anek) by Ek Type, under the SIL Open Font License (`src/fonts/OFL.txt`).
