# CodeKids Hub backend

Express + TypeScript API for the storefront: starts the M-Pesa STK push, receives Safaricom's
result, tracks orders in PostgreSQL, and hands out short-lived download links for the private
PDFs stored in Cloudflare R2 (or S3).

## What it exposes

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/checkout` | `{ phone, email, slugs }` -> sends the M-Pesa prompt, returns `{ orderId }` |
| GET | `/api/orders/:id` | `{ status: 'pending' \| 'paid' \| 'failed', message?, downloads? }` (the storefront polls this) |
| POST | `/api/payments/callback/:secret` | Safaricom posts the payment result here |
| GET | `/api/downloads/:token` | Redirects to a 5-minute signed link for the PDF |
| GET | `/api/health`, `/api/health/db` | Check the app and the database are up |

Security basics already in place: prices come from the server's own catalog (never the browser),
callback URL contains a secret, a paid amount lower than the price never unlocks a book, download
links expire and are limited in count, PDFs are never public, and the API is rate limited.

## Important: keep the two catalogs in sync

The storefront shows prices from its own `catalog.json`. This backend **charges** from
`src/data/catalog.json`. If the two differ, the buyer sees one price and gets an M-Pesa prompt for
another. When you change a price, change it in both. Slugs must match exactly.

## Deploying to cPanel

You need: a cPanel plan with **Setup Node.js App** (Node 18 or newer), **PostgreSQL Databases**,
a Cloudflare R2 (or S3) account, and a Daraja app.

### 1. Create the API address

cPanel > **Domains** (or Subdomains) > create `api.yourdomain.co.ke`. Then
**SSL/TLS Status** > run **AutoSSL** for it. Safaricom only calls HTTPS addresses.

### 2. Create the database

cPanel > **PostgreSQL Databases**:

1. Create a database (cPanel adds your account name in front, e.g. `cpuser_codekids`).
2. Create a user with a strong password.
3. **Add the user to the database** with all privileges.

### 3. Create the private PDF bucket (Cloudflare R2)

1. R2 > create a bucket. Leave it **private**.
2. Upload each PDF at the key listed in `src/data/catalog.json`, e.g.
   `ebooks/scratch-coding-for-kids/full.pdf`.
3. R2 > **Manage API tokens** > create a token with **Object Read** on this bucket only.
   Note the access key, secret and your account ID.
4. The endpoint is `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.

(For AWS S3 instead: leave `S3_ENDPOINT` empty and set `S3_REGION`.)

### 4. Upload the code

1. cPanel > **File Manager** > upload `codekids-backend.zip` to your home folder
   (the folder that contains `public_html`, **not inside it**).
2. Extract it so you have `/home/<cpuser>/codekids-backend/` containing `dist/`, `src/`, `sql/`
   and `package.json`.

The `dist/` folder is already compiled, so nothing needs to be built on the server.

### 5. Create the Node.js app

cPanel > **Setup Node.js App** > **Create Application**:

| Field | Value |
| --- | --- |
| Node.js version | 20 or newer (18 is the minimum) |
| Application mode | Production |
| Application root | `codekids-backend` |
| Application URL | `api.yourdomain.co.ke` |
| Application startup file | `dist/app.js` |

Click **Create**.

### 6. Add the settings

On the same page, under **Environment variables**, add every line from `.env.example`
(**Add Variable** for each). The ones that matter most:

- `PUBLIC_API_URL` = `https://api.yourdomain.co.ke`
- `FRONTEND_ORIGIN` = your storefront address, e.g. `https://your-store.vercel.app`
- `DB_*` = the database, user and password from step 2 (`DB_HOST=localhost`)
- `MPESA_*` = see the next section
- `S3_*` = the bucket details from step 3
- `SMTP_*` = a mailbox from cPanel > **Email Accounts** (for the backup download email)

Generate `MPESA_CALLBACK_SECRET` with:
`node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`

Click **Save**. (Alternative: put the same lines in a file named `.env` inside
`codekids-backend/`. Never put it inside `public_html`.)

### 7. Install and create the tables

1. On the Node.js app page click **Run NPM Install**.
2. Create the tables, either:
   - **Run JS script** > `migrate`, or
   - in cPanel **Terminal**, paste the "Enter to the virtual environment" command shown at the top of
     the Node.js app page, then run `cd ~/codekids-backend && npm run migrate`.
3. Click **Restart**.

### 8. Check it works

Open in a browser:

- `https://api.yourdomain.co.ke/api/health` shows `{"ok":true}`
- `https://api.yourdomain.co.ke/api/health/db` shows `{"ok":true,"database":"up"}`

If the second one fails, recheck the `DB_*` values and that the user was added to the database.

### 9. M-Pesa settings

| Setup | `MPESA_SHORTCODE` | `MPESA_PARTY_B` | `MPESA_TRANSACTION_TYPE` |
| --- | --- | --- | --- |
| **Buy Goods (till)** | your **store number** | your **till number** | `CustomerBuyGoodsOnline` |
| Paybill | the paybill | leave empty | `CustomerPayBillOnline` |
| Sandbox testing | `174379` | leave empty | `CustomerPayBillOnline` |

For Buy Goods, `PartyB` must be the till number, not the store number, or the request can fail
silently. Test with `MPESA_ENV=sandbox` and your sandbox keys and passkey first, then switch to
`production` with your Go Live credentials and restart the app.

The callback address the app gives Safaricom is
`https://api.yourdomain.co.ke/api/payments/callback/<MPESA_CALLBACK_SECRET>`. It deliberately does
not contain the word "mpesa".

### 10. Point the storefront at the API

The storefront's `lib/checkout.ts` must call:

- `POST {API}/api/checkout` with `{ phone, email, slugs }`, expecting `{ orderId }`
- `GET {API}/api/orders/{orderId}`, expecting `{ status, message?, downloads? }`

Error responses carry a `message` field the storefront can show. Set the API address in the
storefront's environment (for example `NEXT_PUBLIC_API_URL=https://api.yourdomain.co.ke`) and make
sure the same address is allowed in `FRONTEND_ORIGIN` here.

## Changing the code later

1. Edit files in `src/`.
2. `npm install` then `npm run build` on your computer (this refreshes `dist/`).
3. Upload the new `dist/` (and `package.json` if you added packages) over the old one.
4. If packages changed, **Run NPM Install**. Then **Restart** the app.

## Running on your computer

```bash
cp .env.example .env     # fill it in; use a local or Neon database
npm install
npm run migrate:dev
npm run dev
```

## Troubleshooting

- **App shows an error page or won't start**: open the error log (usually `stderr.log` inside the
  `codekids-backend` folder, viewable in File Manager); a missing environment variable is named in it.
- **Payment succeeds but the page stays on "pending"**: the callback is not reaching you. Check the
  app log for "Callback" lines, confirm `PUBLIC_API_URL` is HTTPS and correct, and ask your host
  whether a firewall or ModSecurity blocks Safaricom. As a safety net the API asks Safaricom directly
  after about 25 seconds, so the order still completes.
- **Browser says "CORS" or "Failed to fetch"**: `FRONTEND_ORIGIN` must match the storefront address
  exactly (no trailing slash).
- **No backup email**: the `SMTP_*` values are missing or wrong; the app logs this and the on-screen
  download still works.
- **Download link says expired**: links last `DOWNLOAD_LINK_DAYS` days and `DOWNLOAD_MAX_PER_LINK`
  downloads each.
- **A paid order the buyer says did not unlock**: look it up in the `orders` table by phone; the
  `mpesa_receipt` and `status` columns show what Safaricom reported.
