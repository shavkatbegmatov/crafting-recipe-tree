-- Market recorder'i bilan ma'lumot yuborish huquqi. Admin va super-admin'da u doim bor;
-- oddiy foydalanuvchiga admin beradi — shunda boshqa o'yinchilar ham o'z botlari turgan
-- hablarning narxini yuboradi va saytda ko'proq hab yangi bo'ladi.
ALTER TABLE users ADD COLUMN market_recorder BOOLEAN NOT NULL DEFAULT FALSE;

-- Admin uchun "Recorder'lar" ro'yxati: kim, qachon va qaysi hablarni yuborgan (oxirgi kunlar).
CREATE INDEX idx_market_snapshots_uploader_time ON market_snapshots (uploaded_by, captured_at DESC);
