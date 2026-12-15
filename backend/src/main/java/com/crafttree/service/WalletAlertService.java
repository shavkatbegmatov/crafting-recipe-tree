package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.WalletUpdateRequest;
import com.crafttree.dto.WalletUpdateResultDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.OrderWatch;
import com.crafttree.entity.User;
import com.crafttree.repository.OrderWatchRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * O'yindagi ₣ balansi ({@code SCUserInventory}, 21-tur) oshganda darhol xabar beradi — hatto
 * o'yinda Market oynasi ochilmagan bo'lsa ham. Agar foydalanuvchining «Мои ордера» niki
 * saqlangan bo'lsa, tushgan summaga mos keluvchi faol sotuv orderlarini ham taxmin sifatida qo'shadi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class WalletAlertService {

    static final double MIN_DELTA = 1.0;
    static final int MAX_MATCHES = 3;
    static final String LINK = "/trade?mode=orders";
    private static final Duration MARKET_INCOME_TTL = Duration.ofSeconds(30);
    private static final double FULL_RATIO_MIN = 0.90;
    private static final double FULL_RATIO_MAX = 1.01;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final NotificationService notificationService;
    private final OrderWatchRepository orderWatchRepository;
    private final MarketService marketService;

    private record WalletState(double fed, long t) {
    }

    private record CoveredIncome(double amount, Instant expiresAt) {
    }

    private record MatchCandidate(int priority, double score, String code, String key, String baseId, String hub) {
    }

    private final ConcurrentHashMap<Long, WalletState> states = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<Long, List<CoveredIncome>> coveredIncomes = new ConcurrentHashMap<>();

    public void recordMarketIncome(Long userId, double amount) {
        recordMarketIncome(userId, amount, Instant.now());
    }

    void recordMarketIncome(Long userId, double amount, Instant now) {
        if (userId == null || !Double.isFinite(amount) || amount <= 0) {
            return;
        }
        double rounded = round2(amount);
        coveredIncomes.compute(userId, (id, list) -> {
            List<CoveredIncome> next = new ArrayList<>();
            if (list != null) {
                for (CoveredIncome c : list) {
                    if (!c.expiresAt().isBefore(now)) {
                        next.add(c);
                    }
                }
            }
            next.add(new CoveredIncome(rounded, now.plus(MARKET_INCOME_TTL)));
            return next;
        });
    }

    public WalletUpdateResultDto ingest(User owner, WalletUpdateRequest req) {
        return ingest(owner, req, Instant.now());
    }

    WalletUpdateResultDto ingest(User owner, WalletUpdateRequest req, Instant now) {
        long maxT = now.plus(MarketService.MAX_CLOCK_SKEW).toEpochMilli();
        long minT = MarketService.MIN_CAPTURED_AT.toEpochMilli();
        if (req.t() == null || req.t() < minT || req.t() > maxT) {
            throw new IllegalArgumentException("Wallet timestamp is out of range");
        }
        if (req.fed() == null || !Double.isFinite(req.fed()) || req.fed() < 0) {
            throw new IllegalArgumentException("Invalid wallet balance");
        }

        double cur = round2(req.fed());
        long ts = req.t();
        WalletState[] prevHolder = new WalletState[1];
        boolean[] staleHolder = new boolean[1];
        states.compute(owner.getId(), (id, prev) -> {
            prevHolder[0] = prev;
            if (prev == null) {
                return new WalletState(cur, ts);
            }
            if (ts < prev.t()) {
                staleHolder[0] = true;
                return prev;
            }
            return new WalletState(cur, ts);
        });

        WalletState prev = prevHolder[0];
        if (prev == null) {
            return new WalletUpdateResultDto("baseline", 0.0);
        }
        if (staleHolder[0]) {
            return new WalletUpdateResultDto("stale", 0.0);
        }

        double delta = round2(cur - prev.fed());
        if (delta < MIN_DELTA) {
            return new WalletUpdateResultDto(delta <= -0.01 ? "decreased" : "unchanged", delta);
        }

        double notifyDelta = applyCoveredIncome(owner.getId(), delta, now);
        if (notifyDelta < MIN_DELTA) {
            return new WalletUpdateResultDto("covered", delta);
        }

        List<MatchCandidate> matches = List.of();
        try {
            matches = findMatches(owner, notifyDelta);
        } catch (RuntimeException e) {
            log.warn("Wallet order match failed for user {}: {}", owner.getUsername(), e.toString());
        }
        Map<String, CraftItem> catalog = matches.isEmpty() ? Map.of() : marketService.catalogByCode();
        notificationService.notifyUser(owner, NotificationType.WALLET_INCOME, null, LINK,
                buildParams(notifyDelta, cur, prev.fed(), matches, catalog));
        return new WalletUpdateResultDto("notified", delta);
    }

    private double applyCoveredIncome(Long userId, double delta, Instant now) {
        if (userId == null) {
            return delta;
        }
        double[] notifyHolder = {delta};
        coveredIncomes.computeIfPresent(userId, (id, list) -> {
            List<CoveredIncome> active = new ArrayList<>();
            double covered = 0.0;
            for (CoveredIncome c : list) {
                if (!c.expiresAt().isBefore(now) && c.amount() > 0) {
                    active.add(c);
                    covered += c.amount();
                }
            }
            if (active.isEmpty() || covered <= 0) {
                return null;
            }
            double tolerance = Math.max(5.0, covered * 0.05);
            if (delta <= covered + tolerance) {
                notifyHolder[0] = 0.0;
                double leftToConsume = delta;
                List<CoveredIncome> rem = new ArrayList<>();
                for (CoveredIncome c : active) {
                    if (leftToConsume <= 0) {
                        rem.add(c);
                    } else if (c.amount() <= leftToConsume) {
                        leftToConsume = round2(leftToConsume - c.amount());
                    } else {
                        rem.add(new CoveredIncome(round2(c.amount() - leftToConsume), c.expiresAt()));
                        leftToConsume = 0.0;
                    }
                }
                return rem.isEmpty() ? null : rem;
            }
            notifyHolder[0] = round2(delta - covered);
            return null;
        });
        return notifyHolder[0];
    }

    private List<MatchCandidate> findMatches(User owner, double delta) {
        OrderWatch watch = orderWatchRepository.findByUser(owner).orElse(null);
        if (watch == null || watch.getNick() == null || watch.getNick().isBlank()) {
            return List.of();
        }
        String nick = watch.getNick();
        List<MatchCandidate> out = new ArrayList<>();
        for (MarketBaseDto base : marketService.bases()) {
            if (base.snapshotCount() <= 0) {
                continue;
            }
            Map<String, OrderStanding.Book> bookMap = marketService.latestOwnedBook(base.id());
            String hub = base.name() != null && !base.name().isBlank() ? base.name() : null;
            for (Map.Entry<String, OrderStanding.Book> e : bookMap.entrySet()) {
                OrderStanding.Book book = e.getValue();
                double totalQty = 0;
                double weightedSum = 0;
                for (OrderStanding.Order o : book.asks()) {
                    if (o.amount() > 0 && o.price() > 0 && OrderStanding.isMine(o.owner(), nick)) {
                        totalQty += o.amount();
                        weightedSum += o.amount() * o.price();
                    }
                }
                if (totalQty <= 0 || weightedSum <= 0) {
                    continue;
                }
                double avgPrice = weightedSum / totalQty;
                double ratio = delta / weightedSum;
                if (ratio >= FULL_RATIO_MIN && ratio <= FULL_RATIO_MAX) {
                    out.add(new MatchCandidate(0, Math.abs(1.0 - ratio), book.code(), e.getKey(), base.id(), hub));
                } else if (delta < weightedSum * FULL_RATIO_MIN && avgPrice > 0) {
                    double estQty = delta / avgPrice;
                    double frac = Math.abs(estQty - Math.rint(estQty));
                    if (estQty >= 1.0 && frac <= 0.02) {
                        out.add(new MatchCandidate(1, 1.0 + frac, book.code(), e.getKey(), base.id(), hub));
                    }
                }
            }
        }
        out.sort(Comparator.comparingInt(MatchCandidate::priority)
                .thenComparingDouble(MatchCandidate::score)
                .thenComparing(MatchCandidate::code));
        return out.size() > MAX_MATCHES ? out.subList(0, MAX_MATCHES) : out;
    }

    private static String buildParams(double delta, double balance, double prevBalance,
                                      List<MatchCandidate> matches, Map<String, CraftItem> catalog) {
        List<Map<String, Object>> listed = new ArrayList<>(matches.size());
        for (MatchCandidate c : matches) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", c.code());
            CraftItem item = catalog.get(c.key());
            if (item != null) {
                m.put("itemId", item.getId());
                m.put("name", item.getName());
                m.put("nameUz", item.getNameUz());
                m.put("nameEn", item.getNameEn());
                m.put("nameUzCyr", item.getNameUzCyr());
            }
            m.put("baseId", c.baseId());
            if (c.hub() != null) {
                m.put("hub", c.hub());
            }
            listed.add(m);
        }
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("delta", delta);
        p.put("balance", balance);
        p.put("prevBalance", prevBalance);
        p.put("matches", listed);
        try {
            return JSON.writeValueAsString(p);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
