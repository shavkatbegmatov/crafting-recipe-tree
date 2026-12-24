package com.crafttree.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/** Sonlar frontend {@code miningValue.test.ts} dagi bilan bir xil — ikki hisob ajralib ketmasin. */
class MiningSaleTest {

    private static RouteFinder.Order order(double price, double amount) {
        return new RouteFinder.Order(price, amount);
    }

    private static final Map<String, List<List<RouteFinder.Order>>> BIDS = MiningSale.bidsByCode(Map.of(
            "transit", Map.of("borate", new RouteFinder.Book("Borate", List.of(), List.of(order(2279, 0.15)))),
            "mareks", Map.of(
                    "borate", new RouteFinder.Book("Borate", List.of(), List.of(order(70, 5000), order(99999, 0))),
                    "water", new RouteFinder.Book("Water", List.of(), List.of(order(1, 5000))),
                    "salt", new RouteFinder.Book("Salt", List.of(order(5, 10)), List.of()))));

    @Test
    void sellsNoMoreThanOrdersInTheBestHub() {
        assertThat(BIDS).containsOnlyKeys("borate", "water");
        assertThat(MiningSale.revenue(BIDS.get("borate"), 0.1)).isCloseTo(227.9, within(1e-9));
        assertThat(MiningSale.revenue(BIDS.get("borate"), 1)).isCloseTo(341.85, within(1e-9));
        assertThat(MiningSale.revenue(BIDS.get("borate"), 1000)).isEqualTo(70000);
        assertThat(MiningSale.revenue(List.of(), 5)).isZero();
    }

    @Test
    void hourIsWorthItsShareOfAThousandKgTrip() {
        // 1 000 kg yukda 900 kg suv va 100 kg borat: 900 + 7 000 ₣, shuncha yuk 100 soatda yig'iladi
        assertThat(MiningSale.valuePerHour(Map.of("water", 9.0, "borate", 1.0), BIDS)).isCloseTo(79, within(1e-9));
        assertThat(MiningSale.valuePerHour(Map.of("salt", 5.0), BIDS)).isZero();
        assertThat(MiningSale.valuePerHour(Map.of(), BIDS)).isZero();
    }
}
