# CodeKids Store

An online shop that sells coding eBooks (PDF workbooks) for kids aged 6 to 13. Parents pay with **M-Pesa**, and the books are delivered as instant, time-limited download links. A backup link is also sent by email.

- **Storefront** (Next.js on Vercel): browse books, add to cart, pay with an M-Pesa prompt.
- **Admin panel** (`/admin`): upload books and covers, set prices, publish or hide books, manage categories.
- **API** (Express + TypeScript on cPanel): catalog, checkout, M-Pesa callbacks, signed downloads, admin endpoints.

---

## How it works

```
Browser ──► Next.js storefront (Vercel)
               │  reads books from  GET /api/books
               │  starts payment    POST /api/checkout
               ▼
          Express API (cPanel, Node 22) ──► PostgreSQL   (books, orders, order_items)
               │        │
               │        ├──► Safaricom Daraja  (STK push, status query)
               │        ├──► Cloudflare R2     (private PDFs, covers)
               │        └──► Resend SMTP       (backup download email)
               ▲
Safaricom ─────┘  POST /api/payments/callback/:secret
```

**Buying a book**

1. The buyer enters a phone number and email. The browser sends only the **book slugs**. Prices always come from the server's database, never from the browser.
2. The API creates a `pending` order and sends an M-Pesa STK prompt.
3. Safaricom calls the callback. The order becomes `paid` in one atomic update, and download tokens become valid.
4. The storefront polls `GET /api/orders/:id` and shows the download buttons. A backup email is sent.
5. A download link (`/api/downloads/:token`) checks that the order is paid, the link has not expired and the download limit is not reached. Only then does it redirect to a short-lived signed R2 link.

If a callback never arrives, the status endpoint asks Safaricom directly (STK query) once the order is old enough.

---

## Tech stack

| Part | Technology |
|---|---|
| Storefront and admin UI | Next.js (App Router), React, TypeScript, Tailwind CSS, lucide-react |
| API | Node.js 22, Express, TypeScript |
| Database | PostgreSQL (`pg`) |
| File storage | Cloudflare R2 (S3 compatible, private bucket, presigned URLs) |
| Payments | Safaricom Daraja (M-Pesa STK push) |
| Email | Resend over SMTP (via nodemailer) |
| Hosting | Vercel (storefront), cPanel Node.js App (API) |

---

## Repository layout

```
codekids-store/
├── src/                      Next.js app
│   ├── app/
│   │   ├── page.tsx          Storefront page (loads books from the API)
│   │   └── admin/            Admin panel (login, books, categories)
│   ├── components/           Storefront, Book3DCover, StarRating
│   └── lib/
│       ├── checkout.ts       Phone/email helpers and checkout calls
│       └── adminApi.ts       Admin API client and file upload helper
├── public/                   Static files (free sample PDFs live in public/books/<slug>/)
└── backend/                  Express API
    ├── src/
    │   ├── app.ts, createApp.ts, config.ts, db.ts, http.ts
    │   ├── catalog.ts        Books a buyer may purchase (database first)
    │   ├── bookStore.ts      Books and categories tables
    │   ├── orderService.ts   Orders, payment results, backup email
    │   ├── mpesa.ts          Daraja client
    │   ├── mailer.ts         Resend SMTP email
    │   ├── storage.ts        R2 signed URLs
    │   └── routes/           books, checkout, orders, payments, downloads, admin/
    ├── sql/schema.sql        Tables (safe to run more than once)
    └── dist/                 Compiled output (committed, uploaded to cPanel)
```

---

## Running it locally

**Requirements:** Node.js 22 and a PostgreSQL database.

**API**

```bash
cd backend
cp .env.example .env        # then fill in the values
npm install
psql "$DATABASE_URL" -f sql/schema.sql
npm run build
npm start                   # or the dev script listed in package.json
```

**Storefront**

```bash
npm install
echo "NEXT_PUBLIC_API_URL=http://localhost:3001" > .env.local   # use your API's port
npm run dev
```

Open `http://localhost:3000` for the shop and `http://localhost:3000/admin` for the admin panel.

---

## Configuration

Never commit real secrets. `backend/.env.example` is the source of truth for every setting name the API reads.

**Storefront (Vercel → Project → Environment Variables)**

| Name | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Address of the API, with no trailing slash, e.g. `https://codekids-api.revisionvault.co.ke` |

**API (cPanel → Setup Node.js App → Environment variables)**

| Group | Names | Notes |
|---|---|---|
| Admin | `ADMIN_TOKEN` | The admin login key. 24 or more characters. |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | See "Email" below. |
| Database | see `.env.example` | Connection string or host, port, name, user, password. |
| M-Pesa | see `.env.example` | Consumer key and secret, shortcode, passkey, callback secret, environment (sandbox or production). |
| Storage | see `.env.example` | R2 endpoint, bucket, region, access key ID and secret. |
| Public URL | see `.env.example` | The API's own public address, used in cover, download and callback links. |

**cPanel rules for values:** enter them without quotes, with no leading or trailing spaces, and use only letters, digits and underscores in names. Otherwise cPanel prints `skipped N environment variable(s)` and the setting is silently dropped. Click **Restart** after every change.

---

## Database

Run `backend/sql/schema.sql` once on a new database. It is safe to run again. It creates:

- `orders`, `order_items` for purchases and download tokens
- `categories`, `books` for the catalog managed from the admin panel

Prices, titles and file locations are read from the `books` table. If that table does not exist yet, the API falls back to `backend/src/data/catalog.json` so sales never stop during an upgrade.

---

