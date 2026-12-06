-- Item o'yinda haqiqatan ham bormi. Ba'zi itemlar o'yin qoidalarida (retseptlarda) bor,
-- lekin o'yinda hali chiqmagan: ikonkasi yo'q, market va omborlarda hech qachon uchramagan.
-- Sayt ularni "hali o'yinda yo'q" deb ajratib ko'rsatadi; admin item tahririda o'zgartiradi.
ALTER TABLE craft_items ADD COLUMN in_game BOOLEAN NOT NULL DEFAULT TRUE;

-- 2026-12-06 holati (o'yin 5.23.0): 16 ta chiqmagan item.
UPDATE craft_items SET in_game = FALSE
WHERE game_code IN (
    'Leacher', 'Pyrolyzer', 'LaserCargo', 'LaserGenerator', 'PlasmaCentrifuge', 'PlasmaJet',
    'SpectroScanner', 'CryoCargo', 'CryoComputer', 'CryoCondenser', 'CryoGun', 'VibroFlotator',
    'BotRadar', 'LaserBattery', 'ElectroOsmotic', 'ResoSeparator'
);
