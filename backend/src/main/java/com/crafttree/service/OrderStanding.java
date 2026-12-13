package com.crafttree.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Hab order kitobida foydalanuvchining (o'yindagi niki bo'yicha) orderlari qanday turgani: har
 * item va tomon uchun uning eng yaxshi narxi va boshqalarning (NPC ham) eng yaxshi narxi.
 * Sotishda (ask) arzonroq, sotib olishda (bid) qimmatroq narx qo'yilgan bo'lsa — o'zib ketilgan.
 * Frontend {@code utils/myOrders.ts} bilan bir xil.
 */
public final class OrderStanding {

    private static final double EPS = 1e-9;

    private OrderStanding() {
    }

    /** Bitta order: egasi o'yindagi nik; NPC orderida egasi kompaniya nomi bo'lishi mumkin. */
    public record Order(double price, double amount, String owner, boolean npc) {
    }

    /** Itemning order kitobi (rank tartibida). */
    public record Book(String code, List<Order> asks, List<Order> bids) {
    }

    /**
     * Foydalanuvchining bitta item va tomondagi holati.
     *
     * @param side       {@code ask} — sotyapti, {@code bid} — sotib olyapti
     * @param myPrice    eng yaxshi narxi (sotishda eng arzoni, olishda eng qimmati)
     * @param myAmount   shu tomondagi orderlari jami miqdori
     * @param rivalPrice boshqalarning eng yaxshi narxi; raqib bo'lmasa null
     */
    public record Standing(String code, String key, String side, double myPrice, double myAmount,
                           Double rivalPrice, String rivalOwner, boolean rivalNpc) {

        /** Boshqa birov yaxshiroq narx qo'ygan. */
        public boolean undercut() {
            if (rivalPrice == null) {
                return false;
            }
            return "ask".equals(side) ? rivalPrice < myPrice - EPS : rivalPrice > myPrice + EPS;
        }
    }

    /** Nik solishtirish: bo'shliqlarsiz, katta-kichik harf farqsiz. */
    public static boolean isMine(String owner, String nick) {
        return owner != null && nick != null && !nick.isBlank()
                && owner.strip().toLowerCase(Locale.ROOT).equals(nick.strip().toLowerCase(Locale.ROOT));
    }

    /** Kitobdagi barcha holatlar (item kaliti bo'yicha kitoblar). */
    public static List<Standing> standings(Map<String, Book> books, String nick) {
        List<Standing> out = new ArrayList<>();
        for (Map.Entry<String, Book> e : books.entrySet()) {
            Book b = e.getValue();
            Standing ask = side(b.code(), e.getKey(), "ask", b.asks(), nick);
            if (ask != null) {
                out.add(ask);
            }
            Standing bid = side(b.code(), e.getKey(), "bid", b.bids(), nick);
            if (bid != null) {
                out.add(bid);
            }
        }
        return out;
    }

    private static Standing side(String code, String key, String side, List<Order> orders, String nick) {
        boolean ask = "ask".equals(side);
        Double mine = null;
        double amount = 0;
        Order rival = null;
        for (Order o : orders) {
            if (!(o.price() > 0)) {
                continue;
            }
            if (isMine(o.owner(), nick)) {
                amount += o.amount();
                if (mine == null || (ask ? o.price() < mine : o.price() > mine)) {
                    mine = o.price();
                }
            } else if (rival == null || (ask ? o.price() < rival.price() : o.price() > rival.price())) {
                rival = o;
            }
        }
        if (mine == null) {
            return null;
        }
        return new Standing(code, key, side, mine, amount,
                rival == null ? null : rival.price(), rival == null ? null : rival.owner(), rival != null && rival.npc());
    }
}
