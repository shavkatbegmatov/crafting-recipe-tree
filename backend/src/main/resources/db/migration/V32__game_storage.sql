-- O'yindagi baza omborlari.
--
-- tools/erz-market-recorder o'yin trafigidan (SCUserBaseInventory) har baza omborining
-- holatini o'qib, admin API tokeni bilan yuboradi. Har foydalanuvchi va baza uchun faqat
-- oxirgi holat saqlanadi — tarix kerak emas, ombor "hozir nima bor" savoliga javob beradi.
--
-- Uy bazasining ombori foydalanuvchi inventariga (user_inventory) ham yoziladi: o'yin kodi
-- (craft_items.game_code) bor itemlar bo'yicha, shunda kalkulyator "nima yetishmaydi"ni
-- o'yindagi haqiqiy ombordan hisoblaydi.
CREATE TABLE game_storages (
    id          BIGSERIAL    PRIMARY KEY,
    user_id     BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- O'yindagi baza UUID'si
    base_id     VARCHAR(64)  NOT NULL,
    base_name   VARCHAR(128),
    -- O'yinchining uy bazasi (SCUserInfo.homeBaseId) — inventar shu ombordan olinadi
    home        BOOLEAN      NOT NULL DEFAULT FALSE,
    captured_at TIMESTAMPTZ  NOT NULL,
    updated_at  TIMESTAMP    NOT NULL DEFAULT now(),
    CONSTRAINT uq_game_storage UNIQUE (user_id, base_id)
);

-- Ombordagi itemlar: o'yin kodi va miqdori (kg, o'yindagi 1/100 aniqlikda).
CREATE TABLE game_storage_items (
    storage_id BIGINT        NOT NULL REFERENCES game_storages(id) ON DELETE CASCADE,
    item_code  VARCHAR(32)   NOT NULL,
    amount_kg  NUMERIC(16,2) NOT NULL CHECK (amount_kg >= 0),
    PRIMARY KEY (storage_id, item_code)
);
