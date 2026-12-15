package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.MarketDealsRequest;
import com.crafttree.dto.MarketDealsResultDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.crafttree.util.GameUnits;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Recorder {@code NotificationMarketDeals} paketidan o'qigan aniq market bitimlarini (hatto Market
 * oynasi yopiq bo'lganda ham) {@link NotificationType#ORDER_FILLED} bildirishnomasi qilib yuboradi
 * va {@link WalletAlertService} hamda {@link OrderWatchService} da takroriy xabarlarni bostiradi.
 */
@Service
@RequiredArgsConstructor
public class MarketDealService {

    static final int MAX_LISTED = 6;
    private static final double MIN_QTY = 0.005;
    private static final double MIN_TOTAL = 0.01;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final NotificationService notificationService;
    private final MarketService marketService;
    private final WalletAlertService walletAlertService;
    private final OrderWatchService orderWatchService;

    private record AggKey(String key, String side, double price) {
    }

    private static final class AggDeal {
        final String code;
        final String key;
        final String side;
        final double price;
        double qty;
        double total;

        AggDeal(String code, String key, String side, double price, double qty, double total) {
            this.code = code;
            this.key = key;
            this.side = side;
            this.price = price;
            this.qty = qty;
            this.total = total;
        }
    }

    private static final class HubGroup {
        final String baseId;
        String hub;
        final Map<AggKey, AggDeal> rows = new LinkedHashMap<>();

        HubGroup(String baseId, String hub) {
            this.baseId = baseId;
            this.hub = hub;
        }
    }

    public MarketDealsResultDto ingest(User owner, MarketDealsRequest req) {
        return ingest(owner, req, Instant.now());
    }

    MarketDealsResultDto ingest(User owner, MarketDealsRequest req, Instant now) {
        long maxT = now.plus(MarketService.MAX_CLOCK_SKEW).toEpochMilli();
        long minT = MarketService.MIN_CAPTURED_AT.toEpochMilli();
        if (req.t() == null || req.t() < minT || req.t() > maxT) {
            throw new IllegalArgumentException("Deals timestamp is out of range");
        }

        Map<String, HubGroup> groups = new LinkedHashMap<>();
        int accepted = 0;
        double sellFed = 0.0;
        for (MarketDealsRequest.Deal d : req.deals()) {
            String side = d.side() == null ? "" : d.side().trim().toLowerCase(Locale.ROOT);
            if (!"ask".equals(side) && !"bid".equals(side)) {
                throw new IllegalArgumentException("Invalid deal side: " + d.side());
            }
            if (!Double.isFinite(d.qty()) || !Double.isFinite(d.price()) || !Double.isFinite(d.total())) {
                throw new IllegalArgumentException("Invalid deal numbers");
            }
            if (d.qty() < MIN_QTY && d.total() < MIN_TOTAL) {
                continue;
            }
            accepted++;
            if ("ask".equals(side)) {
                sellFed += d.total();
            }
            String baseId = blankToNull(d.baseId());
            String baseName = blankToNull(d.baseName());
            String groupKey = baseId != null ? baseId : (baseName != null ? "name:" + baseName : "");
            HubGroup group = groups.computeIfAbsent(groupKey, k -> new HubGroup(baseId, baseName));
            if (group.hub == null && baseName != null) {
                group.hub = baseName;
            }
            String code = d.code().trim();
            String key = MarketService.normalize(code);
            double price = round2(d.price());
            AggKey aggKey = new AggKey(key, side, price);
            group.rows.merge(aggKey, new AggDeal(code, key, side, price, d.qty(), d.total()), (a, b) -> {
                a.qty = round2(a.qty + b.qty);
                a.total = round2(a.total + b.total);
                return a;
            });
        }

        if (accepted == 0 || groups.isEmpty()) {
            return new MarketDealsResultDto(0, 0);
        }

        Map<String, CraftItem> catalog = marketService.catalogByCode();
        Map<String, String> hubNames = resolveHubNames(groups);
        double cashback = req.cashback() != null && Double.isFinite(req.cashback()) && req.cashback() > 0.005
                ? round2(req.cashback()) : 0.0;

        int sent = 0;
        int groupIdx = 0;
        int groupCount = groups.size();
        for (HubGroup g : groups.values()) {
            groupIdx++;
            if (g.hub == null && g.baseId != null) {
                g.hub = hubNames.get(g.baseId);
            }
            List<AggDeal> sorted = new ArrayList<>(g.rows.values());
            sorted.sort(Comparator.comparingDouble((AggDeal a) -> a.total).reversed().thenComparing(a -> a.key));

            boolean isLast = groupIdx == groupCount;
            Double groupCashback = isLast && cashback > 0 ? cashback : null;
            Double groupBalance = isLast && req.balance() != null && Double.isFinite(req.balance())
                    ? round2(req.balance()) : null;

            notificationService.notifyUser(owner, NotificationType.ORDER_FILLED, null, OrderWatchService.LINK,
                    buildParams(sorted, g.baseId, g.hub, groupCashback, groupBalance, catalog));
            sent++;

            if (g.baseId != null) {
                List<OrderWatchService.LiveFill> liveFills = sorted.stream()
                        .map(a -> new OrderWatchService.LiveFill(a.key, a.side, round2(a.qty)))
                        .toList();
                orderWatchService.recordLiveFills(owner.getId(), g.baseId, liveFills, now);
            }
        }

        double covered = round2(sellFed + cashback);
        if (covered > 0) {
            walletAlertService.recordMarketIncome(owner.getId(), covered, now);
        }
        return new MarketDealsResultDto(accepted, sent);
    }

    private Map<String, String> resolveHubNames(Map<String, HubGroup> groups) {
        boolean needLookup = groups.values().stream().anyMatch(g -> g.hub == null && g.baseId != null);
        if (!needLookup) {
            return Map.of();
        }
        Map<String, String> out = new LinkedHashMap<>();
        for (MarketBaseDto b : marketService.bases()) {
            if (b.id() != null && b.name() != null && !b.name().isBlank()) {
                out.put(b.id(), b.name());
            }
        }
        return out;
    }

    private static String buildParams(List<AggDeal> deals, String baseId, String hub,
                                      Double cashback, Double balance, Map<String, CraftItem> catalog) {
        List<Map<String, Object>> listed = new ArrayList<>();
        for (AggDeal d : deals.subList(0, Math.min(MAX_LISTED, deals.size()))) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", d.code);
            CraftItem item = catalog.get(d.key);
            if (item != null) {
                m.put("itemId", item.getId());
                m.put("name", item.getName());
                m.put("nameUz", item.getNameUz());
                m.put("nameEn", item.getNameEn());
                m.put("nameUzCyr", item.getNameUzCyr());
            }
            m.put("side", d.side);
            m.put("filledQty", round2(d.qty));
            m.put("price", d.price);
            m.put("total", round2(d.total));
            m.put("pieces", GameUnits.isPieces(d.code));
            m.put("exact", true);
            listed.add(m);
        }
        Map<String, Object> p = new LinkedHashMap<>();
        if (baseId != null) {
            p.put("baseId", baseId);
        }
        if (hub != null) {
            p.put("hub", hub);
        }
        p.put("count", deals.size());
        p.put("fills", listed);
        if (cashback != null && cashback > 0) {
            p.put("cashback", cashback);
        }
        if (balance != null) {
            p.put("balance", balance);
        }
        try {
            return JSON.writeValueAsString(p);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
