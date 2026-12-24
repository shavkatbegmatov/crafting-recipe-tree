package com.crafttree.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Qazilgan minerallarni bozordagi xaridorlarga sotish qiymati. Hisob saytdagi xarita bilan bir xil
 * (frontend {@code utils/miningValue.ts}: {@code saleRevenue}, {@code tripValue}) — Telegram'dagi ₣/soat
 * xaritadagidan farq qilmasin.
 */
public final class MiningSale {

    /** Qiymat shuncha kg yuk yig'ib, birdan sotilgandagi tushumdan hisoblanadi. */
    static final double TRIP_KG = 1000;

    private MiningSale() {
    }

    /** Item kaliti ({@link MarketService#normalize}) → har habdagi xarid buyurtmalari, qimmatidan. */
    public static Map<String, List<List<RouteFinder.Order>>> bidsByCode(
            Map<String, Map<String, RouteFinder.Book>> hubs) {
        Map<String, List<List<RouteFinder.Order>>> out = new HashMap<>();
        hubs.values().forEach(books -> books.forEach((key, book) -> {
            List<RouteFinder.Order> bids = book.bids().stream().filter(RouteFinder::usable)
                    .sorted(Comparator.comparingDouble(RouteFinder.Order::price).reversed()).toList();
            if (!bids.isEmpty()) {
                out.computeIfAbsent(key, k -> new ArrayList<>()).add(bids);
            }
        }));
        return out;
    }

    /** {@code kg} miqdorni eng ko'p tushadigan bitta habda sotish tushumi: buyurtma hajmidan ortig'i sotilmaydi. */
    static double revenue(List<List<RouteFinder.Order>> hubBids, double kg) {
        double best = 0;
        for (List<RouteFinder.Order> bids : hubBids) {
            double left = kg;
            double sum = 0;
            for (RouteFinder.Order o : bids) {
                if (left <= RouteFinder.EPS) {
                    break;
                }
                double q = Math.min(left, o.amount());
                sum += q * o.price();
                left -= q;
            }
            best = Math.max(best, sum);
        }
        return best;
    }

    /**
     * Soatiga qancha tushadi, ₣: shu nisbatda {@link #TRIP_KG} aralash yuk yig'ilib, har mineral o'z ulushicha
     * sotiladi. Eng yuqori narx olinmaydi — u ko'pincha bir necha yuz grammga amal qiladi. Xaridor bo'lmasa — 0.
     *
     * @param rates item kaliti → kg/soat
     */
    public static double valuePerHour(Map<String, Double> rates, Map<String, List<List<RouteFinder.Order>>> bids) {
        double perHour = rates.values().stream().mapToDouble(Double::doubleValue).sum();
        if (!(perHour > 0)) {
            return 0;
        }
        double hours = TRIP_KG / perHour;
        double sum = 0;
        for (Map.Entry<String, Double> e : rates.entrySet()) {
            sum += revenue(bids.getOrDefault(e.getKey(), List.of()), e.getValue() * hours);
        }
        return sum / hours;
    }
}
