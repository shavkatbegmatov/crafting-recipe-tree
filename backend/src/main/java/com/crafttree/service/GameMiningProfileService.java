package com.crafttree.service;

import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.dto.MiningProfileDto;
import com.crafttree.dto.MiningProfileRequest;
import com.crafttree.entity.User;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

/**
 * Qazish ko'paytmalari: recorder o'yindan o'qigan ko'nikmalar va bot modullari ta'siri. Har
 * foydalanuvchida bitta — oxirgi holat; faqat o'ziga ko'rinadi. Hisobning o'zi frontend'da
 * ({@code utils/miningBreakdown.ts}).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GameMiningProfileService {

    private static final MiningProfileDto EMPTY = new MiningProfileDto(null, List.of(), List.of());

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;

    /** Bazadagi JSON. */
    record Stored(List<MiningProfileDto.Skill> skills, List<MiningProfileDto.Bot> bots) {
    }

    /** Eski (yoki xuddi shu) holat yangisini bosmaydi — {@code skipped} bo'lib qaytadi. */
    @Transactional
    public MapIngestResultDto ingest(User uploader, MiningProfileRequest req) {
        Instant at = req.capturedAt();
        if (at.isAfter(Instant.now().plus(MarketService.MAX_CLOCK_SKEW)) || at.isBefore(MarketService.MIN_CAPTURED_AT)) {
            throw new IllegalArgumentException("capturedAt is out of range");
        }
        String json;
        try {
            json = objectMapper.writeValueAsString(new Stored(req.skills(), req.bots()));
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Invalid mining profile", e);
        }
        int updated = jdbc.update("""
                INSERT INTO game_mining_profiles (user_id, profile, captured_at) VALUES (?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE
                SET profile = EXCLUDED.profile, captured_at = EXCLUDED.captured_at, updated_at = CURRENT_TIMESTAMP
                WHERE game_mining_profiles.captured_at < EXCLUDED.captured_at
                """, uploader.getId(), json, Timestamp.from(at));
        return new MapIngestResultDto(updated, 1 - updated);
    }

    @Transactional(readOnly = true)
    public MiningProfileDto get(User user) {
        return jdbc.query("SELECT profile, captured_at FROM game_mining_profiles WHERE user_id = ?",
                (rs, n) -> parse(rs.getString(1), rs.getTimestamp(2).toInstant()), user.getId())
                .stream().findFirst().orElse(EMPTY);
    }

    private MiningProfileDto parse(String json, Instant capturedAt) {
        try {
            Stored s = objectMapper.readValue(json, Stored.class);
            return new MiningProfileDto(capturedAt, s.skills(), s.bots());
        } catch (JsonProcessingException e) {
            log.warn("Mining profile is unreadable: {}", e.getOriginalMessage());
            return EMPTY;
        }
    }
}
