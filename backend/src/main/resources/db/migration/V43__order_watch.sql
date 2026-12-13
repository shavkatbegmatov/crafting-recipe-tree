-- O'yindagi orderlarim: foydalanuvchi o'yindagi nikini kiritadi, sayt hablarning order
-- kitoblaridan shu nikdagi orderlarni topadi. Kimdir arzonroq sotsa yoki qimmatroq sotib olsa —
-- bildirishnoma (saytda va Telegram ulangan bo'lsa u yerda ham).
CREATE TABLE order_watches (
    id         BIGSERIAL   PRIMARY KEY,
    -- Har foydalanuvchida bitta sozlama; foydalanuvchi o'chirilsa — u ham.
    user_id    BIGINT      NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    nick       VARCHAR(64) NOT NULL,
    -- Raqobat haqida bildirishnoma yuborilsinmi (o'chiq bo'lsa faqat saytda ko'rinadi)
    notify     BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP   NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP   NOT NULL DEFAULT NOW()
);

-- Xabar berilgan raqobat: bitta order (hab, item, tomon) haqida har snapshotda takror xabar
-- bo'lmasin. Orderingiz yana eng yaxshi bo'lsa yoki yo'qolsa qator o'chadi; narxni o'zgartirib,
-- yana o'zib ketilsa — yana xabar beriladi.
CREATE TABLE order_watch_hits (
    id          BIGSERIAL        PRIMARY KEY,
    user_id     BIGINT           NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    base_id     VARCHAR(64)      NOT NULL,
    -- Item kaliti (kichik harf, belgilarsiz)
    item_key    VARCHAR(32)      NOT NULL,
    side        VARCHAR(3)       NOT NULL CHECK (side IN ('ask', 'bid')),
    -- Xabar paytidagi sizning eng yaxshi narxingiz va raqibning narxi
    my_price    DOUBLE PRECISION NOT NULL,
    rival_price DOUBLE PRECISION NOT NULL,
    notified_at TIMESTAMP        NOT NULL,
    UNIQUE (user_id, base_id, item_key, side)
);