## Admin panel

Open `/admin` and sign in with the `ADMIN_TOKEN` value. The key is kept only in the browser tab's session storage.

- **Categories:** create one first. A book cannot be saved without a category.
- **Upload a book:** title, age range, category, price, description, chapters, the PDF (up to 200 MB) and a cover (PNG, JPG or WEBP up to 2 MB). The files go **straight from the browser to R2** through signed links, and the server checks that they really are a PDF and an image.
- **Books table:** preview the PDF, edit, replace files, publish or hide (the green badge), delete. A book that has orders cannot be deleted; hide it instead.
- A book can only be published once its PDF exists.

Changes show on the storefront on the next refresh (the API caches the list for up to 30 seconds).

**Things the admin does not manage yet:** free sample PDFs and star ratings. They are listed by book address in `src/app/page.tsx` (`SAMPLE_SLUGS` and `RATINGS`).

---

## Storage (Cloudflare R2)

- Keep the bucket **private**.
- Create an API token with **Object Read & Write** for the bucket. A read-only token makes uploads fail with `403 AccessDenied`.
- Add a CORS rule so the browser may upload directly:

```json
[
  {
    "AllowedOrigins": ["https://codekids-store.vercel.app"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Files are stored as `ebooks/<slug>/full-<timestamp>.pdf` and `covers/<slug>-<timestamp>.<ext>`.

---

## Email (Resend)

The API sends the backup download email over SMTP.

1. In Resend, add and verify a sending domain you own (for example a subdomain such as `codekids.revisionvault.co.ke`) and add its DNS records.
2. Create an API key with sending access.
3. Set these on the API:

```
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=resend
SMTP_PASSWORD=<your Resend API key>
SMTP_FROM=orders@<your verified domain>
```

If port 465 is blocked by the host, try `587` with `SMTP_SECURE=false`. If SMTP is not configured, the API logs a warning and skips the email.

---

## Deploying

**Storefront:** push to `main`. Vercel builds and deploys automatically. Set `NEXT_PUBLIC_API_URL` for Production.

**API (zip upload to cPanel):**

```powershell
cd backend
npm run build
Compress-Archive -Path .\dist, .\package.json, .\package-lock.json -DestinationPath ..\backend-deploy.zip -Force
```

1. cPanel → File Manager → upload the zip to the app folder (for example `codekids-backend`) and extract it there.
2. cPanel → Setup Node.js App: startup file `dist/app.js`, then **Run NPM Install** and **Restart**.
3. Do not zip `node_modules`, `.env` or `tmp`.

If the app reports `Cannot find module .../dist/app.js`, the extract put the files in the wrong folder (for example `dist/dist`).

---

## API overview

**Public**

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/books` | Published books for the storefront |
| GET | `/api/books/:slug/cover` | Redirect to a short-lived cover link |
| POST | `/api/checkout` | Create an order and send the M-Pesa prompt |
| GET | `/api/orders/:id` | Order status (and download links once paid) |
| POST | `/api/payments/callback/:secret` | Safaricom payment result |
| GET | `/api/downloads/:token` | Redirect to a short-lived PDF link |

**Admin** (header `Authorization: Bearer <ADMIN_TOKEN>`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/session` | Check the key |
| GET, POST | `/api/admin/books` | List and create books |
| PATCH, DELETE | `/api/admin/books/:slug` | Edit, publish or hide, delete |
| POST | `/api/admin/books/:slug/uploads` | Get a signed upload link (`pdf` or `cover`) |
| POST | `/api/admin/books/:slug/files` | Verify an uploaded file and attach it |
| GET | `/api/admin/books/:slug/pdf-link` | Open the PDF for five minutes |
| GET, POST, PATCH, DELETE | `/api/admin/categories` | Manage categories |
| GET | `/api/admin/orders`, `/customers`, `/stats` | Reports |

---

## Testing a purchase

1. Make sure the API is on the right M-Pesa environment (sandbox or production).
2. Add a book to the cart, enter your phone and email, and press **Pay**.
3. Enter your PIN. The page should switch to "Payment confirmed" with a download button, and the backup email should arrive.
4. If a test price is needed, change it **in the admin panel**, never in code, and set it back afterwards.

---

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Storefront shows an old price | The page is not reading the API. Check `NEXT_PUBLIC_API_URL` and redeploy. |
| M-Pesa prompt shows a different amount than the page | Prices come from the database. Check the book's price in `/admin`. |
| Admin calls return 404 | A wrong path (it must start with `/api/admin`) or an old backend build. |
| `NoSuchKey` when downloading | The book's PDF is not in the bucket. Re-upload it in `/admin`. |
| Upload says "blocked" or CORS | The R2 CORS rule is missing or has the wrong origin. |
| Upload returns 403 `AccessDenied` | The R2 token cannot write to the bucket. Create an Object Read & Write token. |
| `skipped N environment variable(s)` in the log | A name or value has an invalid character. See "Configuration". |
| `Cannot find module .../dist/app.js` | The zip was extracted into the wrong folder. |
| No email arrives | The Resend domain is not verified, `SMTP_*` is missing, or the port is blocked. Check Resend → Emails and `stderr.log`. |

---

## Notes and known limitations

- Download links are valid for a limited number of days and downloads (set in the API config).
- A payment is marked paid in a single atomic database update, so duplicate callbacks cannot unlock a book twice.
- Hardening ideas still open: reuse a recent pending order for the same phone and cart (to avoid double prompts), treat an M-Pesa timeout as "outcome unknown" instead of "failed", and run a scheduled sweep for pending orders.