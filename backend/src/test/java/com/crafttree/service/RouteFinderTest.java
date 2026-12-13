package com.crafttree.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link RouteFinder}: kitoblarni moslash va yo'llar — frontend {@code tradeRoutes} bilan bir xil. */
class RouteFinderTest {

    private static RouteFinder.Order o(double price, double amount) {
        return new RouteFinder.Order(price, amount);
    }

    private static RouteFinder.Book book(String code, List<RouteFinder.Order> asks, List<RouteFinder.Order> bids) {
        return new RouteFinder.Book(code, asks, bids);
    }

    @Test
    @DisplayName("match — arzon sotuvchidan qimmat xaridorga, foyda tugaganda to'xtaydi; yaroqsiz order'lar kirmaydi")
    void match() {
        RouteFinder.Match m = RouteFinder.match(
                List.of(o(12, 50), o(10, 100), o(1, 0), o(Double.NaN, 5)),
                List.of(o(20, 120), o(11, 500), o(99, 0)));
        // 100 kg 10 → 20, 20 kg 12 → 20; keyin 12 < 11 emas
        assertThat(m.qty()).isEqualTo(120);
        assertThat(m.cost()).isEqualTo(100 * 10 + 20 * 12);
        assertThat(m.revenue()).isEqualTo(120 * 20);
        assertThat(RouteFinder.match(List.of(o(5, 10)), List.of(o(4, 10)))).isNull();
        assertThat(RouteFinder.match(List.of(), List.of(o(4, 10)))).isNull();
    }

    @Test
    @DisplayName("routes — har item va hablar jufti, foydasi bo'yicha; touching — faqat shu habga tegishlilari")
    void routes() {
        Map<String, Map<String, RouteFinder.Book>> hubs = new LinkedHashMap<>();
        hubs.put("mareks", Map.of(
                "ammonia", book("Ammonia", List.of(o(14.81, 500)), List.of()),
                "salt", book("Salt", List.of(o(100, 10)), List.of())));
        hubs.put("dia", Map.of(
                "ammonia", book("Ammonia", List.of(), List.of(o(30, 200))),
                "salt", book("Salt", List.of(), List.of(o(150, 10)))));
        hubs.put("keo", Map.of("salt", book("Salt", List.of(o(90, 5)), List.of(o(120, 10)))));

        List<RouteFinder.Route> all = RouteFinder.routes(hubs, null);
        assertThat(all).extracting(r -> r.code() + ":" + r.from() + ">" + r.to())
                .containsExactly("Ammonia:mareks>dia", "Salt:mareks>dia", "Salt:keo>dia", "Salt:mareks>keo");
        assertThat(all.get(0).profit()).isEqualTo(200 * (30 - 14.81), org.assertj.core.data.Offset.offset(1e-9));
        assertThat(all.get(0).key()).isEqualTo("ammonia");

        assertThat(RouteFinder.routes(hubs, "keo")).extracting(r -> r.from() + ">" + r.to())
                .containsExactly("keo>dia", "mareks>keo");
    }
}
