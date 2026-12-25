package com.crafttree.dto;

import java.util.List;

/**
 * Botning joriy holati va yuki (real vaqtda {@code SCBotListDynamicPatch}, {@code SCBotInventory} va
 * {@code SCBotExtractionInfo} xabarlaridan). Barcha maydonlar ixtiyoriy — eski recorder faqat joy va
 * faollik vaqtini beradi.
 *
 * @param cargoFull {@code cargo} trumdagi hamma narsani o'z ichiga oladimi. {@code false} — recorder o'yin
 *                  davomida ishga tushgan va faqat keyin o'zgarganlarini biladi; null — eski recorder
 */
public record BotTelemetryDto(
        Double cargoKg,
        List<CargoItem> cargo,
        Double energy,
        Double hull,
        String baseId,
        String baseName,
        Boolean hasProgram,
        Integer queueLen,
        String status,
        Long activeAt,
        Extraction extraction,
        Boolean cargoFull) {

    /**
     * Energiya shundan kam qolsa — bot energiyasiz. O'yin bot holatini faqat o'zgarganda yuboradi: navbatdagi
     * qadamga energiyasi yetmagan bot bir necha birlik qoldiq (kuzatilgani 1–12) bilan qotib qoladi va undan
     * boshqa xabar kelmaydi, ya'ni aniq 0 ni kutib bo'lmaydi. Qazish daqiqasiga ~1000 birlik sarflaydi —
     * 100 birlik bir necha soniyaga yetadi.
     */
    public static final double OUT_OF_ENERGY = 100.0;

    /** Energiyasi (deyarli) tugagan; noma'lum bo'lsa — yo'q. */
    public static boolean outOfEnergy(Double energy) {
        return energy != null && energy <= OUT_OF_ENERGY;
    }

    public BotTelemetryDto(Double cargoKg, List<CargoItem> cargo, Double energy, Double hull, String baseId,
                           String baseName, Boolean hasProgram, Integer queueLen, String status, Long activeAt) {
        this(cargoKg, cargo, energy, hull, baseId, baseName, hasProgram, queueLen, status, activeAt, null, null);
    }

    public BotTelemetryDto(Double cargoKg, List<CargoItem> cargo, Double energy, Double hull, String baseId,
                           String baseName, Boolean hasProgram, Integer queueLen, String status, Long activeAt,
                           Extraction extraction) {
        this(cargoKg, cargo, energy, hull, baseId, baseName, hasProgram, queueLen, status, activeAt, extraction, null);
    }

    public record CargoItem(String code, double amount) {
    }

    /**
     * Joriy qazish seansi (o'yindagi «Добыча» paneli). {@code startedAt} / {@code at} — unix ms
     * (recorder soati), {@code items} — avval hozir qazilayotganlar (tezlik bo'yicha), keyin seansda
     * oldinroq olinganlar ({@code rate = 0}).
     */
    public record Extraction(long startedAt, long at, List<ExtractionItem> items) {
    }

    /**
     * @param amount seans boshidan beri olingan (kg yoki dona)
     * @param rate   hozirgi tezlik — so'nggi daqiqadagi o'sish, soatiga
     * @param missed olinmay qolgani (trum to'lgan va h.k.) yoki null
     */
    public record ExtractionItem(String code, double amount, double rate, Double missed) {
    }
}
