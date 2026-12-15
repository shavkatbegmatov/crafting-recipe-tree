package com.crafttree.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class OrderFillDetectorTest {

    private static OrderStanding.Order mine(double price, double amount) {
        return new OrderStanding.Order(price, amount, "Pilot", false);
    }

    private static OrderStanding.Order rival(double price, double amount) {
        return new OrderStanding.Order(price, amount, "Rival", false);
    }

    @Test
    @DisplayName("qisman sotilganda farq, taxminiy summa va qolgan hajm hisoblanadi")
    void partialSell() {
        Map<String, OrderStanding.Book> prev = Map.of("alumite",
                new OrderStanding.Book("Alumite", List.of(mine(2.5, 500), rival(3.0, 100)), List.of()));
        Map<String, OrderStanding.Book> curr = Map.of("alumite",
                new OrderStanding.Book("Alumite", List.of(mine(2.5, 180), rival(3.0, 100)), List.of()));

        List<OrderFillDetector.Fill> fills = OrderFillDetector.detect(prev, curr, "pilot");
        assertThat(fills).singleElement().satisfies(f -> {
            assertThat(f.code()).isEqualTo("Alumite");
            assertThat(f.side()).isEqualTo("ask");
            assertThat(f.filledQty()).isEqualTo(320.0);
            assertThat(f.remainingQty()).isEqualTo(180.0);
            assertThat(f.price()).isEqualTo(2.5);
            assertThat(f.estimatedTotal()).isEqualTo(800.0);
            assertThat(f.complete()).isFalse();
        });
    }

    @Test
    @DisplayName("order kitobdan butunlay ketganda to'liq bajarilgan deb belgilanadi")
    void completeFillAndMissingItem() {
        Map<String, OrderStanding.Book> prev = new LinkedHashMap<>();
        prev.put("zircon", new OrderStanding.Book("Zircon", List.of(mine(65.0, 10)), List.of()));
        prev.put("salt", new OrderStanding.Book("Salt", List.of(), List.of(mine(12.0, 50))));

        Map<String, OrderStanding.Book> curr = Map.of("salt",
                new OrderStanding.Book("Salt", List.of(), List.of()));

        List<OrderFillDetector.Fill> fills = OrderFillDetector.detect(prev, curr, "Pilot");
        assertThat(fills).hasSize(2);
        // Kattaroq summa birinchi: Zircon 650 vs Salt 600
        assertThat(fills.get(0).code()).isEqualTo("Zircon");
        assertThat(fills.get(0).complete()).isTrue();
        assertThat(fills.get(0).remainingQty()).isZero();
        assertThat(fills.get(1).code()).isEqualTo("Salt");
        assertThat(fills.get(1).side()).isEqualTo("bid");
        assertThat(fills.get(1).filledQty()).isEqualTo(50.0);
        assertThat(fills.get(1).complete()).isTrue();
    }

    @Test
    @DisplayName("narx o'zgartirilib hajm saqlanganda yoki shovqindan kichik farqda xabar chiqmaydi")
    void repricingOrTinyNoiseProducesNoFill() {
        Map<String, OrderStanding.Book> prev = Map.of("water",
                new OrderStanding.Book("Water", List.of(mine(4.0, 200)), List.of()));
        Map<String, OrderStanding.Book> curr = Map.of("water",
                new OrderStanding.Book("Water", List.of(mine(3.8, 199.995)), List.of()));

        assertThat(OrderFillDetector.detect(prev, curr, "Pilot")).isEmpty();
        assertThat(OrderFillDetector.detect(prev, curr, " ")).isEmpty();
    }
}
