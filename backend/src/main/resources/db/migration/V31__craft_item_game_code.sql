-- Item'ning o'yindagi kodi (ItemType enum nomi, masalan "WasteRock", "Superconductor").
--
-- Ilgari o'yin ma'lumoti (market narxlari, keyinchalik ombor) sayt itemlariga faqat inglizcha
-- nom bo'yicha taxminan bog'lanardi ("MeteoricIron" ≡ "Meteoric Iron"). Nom tahrirlansa yoki
-- o'yindagidan farq qilsa, moslik jimgina yo'qolardi. Endi aniq kod saqlanadi.
--
-- Ixtiyoriy: o'yinda yo'q (yoki hali bog'lanmagan) itemlarda NULL. Bir versiya ichida bitta
-- kod faqat bitta itemga tegishli — versiyalar bo'ylab esa har versiyada o'z nusxasi bor.
ALTER TABLE craft_items ADD COLUMN game_code VARCHAR(32);

CREATE UNIQUE INDEX uq_craft_items_game_code_version
    ON craft_items (game_version_id, game_code)
    WHERE game_code IS NOT NULL;
