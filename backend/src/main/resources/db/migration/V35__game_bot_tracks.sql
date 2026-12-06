-- Botlar yo'li: recorder o'yin trafigidagi bot qadamlaridan yig'adi (faqat burilish nuqtalari).
-- Koordinatalar — dunyo hujayrasi (xarita chunk'i: cx = x / 32, cy = y / 32).
CREATE TABLE game_bots (
    id           UUID        PRIMARY KEY,
    owner_id     BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,  -- recorder token egasi
    name         VARCHAR(64),
    last_x       INTEGER,
    last_y       INTEGER,
    last_seen_at TIMESTAMPTZ,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX game_bots_owner ON game_bots (owner_id);

CREATE TABLE game_bot_track_points (
    bot_id    UUID        NOT NULL REFERENCES game_bots (id) ON DELETE CASCADE,
    t         TIMESTAMPTZ NOT NULL,
    x         INTEGER     NOT NULL,
    y         INTEGER     NOT NULL,
    seg_start BOOLEAN     NOT NULL DEFAULT false,   -- yangi bo'lak: oldingi nuqta bilan tutashtirilmaydi
    PRIMARY KEY (bot_id, t)
);
-- eski nuqtalarni tozalash uchun
CREATE INDEX game_bot_track_points_t ON game_bot_track_points (t);
