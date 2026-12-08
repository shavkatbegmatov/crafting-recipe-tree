-- Telegram bot (@erz_online_uz_bot) orqali bildirishnomalar: foydalanuvchi saytda bir martalik
-- havola oladi, botda Start bosadi va uning Telegram chati akkauntiga bog'lanadi.

-- Bog'langan chat: bitta akkaunt <-> bitta chat.
CREATE TABLE telegram_links (
    user_id    BIGINT       PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    -- Shaxsiy chat id'si (Telegram'da foydalanuvchi id'si bilan bir xil). Boshqa akkaunt shu chatni
    -- ulasa, eski bog'lanish o'chiriladi — shuning uchun UNIQUE.
    chat_id    BIGINT       NOT NULL UNIQUE,
    -- Saytda ko'rsatish uchun (Telegram'da o'zgarishi mumkin — faqat ma'lumot)
    username   VARCHAR(64),
    first_name VARCHAR(128),
    -- Xabarlar tili (sayt tili: ru, uz, uz-cyr, en)
    lang       VARCHAR(8)   NOT NULL DEFAULT 'ru',
    linked_at  TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- Bir martalik ulash havolalari (t.me/<bot>?start=<token>). Token o'zi emas, SHA-256 xeshi saqlanadi.
CREATE TABLE telegram_link_tokens (
    token_hash VARCHAR(64)  PRIMARY KEY,
    user_id    BIGINT       NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lang       VARCHAR(8)   NOT NULL,
    expires_at TIMESTAMP    NOT NULL
);

CREATE INDEX idx_telegram_link_tokens_user ON telegram_link_tokens (user_id);
