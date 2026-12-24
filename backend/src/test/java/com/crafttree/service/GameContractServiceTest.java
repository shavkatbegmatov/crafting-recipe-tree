package com.crafttree.service;

import com.crafttree.dto.GameContractsDto;
import com.crafttree.dto.GameContractsRequest;
import com.crafttree.dto.GameContractsRequest.Amount;
import com.crafttree.dto.GameContractsRequest.Share;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.User;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.io.InputStream;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/** {@link GameContractService}: saqlash, muddatlar, nomlar va bajarilish foizi (SQL — smoke testda). */
class GameContractServiceTest {

    static final Instant AT = Instant.parse("2026-12-20T10:00:00Z");

    final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    final JsonMapper mapper = JsonMapper.builder().addModule(new JavaTimeModule()).build();
    final GameContractService service = new GameContractService(jdbc, mapper, mock(MarketService.class));
    final User user = User.builder().id(7L).username("pilot").build();

    static GameContractsRequest.Active active(String project, String template, List<Amount> recipe, List<Amount> delivered,
                                              Instant expires, List<GameContractsRequest.Check> checks) {
        return new GameContractsRequest.Active("Marex", project, template, 1, 1, UUID.randomUUID(), recipe, delivered,
                2500, 1, 4, 10, 0, 0, AT, expires, 0, 0, 3, true, "Base", 0, 0, checks, false);
    }

    static GameContractsRequest request(Instant at, GameContractsRequest.Active... active) {
        return new GameContractsRequest(at,
                List.of(new GameContractsRequest.Offer("Valtera", "SolarFarm", "SetAnchors", 1, 2,
                        List.of(new Amount("Quartz", 50)), 900, 1, 3, 9, -120, 45, false, 86400, 0)),
                List.of(active), List.of(new Share("Marex", 1000), new Share("Clarion", 5)),
                List.of(new Share("Marex", 40)), AT.plusSeconds(86400), AT.plusSeconds(2 * 86400), true, null, 3);
    }

    @Test
    void storesStateWithNearestDeadline() throws Exception {
        when(jdbc.update(anyString(), eq(7L), any(), any(), any())).thenReturn(1);
        Instant now = Instant.now();
        Instant soon = now.plus(Duration.ofHours(5));
        GameContractsRequest req = request(now,
                active("SolarFarm", "SetAnchors", List.of(), List.of(), now.plus(Duration.ofDays(400)), List.of()),
                active("SolarFarm", "SetAnchors", List.of(), List.of(), soon, List.of()));
        assertThat(service.ingest(user, req).saved()).isEqualTo(1);
        ArgumentCaptor<Object> json = ArgumentCaptor.forClass(Object.class);
        verify(jdbc).update(anyString(), eq(7L), json.capture(), eq(Timestamp.from(soon)), any());
        assertThat(mapper.readValue((String) json.getValue(), GameContractsRequest.class)).isEqualTo(req);
    }

    @Test
    void rejectsImpossibleTime() {
        for (Instant at : List.of(Instant.now().plus(Duration.ofHours(1)), Instant.parse("2020-01-01T00:00:00Z"))) {
            assertThatThrownBy(() -> service.ingest(user, request(at))).isInstanceOf(IllegalArgumentException.class);
        }
        verifyNoInteractions(jdbc);
    }

    @Test
    void resolvesItemsNamesAndSentinels() {
        Map<String, CraftItem> catalog = Map.of("quartz", CraftItem.builder().id(5L).gameCode("Quartz").build());
        GameContractsDto dto = GameContractService.toDto(request(AT, active("CargoCatapult", "PourFoundation",
                List.of(new Amount("Quartz", 50), new Amount("Block", 4)), List.of(new Amount("Quartz", 12.5)),
                AT.plus(Duration.ofDays(400)), List.of())), catalog);

        GameContractsDto.Offer offer = dto.offers().get(0);
        assertThat(offer.zone()).isEqualTo(new GameContractsDto.Zone(-120, 45));
        assertThat(offer.durationSeconds()).isEqualTo(86400L);
        assertThat(offer.stage().projectName().nameUz()).isEqualTo("Quyosh fermasi");
        assertThat(offer.requirements().get(0).itemId()).isEqualTo(5L);

        GameContractsDto.Active c = dto.active().get(0);
        assertThat(c.zone()).isNull();          // (0, 0) — zonasi yo'q
        assertThat(c.expiresAt()).isNull();     // 30 kundan uzoq — muddatsiz
        assertThat(c.requirements()).containsExactly(
                new GameContractsDto.Requirement("Quartz", 5L, false, 50, 12.5),
                new GameContractsDto.Requirement("Block", null, true, 4, 0));
        assertThat(c.progressPct()).isEqualTo(12);
        assertThat(GameContractService.remaining(c)).isEqualTo(2);
        assertThat(dto.companies()).containsExactly(new GameContractsDto.Company("Marex", 1000, 40),
                new GameContractsDto.Company("Clarion", 5, 0));
        assertThat(dto.bonus()).isEqualTo(new GameContractsDto.ShiftBonus(true, null, 3));
    }

    @Test
    void checklistProgressAndHints() {
        var road = active("Introduction", "ChildValteraRoad", List.of(), List.of(), null, List.of(
                new GameContractsRequest.Check("UnlockTechNode", "RoadSector", 0, true, 4, 0, 0),
                new GameContractsRequest.Check("BuildCells", null, 0, false, 0, 50, 12)));
        GameContractsDto.Active c = GameContractService.toDto(request(AT, road), Map.of()).active().get(0);
        assertThat(c.progressPct()).isEqualTo(50);
        assertThat(GameContractService.remaining(c)).isEqualTo(1);
        assertThat(c.stage().hint().nameEn()).contains("50 cells of road");
        assertThat(ContractNames.hint("Introduction", "ChildContract2", "Valtera", 2).nameEn()).contains("Charger repair");
        assertThat(ContractNames.hint("Introduction", "ChildContract3", "Valtera", 3).nameEn()).contains("waterproofing");
        assertThat(ContractNames.hint("SolarFarm", "SetAnchors", "Valtera", 1)).isNull();
        assertThat(ContractNames.template("#99").nameUz()).isEqualTo("#99");
    }

    /** Har nom 4 tilda ham bor. */
    @Test
    void namesAreCompleteInAllLanguages() throws Exception {
        try (InputStream in = getClass().getResourceAsStream("/contracts/names.json")) {
            var root = new ObjectMapper().readTree(in);
            assertThat(root.path("projects")).hasSize(5);
            assertThat(root.path("templates")).hasSize(31);
            root.forEach(group -> group.fields().forEachRemaining(e -> {
                for (String f : List.of("name", "nameUz", "nameEn", "nameUzCyr")) {
                    assertThat(e.getValue().path(f).asText()).as(e.getKey() + "." + f).isNotBlank();
                }
            }));
        }
    }

    @Test
    void validatesNestedValues() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            Validator v = factory.getValidator();
            assertThat(v.validate(request(AT, active("SolarFarm", "SetAnchors", List.of(new Amount("Quartz", 1)),
                    List.of(), null, List.of())))).isEmpty();
            assertThat(v.validate(request(AT, active("SolarFarm", "SetAnchors", List.of(new Amount("Quartz", -1)),
                    List.of(), null, List.of())))).hasSize(1);
            assertThat(v.validate(request(AT, active("", "SetAnchors", List.of(), List.of(), null, List.of()))))
                    .hasSize(1);
        }
    }
}
