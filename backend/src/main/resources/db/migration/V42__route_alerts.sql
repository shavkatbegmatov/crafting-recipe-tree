-- Foydali yo'llar haqida bildirishnoma: foydalanuvchi minimal foydani belgilaydi ("5 000 ₣ dan
-- ko'p"). Recorder yangi snapshot yuborganda, narxi yangi hablar orasida shundan foydali yangi
-- yo'l chiqsa — bildirishnoma keladi (saytda va Telegram ulangan bo'lsa u yerda ham).
CREATE TABLE route_alerts (
    id         BIGSERIAL        PRIMARY KEY,
    -- Har foydalanuvchida bitta sozlama; foydalanuvchi o'chirilsa — u ham.
    user_id    BIGINT           NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    min_profit DOUBLE PRECISION NOT NULL CHECK (min_profit > 0),
    created_at TIMESTAMP        NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP        NOT NULL DEFAULT NOW()
);

-- Xabar berilgan yo'llar — bir yo'l haqida har snapshotda takror xabar bo'lmasin. Yo'l chegaradan
-- tushsa qator o'chadi; 6 soatdan ko'p tasdiqlanmasa (hablarga borilmagan) keyingi safar yana
-- xabar beriladi.
CREATE TABLE route_alert_hits (
    id          BIGSERIAL        PRIMARY KEY,
    user_id     BIGINT           NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- Item kaliti (kichik harf, belgilarsiz) va yo'l: qaysi habdan qaysi habga
    item_key    VARCHAR(32)      NOT NULL,
    from_base   VARCHAR(64)      NOT NULL,
    to_base     VARCHAR(64)      NOT NULL,
    profit      DOUBLE PRECISION NOT NULL,
    notified_at TIMESTAMP        NOT NULL,
    -- Yo'l oxirgi marta chegaradan foydali deb ko'rilgan vaqt
    seen_at     TIMESTAMP        NOT NULL,
    UNIQUE (user_id, item_key, from_base, to_base)
);

-- Snapshot kelganda: shu habdan chiqadigan yoki unga keladigan yo'llar
CREATE INDEX idx_route_alert_hits_from ON route_alert_hits (user_id, from_base);
CREATE INDEX idx_route_alert_hits_to ON route_alert_hits (user_id, to_base);
