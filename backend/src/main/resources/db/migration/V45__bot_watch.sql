-- Botlar holatini kuzatish: uzoq vaqt qimirlamasa (zZz), trumi to'lsa yoki energiyasi tugasa —
-- bildirishnoma (saytda va Telegram ulangan bo'lsa u yerda ham).
CREATE TABLE bot_watches (
    id           BIGSERIAL        PRIMARY KEY,
    user_id      BIGINT           NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    enabled      BOOLEAN          NOT NULL DEFAULT TRUE,
    idle_minutes INTEGER          CHECK (idle_minutes IS NULL OR (idle_minutes >= 1 AND idle_minutes <= 180)),
    cargo_kg     DOUBLE PRECISION CHECK (cargo_kg IS NULL OR cargo_kg > 0),
    low_energy   BOOLEAN          NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMP        NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMP        NOT NULL DEFAULT NOW()
);

-- Xabar berilgan holat: bitta bot va holat turi (idle/cargo/energy) haqida holat o'zgarguncha
-- takror xabar yuborilmasin. Bot yursa/qazisa, yuki tushsa yoki energiyasi tiklansa qator o'chadi.
CREATE TABLE bot_watch_hits (
    id          BIGSERIAL   PRIMARY KEY,
    user_id     BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bot_id      UUID        NOT NULL REFERENCES game_bots(id) ON DELETE CASCADE,
    kind        VARCHAR(16) NOT NULL CHECK (kind IN ('idle', 'cargo', 'energy')),
    notified_at TIMESTAMP   NOT NULL,
    UNIQUE (user_id, bot_id, kind)
);
