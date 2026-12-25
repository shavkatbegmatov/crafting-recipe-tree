package com.crafttree.service;

import com.crafttree.dto.BotTelemetryDto;
import com.crafttree.dto.BotWatchDto;
import com.crafttree.dto.BotWatchRequest;
import com.crafttree.dto.MapBotsLiveDto;
import com.crafttree.entity.BotWatch;
import com.crafttree.entity.BotWatchHit;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.crafttree.repository.BotWatchHitRepository;
import com.crafttree.repository.BotWatchRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Botlar holati haqida bildirishnomalar: to'xtab qolish ({@code idle}), trum to'lishi
 * ({@code cargo}) va energiya tugashi ({@code energy}).
 * <p>
 * Har bir bot va holat turi uchun bir marta xabar beriladi ({@link BotWatchHit}). Bot yana
 * harakatlansa / qazisa, bazaga qo'nsa yoki yuki/energiyasi normallashsa yozuv o'chadi va
 * keyingi safar yana xabar beriladi.
 */
@Service
@RequiredArgsConstructor
public class BotWatchService {

    static final int MIN_IDLE_MINUTES = 1;
    static final int MAX_IDLE_MINUTES = 180;
    static final double MAX_CARGO_KG = 1_000_000.0;
    static final long LIVE_MAX_AGE_MS = 60_000L;
    /** Trum shu ulushdan pastga tushsa "to'ldi" holati yechiladi (chegara atrofidagi tebranishsiz). */
    static final double CARGO_CLEAR_RATIO = 0.90;
    static final double ENERGY_CLEAR_THRESHOLD = 1000.0;

    private static final ObjectMapper JSON = new ObjectMapper();

    private final BotWatchRepository repository;
    private final BotWatchHitRepository hitRepository;
    private final NotificationService notificationService;

    // ------------------------------------------------------------------ sozlama

    @Transactional(readOnly = true)
    public BotWatchDto get(User user) {
        return repository.findByUser(user).map(BotWatchService::dto).orElse(BotWatchDto.OFF);
    }

    @Transactional
    public BotWatchDto save(User user, BotWatchRequest req) {
        boolean enabled = req.enabled() == null || req.enabled();
        Integer idleMinutes = req.idleMinutes();
        if (idleMinutes != null && (idleMinutes < MIN_IDLE_MINUTES || idleMinutes > MAX_IDLE_MINUTES)) {
            throw new IllegalArgumentException("idleMinutes must be " + MIN_IDLE_MINUTES + ".." + MAX_IDLE_MINUTES);
        }
        Double cargoKg = req.cargoKg();
        if (cargoKg != null && (!Double.isFinite(cargoKg) || cargoKg <= 0.0 || cargoKg > MAX_CARGO_KG)) {
            throw new IllegalArgumentException("cargoKg must be > 0 and <= " + MAX_CARGO_KG);
        }
        boolean lowEnergy = Boolean.TRUE.equals(req.lowEnergy());
        if (enabled && idleMinutes == null && cargoKg == null && !lowEnergy) {
            throw new IllegalArgumentException("At least one alert condition must be enabled");
        }

        BotWatch watch = repository.findByUser(user).orElseGet(() -> BotWatch.builder().user(user).build());
        if (watch.getId() != null && (!Objects.equals(enabled, watch.getEnabled())
                || !Objects.equals(idleMinutes, watch.getIdleMinutes())
                || !Objects.equals(cargoKg, watch.getCargoKg())
                || !Objects.equals(lowEnergy, watch.getLowEnergy()))) {
            hitRepository.deleteByUserId(user.getId());
        }
        watch.setEnabled(enabled);
        watch.setIdleMinutes(idleMinutes);
        watch.setCargoKg(cargoKg);
        watch.setLowEnergy(lowEnergy);
        return dto(repository.save(watch));
    }

    @Transactional
    public void delete(User user) {
        repository.findByUser(user).ifPresent(repository::delete);
        hitRepository.deleteByUserId(user.getId());
    }

    private static BotWatchDto dto(BotWatch w) {
        return new BotWatchDto(Boolean.TRUE.equals(w.getEnabled()), w.getIdleMinutes(),
                w.getCargoKg(), Boolean.TRUE.equals(w.getLowEnergy()));
    }

    // ------------------------------------------------------------------ tekshirish

