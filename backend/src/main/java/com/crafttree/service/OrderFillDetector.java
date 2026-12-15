package com.crafttree.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * Ikki ketma-ket bozor snapshoti orasida foydalanuvchining (o'yindagi niki bo'yicha) qisman
 * yoki to'liq bajarilgan orderlarini aniqlaydi.
 * <p>
 * Har item va tomon uchun egasining jami hajmi solishtiriladi: faqat jami hajm kamaygan
 * hollarda xabar beriladi — shuning uchun order narxini o'zgartirib qayta qo'yganda (hajm
 * saqlanganda) yolg'on "sotildi" xabari chiqmaydi.
 */
public final class OrderFillDetector {

    private static final double MIN_FILL = 0.01;
    private static final double EPS = 1e-6;

    private OrderFillDetector() {
    }

    /**
     * Bajarilgan order xulosasi.
     *
     * @param side         {@code ask} (sotildi) yoki {@code bid} (sotib olindi)
     * @param filledQty    bajarilgan miqdor (kg yoki dona)
     * @param remainingQty yangi snapshotda qolgan miqdor (0 bo'lsa to'liq bajarilgan)
     * @param price        oldingi snapshotdagi o'rtacha narx
     * @param complete     order kitobdan butunlay ketgani
     */
    public record Fill(String code, String key, String side, double filledQty, double remainingQty,
                       double price, boolean complete) {

        public double estimatedTotal() {
            return round2(filledQty * price);
        }
    }

    /** Oldingi va hozirgi kitoblarni solishtirib bajarilgan orderlarni qaytaradi (kattasi avval). */
    public static List<Fill> detect(Map<String, OrderStanding.Book> previous,
                                    Map<String, OrderStanding.Book> current,
                                    String nick) {
        if (previous == null || previous.isEmpty() || nick == null || nick.isBlank()) {
            return List.of();
        }
        List<Fill> out = new ArrayList<>();
        for (Map.Entry<String, OrderStanding.Book> e : previous.entrySet()) {
            OrderStanding.Book prev = e.getValue();
            OrderStanding.Book curr = current == null ? null : current.get(e.getKey());
            Fill ask = detectSide(prev.code(), e.getKey(), "ask", prev.asks(),
                    curr == null ? List.of() : curr.asks(), nick);
            if (ask != null) {
                out.add(ask);
            }
            Fill bid = detectSide(prev.code(), e.getKey(), "bid", prev.bids(),
                    curr == null ? List.of() : curr.bids(), nick);
            if (bid != null) {
                out.add(bid);
            }
        }
        out.sort(Comparator.comparingDouble(Fill::estimatedTotal).reversed().thenComparing(Fill::key));
        return out;
    }

    private static Fill detectSide(String code, String key, String side,
                                   List<OrderStanding.Order> prevOrders,
                                   List<OrderStanding.Order> currOrders,
                                   String nick) {
        double prevTotal = 0;
        double weightedSum = 0;
        for (OrderStanding.Order o : prevOrders) {
            if (o.amount() > 0 && o.price() > 0 && OrderStanding.isMine(o.owner(), nick)) {
                prevTotal += o.amount();
                weightedSum += o.amount() * o.price();
            }
        }
        if (prevTotal < MIN_FILL) {
            return null;
        }
        double currTotal = 0;
        for (OrderStanding.Order o : currOrders) {
            if (o.amount() > 0 && o.price() > 0 && OrderStanding.isMine(o.owner(), nick)) {
                currTotal += o.amount();
            }
        }
        double delta = prevTotal - currTotal;
        if (delta < MIN_FILL) {
            return null;
        }
        boolean complete = currTotal < EPS;
        double avgPrice = weightedSum / prevTotal;
        return new Fill(code, key, side, round2(delta), complete ? 0.0 : round2(currTotal), round2(avgPrice), complete);
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
