package com.crafttree.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/**
 * Hablar orasidagi savdo yo'llari: bir habda sotuvchilardan olib, boshqasida xaridorlarga sotish.
 * Hisob saytdagi "Торговля" sahifasi bilan bir xil (frontend {@code utils/trade.ts}:
 * {@code tradeRoutes}, {@code matchBooks}) — bildirishnomadagi foyda sahifadagi bilan mos kelsin.
 */
public final class RouteFinder {

    static final double EPS = 1e-9;

    /** Order: narx va miqdor (kg yoki dona). */
    public record Order(double price, double amount) {
    }

    /** Bitta itemning order kitobi (o'yin kodi asl yozilishida). */
    public record Book(String code, List<Order> asks, List<Order> bids) {
    }

    /** Arzon sotuvchilardan qimmat xaridorlarga, toki foyda bor ekan: miqdor, sarf va tushum. */
    public record Match(double qty, double cost, double revenue) {
    }

    /** Yo'l: item (sotib olish habidagi kodi), qayerdan, qayerga va kitoblar bo'yicha natija. */
    public record Route(String code, String key, String from, String to, double qty, double cost, double revenue) {
        public double profit() {
            return revenue - cost;
        }
    }

    private RouteFinder() {
    }

    /** Hajmi noma'lum (skrinshotdan) yoki nol order'lar hisobga kirmaydi. */
    static boolean usable(Order o) {
        return o.amount() > 0 && Double.isFinite(o.price()) && o.price() > 0;
    }

    /** Sotuvchilardan arzonidan, xaridorlarga qimmatidan boshlab; foyda bo'lmasa null. */
    static Match match(List<Order> asks, List<Order> bids) {
        List<Order> a = asks.stream().filter(RouteFinder::usable).sorted(Comparator.comparingDouble(Order::price)).toList();
        List<Order> b = bids.stream().filter(RouteFinder::usable)
                .sorted(Comparator.comparingDouble(Order::price).reversed()).toList();
        int i = 0;
        int j = 0;
        double remA = a.isEmpty() ? 0 : a.get(0).amount();
        double remB = b.isEmpty() ? 0 : b.get(0).amount();
        double qty = 0;
        double cost = 0;
        double revenue = 0;
        while (i < a.size() && j < b.size() && a.get(i).price() < b.get(j).price()) {
            double q = Math.min(remA, remB);
            qty += q;
            cost += q * a.get(i).price();
            revenue += q * b.get(j).price();
            remA -= q;
            remB -= q;
            if (remA <= EPS) {
                i++;
                remA = i < a.size() ? a.get(i).amount() : 0;
            }
            if (remB <= EPS) {
                j++;
                remB = j < b.size() ? b.get(j).amount() : 0;
            }
        }
        return qty > EPS ? new Match(qty, cost, revenue) : null;
    }

    /**
     * Foydali yo'llar, foydasi bo'yicha (kattasi birinchi).
     *
     * @param hubs     hab → item kaliti → order kitobi
     * @param touching faqat shu habdan chiqadigan yoki unga keladigan yo'llar; null — hammasi
     */
    public static List<Route> routes(Map<String, Map<String, Book>> hubs, String touching) {
        List<Route> out = new ArrayList<>();
        for (Map.Entry<String, Map<String, Book>> from : hubs.entrySet()) {
            for (Map.Entry<String, Book> item : from.getValue().entrySet()) {
                Book book = item.getValue();
                if (book.asks().isEmpty()) {
                    continue;
                }
                for (Map.Entry<String, Map<String, Book>> to : hubs.entrySet()) {
                    if (to.getKey().equals(from.getKey())) {
                        continue;
                    }
                    if (touching != null && !touching.equals(from.getKey()) && !touching.equals(to.getKey())) {
                        continue;
                    }
                    Book other = to.getValue().get(item.getKey());
                    if (other == null || other.bids().isEmpty()) {
                        continue;
                    }
                    Match m = match(book.asks(), other.bids());
                    if (m != null) {
                        out.add(new Route(book.code(), item.getKey(), from.getKey(), to.getKey(), m.qty(), m.cost(), m.revenue()));
                    }
                }
            }
        }
        out.sort(Comparator.comparingDouble(Route::profit).reversed());
        return out;
    }
}
