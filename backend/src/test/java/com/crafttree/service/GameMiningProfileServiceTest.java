package com.crafttree.service;

import com.crafttree.dto.MiningProfileDto;
import com.crafttree.dto.MiningProfileRequest;
import com.crafttree.entity.User;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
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

/** {@link GameMiningProfileService}: vaqt chegarasi, saqlanadigan JSON va so'rov cheklovlari (SQL — smoke testda). */
class GameMiningProfileServiceTest {

    final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    final JsonMapper mapper = JsonMapper.builder().addModule(new JavaTimeModule()).build();
    final GameMiningProfileService service = new GameMiningProfileService(jdbc, mapper);
    final User user = User.builder().id(7L).username("miner").build();
    final UUID botId = UUID.fromString("0a0a0a0a-1111-4111-8111-111111111111");

    private MiningProfileRequest request(Instant at, double drill) {
        return new MiningProfileRequest(at, List.of(new MiningProfileDto.Skill("Mining", 135, 2.0484)),
                List.of(new MiningProfileDto.Bot(botId, drill, 1.1, "Impactor", null,
                        List.of(new MiningProfileDto.ItemMult("Quartz", 1.5)))));
    }

    @Test
    void storesProfileAsJson() throws Exception {
        when(jdbc.update(anyString(), eq(7L), any(), any())).thenReturn(1);
        var res = service.ingest(user, request(Instant.now(), 4.0));
        assertThat(res.saved()).isEqualTo(1);
        assertThat(res.skipped()).isZero();
        ArgumentCaptor<Object> json = ArgumentCaptor.forClass(Object.class);
        verify(jdbc).update(anyString(), eq(7L), json.capture(), any());
        var stored = mapper.readValue((String) json.getValue(), GameMiningProfileService.Stored.class);
        assertThat(stored.bots()).isEqualTo(request(Instant.now(), 4.0).bots());
        assertThat(stored.skills()).isEqualTo(request(Instant.now(), 4.0).skills());
    }

    @Test
    void rejectsImpossibleTime() {
        for (Instant at : List.of(Instant.now().plus(Duration.ofHours(1)), Instant.parse("2020-01-01T00:00:00Z"))) {
            assertThatThrownBy(() -> service.ingest(user, request(at, 4.0)))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        verifyNoInteractions(jdbc);
    }

    @Test
    void validatesNestedValues() {
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            Validator v = factory.getValidator();
            assertThat(v.validate(request(Instant.now(), 4.0))).isEmpty();
            assertThat(v.validate(request(Instant.now(), -1.0))).hasSize(1);
            assertThat(v.validate(request(Instant.now(), 5000.0))).hasSize(1);
            assertThat(v.validate(new MiningProfileRequest(Instant.now(),
                    List.of(new MiningProfileDto.Skill("", 1, 1.0)), List.of()))).hasSize(1);
        }
    }
}
