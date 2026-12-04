-- ERZ o'yini marketidagi narxlar tarixi.
--
-- Ma'lumotni tools/erz-market-recorder yuboradi: o'yinda market oynasi ochilganda
-- server jo'natadigan order kitobi (har item bo'yicha eng yaxshi sotish/xarid order'lari)
-- har o'zgarishda bitta "snapshot" bo'lib keladi. Yozish faqat admin yaratgan API token
-- bilan (market_api_tokens), o'qish — saytga kirgan foydalanuvchilar uchun.

-- O'yindagi hab (baza). id — o'yin UUID'si (masalan d1a00000-...-000000000003) yoki
-- hali aniqlanmagan hab uchun vaqtinchalik kalit ("pending:...").
CREATE TABLE market_bases (
    id         VARCHAR(64)  PRIMARY KEY,
    name       VARCHAR(128),
    created_at TIMESTAMP    NOT NULL DEFAULT now()
);

CREATE TABLE market_snapshots (
    id          BIGSERIAL    PRIMARY KEY,
    base_id     VARCHAR(64)  NOT NULL REFERENCES market_bases(id) ON DELETE CASCADE,
    captured_at TIMESTAMPTZ  NOT NULL,
    -- capture: o'yin trafigidan (to'liq order kitobi); screenshot: skrinshotdan (faqat eng yaxshi narx)
    source      VARCHAR(16)  NOT NULL CHECK (source IN ('capture', 'screenshot')),
    uploaded_by BIGINT       REFERENCES users(id) ON DELETE SET NULL,
    note        VARCHAR(255),
    created_at  TIMESTAMP    NOT NULL DEFAULT now(),
    -- Recorder qayta yuborsa (tarmoq uzilishi) takror yozilmasin
    CONSTRAINT uq_market_snapshot UNIQUE (base_id, captured_at, source)
);

CREATE INDEX idx_market_snapshots_base_time ON market_snapshots (base_id, captured_at DESC);

-- Snapshotdagi har bir order. side: ask = sotuvga qo'yilgan (o'yinda qizil), bid = xarid (yashil).
CREATE TABLE market_orders (
    id          BIGSERIAL        PRIMARY KEY,
    snapshot_id BIGINT           NOT NULL REFERENCES market_snapshots(id) ON DELETE CASCADE,
    item_code   VARCHAR(32)      NOT NULL,
    side        VARCHAR(3)       NOT NULL CHECK (side IN ('ask', 'bid')),
    rank        SMALLINT         NOT NULL,          -- 0 = eng yaxshi narx
    price       DOUBLE PRECISION NOT NULL CHECK (price > 0),   -- ₣ / kg
    amount_kg   DOUBLE PRECISION,                   -- skrinshotda noma'lum
    owner       VARCHAR(64),
    npc         BOOLEAN          NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_market_orders_snapshot ON market_orders (snapshot_id);

-- Har snapshot × item uchun eng yaxshi narxlar. Narx tarixi grafigi shu jadvaldan o'qiydi —
-- order'larni har safar qayta agregatsiya qilmaslik uchun ingest paytida hisoblanadi.
CREATE TABLE market_prices (
    snapshot_id   BIGINT           NOT NULL REFERENCES market_snapshots(id) ON DELETE CASCADE,
    base_id       VARCHAR(64)      NOT NULL,
    captured_at   TIMESTAMPTZ      NOT NULL,
    item_code     VARCHAR(32)      NOT NULL,
    item_index    SMALLINT,                         -- o'yindagi ItemType tartibi (saralash uchun)
    best_ask      DOUBLE PRECISION,
    best_bid      DOUBLE PRECISION,
    ask_volume_kg DOUBLE PRECISION,
    bid_volume_kg DOUBLE PRECISION,
    PRIMARY KEY (snapshot_id, item_code)
);

CREATE INDEX idx_market_prices_item ON market_prices (base_id, item_code, captured_at);

-- Recorder uchun API tokenlar. Tokenning o'zi saqlanmaydi — faqat SHA-256 xeshi;
-- foydalanuvchiga yaratilgan paytda bir marta ko'rsatiladi.
CREATE TABLE market_api_tokens (
    id           BIGSERIAL    PRIMARY KEY,
    user_id      BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         VARCHAR(64)  NOT NULL,
    token_hash   VARCHAR(64)  NOT NULL UNIQUE,
    token_prefix VARCHAR(16)  NOT NULL,
    created_at   TIMESTAMP    NOT NULL DEFAULT now(),
    last_used_at TIMESTAMP,
    revoked_at   TIMESTAMP
);

CREATE INDEX idx_market_api_tokens_user ON market_api_tokens (user_id);
