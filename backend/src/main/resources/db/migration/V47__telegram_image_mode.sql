-- Telegram bot xabarlarida material rasmlarini ko'rsatish rejimi:
-- preview (ixcham prevyu), photo (qorong'u o'yin kartochkasi bilan sendPhoto), off (rasmsiz).
ALTER TABLE telegram_links
    ADD COLUMN image_mode VARCHAR(16) NOT NULL DEFAULT 'preview';
