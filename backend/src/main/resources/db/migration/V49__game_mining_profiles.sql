-- Qazish ko'paytmalari: o'yinchining ko'nikmalari va botlarining bur/korpus ta'siri. Recorder o'yindan
-- o'qib yuboradi; xaritadagi hujayra oynasida o'yindagidek «ИТОГО» shulardan hisoblanadi.
CREATE TABLE game_mining_profiles (
    -- Foydalanuvchi o'chirilsa, uning ma'lumoti ham o'chadi.
    user_id     BIGINT    PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    -- JSON: {"skills": [...], "bots": [...]} — MiningProfileDto
    profile     TEXT      NOT NULL,
    -- O'yinda kuzatilgan vaqt: ikki kompyuterdagi recorder'dan yangirog'i qoladi
    captured_at TIMESTAMP NOT NULL,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
