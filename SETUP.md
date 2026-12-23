# Putting WeDesk online

WeDesk already works on your own computer with nothing else installed (see [README.md](README.md)). This guide adds what a real website needs. Nothing in this project creates or links an account for you. You do each step yourself, in this order.

Prices and limits below were checked in December 2026. Look at the provider's page before you decide.

## What you will add

| What | Why | Suggestion | Cost |
| --- | --- | --- | --- |
| Database | Shops, logins, jobs | Supabase | Free plan is enough to try |
| File storage | Customers' files, private | Supabase Storage, same project | Free plan is enough to try |
| Hosting | Runs the website | Vercel Pro, or one small server | About $20 a month, or $4 to $7 |
| Address | `wedesk.wefik.in` | The DNS of `wefik.in` | Free |
| Cleanup timer | Deletes expired files when nobody is on the site | Supabase Cron | Free |
| Email | Password reset | Resend | Free, optional |

Two things to know first:

- **Vercel's free plan is not allowed for this.** Its terms limit the Hobby plan to personal, non-commercial use. WeDesk is a business product, so use Pro or your own server.
- **Supabase's free plan is for a trial.** It allows 1 GB of files and 5 GB of downloads a month. Every time a shop views or prints a file, it is downloaded once. With 1 MB files opened twice, that is about 2,500 jobs a month for all shops together. A free project also pauses after a week without use and has no backups. Move to a paid plan before real shops depend on it.

Keep a private note with the values you collect. **Never put them in a file that is committed. This repository is public.**

## 1. Database

