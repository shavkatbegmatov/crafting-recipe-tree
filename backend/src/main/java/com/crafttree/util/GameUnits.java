package com.crafttree.util;

import java.util.Set;

/**
 * O'yindagi miqdor birliklari.
 * <p>
 * O'yin har itemni butun son bilan saqlaydi va {@code ItemProps.pointPos} bo'yicha ko'rsatadi:
 * xomashyo va materiallar (Plastic, Fuel, ...) — {@code pointPos = 2}, ya'ni kg (son / 100);
 * bloklar, itemlar va modullar — {@code pointPos = 0}, ya'ni dona. Ro'yxat o'yin qoidalaridan
 * (SCInitGameplay → GameRules.itemProps, o'yin 5.23.0) olingan; o'yinga yangi item qo'shilsa
 * shu yerga ham qo'shiladi.
 * <p>
 * Recorder so'rovidagi {@code units}: {@code null}/1 — eski recorder hamma itemni 1/100 qilib
 * yuborgan (dona itemda 1 dona → 0.01); 2 — dona itemlar dona sonida keladi.
 */
public final class GameUnits {

    /** Recorder so'rovining joriy birlik versiyasi. */
    public static final int CURRENT = 2;

    private static final Set<String> PIECES = Set.of(
            "Block", "RoadSector", "MilitaryBlock", "EnergyBlock", "SmallBuildPack", "MediumBuildPack",
            "LargeBuildPack", "Filter", "Electronics", "AtmoTank", "HyperCap", "IonicCircuit", "Magnet",
            "Superconductor", "MiningCharge", "ThermoAmmo", "AcidAmmo", "PiezoAmmo", "IonicAmmo", "PlasmaCharge",
            "GasCharge", "Cargo", "Hull", "BodyBus", "BodyCargo", "BodyFighter", "LaserGun", "Drill", "Impactor",
            "Cutter", "LaserDrill", "Centrifuge", "Dehydrator", "Evaporator", "GasCatcher", "Degasser",
            "ElectroSep", "Screen", "Battery", "LaserScanner", "AcidGun", "ThermoGun", "PiezoGun", "IonicGun",
            "HeavyHull", "AcidHull", "ThermoReactor", "PlasmaReactor", "CryoReactor", "IonicJet", "ThermoJet",
            "Accumulator", "MagSep", "PlasmaCentrifuge", "VibroFlotator", "ResoSeparator", "ElectroOsmotic",
            "Pyrolyzer", "CryoCondenser", "Leacher", "SpectroScanner", "Compactor", "CryoCargo", "LaserCargo",
            "LaserBattery", "LaserGenerator", "PlasmaJet", "CryoComputer", "CryoGun", "GeoRadar", "BotRadar",
            "Drill2", "Gun", "Jet");

    private GameUnits() {
    }

    /** O'yinda dona bilan sanaladimi (aks holda kg). */
    public static boolean isPieces(String code) {
        return code != null && PIECES.contains(code);
    }

    /**
     * Eski recorder (units {@code null} yoki 1) yuborgan miqdorni joriy birlikka o'tkazadi:
     * dona itemda ×100 (butun songa yaxlitlanadi — 0.07 × 100 float xatosiz 7 bo'lsin),
     * qolganlari o'zgarmaydi.
     */
    public static Double normalize(String code, Double amount, Integer units) {
        if (amount == null || !isLegacy(units) || !isPieces(code)) {
            return amount;
        }
        return (double) Math.round(amount * 100);
    }

    public static boolean isLegacy(Integer units) {
        return units == null || units < CURRENT;
    }
}
