package com.crafttree.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link OrderStanding}: nik bo'yicha orderlar va raqobat. */
class OrderStandingTest {

    private static OrderStanding.Order o(double price, double amount, String owner) {
        return new OrderStanding.Order(price, amount, owner, false);
    }

    private static OrderStanding.Order npc(double price, double amount) {
        return new OrderStanding.Order(price, amount, "Federation", true);
    }

    @Test
    @DisplayName("sotishda eng arzoni, olishda eng qimmati; nik katta-kichik harf va bo'shliqsiz solishtiriladi")
    void standings() {
        Map<String, OrderStanding.Book> books = new LinkedHashMap<>();
        // Alumite: men 2,10 va 2,00 dan sotyapman, raqib 1,95 dan — o'zib ketilgan
        books.put("alumite", new OrderStanding.Book("Alumite",
                List.of(o(1.95, 100, "Rival"), o(2.0, 300, "Pilot"), o(2.1, 200, " pilot ")), List.of()));
        // Water: men 5 dan olyapman, NPC 4,5 dan — men eng yaxshisi
        books.put("water", new OrderStanding.Book("Water", List.of(o(9, 10, "Rival")),
                List.of(o(5, 1000, "PILOT"), npc(4.5, 5000))));
        // Salt: menda order yo'q
        books.put("salt", new OrderStanding.Book("Salt", List.of(o(3, 10, "Rival")), List.of()));

        List<OrderStanding.Standing> s = OrderStanding.standings(books, "Pilot");
        assertThat(s).extracting(OrderStanding.Standing::code, OrderStanding.Standing::side)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("Alumite", "ask"),
                        org.assertj.core.groups.Tuple.tuple("Water", "bid"));
        OrderStanding.Standing alumite = s.get(0);
        assertThat(alumite.myPrice()).isEqualTo(2.0);
        assertThat(alumite.myAmount()).isEqualTo(500);
        assertThat(alumite.rivalPrice()).isEqualTo(1.95);
        assertThat(alumite.rivalOwner()).isEqualTo("Rival");
        assertThat(alumite.undercut()).isTrue();
        OrderStanding.Standing water = s.get(1);
        assertThat(water.rivalPrice()).isEqualTo(4.5);
        assertThat(water.rivalNpc()).isTrue();
        assertThat(water.undercut()).isFalse();
    }

    @Test
    @DisplayName("olishda qimmatroq xaridor — o'zib ketilgan; teng narx va raqibsiz — yo'q; nik bo'sh — hech narsa")
    void bidsTiesAndEmpty() {
        Map<String, OrderStanding.Book> books = Map.of(
                "coltan", new OrderStanding.Book("Coltan", List.of(o(150, 5, "Pilot"), o(150, 5, "Rival")),
                        List.of(o(120, 5, "Pilot"), o(121, 5, "Rival"))),
                "gem", new OrderStanding.Book("Gem", List.of(o(50, 1, "Pilot")), List.of()));
        Map<String, OrderStanding.Standing> byKey = new LinkedHashMap<>();
        for (OrderStanding.Standing s : OrderStanding.standings(books, "pilot")) {
            byKey.put(s.code() + '|' + s.side(), s);
        }
        assertThat(byKey.get("Coltan|bid").undercut()).isTrue();
        assertThat(byKey.get("Coltan|ask").undercut()).isFalse();
        assertThat(byKey.get("Gem|ask").rivalPrice()).isNull();
        assertThat(byKey.get("Gem|ask").undercut()).isFalse();
        assertThat(OrderStanding.standings(books, " ")).isEmpty();
        assertThat(OrderStanding.isMine(null, "pilot")).isFalse();
    }
}
