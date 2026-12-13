package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.RouteAlertDto;
import com.crafttree.dto.RouteAlertRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.RouteAlert;
import com.crafttree.entity.RouteAlertHit;
import com.crafttree.entity.User;
import com.crafttree.repository.RouteAlertHitRepository;
import com.crafttree.repository.RouteAlertRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;

/**
 * Foydali yo'llar haqida bildirishnoma: foydalanuvchi minimal foydani belgilaydi, recorder yangi
 * snapshot yuborganda ({@link MarketSnapshotIngested}) shu habdan chiqadigan va unga keladigan
 * yo'llar tekshiriladi. Ikkala hab narxi ham yangi ({@link #FRESH} ichida) bo'lishi kerak — eski
 * narxli yo'l haqida xabar berilmaydi.
 * <p>
 * Bir yo'l haqida bir marta xabar beriladi ({@link RouteAlertHit}). Yo'l chegaradan tushsa yoki
 * yo'qolsa — qator o'chadi va keyingi safar yana xabar beriladi. Yo'l {@link #FRESH} dan uzoq
 * tasdiqlanmagan bo'lsa (hablarga borilmagan), qayta ko'rilganda ham xabar beriladi. Bitta
 * snapshotdagi barcha yangi yo'llar bitta bildirishnomada keladi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class RouteAlertService {

    static final double MAX_MIN_PROFIT = 1e9;
    /** Hab narxi shundan eski bo'lsa yo'llar hisobga olinmaydi (frontend {@code STALE_HOURS}). */
    static final Duration FRESH = Duration.ofHours(6);
    /** Bildirishnomada shuncha yo'l sanab o'tiladi; qolgani — soni bilan. */
    static final int MAX_LISTED = 5;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final RouteAlertRepository repository;
    private final RouteAlertHitRepository hitRepository;
    private final NotificationService notificationService;
    private final MarketService marketService;

    // ------------------------------------------------------------------ sozlama

    @Transactional(readOnly = true)
    public RouteAlertDto get(User user) {
        return repository.findByUser(user).map(a -> new RouteAlertDto(true, a.getMinProfit())).orElse(RouteAlertDto.OFF);
    }

    @Transactional
    public RouteAlertDto save(User user, RouteAlertRequest req) {
        Double min = req.minProfit();
        if (min == null || !Double.isFinite(min) || min <= 0 || min > MAX_MIN_PROFIT) {
            throw new IllegalArgumentException("minProfit must be a positive number");
        }
        RouteAlert alert = repository.findByUser(user).orElseGet(() -> RouteAlert.builder().user(user).build());
        if (alert.getMinProfit() == null || !alert.getMinProfit().equals(min)) {
            alert.setMinProfit(min);
            // Chegara o'zgardi — avvalgi xabarlar unutiladi, yangi chegara bo'yicha yana xabar beriladi
            if (alert.getId() != null) {
                hitRepository.deleteByUserId(user.getId());
            }
        }
        RouteAlert saved = repository.save(alert);
        return new RouteAlertDto(true, saved.getMinProfit());
    }

    @Transactional
    public void delete(User user) {
        repository.findByUser(user).ifPresent(repository::delete);
        hitRepository.deleteByUserId(user.getId());
    }

    // ------------------------------------------------------------------ tekshirish

    /**
     * Snapshot saqlangach (commit'dan keyin, alohida tranzaksiyada). Xato snapshotni buzmasligi
     * uchun shu yerda ushlanadi.
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onSnapshot(MarketSnapshotIngested event) {
        try {
            int sent = check(event, Instant.now());
            if (sent > 0) {
                log.info("Route alerts: base={}, {} bildirishnoma", event.baseId(), sent);
            }
        } catch (RuntimeException e) {
            log.warn("Route alerts check failed for base {}: {}", event.baseId(), e.toString());
        }
    }

    /** Yo'llarni tekshiradi; yuborilgan bildirishnomalar soni. */
    int check(MarketSnapshotIngested event, Instant now) {
        List<RouteAlert> alerts = repository.findAllWithUser();
        if (alerts.isEmpty()) {
            return 0;
        }
        String base = event.baseId();
        Instant freshFrom = now.minus(FRESH);
        Map<String, String> names = new HashMap<>();
        Set<String> fresh = new LinkedHashSet<>();
        fresh.add(base);
        for (MarketBaseDto b : marketService.bases()) {
            names.put(b.id(), b.name());
            if (b.lastSeenAt() != null && !b.lastSeenAt().isBefore(freshFrom)) {
                fresh.add(b.id());
            }
        }
        if (event.baseName() != null) {
            names.put(base, event.baseName());
        }
        List<RouteFinder.Route> routes = fresh.size() < 2
                ? List.of()
                : RouteFinder.routes(marketService.latestBooks(fresh), base);

        LocalDateTime nowLocal = LocalDateTime.ofInstant(now, ZoneId.systemDefault());
        LocalDateTime confirmedFrom = nowLocal.minus(FRESH);
        Map<String, CraftItem> catalog = null; // item nomlari — faqat xabar yuborilganda yuklanadi
        int sent = 0;
        for (RouteAlert alert : alerts) {
            Long userId = alert.getUser().getId();
            Map<String, RouteAlertHit> hits = new HashMap<>();
            for (RouteAlertHit h : hitRepository.findTouching(userId, base)) {
                hits.put(key(h.getItemKey(), h.getFromBase(), h.getToBase()), h);
            }
            List<RouteFinder.Route> found = new ArrayList<>();
            for (RouteFinder.Route r : routes) {
                if (r.profit() < alert.getMinProfit()) {
                    break; // foydasi bo'yicha tartiblangan
                }
                RouteAlertHit h = hits.remove(key(r.key(), r.from(), r.to()));
                if (h == null) {
                    h = RouteAlertHit.builder().userId(userId).itemKey(r.key()).fromBase(r.from()).toBase(r.to())
                            .notifiedAt(nowLocal).build();
                    found.add(r);
                } else if (h.getSeenAt().isBefore(confirmedFrom)) {
                    // Yo'l uzoq tasdiqlanmagan edi (hablarga borilmagan) — yana xabar beriladi
                    h.setNotifiedAt(nowLocal);
                    found.add(r);
                }
                h.setProfit(r.profit());
                h.setSeenAt(nowLocal);
                hitRepository.save(h);
            }
            // Chegaradan tushgan yoki yo'qolgan yo'llar — keyingi safar yana xabar beriladi
            hitRepository.deleteAll(hits.values());
            if (!found.isEmpty()) {
                if (catalog == null) {
                    catalog = marketService.catalogByCode();
                }
                notificationService.notifyUser(alert.getUser(), NotificationType.ROUTE_ALERT, null,
                        link(found), params(found, base, names, catalog));
                sent++;
            }
        }
        return sent;
    }

    private static String key(String itemKey, String from, String to) {
        return itemKey + '|' + from + '|' + to;
    }

    /** Bitta yo'l — savdo sahifasida shu item; bir nechta — barcha yangi narxli yo'llar. */
    static String link(List<RouteFinder.Route> found) {
        return found.size() == 1
                ? "/trade?fresh=1&q=" + URLEncoder.encode(found.get(0).code(), StandardCharsets.UTF_8)
                : "/trade?fresh=1";
    }

    /** Bildirishnoma matni uchun: hab, yangi yo'llar soni va eng foydalilari (saytdagi nomlari bilan). */
    private static String params(List<RouteFinder.Route> found, String baseId, Map<String, String> names,
                                 Map<String, CraftItem> catalog) {
        List<Map<String, Object>> listed = new ArrayList<>();
        for (RouteFinder.Route r : found.subList(0, Math.min(MAX_LISTED, found.size()))) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", r.code());
            CraftItem item = catalog.get(r.key());
            if (item != null) {
                m.put("itemId", item.getId());
                m.put("name", item.getName());
                m.put("nameUz", item.getNameUz());
                m.put("nameEn", item.getNameEn());
                m.put("nameUzCyr", item.getNameUzCyr());
            }
            m.put("from", r.from());
            m.put("fromName", names.get(r.from()));
            m.put("to", r.to());
            m.put("toName", names.get(r.to()));
            m.put("profit", Math.round(r.profit() * 100) / 100.0);
            m.put("qty", Math.round(r.qty() * 100) / 100.0);
            listed.add(m);
        }
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("baseId", baseId);
        p.put("hub", names.get(baseId));
        p.put("count", found.size());
        p.put("routes", listed);
        try {
            return JSON.writeValueAsString(p);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
