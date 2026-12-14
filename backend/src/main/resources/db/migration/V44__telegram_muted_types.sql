-- Telegram'ga yuborilmaydigan bildirishnoma turlari: foydalanuvchi profil menyusida o'chirgan.
-- Saytdagi bildirishnoma o'zgarmaydi, faqat uning Telegram nusxasi ketmaydi.
--
-- "O'chirilganlar" saqlanadi, "yoqilganlar" emas: keyin qo'shiladigan yangi tur hammaga sukut
-- bo'yicha yoqilgan bo'ladi. telegram_links'dan alohida jadval — Telegram uzib qayta ulansa
-- (yoki botda /stop bosilsa) ham tanlov saqlanib qoladi.
CREATE TABLE telegram_muted_types (
    id      BIGSERIAL   PRIMARY KEY,
    user_id BIGINT      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- notifications.type qiymati (NotificationType)
    type    VARCHAR(40) NOT NULL,
    UNIQUE (user_id, type)
);
