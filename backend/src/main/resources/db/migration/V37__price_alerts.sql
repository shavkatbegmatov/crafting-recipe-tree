-- Narx bildirishnomalari: foydalanuvchi shart qo'yadi ("Coltan xaridorlari 250 ₣ dan qimmat
-- olsa"), recorder yangi snapshot yuborganda shart bajarilsa — bildirishnoma keladi.
CREATE TABLE price_alerts (
    id                BIGSERIAL        PRIMARY KEY,
    -- Foydalanuvchi o'chirilsa, uning shartlari ham o'chadi.
    user_id           BIGINT           NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- O'yindagi kod ("Coltan") va solishtirish kaliti (kichik harf, belgilarsiz: "Carbon Mass" ≡ "CarbonMass")
    item_code         VARCHAR(32)      NOT NULL,
    item_key          VARCHAR(32)      NOT NULL,
    -- bid — xaridorlar narxi (sotish uchun), ask — sotuvchilar narxi (sotib olish uchun)
    side              VARCHAR(3)       NOT NULL CHECK (side IN ('bid', 'ask')),
    -- above — narx chegaradan yuqori yoki teng bo'lsa, below — past yoki teng bo'lsa
    direction         VARCHAR(5)       NOT NULL CHECK (direction IN ('above', 'below')),
    threshold         DOUBLE PRECISION NOT NULL CHECK (threshold > 0),
    -- Bitta hab; NULL — istalgan hab
    base_id           VARCHAR(64),
    -- Shart bajarilib, bildirishnoma yuborilgan; narx qaytsa yana qurollanadi (spam bo'lmasligi uchun)
    triggered         BOOLEAN          NOT NULL DEFAULT FALSE,
    -- Qaysi habda bajarilgani: "istalgan hab" sharti faqat shu habda narx qaytganda qayta qurollanadi
    triggered_base_id VARCHAR(64),
    last_triggered_at TIMESTAMP,
    last_price        DOUBLE PRECISION,
    created_at        TIMESTAMP        NOT NULL DEFAULT NOW()
);

-- Snapshot kelganda: shu itemlar bo'yicha shartlar
CREATE INDEX idx_price_alerts_item_key ON price_alerts (item_key);
CREATE INDEX idx_price_alerts_user ON price_alerts (user_id, created_at DESC);

-- Bildirishnoma parametrlari (JSON): narx bildirishnomasi uchun item, narx, hab va h.k.
-- Matn hamon frontend i18n'da hosil qilinadi.
ALTER TABLE notifications ADD COLUMN params TEXT;
