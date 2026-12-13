package com.crafttree.dto;

/**
 * Bitta itemning davrdagi odatiy narxi va savdo faolligi (bitta habda).
 * <p>
 * Narxlar vaqt bo'yicha og'irlikli: snapshotdagi narx keyingi snapshotgacha amal qilgan deb
 * hisoblanadi, shuning uchun tez-tez o'zgargan qisqa davr uzoq turgan narxdan "og'ir" emas.
 *
 * @param hours       item bozorda kuzatilgan vaqt (soat)
 * @param snapshots   item bor snapshotlar soni (davr boshidagi holat ham)
 * @param typicalAsk  odatiy sotuvchi narxi — og'irlikli mediana
 * @param lowAsk      arzon chegara — og'irlikli 10-persentil (chetki qiymatlarsiz)
 * @param highAsk     qimmat chegara — og'irlikli 90-persentil
 * @param askMoves    ketma-ket snapshotlarda eng yaxshi ask narxi yoki sotuvchilar hajmi
 *                    o'zgargan holatlar soni — savdo faolligi
 * @param bidMoves    xuddi shunday, xaridorlar tomoni uchun
 */
public record MarketItemStatsDto(
        String code,
        double hours,
        int snapshots,
        Double typicalAsk,
        Double lowAsk,
        Double highAsk,
        Double typicalBid,
        Double lowBid,
        Double highBid,
        int askMoves,
        int bidMoves) {
}
