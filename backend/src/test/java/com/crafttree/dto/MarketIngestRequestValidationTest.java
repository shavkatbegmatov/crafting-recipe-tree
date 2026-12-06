package com.crafttree.dto;

import com.crafttree.dto.MarketIngestRequest.Item;
import com.crafttree.dto.MarketIngestRequest.Order;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link MarketIngestRequest} bean-validatsiya chegaralari. */
class MarketIngestRequestValidationTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    private static MarketIngestRequest request(String baseId, Order order) {
        return new MarketIngestRequest(baseId, null, Instant.now(), "capture", null,
                List.of(new Item("Cobaltite", 10, List.of(order), List.of())), 2);
    }

    @Test
    @DisplayName("o'yinchining bema'ni narxi (999 999 999 999 ₣/kg) — haqiqiy ma'lumot, qabul qilinadi")
    void acceptsAbsurdButRealPrice() {
        var req = request("d1a00000-0000-4000-8000-000000000003", new Order(999_999_999_999.0, 30.0, "Fail", false));
        assertThat(validator.validate(req)).isEmpty();
    }

    @Test
    @DisplayName("vaqtinchalik hab kaliti (pending:...) qabul qilinadi, bo'sh joyli id — yo'q")
    void baseIdFormat() {
        assertThat(validator.validate(request("pending:mareks-karpo", new Order(1.0, null, null, false)))).isEmpty();
        assertThat(validator.validate(request("bad id", new Order(1.0, null, null, false)))).isNotEmpty();
    }

    @Test
    @DisplayName("nol yoki manfiy narx rad etiladi")
    void rejectsNonPositivePrice() {
        assertThat(validator.validate(request("x", new Order(0.0, 1.0, null, false)))).isNotEmpty();
        assertThat(validator.validate(request("x", new Order(-5.0, 1.0, null, false)))).isNotEmpty();
    }

    @Test
    @DisplayName("hab nomlari: id formati, ro'yxat bo'sh emas, nom uzunligi chegaralangan")
    void baseNames() {
        var ok = new MarketBaseNamesRequest(List.of(
                new MarketBaseNamesRequest.Entry("70a05000-0000-4000-8000-000000000012", "Западный транзит Эупорие"),
                new MarketBaseNamesRequest.Entry("pending:mareks", null)));
        assertThat(validator.validate(ok)).isEmpty();
        assertThat(validator.validate(new MarketBaseNamesRequest(List.of()))).isNotEmpty();
        assertThat(validator.validate(new MarketBaseNamesRequest(List.of(
                new MarketBaseNamesRequest.Entry("bad id", "x"))))).isNotEmpty();
        assertThat(validator.validate(new MarketBaseNamesRequest(List.of(
                new MarketBaseNamesRequest.Entry("x", "a".repeat(129)))))).isNotEmpty();
    }
}
