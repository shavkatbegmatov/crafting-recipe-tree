package com.crafttree.service;

import com.crafttree.dto.GameContractsDto;
import com.crafttree.dto.GameContractsDto.Active;
import com.crafttree.dto.GameContractsDto.Company;
import com.crafttree.dto.GameContractsDto.Offer;
import com.crafttree.dto.GameContractsDto.Requirement;
import com.crafttree.dto.GameContractsDto.ShiftBonus;
import com.crafttree.dto.GameContractsDto.Stage;
import com.crafttree.dto.GameContractsDto.Zone;
import com.crafttree.dto.GameContractsRequest;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.User;
import com.crafttree.util.GameUnits;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * O'yindagi kontraktlar: recorder yuborgan oxirgi holat (takliflar, olingani, kompaniyalar ta'siri,
 * mavsum, smena bonusi). Har foydalanuvchida bitta, faqat o'ziga ko'rinadi. Qo'lda kiritilgan
 * kontraktlar alohida — {@link ContractService}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GameContractService {

    /** O'yin bundan uzoq muddatni "muddatsiz" deb ko'rsatadi. */
    static final Duration MAX_TERM = Duration.ofDays(30);
    private static final GameContractsDto EMPTY = new GameContractsDto(null, List.of(), List.of(), List.of(),
            null, null, new ShiftBonus(false, null, 0));

    private final JdbcTemplate jdbc;
    private final ObjectMapper objectMapper;
    private final MarketService marketService;

    /** Muddati yaqin kontrakt (eslatma uchun). */
    public record Upcoming(long userId, Active contract) {
    }

    /** Eski (yoki xuddi shu) holat yangisini bosmaydi — {@code skipped} bo'lib qaytadi. */
    @Transactional
    public MapIngestResultDto ingest(User uploader, GameContractsRequest req) {
        Instant at = req.capturedAt();
        if (at.isAfter(Instant.now().plus(MarketService.MAX_CLOCK_SKEW)) || at.isBefore(MarketService.MIN_CAPTURED_AT)) {
            throw new IllegalArgumentException("capturedAt is out of range");
        }
        String json;
        try {
            json = objectMapper.writeValueAsString(req);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Invalid contracts state", e);
        }
        Timestamp deadline = req.active().stream()
                .map(c -> deadline(c, at))
                .filter(Objects::nonNull)
                .min(Instant::compareTo)
                .map(Timestamp::from)
                .orElse(null);
        int updated = jdbc.update("""
                INSERT INTO game_contract_states (user_id, state, next_deadline, captured_at) VALUES (?, ?, ?, ?)
                ON CONFLICT (user_id) DO UPDATE
                SET state = EXCLUDED.state, next_deadline = EXCLUDED.next_deadline,
                    captured_at = EXCLUDED.captured_at, updated_at = CURRENT_TIMESTAMP
                WHERE game_contract_states.captured_at < EXCLUDED.captured_at
                """, uploader.getId(), json, deadline, Timestamp.from(at));
        return new MapIngestResultDto(updated, 1 - updated);
    }

    @Transactional(readOnly = true)
    public GameContractsDto get(User user) {
        return jdbc.query("SELECT state FROM game_contract_states WHERE user_id = ?",
                        (rs, n) -> parse(rs.getString(1)), user.getId())
                .stream().filter(Objects::nonNull).findFirst()
                .map(r -> toDto(r, marketService.catalogByCode()))
                .orElse(EMPTY);
    }

    /** Muddati {@code (from, to]} oralig'ida tugaydigan olingan kontraktlar — hamma foydalanuvchilarniki. */
    @Transactional(readOnly = true)
    public List<Upcoming> upcoming(Instant from, Instant to) {
        List<Upcoming> out = new ArrayList<>();
        jdbc.query("SELECT user_id, state FROM game_contract_states WHERE next_deadline > ? AND next_deadline <= ?",
                rs -> {
                    GameContractsRequest state = parse(rs.getString(2));
                    if (state == null) {
                        return;
                    }
                    long userId = rs.getLong(1);
                    // Item nomlari bu yerda kerak emas — katalogsiz
                    for (Active c : toDto(state, Map.of()).active()) {
                        if (c.expiresAt() != null && c.expiresAt().isAfter(from) && !c.expiresAt().isAfter(to)) {
                            out.add(new Upcoming(userId, c));
                        }
                    }
                }, Timestamp.from(from), Timestamp.from(to));
        return out;
    }

    private GameContractsRequest parse(String json) {
        try {
            return objectMapper.readValue(json, GameContractsRequest.class);
        } catch (JsonProcessingException e) {
            log.warn("Contracts state is unreadable: {}", e.getOriginalMessage());
            return null;
        }
    }

    static GameContractsDto toDto(GameContractsRequest r, Map<String, CraftItem> catalog) {
        List<Offer> offers = r.offers().stream()
                .map(o -> new Offer(stage(o.company(), o.project(), o.template(), o.stageNumber()),
                        requirements(o.recipe(), List.of(), catalog), o.reward(), o.progressDelta(), o.progress(),
                        o.cap(), zone(o.x(), o.y()), o.fromBaseStorage(), duration(o.durationSeconds()),
                        o.objectiveTarget()))
                .toList();
        List<Active> active = r.active().stream()
                .map(c -> {
                    List<Requirement> reqs = requirements(c.recipe(), c.delivered(), catalog);
                    return new Active(stage(c.company(), c.project(), c.template(), c.stageNumber()), c.instanceId(),
                            reqs, c.reward(), c.progressDelta(), c.progress(), c.cap(), zone(c.x(), c.y()),
                            c.acceptedAt(), deadline(c, r.capturedAt()), c.deliveredCount(), c.deliveredFed(),
                            c.bonusCoef(), c.fromBaseStorage(), c.cancelRefund(), c.objectiveProgress(),
                            c.objectiveTarget(),
                            c.checklist().stream().map(k -> new GameContractsDto.Check(k.kind(), k.item(), k.fed(),
                                    k.done(), k.count(), k.progress())).toList(),
                            c.claimable(), progressPct(reqs, c));
                })
                .toList();
        Map<String, double[]> shares = new LinkedHashMap<>();
        r.totals().forEach(s -> shares.computeIfAbsent(s.company(), k -> new double[2])[0] = s.fed());
        r.mine().forEach(s -> shares.computeIfAbsent(s.company(), k -> new double[2])[1] = s.fed());
        List<Company> companies = shares.entrySet().stream()
                .map(e -> new Company(e.getKey(), e.getValue()[0], e.getValue()[1]))
                .toList();
        return new GameContractsDto(r.capturedAt(), offers, active, companies, r.seasonBoundary(), r.seasonEnd(),
                new ShiftBonus(r.bonusAvailable(), r.bonusReadyAt(), r.bonusCoef()));
    }

    private static Stage stage(String company, String project, String template, int number) {
        return new Stage(company, project, ContractNames.project(project), template, ContractNames.template(template),
                ContractNames.hint(project, template, company, number), number);
    }

    private static List<Requirement> requirements(List<GameContractsRequest.Amount> recipe,
                                                  List<GameContractsRequest.Amount> delivered,
                                                  Map<String, CraftItem> catalog) {
        Map<String, Double> done = new HashMap<>();
        delivered.forEach(a -> done.merge(a.code(), a.qty(), Double::sum));
        return recipe.stream()
                .map(a -> {
                    CraftItem item = catalog.get(MarketService.normalize(a.code()));
                    return new Requirement(a.code(), item != null ? item.getId() : null, GameUnits.isPieces(a.code()),
                            a.qty(), done.getOrDefault(a.code(), 0.0));
                })
                .toList();
    }

    /** O'yinda zonasi yo'q kontraktlarda (0, 0) keladi. */
    private static Zone zone(int x, int y) {
        return x == 0 && y == 0 ? null : new Zone(x, y);
    }

    private static Long duration(double seconds) {
        return seconds <= 0 || seconds > MAX_TERM.toSeconds() ? null : Math.round(seconds);
    }

    private static Instant deadline(GameContractsRequest.Active c, Instant capturedAt) {
        Instant at = c.expiresAt();
        return at == null || at.isAfter(capturedAt.plus(MAX_TERM)) ? null : at;
    }

    /** Topshirish — talablar ulushlarining o'rtachasi; talabsiz kontraktda — bajarilgan topshiriqlar yoki maqsad. */
    private static int progressPct(List<Requirement> reqs, GameContractsRequest.Active c) {
        double share;
        if (c.claimable()) {
            share = 1;
        } else if (!reqs.isEmpty()) {
            share = reqs.stream()
                    .mapToDouble(q -> q.required() <= 0 ? 1 : Math.min(1, q.delivered() / q.required()))
                    .average().orElse(0);
        } else if (!c.checklist().isEmpty()) {
            share = c.checklist().stream().filter(GameContractsRequest.Check::done).count()
                    / (double) c.checklist().size();
        } else {
            share = c.objectiveTarget() > 0 ? Math.min(1, c.objectiveProgress() / (double) c.objectiveTarget()) : 0;
        }
        return (int) Math.floor(share * 100 + 1e-9);
    }

    /** Hali bajarilmagan talab va topshiriqlar soni. */
    public static int remaining(Active c) {
        if (c.claimable()) {
            return 0;
        }
        long items = c.requirements().stream().filter(q -> q.delivered() < q.required()).count();
        long checks = c.checklist().stream().filter(k -> !k.done()).count();
        boolean objective = items + checks == 0 && c.objectiveTarget() > c.objectiveProgress();
        return (int) (items + checks) + (objective ? 1 : 0);
    }
}