    /** Jonli botlar holatini tekshiradi; yuborilgan bildirishnomalar soni. */
    @Transactional
    public int checkLive(User owner, List<MapBotsLiveDto.Bot> liveBots, Instant now) {
        if (liveBots == null || liveBots.isEmpty()) {
            return 0;
        }
        BotWatch watch = repository.findByUserId(owner.getId()).orElse(null);
        if (watch == null || !Boolean.TRUE.equals(watch.getEnabled())) {
            return 0;
        }
        Map<String, BotWatchHit> hits = new HashMap<>();
        for (BotWatchHit h : hitRepository.findByUserId(owner.getId())) {
            hits.put(h.getBotId() + "|" + h.getKind(), h);
        }

        long nowMs = now.toEpochMilli();
        LocalDateTime nowLocal = LocalDateTime.ofInstant(now, ZoneId.systemDefault());
        int sent = 0;
        for (MapBotsLiveDto.Bot b : liveBots) {
            if (nowMs - b.t() > LIVE_MAX_AGE_MS) {
                continue;
            }
            BotTelemetryDto tel = b.telemetry();
            boolean docked = tel != null && tel.baseId() != null;
            String botName = b.name() != null && !b.name().isBlank()
                    ? b.name()
                    : "Bot " + b.id().toString().substring(0, 8);
            String link = "/map?x=" + b.x() + "&y=" + b.y() + "&z=6";

            // 1. To'xtab qolish (idle / zZz)
            boolean idleActive = watch.getIdleMinutes() != null && !docked && tel != null && tel.activeAt() != null
                    && (b.t() - tel.activeAt()) >= watch.getIdleMinutes() * 60_000L;
            String idleKey = b.id() + "|idle";
            if (idleActive) {
                if (!hits.containsKey(idleKey)) {
                    long mins = (b.t() - tel.activeAt()) / 60_000L;
                    hitRepository.save(hit(owner.getId(), b, "idle", nowLocal));
                    notificationService.notifyUser(owner, NotificationType.BOT_ALERT, null, link,
                            idleParams(b, botName, mins));
                    sent++;
                }
            } else {
                BotWatchHit old = hits.remove(idleKey);
                if (old != null) {
                    hitRepository.delete(old);
                }
            }

            // 2. Trum to'lishi (cargo)
            Double threshold = watch.getCargoKg();
            Double cargoKg = tel != null ? tel.cargoKg() : null;
            boolean cargoActive = threshold != null && !docked && cargoKg != null && cargoKg >= threshold;
            boolean cargoCleared = docked || threshold == null || (cargoKg != null && cargoKg < threshold * CARGO_CLEAR_RATIO);
            String cargoKey = b.id() + "|cargo";
            if (cargoActive) {
                if (!hits.containsKey(cargoKey)) {
                    hitRepository.save(hit(owner.getId(), b, "cargo", nowLocal));
                    notificationService.notifyUser(owner, NotificationType.BOT_ALERT, null, link,
                            cargoParams(b, botName, cargoKg, threshold));
                    sent++;
                }
            } else if (cargoCleared) {
                BotWatchHit old = hits.remove(cargoKey);
                if (old != null) {
                    hitRepository.delete(old);
                }
            }

            // 3. Energiya tugashi (qoldig'i harakatga yetmaydi)
            boolean watchEnergy = Boolean.TRUE.equals(watch.getLowEnergy());
            Double energy = tel != null ? tel.energy() : null;
            boolean energyActive = watchEnergy && !docked && BotTelemetryDto.outOfEnergy(energy);
            boolean energyCleared = docked || !watchEnergy || (energy != null && energy > ENERGY_CLEAR_THRESHOLD);
            String energyKey = b.id() + "|energy";
            if (energyActive) {
                if (!hits.containsKey(energyKey)) {
                    hitRepository.save(hit(owner.getId(), b, "energy", nowLocal));
                    notificationService.notifyUser(owner, NotificationType.BOT_ALERT, null, link,
                            energyParams(b, botName, energy, cargoKg));
                    sent++;
                }
            } else if (energyCleared) {
                BotWatchHit old = hits.remove(energyKey);
                if (old != null) {
                    hitRepository.delete(old);
                }
            }
        }
        return sent;
    }

    private static BotWatchHit hit(Long userId, MapBotsLiveDto.Bot b, String kind, LocalDateTime now) {
        return BotWatchHit.builder().userId(userId).botId(b.id()).kind(kind).notifiedAt(now).build();
    }

    private static String idleParams(MapBotsLiveDto.Bot b, String botName, long mins) {
        Map<String, Object> m = baseParams(b, botName, "idle");
        m.put("idleMinutes", mins);
        return json(m);
    }

    private static String cargoParams(MapBotsLiveDto.Bot b, String botName, double cargoKg, double thresholdKg) {
        Map<String, Object> m = baseParams(b, botName, "cargo");
        m.put("cargoKg", cargoKg);
        m.put("thresholdKg", thresholdKg);
        return json(m);
    }

    private static String energyParams(MapBotsLiveDto.Bot b, String botName, double energy, Double cargoKg) {
        Map<String, Object> m = baseParams(b, botName, "energy");
        m.put("energy", energy);
        if (cargoKg != null && cargoKg > 0.0) {
            m.put("cargoKg", cargoKg);
        }
        return json(m);
    }

    private static Map<String, Object> baseParams(MapBotsLiveDto.Bot b, String botName, String kind) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("kind", kind);
        m.put("botId", b.id().toString());
        m.put("botName", botName);
        m.put("x", b.x());
        m.put("y", b.y());
        return m;
    }

    private static String json(Map<String, Object> m) {
        try {
            return JSON.writeValueAsString(m);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
