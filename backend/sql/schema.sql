-- CodeKids Hub schema. Safe to run more than once.

CREATE TABLE IF NOT EXISTS orders (
  id                   UUID PRIMARY KEY,
  phone                TEXT        NOT NULL,
  email                TEXT        NOT NULL,
  amount_kes           INTEGER     NOT NULL CHECK (amount_kes > 0),
  status               TEXT        NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'paid', 'failed')),
  merchant_request_id  TEXT,
  checkout_request_id  TEXT UNIQUE,
  mpesa_receipt        TEXT,
  result_code          INTEGER,
  result_desc          TEXT,
  failure_message      TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at              TIMESTAMPTZ,
  last_queried_at      TIMESTAMPTZ,
  email_sent_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS orders_phone_created_idx ON orders (phone, created_at);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status);

CREATE TABLE IF NOT EXISTS order_items (
  id                BIGSERIAL PRIMARY KEY,
  order_id          UUID        NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  slug              TEXT        NOT NULL,
  title             TEXT        NOT NULL,
  price_kes         INTEGER     NOT NULL,
  download_token    TEXT        NOT NULL UNIQUE,
  token_expires_at  TIMESTAMPTZ,
  download_count    INTEGER     NOT NULL DEFAULT 0,
  UNIQUE (order_id, slug)
);

CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

-- ---------------------------------------------------------------------------
-- Catalog managed from the admin panel. Safe to run more than once.
-- (slug primary keys on purpose: no sequences, so no extra permissions are needed)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS categories (
  slug        TEXT PRIMARY KEY,
  name        TEXT        NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS books (
  slug            TEXT PRIMARY KEY,
  title           TEXT        NOT NULL,
  description     TEXT        NOT NULL DEFAULT '',
  category_slug   TEXT REFERENCES categories (slug) ON UPDATE CASCADE ON DELETE SET NULL,
  age_range       TEXT        NOT NULL,
  price_kes       INTEGER     NOT NULL CHECK (price_kes > 0),
  chapters        INTEGER     NOT NULL DEFAULT 6 CHECK (chapters > 0),
  cover_key       TEXT,
  pdf_key         TEXT,
  theme_gradient  TEXT,
  accent_color    TEXT,
  status          TEXT        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  sort_order      INTEGER     NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS books_status_idx ON books (status, sort_order);

INSERT INTO categories (slug, name) VALUES
  ('scratch', 'Scratch'),
  ('python', 'Python'),
  ('web-design', 'Web Design'),
  ('game-design', 'Game Design'),
  ('ai-robotics', 'AI & Robotics')
ON CONFLICT (slug) DO NOTHING;

-- The four books already on sale. theme/cover stay empty so the storefront keeps its own look.
INSERT INTO books (slug, title, description, category_slug, age_range, price_kes, chapters, pdf_key, status, sort_order) VALUES
  ('scratch-coding-for-kids', 'Scratch Coding for Kids',
   'Build Animated Stories, Interactive Art, and Fun Block Games',
   'scratch', '6-8', 999, 6, 'ebooks/scratch-coding-for-kids/full.pdf', 'published', 1),
  ('python-for-kids', 'Python for Kids: Beginner Guide',
   'Fun Coding Projects, Smart Bots, and Step-by-Step Games',
   'python', '9-13', 999, 6, 'ebooks/python-for-kids/full.pdf', 'published', 2),
  ('web-design-for-kids', 'Web Design for Kids',
   'Create Colorful Webpages & Digital Comics with HTML and CSS',
   'web-design', '10-13', 999, 6, 'ebooks/web-design-for-kids/full.pdf', 'published', 3),
  ('build-cool-games', 'Build Cool Games',
   'Game Loops, Scoreboards, and Playable Projects for Young Creators',
   'game-design', '9-13', 999, 6, 'ebooks/build-cool-games/full.pdf', 'published', 4)
ON CONFLICT (slug) DO NOTHING;

-- A receipt can settle only one order.
CREATE UNIQUE INDEX IF NOT EXISTS orders_mpesa_receipt_uniq
  ON orders (mpesa_receipt) WHERE mpesa_receipt IS NOT NULL;
-- Keeps the sweep cheap.
CREATE INDEX IF NOT EXISTS orders_pending_idx ON orders (created_at) WHERE status = 'pending';