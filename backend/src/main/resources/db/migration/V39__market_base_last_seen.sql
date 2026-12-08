-- Hab marketi oxirgi marta qachon kuzatilgani (narx o'zgarmagan bo'lsa ham recorder tasdiqlaydi).
-- Narxlar yangi snapshot sifatida faqat o'zgarganda yoziladi; shu ustun "narx hali ham shunday"
-- degan tasdiq vaqtini saqlaydi — saytdagi yangilik belgisi va jonli holat shundan hisoblanadi.
ALTER TABLE market_bases ADD COLUMN last_seen_at TIMESTAMPTZ;

UPDATE market_bases b
   SET last_seen_at = (SELECT max(s.captured_at) FROM market_snapshots s WHERE s.base_id = b.id);
