-- O'yinda dona bilan sanaladigan itemlar miqdorini tuzatish.
--
-- O'yin miqdorni butun son bilan saqlaydi va ItemProps.pointPos bo'yicha ko'rsatadi: xomashyo va
-- materiallar kg (son / 100), bloklar, itemlar va modullar esa dona. Recorder shu paytgacha hamma
-- itemni 100 ga bo'lib yuborgan — dona itemda 1 dona 0.01 bo'lib yozilgan. Recorder endi `units: 2`
-- bilan to'g'ri birlikda yuboradi (eski recorder so'rovini backend o'zi tuzatadi), bu migratsiya esa
-- yozib bo'lingan ma'lumotni bir marta ×100 qiladi. Ro'yxat com.crafttree.util.GameUnits bilan bir xil.
-- Narxlarga tegilmaydi: o'yin narxni har birlik uchun beradi (dona itemda ₣/dona).

CREATE TEMPORARY TABLE piece_codes (code VARCHAR(32) PRIMARY KEY) ON COMMIT DROP;
INSERT INTO piece_codes (code) VALUES
    ('Block'), ('RoadSector'), ('MilitaryBlock'), ('EnergyBlock'), ('SmallBuildPack'),
    ('MediumBuildPack'), ('LargeBuildPack'), ('Filter'), ('Electronics'), ('AtmoTank'),
    ('HyperCap'), ('IonicCircuit'), ('Magnet'), ('Superconductor'), ('MiningCharge'),
    ('ThermoAmmo'), ('AcidAmmo'), ('PiezoAmmo'), ('IonicAmmo'), ('PlasmaCharge'), ('GasCharge'),
    ('Cargo'), ('Hull'), ('BodyBus'), ('BodyCargo'), ('BodyFighter'), ('LaserGun'), ('Drill'),
    ('Impactor'), ('Cutter'), ('LaserDrill'), ('Centrifuge'), ('Dehydrator'), ('Evaporator'),
    ('GasCatcher'), ('Degasser'), ('ElectroSep'), ('Screen'), ('Battery'), ('LaserScanner'),
    ('AcidGun'), ('ThermoGun'), ('PiezoGun'), ('IonicGun'), ('HeavyHull'), ('AcidHull'),
    ('ThermoReactor'), ('PlasmaReactor'), ('CryoReactor'), ('IonicJet'), ('ThermoJet'),
    ('Accumulator'), ('MagSep'), ('PlasmaCentrifuge'), ('VibroFlotator'), ('ResoSeparator'),
    ('ElectroOsmotic'), ('Pyrolyzer'), ('CryoCondenser'), ('Leacher'), ('SpectroScanner'),
    ('Compactor'), ('CryoCargo'), ('LaserCargo'), ('LaserBattery'), ('LaserGenerator'),
    ('PlasmaJet'), ('CryoComputer'), ('CryoGun'), ('GeoRadar'), ('BotRadar'), ('Drill2'), ('Gun'),
    ('Jet');

UPDATE market_orders o
   SET amount_kg = round((o.amount_kg * 100)::numeric)
  FROM piece_codes p
 WHERE o.item_code = p.code AND o.amount_kg IS NOT NULL;

UPDATE market_prices m
   SET ask_volume_kg = round((m.ask_volume_kg * 100)::numeric),
       bid_volume_kg = round((m.bid_volume_kg * 100)::numeric)
  FROM piece_codes p
 WHERE m.item_code = p.code;

UPDATE game_storage_items g
   SET amount_kg = round(g.amount_kg * 100)
  FROM piece_codes p
 WHERE g.item_code = p.code;
