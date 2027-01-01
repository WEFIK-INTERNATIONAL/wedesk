# Putting WeDesk online for free

WeDesk already works on your own computer with nothing else installed (see [README.md](README.md)). This guide puts it on the internet without paying anything. [When clients come](#when-clients-come) says what to change later.

Everything after that is in the [handbook](docs/HANDBOOK.md): how WeDesk works, what has to be done and when, and what to do when something breaks. Shop owners and customers have a help page of their own at `https://wedesk.wefik.in/help`.

You create each account yourself. Nothing in this project creates or links one for you.

Limits and prices were checked on 24 December 2026. Look at the provider's page before you decide.

## What the free plans allow

| What | Plan | Free each month | When you go over |
| --- | --- | --- | --- |
| Website | Vercel Hobby | 1 million requests, 10 GB through the server, 4 hours of processor time | The whole site is paused. It does not come back by itself |
| Database and files | Supabase Free | 5 GB of downloads, 1 GB of files at any one time | One warning period, then files can no longer be sent or opened until the next month |
| Password emails | Resend | Optional, see step 5 | |

That is enough for about **2,500 jobs a month for all shops together**, if a job is around 1.5 MB and its files are opened once. Four shops with 25 jobs a day come close to it.

**Vercel's free plan is only for personal, non-commercial use.** Use it to build WeDesk and to test it with people you know. Move to the paid plan before a shop pays you and before you advertise it. Vercel decides what counts as business use and can stop a site that breaks this rule.

Keep a private note with the values you collect. **Never put them in a file that is committed. This repository is public**, and it has to stay public for now: Vercel's free plan cannot use a private repository that belongs to an organization.

## 1. Supabase: database and files

1. In [Supabase](https://supabase.com) create a project. Choose exactly the region **South Asia (Mumbai)**, not a general one like Europe or APAC. It cannot be changed later. For the database password use only letters and numbers, and nothing that can be guessed. Leave the Postgres type on the normal choice.
2. Click **Connect** at the top, choose **Transaction pooler** and copy the address (port `6543`). The address contains a placeholder in square brackets where the password belongs, such as `[YOUR-PASSWORD]`. Replace it, brackets included, with your password. This is `DATABASE_URL`.
3. Open **Storage** and create a bucket called `wedesk-private`. Keep **Public bucket off**.
4. In the Storage settings open **S3** and switch the S3 protocol on. Copy the endpoint and the region. Then create an access key and copy both of its parts at once, because the secret part is shown only once. This key opens every customer's file.
5. Under **Integrations, Data API**, switch the Data API off. WeDesk does not use it. (The tables are also locked against it.)

## 2. Two secrets

Run this twice. The first result is `APP_SECRET`, the second is `CRON_SECRET`.

```bash
openssl rand -hex 32
```

## 3. Vercel: the settings

1. If the project is not there yet: **Add New, Project**, and import `WEFIK-INTERNATIONAL/wedesk` from GitHub.
2. Fill in this list in a text editor:

   ```
   APP_URL=https://wedesk.wefik.in
   APP_SECRET=the first secret
   CRON_SECRET=the second secret
   DATABASE_URL=postgresql://postgres.abcd:PASSWORD@aws-0-ap-south-1.pooler.supabase.com:6543/postgres
   S3_ENDPOINT=https://YOUR-PROJECT.storage.supabase.co/storage/v1/s3
   S3_REGION=ap-south-1
   S3_BUCKET=wedesk-private
   S3_ACCESS_KEY_ID=from Supabase
   S3_SECRET_ACCESS_KEY=from Supabase
   CONTACT_EMAIL=you@example.com
   ```

   `CONTACT_EMAIL` is shown on the privacy and terms pages. Leave the line out if you do not want that.

3. In the project open **Settings, Environment Variables** and press **Add Environment Variable**. Copy the whole list and paste it into the **Key** field. Vercel makes one setting of each line. Choose **Production** only, because preview versions must not reach real customers' files. Save.
4. If the address is not connected yet: under **Settings, Domains** add `wedesk.wefik.in`. Vercel shows a `CNAME` value. Create a `CNAME` record named `wedesk` with that value where you manage the DNS of `wefik.in`.
5. Open **Deployments**, choose the newest one, and in its menu **Redeploy**. Settings only count from the next deployment on.

`APP_URL` goes into every QR code. Set it to the final address before anybody prints a poster.

The file `vercel.json` does the rest at every deployment, so there is nothing to click for it:

- It creates or updates the database tables.
- It runs the site in Mumbai, next to the database.
- It deletes expired files every 30 minutes. You can watch it under **Observability, Schedules**.
- The same job keeps Supabase awake. Supabase pauses a free project that gets fewer than a few requests a day for a week, and this one asks 48 times a day.

As a backup, GitHub asks the site too (`.github/workflows/awake.yml`). It is set to every hour, but GitHub leaves out some runs. When the site has a problem, GitHub emails the account that last changed that timetable. GitHub switches such jobs off after 60 days without any change in the repository. Then open **Actions, Keep Supabase awake** there and press **Enable workflow**.

## 4. Is it working?

Open `https://wedesk.wefik.in/api/health`. When everything is right it answers `{"ok":true}`. Otherwise it says in words what is wrong, for example that a setting is missing or a key is refused. Correct the value, redeploy, look again.

If the deployment itself fails, open it in Vercel. The reason is at the end of the build log.

## 5. Email for password reset (optional)

1. In [Resend](https://resend.com) add a domain such as `mail.wefik.in` and create the DNS records it shows you.
2. Create an API key. In Vercel add `RESEND_API_KEY` and `EMAIL_FROM`, for example `WeDesk <no-reply@mail.wefik.in>`, and redeploy.

Until then, a shop owner who forgets the password has to ask you. Put `DATABASE_URL` and `APP_URL` into a file called `.env.local` on your computer. This prints a link that works once, for one hour:

```bash
npm run reset-link -- owner@example.com
```

Afterwards put a `#` in front of `DATABASE_URL` in that file, or `npm run dev` on your computer works with the real database.

## 6. Printing with one press

Shops can install a free program on a Windows computer, or a free app on an Android phone, that prints a whole job when somebody presses Print. Both are downloaded from the shop's own page **Printer** in WeDesk. How they are built and kept up to date is in [printer/README.md](printer/README.md).

**Let the printer start at once.** This is optional, but do it before the first shop uses it:

1. In Supabase open **Project Settings, API Keys** and copy the **publishable** key. It starts with `sb_publishable_`. Never take the secret one.
2. In Vercel add it as `SUPABASE_PUBLISHABLE_KEY` for **Production** and redeploy. `/api/health` says so if it is the wrong key.

With this key a press on Print wakes the shop's computer or phone within a second. Without it printing works too, but the program has to ask every few seconds, and that uses up the free plan. Supabase's free plan lets 200 computers and phones listen at the same time.

**The key of the Android app.** Android installs an update only when it is signed with the same key as before, so the app has a key of its own that only you have. It was made on 30 December 2026 and lies in `~/wedesk-printer.jks` on your computer. Keep that file and its password in two safe places that are not the same computer: without them no installed app can ever be updated. A new version needs your signature again, with one command that [printer/README.md](printer/README.md#the-key-of-the-android-app) explains.

## 7. Before the first real shop

- [ ] `https://wedesk.wefik.in/api/health` answers `{"ok":true}`.
- [ ] The database password and the storage key were never in a chat or an email. If they were, [change them](#looking-after-it).
- [ ] Open a test shop. Its QR code shows `https://wedesk.wefik.in/s/...`.
- [ ] With a phone on mobile data, not your Wi-Fi: scan the code, send a PDF and a photo, get a number.
- [ ] On the shop's computer: the job arrives by itself with a sound. Print it. Press Ready. The phone turns green.
- [ ] On the phone press **Delete my files**. In Supabase Storage the folder of that job is gone.
- [ ] Next day: the test files are gone from Storage without anybody touching them.
- [ ] Open a second shop with another email. It sees nothing of the first.
- [ ] Try it on an old Android phone with a slow connection.
- [ ] On the shop owner's phone: log in, press **Switch on messages** and lock the phone. Send a job from another phone. The locked phone shows it. (An iPhone needs WeDesk on its home screen first: tap **Share**, then **Add to Home Screen**.)
- [ ] On the same phone open a job and press **Print**. The phone's share menu opens: choose your printer's app, or **Print** on an iPhone.
- [ ] Print the poster and scan it from two steps away.
- [ ] Somebody who speaks Hindi and somebody who speaks Bengali has read the customer pages.

Printing with one press, on a Windows computer with a real printer:

- [ ] Open **Printer** in WeDesk on that computer, download the program and install it. Windows warns, because the program has no paid signature: press **More info**, then **Run anyway**.
- [ ] The code in the program's window and the code in WeDesk are the same. Press **Accept**.
- [ ] Choose the printer for black and white and the one for colour, and print a test page on each. The thin frame on it is complete on all four sides.
- [ ] A job with two copies, one with both sides and one in colour come out as they should.
- [ ] Press Print on a phone that is not in the shop's Wi-Fi.
- [ ] Take the paper out and press Print. The job says so, and goes on by itself when the paper is back.
- [ ] Press Print, then Stop.
- [ ] Restart the computer. The program is there again without anybody opening it.

Printing with one press, on an Android phone with a Wi-Fi printer:

- [ ] Open **Printer** in WeDesk on that phone, download the app and install it. Android asks whether the browser may install apps. Allow it for this once.
- [ ] Open the app, tap **Connect to my shop** and allow notifications. Accept the phone in WeDesk. The printer appears by itself within half a minute. If it does not, add it by its address, which most printers show on their screen.
- [ ] Do the same tests as above. Do one of them half an hour after the phone's screen went dark. If nothing happens then, the app says which switch this phone needs.
- [ ] Restart the phone and press Print on another device.

Sending, opening and deleting files was tested on a real Supabase project on 28 December 2026, together with the database. The printing programs were tested on real Windows and on emulated phones with every Android version from 8 to 16, with pretend printers. Real phones and real printers were not.

## Looking after it

**Usage.** Look once a week. In Vercel open **Usage**: requests should stay under 1 million, Fast Origin Transfer under 10 GB and Active CPU under 4 hours a month. In Supabase open [your organization's usage](https://supabase.com/dashboard/org/_/usage): egress should stay under 5 GB. At about 70 percent it is time for the paid plans.

**What uses it up.** An open job list asks for news every 12 seconds while there is work, every 30 seconds when it is quiet and every 5 minutes while the shop is closed. That is 40,000 to 80,000 requests a month for each shop. One job, from scanning to payment, adds about 50. Its file counts once when it is sent and once when it is opened. Viewing and then printing is one download. A printing program adds about 30,000 requests a month for each shop when `SUPABASE_PUBLISHABLE_KEY` is set, and up to 200,000 when it is not. It asks once a minute, and only every five minutes at night: from an hour after closing until an hour before opening. So ask shops to set their opening hours.

**The Wi-Fi of the printer.** What goes to a printer over Wi-Fi is usually not encrypted, whether a computer, a phone or our app sends it. Tell shops to keep customers out of that Wi-Fi, or to give them the guest Wi-Fi that most routers have.

**The two printing programs.** They open files from strangers, so bring the part that draws PDF files up to date every few months. [printer/README.md](printer/README.md) says how. Windows warns when somebody opens the program for the first time, and a few Windows 11 computers refuse it. Both end when it is in the Microsoft Store. From 2027 on Google wants to know everybody who hands out an Android app outside its store, also in India, so you will have to register there with your name.

**Messages about new jobs.** They need no setup and cost nothing: Google, Apple, Mozilla and Microsoft deliver them. They are signed with a key made from `APP_SECRET`. If you ever change `APP_SECRET`, a phone gets messages again once its owner has opened the job list on it. Some Android phones hold messages back to save battery. Allowing the browser to run in the background, in the phone's battery settings, helps.

**Backups.** The free Supabase plan makes none. Save a copy every week. Take the *Session pooler* address (port `5432`) from **Connect**, and use version 17 or newer of the PostgreSQL tools, because Supabase runs version 17 and older tools refuse it:

```bash
pg_dump "SESSION-POOLER-ADDRESS" --schema=public --schema=drizzle --no-owner --no-privileges --file=wedesk-backup.sql
```

The file contains shop owners' and customers' details, so keep it private and delete old copies. Customers' files are left out on purpose. They are meant to disappear. The handbook says how to [bring a backup back](docs/HANDBOOK.md#make-a-backup-and-bring-it-back).

**A paused Supabase project.** This should not happen (see step 3), and Supabase sends an email about a week before. If it does, open the project in the dashboard and press **Resume project** within a year. Nothing is lost.

**Changing the database password or the storage key.** Do this if one of them was ever in a chat, an email or a screenshot, and in any case before the first real shop. The site is down for a few minutes during step 2, so choose a quiet hour and do not stop halfway. Vercel does not show the old values. Put the new ones straight into Vercel and nowhere else.

1. In Supabase open **Storage, S3** and create a new access key. Leave the old one for now. In Vercel open **Settings, Environment Variables**, press the three dots next to `S3_ACCESS_KEY_ID`, then **Edit**, and save the first part of the new key there. Do the same with `S3_SECRET_ACCESS_KEY` and the second part.
2. In Supabase click **Connect**, then **Reset database password**. Use at least 20 letters and numbers. Copy the address of the **Transaction pooler** again, as in step 1 of this guide. Save it in Vercel as `DATABASE_URL`, with the new password in place of the placeholder.
3. Redeploy. When `/api/health` answers `{"ok":true}`, delete the old access key in Supabase.

**Storage limits.** One shop may hold 200 MB of waiting files and all shops together 900 MB, just under the free 1 GB. Customers get a clear message when a limit is reached.

**Removing a shop.** A shop cannot be deleted while its files exist, so do it in this order in the SQL Editor:

```sql
update jobs set expires_at = now() - interval '1 hour'
where shop_id = (select id from shops where slug = 'shop-link');
```

In Vercel open **Observability, Schedules, cleanup** and press **Run Schedule**, or wait an hour. Then:

```sql
delete from jobs where shop_id = (select id from shops where slug = 'shop-link');
delete from shops where slug = 'shop-link' returning owner_id;
delete from users where id = 'THE-OWNER-ID-FROM-ABOVE';
```

## When clients come

Nothing has to be moved or programmed. The address, the QR codes, the logins and the files stay as they are.

1. **Vercel Pro**, $20 a month: **Settings, Billing, Upgrade**. Do this before the first shop pays you. If Vercel makes you create a new team instead, move the project there with **Settings, General, Transfer Project**. Its address and settings go with it.
2. **Supabase Pro**, $25 a month: **Organization, Billing**. You get a backup every day, 100 GB of files, 250 GB of downloads, and the project is never paused. Afterwards choose the **Micro** size in the project's compute settings. The plan's monthly credit covers it.
3. In Vercel add `TOTAL_STORAGE_MB` with `90000` and `SHOP_STORAGE_MB` with `2000`, then redeploy. These raise the storage limits above.

If money only allows one at first, take Vercel Pro, because its free plan does not allow business use.

### Before you charge money

- **A lawyer** should read the [terms](src/app/terms/page.tsx) and the [privacy page](src/app/privacy/page.tsx). Both are a start in plain language. The privacy page describes what the code does today. It should also name the companies that store the data for you.
- **India's data protection law** (DPDP Act 2023, Rules of November 2025). The main duties for businesses start on 13 May 2027: a clear notice, deletion when the purpose is over, and reporting a leak within 72 hours. WeDesk covers the notice and the deletion. Decide who reports a leak, and set `CONTACT_EMAIL`.
- **Aadhaar.** Ask customers for a masked Aadhaar where the full number is not needed.
- **Viruses.** WeDesk accepts only real PDF, JPG and PNG files and shows them in the browser's own protected viewer, but it does not scan them. Tell shops to keep Chrome up to date.

## Your own server instead of Vercel

A server in India with 1 GB of memory costs about $4 to $7 a month and has no rule against business use. On Ubuntu, install Node.js 24, git and [Caddy](https://caddyserver.com). Then:

1. Get the code and put the list from step 3 into a file called `.env.local` next to it:

   ```bash
   git clone https://github.com/WEFIK-INTERNATIONAL/wedesk.git
   ```

2. In that folder. Repeat this for every new version:

   ```bash
   npm ci && npm run db:migrate && npm run build
   ```

3. Keep it running with a file `/etc/systemd/system/wedesk.service`:

   ```ini
   [Service]
   WorkingDirectory=/home/ubuntu/wedesk
   ExecStart=/usr/bin/npm start
   User=ubuntu
   Restart=always
   [Install]
   WantedBy=multi-user.target
   ```

   ```bash
   sudo systemctl enable --now wedesk
   ```

4. Put Caddy in front. It fetches the HTTPS certificate by itself. In `/etc/caddy/Caddyfile`:

   ```
   wedesk.wefik.in {
       reverse_proxy localhost:3000 {
           header_up X-Real-IP {remote_host}
       }
   }
   ```

   The `X-Real-IP` line matters. The limits against abuse count by that address, so port 3000 must not be open to the internet.

5. Point the address at it: an `A` record named `wedesk` with the server's IP address.
6. Delete expired files every 15 minutes. Run `crontab -e` and add this line with your own secret:

   ```
   */15 * * * * curl -sf -X POST -H "Authorization: Bearer YOUR-CRON-SECRET" http://localhost:3000/api/cron/cleanup
   ```

Another file storage works too, as long as it is private and speaks S3, for example Cloudflare R2 (`S3_REGION=auto`). For a database from another provider with a certificate of its own, put that certificate into `DATABASE_CA`.
