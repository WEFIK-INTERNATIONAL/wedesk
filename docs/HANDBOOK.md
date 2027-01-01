# 🟨 WeDesk handbook

For the people who run WeDesk. It says how everything hangs together, what has to be done and when, and what to do when something breaks.

| You are looking for | Go to |
| --- | --- |
| 🧑‍🔧 Help for a shop owner, step by step and with pictures | `https://wedesk.wefik.in/help` |
| 📱 Help for a customer, in English, Hindi and Bengali | the word **Help** at the bottom of every shop's page |
| 🚀 Putting the site online, settings, paid plans | [SETUP.md](../SETUP.md) |
| 🖨️ Building and publishing the two printing programs | [printer/README.md](../printer/README.md) |
| 🔥 Something is broken right now | [Something is broken](#-something-is-broken) |

> [!CAUTION]
> This repository is public. Never write a password, a key, the address of the database or anything about a customer into it, not even for a minute. What was public once has to be [changed](#a-secret-has-leaked).

**What the colours mean in this handbook**

| | |
| --- | --- |
| 🟢 | All is well, or it can wait |
| 🟡 | Do it today |
| 🔴 | Do it now. Shops or customers feel it |

**Contents:** [How it works](#-how-it-works) · [Accounts](#-accounts) · [Settings](#-settings) · [What runs by itself](#-what-runs-by-itself) · [What you have to do](#-what-you-have-to-do) · [Something is broken](#-something-is-broken) · [Recipes](#-recipes) · [Limits](#-limits) · [Somebody new](#-somebody-new-joins)

---

## 🧩 How it works

```mermaid
flowchart LR
  C["📱 Customer's phone<br/>scans the code"]:::yellow
  O["💻 Shop owner<br/>phone or computer"]:::blue
  P["🖨️ WeDesk Printer<br/>on Windows or Android"]:::blue
  V["Vercel<br/>the website"]:::ink
  D[("Supabase<br/>database")]:::green
  S[("Supabase<br/>file storage")]:::green
  R["Supabase Realtime"]:::green
  N["Google, Apple,<br/>Mozilla, Microsoft"]:::grey
  C -- "files, requests" --> V
  O -- "job list, prices" --> V
  P -- "asks for work" --> V
  V --- D
  V --- S
  V -- "look now" --> R --> P
  V -- "empty message" --> N --> O
  classDef yellow fill:#ffd42a,stroke:#17181c,color:#17181c
  classDef blue fill:#8ec5ff,stroke:#17181c,color:#17181c
  classDef green fill:#5fd98b,stroke:#17181c,color:#17181c
  classDef grey fill:#cfd5dc,stroke:#17181c,color:#17181c
  classDef ink fill:#17181c,stroke:#17181c,color:#ffffff
```

- Everything goes through the website. Only the website can open the database and the files.
- The printing program asks the website for work. Nobody can reach a shop's computer from outside.
- The messages to printers and phones are empty. Whoever reads them learns nothing.

**The life of a job.** The paper colours are the same on every screen.

```mermaid
flowchart LR
  U["Uploading"]:::white --> N["New"]:::yellow --> P["Printing"]:::blue --> R["Ready"]:::green --> D["Done"]:::grey --> G["Files deleted"]:::white
  N --> X["Cancelled"]:::pink
  R --> E["Not collected"]:::pink
  classDef white fill:#ffffff,stroke:#17181c,color:#17181c
  classDef yellow fill:#ffd42a,stroke:#17181c,color:#17181c
  classDef blue fill:#8ec5ff,stroke:#17181c,color:#17181c
  classDef green fill:#5fd98b,stroke:#17181c,color:#17181c
  classDef grey fill:#cfd5dc,stroke:#17181c,color:#17181c
  classDef pink fill:#ffb3c0,stroke:#17181c,color:#17181c
```

| Folder | What is in it |
| --- | --- |
| `src/app/` | The pages and the addresses under `/api/` |
| `src/components/` | What the pages are made of: `portal/` for customers, `dashboard/` for shops, `landing/` for the home page, `help/` for the help |
| `src/lib/` | The rules. Jobs in `jobs.ts`, printing in `printing.ts`, deleting in `cleanup.ts`, all limits in `limits.ts` |
| `src/lib/i18n/` | What customers read, one file for each language |
| `drizzle/` | The changes of the database, in order. Never edit an old one |
| `printer/` | The two printing programs |
| `scripts/`, `tests/` | Small tools, and what `npm test` checks |
| `docs/superpowers/` | Why printing with one press was built the way it is |

## 🔑 Accounts

Every account needs two-step login, and at least two people should be able to get into each.

| Where | What for | If nobody can log in any more |
| --- | --- | --- |
| **GitHub**, `WEFIK-INTERNATIONAL/wedesk` | The code. A push to `main` changes the live site | 🔴 The site runs on, but nothing can be repaired |
| **Vercel** | Runs the website and holds all settings | 🔴 No new versions, no settings |
| **Supabase** | Database and files | 🔴 No backup, no new keys |
| **DNS of `wefik.in`** | Leads `wedesk.wefik.in` to Vercel | 🔴 Every printed QR code depends on it |
| **Resend**, if it is set up | Emails for a new password | 🟡 Make the links [by hand](#a-shop-owner-forgot-the-password) |

The **key of the Android app** is not an account but a file with a password. Without both of them no installed app can ever be updated. Only the owner of WeDesk has them. [More](../printer/README.md#the-key-of-the-android-app)

> [!WARNING]
> The address `wedesk.wefik.in` is in every QR code that shops have printed. If it is lost or changed, all of these posters are worthless.

## 🔧 Settings

They are in Vercel under **Settings, Environment Variables**, for **Production** only. A change counts from the next deployment on, so press **Redeploy** afterwards. How to get each value is in [SETUP.md](../SETUP.md).

| Name | What it is | 🔒 | Without it |
| --- | --- | --- | --- |
| `APP_URL` | The address of the site. It goes into QR codes and emails | | No shop works |
| `APP_SECRET` | Signs the messages to phones and hides internet addresses | 🔒 | No shop works |
| `CRON_SECRET` | Lets only Vercel start the cleaning | 🔒 | No shop works |
| `DATABASE_URL` | Address and password of the database | 🔒 | No shop works |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET` | Where the files are | | No shop works |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | The key to all files | 🔒 | No shop works |
| `SUPABASE_PUBLISHABLE_KEY` | Wakes the printing programs within a second | | Printing starts up to 20 seconds later, and the free plan is used up faster |
| `CONTACT_EMAIL` | Stands on the help, privacy and terms pages | | They show `wefik.in` instead |
| `RESEND_API_KEY`, `EMAIL_FROM` | Emails for a new password | 🔒 | You make the links [by hand](#a-shop-owner-forgot-the-password) |
| `SHOP_STORAGE_MB`, `TOTAL_STORAGE_MB` | How many MB may wait, in one shop and in all | | 200 and 900, which fits the free plan |
| `DATABASE_CA` | The certificate of another database provider | | Right for Supabase |

🔒 is secret. `APP_SECRET` can be changed at any time: nobody is logged out, and phones get messages again as soon as their owner has opened the job list.

## ⏰ What runs by itself

| What | When | Where to see it |
| --- | --- | --- |
| The site is built and goes live | After every push to `main` | Vercel, **Deployments** |
| The database gets its changes | Before every build | At the start of the build log |
| Expired files and old jobs are deleted | Every 30 minutes, and now and then while people use the site | Vercel, **Observability, Schedules, cleanup** |
| Supabase is kept awake | With the cleaning. GitHub asks as well, about every hour | GitHub, **Actions, Keep Supabase awake** |
| Both printing programs are built and tried out | When something changes that belongs to printing. It takes up to an hour | GitHub, **Actions, Printing programs** |
| WeDesk Printer for Windows updates itself | Within minutes after a new version is live, when nothing is printing | |

When the cleaning fails for a file, it tries again after 2, 4, 8 minutes and so on, at least every 6 hours. Nobody can open an expired file in the meantime.

## ✅ What you have to do

**Every week**

- [ ] Open `https://wedesk.wefik.in/api/health`. It says `{"ok":true}`.
- [ ] Look at the [usage](../SETUP.md#looking-after-it) in Vercel and Supabase. 🟡 from 70 percent on: time for the paid plans.
- [ ] Make a [backup](#make-a-backup-and-bring-it-back).

**Every three months**

- [ ] Bring the part that opens PDF files in both printing programs [up to date](../printer/README.md#pdfium).
- [ ] Run `npm outdated` and bring the site's own parts up to date. Then `npm test`.
- [ ] Read the papers in the ready-made services again (`src/lib/templates.ts`). Rules change.
- [ ] Try to bring a backup back, on a computer of your own.

**Before the first real shop, and before you take money**

- [ ] The lists in SETUP.md: [before the first real shop](../SETUP.md#7-before-the-first-real-shop) and [before you charge money](../SETUP.md#before-you-charge-money).

---

## 🔥 Something is broken

```mermaid
flowchart TD
  A{"Open<br/>/api/health"}:::yellow
  A -- "does not open" --> B["Vercel: is the project paused,<br/>or has the last deployment failed?"]:::pink
  A -- "ok: false" --> C["Find its sentence<br/>in the first table"]:::pink
  A -- "ok: true" --> D{"Who has<br/>the problem?"}:::yellow
  D -- "one shop or customer" --> E["/help has the answer.<br/>Send its address"]:::green
  D -- "everybody" --> F{"Did it start with<br/>a deployment?"}:::yellow
  F -- "yes" --> G["Go back to the<br/>version before"]:::pink
  F -- "no" --> H["Second table,<br/>then Vercel's Logs"]:::blue
  classDef yellow fill:#ffd42a,stroke:#17181c,color:#17181c
  classDef blue fill:#8ec5ff,stroke:#17181c,color:#17181c
  classDef green fill:#5fd98b,stroke:#17181c,color:#17181c
  classDef pink fill:#ffb3c0,stroke:#17181c,color:#17181c
```

### What /api/health says

| It says | What to do |
| --- | --- |
| 🟢 `{"ok":true}` | The settings, the database and the files are fine |
| 🔴 These settings are missing: … | Add them in Vercel and redeploy |
| 🔴 … must have at least 32 characters. | Make a new one with `openssl rand -hex 32` |
| 🔴 APP_URL must be the whole address and nothing after it, like https://wedesk.wefik.in | Take away what stands behind the address |
| 🔴 The database has no tables yet. Deploy again, or run npm run db:migrate. | Redeploy. If it stays, read the start of the build log |
| 🔴 The database's certificate is not accepted. Remove DATABASE_CA for Supabase, or give the right one. | Delete `DATABASE_CA` and redeploy |
| 🔴 DATABASE_URL has a wrong user or password, or the Supabase project is paused. | Open Supabase. Is there a button **Resume project**? Press it. Otherwise [set the password again](../SETUP.md#looking-after-it) |
| 🔴 The database cannot be reached. Check the address in DATABASE_URL. | Copy the address of the **Transaction pooler** again, port `6543`. If it is right, look at `https://status.supabase.com` |
| 🔴 The file storage has no bucket with the name in S3_BUCKET. | In Supabase open **Storage**. The bucket is called `wedesk-private` |
| 🔴 The file storage refuses the keys. Check S3_REGION, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY. | [Make a new key](../SETUP.md#looking-after-it) |
| 🔴 The file storage cannot be reached. Check S3_ENDPOINT. | Copy it again from **Storage, S3** |
| 🟡 SUPABASE_PUBLISHABLE_KEY must be the publishable key, which starts with sb_publishable_. Never put a secret key there. | Somebody put the wrong key there. If it was a secret one, [change that too](#a-secret-has-leaked) |
| 🟡 SUPABASE_PUBLISHABLE_KEY is not accepted. Copy it again from the same Supabase project. | Copy it again from **Project Settings, API Keys** |

### What people see

| What happens | Why | What to do |
| --- | --- | --- |
| 🔴 Nothing opens, and the page says `DEPLOYMENT_PAUSED` | The free plan of Vercel is used up | Take [Vercel Pro](../SETUP.md#when-clients-come), or wait until the plan allows it again, up to 30 days. Then press **Resume Project** in Vercel. It does not come back by itself |
| 🔴 It broke right after a push | The new version has a fault | [Go back to the version before](#go-back-to-the-version-before) |
| 🟡 A deployment failed | The site still shows the version before | Open it in Vercel. The reason is at the end of the build log |
| 🔴 Customers everywhere read “The shop cannot take more files right now” | The files of all shops fill the space | [See who uses it](#see-how-much-space-is-used). Then run the cleaning by hand, or take [Supabase Pro](../SETUP.md#when-clients-come) |
| 🔴 Files can no longer be sent or opened, anywhere | Supabase's free plan is used up | Take Supabase Pro, or wait for the next month |
| 🟡 Printing starts late, in all shops | `SUPABASE_PUBLISHABLE_KEY` is missing, or more than 200 programs are connected | Set it, or take Supabase Pro |
| 🟡 No shop gets messages on the phone | `APP_SECRET` was changed | Each owner opens the job list once |
| 🟡 “This site cannot send email yet” | Resend is not set up | [Make a link by hand](#a-shop-owner-forgot-the-password) |
| 🟡 “Too many tries”, for a whole office | They share one internet address | Wait 15 minutes, or [clear the counter](#too-many-tries-and-no-time-to-wait) |
| 🟡 One shop has a problem | | Look for it on `/help` and send the address of the answer, such as `https://wedesk.wefik.in/help#paper` |

### GitHub or Vercel sent an email

| The email says | What to do |
| --- | --- |
| 🔴 **Keep Supabase awake** has failed | Open `/api/health`. If it is fine now, it was a short outage |
| 🟢 **Keep Supabase awake** was switched off | GitHub does this after 60 days without a change. Open **Actions** and press **Enable workflow** |
| 🟡 **Printing programs** has failed | The programs that shops have installed are not touched. Open the run. Now and then only the pretend phone broke: press **Re-run failed jobs**. Otherwise repair it before you publish a new version |
| 🔴 Vercel or Supabase: close to a limit | Take the paid plan before it is reached |

### What the log says

In Vercel open the project and **Logs**. The free plan keeps them only for a short time, so look soon.

| It begins with | Meaning |
| --- | --- |
| `Database check failed` / `Storage check failed` | The exact reason behind a sentence of `/api/health` |
| `Could not delete file` | The storage did not delete a file. It is tried again. 🔴 if it goes on for a day, because customers were promised that it goes |
| `Cleanup failed` | The whole cleaning stopped. Usually the database was away |
| `Reset email failed` | Resend refused the email. Is the address in `EMAIL_FROM` from a domain that Resend knows? |
| `A push service did not take the message` | One phone could not be reached |
| `The shop's computer could not be woken` | Supabase Realtime did not answer. Printing still works, a little later |
| `Request failed` | 🟡 A fault of ours. The lines below it say where |

---

## 🍳 Recipes

The parts marked `sql` go into the **SQL Editor** in Supabase. Look twice before you press **Run**: there is no undo.

### Go back to the version before

1. In Vercel open **Deployments** and choose **Instant Rollback** in the menu of the version before the live one. It takes seconds. The free plan can go back by one version only.
2. Repair the fault in the code and push it.
3. In Vercel press **Undo Rollback**, or promote the new version. **Until then no push goes live.**

> [!NOTE]
> The database does not go back. That is why a change should only ever add tables and columns. Remove old ones in a later version.

### A shop owner forgot the password

Put `DATABASE_URL` and `APP_URL` into a file called `.env.local` on your computer. This prints a link that works once, for one hour:

```bash
npm run reset-link -- owner@example.com
```

Send it only to somebody you know to be the owner. Afterwards put a `#` in front of `DATABASE_URL`, or `npm run dev` works with the real database.

### A shop owner wants another email address

There is no button for it. Make sure that it is really the owner, then:

```sql
update users set email = lower('new@example.com') where email = lower('old@example.com') returning email;
```

### Too many tries, and no time to wait

This starts all counters against abuse again. It harms nobody.

```sql
delete from limits where key like 'login:%' or key like 'register:%' or key like 'forgot:%' or key like 'password:%';
```

### See how much space is used

```sql
select s.slug, count(*) as files, pg_size_pretty(sum(f.size)) as space
from files f join shops s on s.id = f.shop_id
where f.deleted_at is null group by s.slug order by sum(f.size) desc limit 20;
```

To delete what has expired right now, open **Observability, Schedules, cleanup** in Vercel and press **Run Schedule**.

### Files that cannot be deleted

```sql
select id, delete_attempts, delete_error, retry_at from files
where deleted_at is null and delete_error is not null order by delete_attempts desc limit 20;
```

The column `delete_error` says why. Nearly always it is the key of the storage. When it is right again, the files go by themselves.

### Make a backup, and bring it back

The free plan of Supabase makes none. Take the address of the **Session pooler** (port `5432`) from **Connect**, and version 17 or newer of the PostgreSQL tools:

```bash
pg_dump "SESSION-POOLER-ADDRESS" --schema=public --schema=drizzle --no-owner --no-privileges --file=wedesk-backup.sql
```

It holds the details of shops and customers, so keep it private and delete old ones. Customers' files are left out on purpose.

To bring it back, take a **new, empty** Supabase project and its address:

```bash
psql "NEW-SESSION-POOLER-ADDRESS" --file=wedesk-backup.sql
```

One error is normal: `schema "public" already exists`. Then put the new values into Vercel as in [SETUP.md](../SETUP.md#3-vercel-the-settings) and redeploy. If the files are gone as well, tell WeDesk, or shops will press on files that do not open:

```sql
update files set remove_at = now() where deleted_at is null;
```

This was tried out on 1 January 2027 with the database that Supabase uses.

### A secret has leaked

It was in a chat, an email, a screenshot or a commit. Deleting it there does not help.

| Secret | What a stranger can do with it | What to do |
| --- | --- | --- |
| 🔴 `DATABASE_URL` | Read and change everything | [Change the password](../SETUP.md#looking-after-it) now |
| 🔴 `S3_ACCESS_KEY_ID` with `S3_SECRET_ACCESS_KEY` | Open every customer's file | [Make a new key](../SETUP.md#looking-after-it) and delete the old one now |
| 🔴 A secret key of Supabase | Everything | Replace it in **Project Settings, API Keys** |
| 🔴 The key of the Android app and its password | Make an update that phones accept | Tell the owner. A new key means that every shop installs the app again |
| 🟡 `RESEND_API_KEY` | Send emails in our name | Delete it in Resend and make a new one |
| 🟡 `APP_SECRET`, `CRON_SECRET` | Little | Make new ones with `openssl rand -hex 32` and redeploy |
| 🟢 `SUPABASE_PUBLISHABLE_KEY` | Nothing. It is made for everybody's eyes | |

If somebody may have seen customers' details, the law asks for more than a new key. [SETUP.md](../SETUP.md#before-you-charge-money) says what and how fast.

### Remove a shop, or a customer's details

- **A shop:** the steps are in [SETUP.md](../SETUP.md#looking-after-it). The order matters, because files have to go first.
- **A customer's files:** the customer can do it on the page with the number, and the shop can do it in the job.
- **A customer's name, number and note, before the 30 days are over:**

```sql
update jobs set customer_name = '', customer_phone = '', note = ''
where code = '4821' and shop_id = (select id from shops where slug = 'shop-link') returning code, status, submitted_at;
```

### Change something on the site

You need Node.js 24. Nothing else: without settings WeDesk uses a small database of its own in the folder `.data`.

```bash
npm install && npm run dev
```

Before you push:

```bash
npm test && npm run typecheck && npm run lint && npm run build
```

> [!IMPORTANT]
> A push to `main` is live a few minutes later. If it changes the database, edit `src/lib/db/schema.ts`, run `npm run db:generate` and commit the new file in `drizzle/` together with it.

### Change a word or a button

The help has to change with it. `npm test` says so when the help names a button that is called something else now.

- What shop owners read in the help is in `src/lib/help.ts`, what customers read in `src/lib/help-customer.ts`.
- The pictures with the red numbers are made by a script, which also walks through all the steps. Run it between 9 in the morning and 9 in the evening:

```bash
npm install --no-save playwright && npx playwright install chromium && npm run build && node scripts/help-pictures.mjs
```

### Add a language

Copy `src/lib/i18n/en.ts`, translate it, and list it in `src/lib/i18n/index.ts`, in `src/lib/i18n/common.ts` and under `LANGUAGES` in `src/lib/validate.ts`. Then run `npm run typecheck`. It names every place that is still missing, such as the poster and the customers' help.

### Publish a new printing program

Everything is in [printer/README.md](../printer/README.md#changing-them). The Android app needs the signature of the owner.

---

## 📏 Limits

| What | How much | Where to change it |
| --- | --- | --- |
| Files | PDF, JPG, PNG. 10 MB each, 5 in a job, 25 MB together | `src/lib/limits.ts` |
| Copies, length of a note | 20, 300 letters | `src/lib/limits.ts` |
| Files that wait | 200 MB in one shop, 900 MB in all | `SHOP_STORAGE_MB`, `TOTAL_STORAGE_MB` |
| Files not sent | Cannot be used after an hour without a change, and are deleted soon after | `src/lib/jobs.ts` |
| Files not collected | 12 to 72 hours, the shop chooses. 24 at first | `src/lib/validate.ts` |
| Files of finished jobs | 0 to 48 hours, the shop chooses. 24 at first | `src/lib/validate.ts` |
| Jobs without their files, requests for a service | 30 days | `src/lib/cleanup.ts`, `src/lib/jobs.ts` |
| Services in one shop | 100 | `src/app/dashboard/services/actions.ts` |
| Login, in 15 minutes | From one connection 10 tries for one email and 30 in all. From everywhere 200 for one email | `src/app/(account)/actions.ts` |
| New shops | 10 from one connection in an hour | `src/app/(account)/actions.ts` |
| Jobs from customers | 60 from one connection in 10 minutes, for each shop | `src/app/api/s/` |
| Staying logged in | 30 days after the last use | `src/lib/auth.ts` |
| Code to connect a printer | Once, for 15 minutes | `src/lib/computers.ts` |
| Printing by itself | 20 pages, and fewer than 15 jobs that wait to be collected | `src/lib/printer.ts` |
| A print that gets no answer | Given up after 10 minutes | `src/lib/printing.ts` and both programs |

## 👋 Somebody new joins

- [ ] Give access to GitHub, Vercel and Supabase, each with a login of their own and two-step login.
- [ ] They open a test shop on `https://wedesk.wefik.in/register`, send themselves a file and print it.
- [ ] They read this handbook, then `/help`, then [SETUP.md](../SETUP.md).
- [ ] They run the site on their own computer and change one word, without pushing.

**When somebody leaves:** take the access away, and change the [database password and the storage key](../SETUP.md#looking-after-it) if they knew them.

**Words we use**

| Word | Meaning |
| --- | --- |
| Shop | One login, one page, one QR code |
| Job | What a customer sent: files to print, or a request for a service |
| Number | The four digits of a job. It is free again when the files are deleted |
| Slip | A job in the list. Also the page with the number that can be printed before a job |
| By hand | Printing with the browser's own window or the phone's share menu |
| WeDesk Printer | Our program for Windows and our app for Android |
