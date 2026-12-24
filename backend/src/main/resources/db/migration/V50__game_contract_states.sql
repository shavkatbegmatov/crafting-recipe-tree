-- O'yindagi kontraktlar holati: takliflar, olingan kontrakt, kompaniyalar ta'siri, mavsum va smena bonusi.
-- Recorder o'yindan o'qib yuboradi; har foydalanuvchida bitta — oxirgi holat.
CREATE TABLE game_contract_states (
    -- Foydalanuvchi o'chirilsa, uning ma'lumoti ham o'chadi.
    user_id       BIGINT    PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    -- JSON: GameContractsRequest
    state         TEXT      NOT NULL,
    -- Olingan kontraktning eng yaqin muddati (muddatsiz bo'lsa NULL) — eslatmalar shundan qidiriladi
    next_deadline TIMESTAMP,
    -- O'yinda kuzatilgan vaqt: ikki kompyuterdagi recorder'dan yangirog'i qoladi
    captured_at   TIMESTAMP NOT NULL,
    updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_game_contract_states_deadline ON game_contract_states(next_deadline) WHERE next_deadline IS NOT NULL;
