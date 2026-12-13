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
 * @param seenLowAsk  snapshotlarda ko'rilgan eng arzon ask — og'irliksiz (vaqtga qaramaydi):
 *                    kamdan-kam kuzatiladigan hablarda narx tashriflar orasida qanchalik
 *                    o'zgarganini ko'rsatadi (og'irlikli kvantillar u yerda bitta qiymatga tushadi)
 * @param seenHighAsk ko'rilgan eng qimmat ask
 * @param seenLowBid  ko'rilgan eng past bid
 * @param seenHighBid ko'rilgan eng yuqori bid
 * @param seenHours   item bor birinchi va oxirgi snapshot orasidagi vaqt (soat) — narx qancha
 *                    muddat davomida kuzatilgani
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
        int bidMoves,
        Double seenLowAsk,
        Double seenHighAsk,
        Double seenLowBid,
        Double seenHighBid,
        double seenHours) {
}
