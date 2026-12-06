-- O'yin xaritasi: recorder o'yin trafigidan (SCFieldChunkFullData) olgan chunk'lar.
-- Bitta chunk — 32×32 hujayra; dunyo hujayrasi = (cx * 32 + i % 32, cy * 32 + i / 32).
-- Qiymatlar o'yindagi Cell enum kodlari (Regolith = 16, DenseOre = 23, WaterIce = 26, ...).
CREATE TABLE game_map_chunks (
    cx          INTEGER     NOT NULL,
    cy          INTEGER     NOT NULL,
    terrain     BYTEA       NOT NULL,              -- 1024 bayt: tog' jinsi (tuman ostida ham ma'lum)
    visible     BYTEA       NOT NULL,              -- 1024 bayt: o'yinchi ko'rgan qatlam (1 = ochilmagan, 7 = bo'sh fazo)
    dominant    SMALLINT    NOT NULL,              -- eng ko'p tog' jinsi — uzoqdan ko'rinish uchun
    explored    SMALLINT    NOT NULL,              -- ochilgan hujayralar ulushi (fazodan tashqari), %
    rocks       INTEGER     NOT NULL,              -- chunk'dagi jinslar: bit (kod - 14), kodlar 14..44
    captured_at TIMESTAMPTZ NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    uploaded_by BIGINT      REFERENCES users (id) ON DELETE SET NULL,
    PRIMARY KEY (cx, cy)
);