1. In [Supabase](https://supabase.com) create a project. Choose the region **South Asia (Mumbai)**. It cannot be changed later. For the database password use only letters and numbers, because other characters have to be encoded in the address.
2. Click **Connect** at the top and copy the **Transaction pooler** address (port `6543`). Put your password into it. This is `DATABASE_URL`.
3. Go to **Database settings, SSL Configuration** and download the certificate. Open it in a text editor. The whole text, from `-----BEGIN CERTIFICATE-----` to `-----END CERTIFICATE-----`, is `DATABASE_CA`. Without it the connection is refused, because WeDesk checks that it is really talking to your database.
4. On your computer, copy `.env.example` to `.env.local` and fill in these two:

   ```
   DATABASE_URL=postgresql://postgres.abcd:PASSWORD@aws-0-ap-south-1.pooler.supabase.com:6543/postgres
   DATABASE_CA="-----BEGIN CERTIFICATE-----
   ...
   -----END CERTIFICATE-----"
   ```

5. Create the tables:

   ```bash
   npm run db:migrate
   ```

   It should answer `Database is up to date.`
6. In **Project Settings, Data API**, switch the Data API off. WeDesk does not use it. (The tables are also locked against it, in case it is ever switched on.)

After this, `npm run dev` on your computer uses the real database too. To go back to the built-in one, put a `#` in front of `DATABASE_URL`.

## 2. File storage

1. In the same project open **Storage** and create a bucket called `wedesk-private`. Keep **Public bucket off**. Limit the file size to `2 MB` and the type to `application/octet-stream`: WeDesk stores every file in 1 MB pieces.
2. In **Storage settings** switch on the **S3 protocol** and create an access key.
3. Note these five values:

   ```
   S3_ENDPOINT=https://YOUR-PROJECT.storage.supabase.co/storage/v1/s3
   S3_REGION=ap-south-1
   S3_BUCKET=wedesk-private
   S3_ACCESS_KEY_ID=...
   S3_SECRET_ACCESS_KEY=...
   ```

   Copy the endpoint and region from the page instead of typing them. This key opens every customer's file, so it belongs in your hosting settings and nowhere else.

Any private S3-type bucket works the same way, for example Cloudflare R2 (`S3_REGION=auto`), which does not charge for downloads.

## 3. Two secrets

Run this twice. The first result is `APP_SECRET`, the second is `CRON_SECRET`.

```bash
openssl rand -hex 32
```

## 4. Hosting

These are all the values the site needs:

```
APP_URL=https://wedesk.wefik.in
APP_SECRET   CRON_SECRET
DATABASE_URL   DATABASE_CA
S3_ENDPOINT   S3_REGION   S3_BUCKET   S3_ACCESS_KEY_ID   S3_SECRET_ACCESS_KEY
CONTACT_EMAIL            (optional, shown on the privacy page)
RESEND_API_KEY   EMAIL_FROM   (optional, step 7)
```

`APP_URL` goes into every QR code. Set it to the final address before anybody prints a poster. If something required is missing, the site refuses to start and the log names what is missing.

### Choice A: Vercel Pro

1. **Add New, Project**, and import `WEFIK-INTERNATIONAL/wedesk` from GitHub. Do not deploy yet.
2. Under **Environment Variables** add the values above for **Production** only. Preview versions must not reach real customers' files.
3. Under **Settings, Functions** choose the region **Mumbai (bom1)**, next to your database. The default is in the USA and makes every click slow.
4. Deploy. After changing a value later, deploy again.

### Choice B: one small server

A server in India with 1 GB of memory is enough to start. On Ubuntu, install Node.js 22 or newer, git and [Caddy](https://caddyserver.com), then:

1. Get the code and put the values above into a file called `.env.local` next to it:

   ```bash
   git clone https://github.com/WEFIK-INTERNATIONAL/wedesk.git
   ```

2. In that folder:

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

## 5. Address

Where you manage the DNS of `wefik.in`:

- **Vercel:** in **Settings, Domains** add `wedesk.wefik.in`. Vercel shows a `CNAME` value. Create a `CNAME` record named `wedesk` with that value.
- **Own server:** create an `A` record named `wedesk` with the server's IP address.

## 6. Cleanup timer

An expired file cannot be opened from the second it expires, whatever happens here. The timer is what removes the bytes. The site also cleans up by itself while people use it, so the timer is for nights and holidays. Set up **one** of these.

**Supabase Cron.** Under **Database, Extensions** switch on `pg_cron` and `pg_net`. Then run this in the **SQL Editor**, with your own secret in the first line:

```sql
select vault.create_secret('YOUR-CRON-SECRET', 'wedesk_cron');

select cron.schedule('wedesk-cleanup', '*/15 * * * *', $$
  select net.http_post(
    url := 'https://wedesk.wefik.in/api/cron/cleanup',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'wedesk_cron')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
```

**cron-job.org.** Free. Address `https://wedesk.wefik.in/api/cron/cleanup`, every 15 minutes, with a header `Authorization` and the value `Bearer YOUR-CRON-SECRET`.

**GitHub Actions.** Add `CRON_SECRET` under **Settings, Secrets, Actions** and create `.github/workflows/cleanup.yml`. In a public repository GitHub switches this off after 60 days without a commit, so prefer one of the others.

```yaml
name: Delete expired files
on:
  schedule:
    - cron: "*/30 * * * *"
jobs:
  cleanup:
    runs-on: ubuntu-latest
    steps:
      - run: curl -sf -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}" https://wedesk.wefik.in/api/cron/cleanup
```

Test it by hand:

```bash
curl -i -H "Authorization: Bearer YOUR-CRON-SECRET" https://wedesk.wefik.in/api/cron/cleanup
```

The answer looks like `{"deleted":0,"failed":0,"more":false}`. If `failed` is above 0 the storage is refusing to delete, and the answer has status 500 so that your timer reports it.

## 7. Email for password reset (optional)

1. In [Resend](https://resend.com) add a domain such as `mail.wefik.in` and create the DNS records it shows you.
2. Create an API key and set `RESEND_API_KEY` and `EMAIL_FROM`, for example `WeDesk <no-reply@mail.wefik.in>`.

Until then, a shop owner who forgets the password has to ask you. With `DATABASE_URL`, `DATABASE_CA` and `APP_URL` in your `.env.local`, this prints a link that works once, for one hour:

```bash
npm run reset-link -- owner@example.com
```

## 8. Before the first real shop

- [ ] `https://wedesk.wefik.in/api/health` answers `{"ok":true}`.
- [ ] Open a test shop. Its QR code shows `https://wedesk.wefik.in/s/...`.
- [ ] With a phone on mobile data, not your Wi-Fi: scan the code, send a PDF and a photo, get a number.
- [ ] On the shop's computer: the job arrives by itself with a sound. Print it. Press Ready. The phone turns green.
- [ ] On the phone press **Delete my files**. In Supabase Storage the folder of that job is gone.
- [ ] Next day: the test files are gone from Storage without anybody touching them.
- [ ] Open a second shop with another email. It sees nothing of the first.
- [ ] Try it on an old Android phone with a slow connection.
- [ ] Print the poster and scan it from two steps away.

The storage part was tested against a stand-in that checks every signature the way Amazon's rules describe, not against your Supabase project. That is why the third and fifth checks matter most.

## Looking after it

**Updating.** If `drizzle/` has new files, run `npm run db:migrate` before the new version goes live.

**Backups.** The free Supabase plan makes none. Save a copy every week with the *Session pooler* address (port `5432`):

```bash
pg_dump "SESSION-POOLER-ADDRESS" --schema=public --file=wedesk-backup.sql
```

Customers' files are left out of backups on purpose. They are meant to disappear.

**Removing a shop.** A shop cannot be deleted while its files exist, so do it in this order in the SQL Editor:

```sql
update jobs set expires_at = now() - interval '1 hour'
where shop_id = (select id from shops where slug = 'shop-link');
```

Run the cleanup from step 6 until it answers `"deleted":0`. Then:

```sql
delete from jobs where shop_id = (select id from shops where slug = 'shop-link');
delete from shops where slug = 'shop-link' returning owner_id;
delete from users where id = 'THE-OWNER-ID-FROM-ABOVE';
```

**Storage limits.** One shop may hold 200 MB of waiting files and all shops together 900 MB. Customers get a clear message when a limit is reached. On a bigger plan raise `SHOP_STORAGE_MB` and `TOTAL_STORAGE_MB`.

**What grows with use.** An open job list asks for news every 12 seconds. That is about 90,000 requests a month for a shop that is open ten hours a day.

## Before you charge money for it

- **Terms.** There is a privacy page but no terms of use. Have both read by a lawyer. The privacy page describes what the code does today.
- **India's data protection law** (DPDP Act 2023, Rules of November 2025). The main duties for businesses start on 13 May 2027: a clear notice, deletion when the purpose is over, and reporting a leak within 72 hours. WeDesk covers the notice and the deletion. Decide who reports a leak, and set `CONTACT_EMAIL`.
- **Aadhaar.** Ask customers for a masked Aadhaar where the full number is not needed.
- **Viruses.** WeDesk accepts only real PDF, JPG and PNG files and shows them in the browser's own protected viewer, but it does not scan them. Tell shops to keep Chrome up to date.
