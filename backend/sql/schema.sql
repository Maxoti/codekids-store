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
