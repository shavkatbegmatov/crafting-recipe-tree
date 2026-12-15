package com.crafttree.service;

import com.crafttree.dto.ManualMarketDealRequest;
import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.MarketDealHistoryDto;
import com.crafttree.dto.MarketDealsRequest;
import com.crafttree.dto.MarketDealsResultDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.crafttree.entity.UserMarketDeal;
import com.crafttree.repository.UserMarketDealRepository;
import com.crafttree.util.GameUnits;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Recorder {@code NotificationMarketDeals} paketidan o'qigan aniq market bitimlarini (hatto Market
 * oynasi yopiq bo'lganda ham) {@code user_market_deals} jadvaliga saqlaydi,
 * {@link NotificationType#ORDER_FILLED} bildirishnomasini yuboradi va {@link WalletAlertService}
 * hamda {@link OrderWatchService} da takroriy xabarlarni bostiradi.
 */
@Service
@RequiredArgsConstructor
public class MarketDealService {

    static final int MAX_LISTED = 6;
    static final String HISTORY_LINK = "/trade?mode=history";
    private static final int MAX_HISTORY_ROWS = 2000;
    private static final double MIN_QTY = 0.005;
    private static final double MIN_TOTAL = 0.01;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final NotificationService notificationService;
    private final MarketService marketService;
    private final WalletAlertService walletAlertService;
    private final OrderWatchService orderWatchService;
    private final UserMarketDealRepository dealRepository;

    private record AggKey(String key, String side, double price) {
    }

    private static final class AggDeal {
        final String orderId;
        final String code;
        final String key;
        final String side;
        final double price;
        double qty;
        double total;

        AggDeal(String orderId, String code, String key, String side, double price, double qty, double total) {
            this.orderId = orderId;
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

    private static final class ItemBucket {
        final String code;
        final String key;
        int sellCount;
        double soldQty;
        double soldTotal;
        int buyCount;
        double boughtQty;
        double boughtTotal;
        double cashbackTotal;

        ItemBucket(String code, String key) {
            this.code = code;
            this.key = key;
        }
    }

    @Transactional
    public MarketDealsResultDto ingest(User owner, MarketDealsRequest req) {
        return ingest(owner, req, Instant.now());
    }

    @Transactional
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
            String side = normalizeSide(d.side(), true);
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
            group.rows.merge(aggKey,
                    new AggDeal(blankToNull(d.orderId()), code, key, side, price, d.qty(), d.total()),
                    (a, b) -> {
                        a.qty = round2(a.qty + b.qty);
                        a.total = round2(a.total + b.total);
                        return a;
                    });
        }

        if (accepted == 0 || groups.isEmpty()) {
            return new MarketDealsResultDto(0, 0);
        }

        Map<String, CraftItem> catalog = marketService.catalogByCode();
        Map<String, String> hubNames = resolveHubNames(groups.values().stream()
                .filter(g -> g.hub == null && g.baseId != null)
                .map(g -> g.baseId)
                .toList());
        double cashback = req.cashback() != null && Double.isFinite(req.cashback()) && req.cashback() > 0.005
                ? round2(req.cashback()) : 0.0;
        Double balance = req.balance() != null && Double.isFinite(req.balance()) ? round2(req.balance()) : null;
        LocalDateTime dealtAt = LocalDateTime.ofInstant(Instant.ofEpochMilli(req.t()), ZoneId.systemDefault());

        List<UserMarketDeal> toSave = new ArrayList<>();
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
            Double groupBalance = isLast ? balance : null;

            notificationService.notifyUser(owner, NotificationType.ORDER_FILLED, null, HISTORY_LINK,
                    buildParams(sorted, g.baseId, g.hub, groupCashback, groupBalance, catalog));
            sent++;

            if (g.baseId != null) {
                List<OrderWatchService.LiveFill> liveFills = sorted.stream()
                        .map(a -> new OrderWatchService.LiveFill(a.key, a.side, round2(a.qty)))
                        .toList();
                orderWatchService.recordLiveFills(owner.getId(), g.baseId, liveFills, now);
            }

            for (AggDeal d : sorted) {
                toSave.add(UserMarketDeal.builder()
                        .user(owner)
                        .orderId(d.orderId)
                        .baseId(g.baseId)
                        .baseName(g.hub)
                        .itemCode(d.code)
                        .side(d.side)
                        .qty(round2(d.qty))
                        .price(d.price)
                        .total(round2(d.total))
                        .cashback(0.0)
                        .balance(balance)
                        .exact(true)
                        .manual(false)
                        .dealtAt(dealtAt)
                        .build());
            }
        }

        allocateCashback(toSave, cashback);
        dealRepository.saveAll(toSave);

        double covered = round2(sellFed + cashback);
        if (covered > 0) {
            walletAlertService.recordMarketIncome(owner.getId(), covered, now);
        }
        return new MarketDealsResultDto(accepted, sent);
    }

    @Transactional(readOnly = true)
    public MarketDealHistoryDto history(User user, Integer days, String side, String baseId) {
        String sideFilter = normalizeSide(side, false);
        String baseFilter = blankToNull(baseId);
        PageRequest limit = PageRequest.of(0, MAX_HISTORY_ROWS);
        List<UserMarketDeal> raw = days != null && days > 0
                ? dealRepository.findByUserIdAndDealtAtGreaterThanEqualOrderByDealtAtDescIdDesc(
                        user.getId(), LocalDateTime.now().minusDays(days), limit)
                : dealRepository.findByUserIdOrderByDealtAtDescIdDesc(user.getId(), limit);

        List<UserMarketDeal> filtered = raw.stream()
                .filter(d -> sideFilter == null || sideFilter.equals(d.getSide()))
                .filter(d -> baseFilter == null || baseFilter.equals(d.getBaseId()))
                .toList();

        Map<String, CraftItem> catalog = marketService.catalogByCode();
        List<String> missingBases = filtered.stream()
                .filter(d -> blankToNull(d.getBaseName()) == null && blankToNull(d.getBaseId()) != null)
                .map(UserMarketDeal::getBaseId)
                .distinct()
                .toList();
        Map<String, String> hubNames = resolveHubNames(missingBases);

        int sellCount = 0;
        int buyCount = 0;
        double soldTotal = 0.0;
        double boughtTotal = 0.0;
        double cashbackTotal = 0.0;

        List<MarketDealHistoryDto.DealRow> rows = new ArrayList<>(filtered.size());
        Map<String, ItemBucket> buckets = new LinkedHashMap<>();

        for (UserMarketDeal d : filtered) {
            String key = MarketService.normalize(d.getItemCode());
            CraftItem item = catalog.get(key);
            String hub = blankToNull(d.getBaseName());
            if (hub == null && d.getBaseId() != null) {
                hub = hubNames.get(d.getBaseId());
            }
            rows.add(toDealRow(d, item, hub));

            ItemBucket b = buckets.computeIfAbsent(key, k -> new ItemBucket(d.getItemCode(), k));
            if ("ask".equals(d.getSide())) {
                sellCount++;
                soldTotal += d.getTotal();
                b.sellCount++;
                b.soldQty += d.getQty();
                b.soldTotal += d.getTotal();
            } else {
                buyCount++;
                boughtTotal += d.getTotal();
                b.buyCount++;
                b.boughtQty += d.getQty();
                b.boughtTotal += d.getTotal();
            }
            cashbackTotal += d.getCashback();
            b.cashbackTotal += d.getCashback();
        }

        double sTotal = round2(soldTotal);
        double bTotal = round2(boughtTotal);
        double cTotal = round2(cashbackTotal);
        MarketDealHistoryDto.Summary summary = new MarketDealHistoryDto.Summary(
                rows.size(), sellCount, buyCount, sTotal, bTotal, cTotal, round2(sTotal - bTotal + cTotal));

        List<MarketDealHistoryDto.ItemSummary> byItem = new ArrayList<>(buckets.size());
        for (ItemBucket b : buckets.values()) {
            CraftItem item = catalog.get(b.key);
            double itemSold = round2(b.soldTotal);
            double itemBought = round2(b.boughtTotal);
            double itemCb = round2(b.cashbackTotal);
            double itemSoldQty = round2(b.soldQty);
            double itemBoughtQty = round2(b.boughtQty);
            byItem.add(new MarketDealHistoryDto.ItemSummary(
                    b.code,
                    item != null ? item.getId() : null,
                    item != null ? item.getName() : null,
                    item != null ? item.getNameUz() : null,
                    item != null ? item.getNameEn() : null,
                    item != null ? item.getNameUzCyr() : null,
                    item != null ? item.getImageUrl() : null,
                    GameUnits.isPieces(b.code),
                    b.sellCount,
                    itemSoldQty,
                    itemSold,
                    itemSoldQty > 0 ? round2(itemSold / itemSoldQty) : null,
                    b.buyCount,
                    itemBoughtQty,
                    itemBought,
                    itemBoughtQty > 0 ? round2(itemBought / itemBoughtQty) : null,
                    itemCb,
                    round2(itemSold - itemBought + itemCb)));
        }
        byItem.sort(Comparator.comparingDouble((MarketDealHistoryDto.ItemSummary i) -> i.soldTotal() + i.boughtTotal())
                .reversed()
                .thenComparing(MarketDealHistoryDto.ItemSummary::code));

        return new MarketDealHistoryDto(summary, rows, byItem);
    }

    @Transactional
    public MarketDealHistoryDto.DealRow createManual(User user, ManualMarketDealRequest req) {
        String side = normalizeSide(req.side(), true);
        if (!Double.isFinite(req.qty()) || !Double.isFinite(req.price())
                || (req.total() != null && !Double.isFinite(req.total()))
                || (req.cashback() != null && !Double.isFinite(req.cashback()))) {
            throw new IllegalArgumentException("Invalid deal numbers");
        }
        double qty = round2(req.qty());
        double price = round2(req.price());
        double total = req.total() != null ? round2(req.total()) : round2(qty * price);
        double cashback = req.cashback() != null ? round2(req.cashback()) : 0.0;
        String baseId = blankToNull(req.baseId());
        String baseName = blankToNull(req.baseName());
        if (baseName == null && baseId != null) {
            baseName = resolveHubNames(List.of(baseId)).get(baseId);
        }
        String code = req.code().trim();
        UserMarketDeal saved = dealRepository.save(UserMarketDeal.builder()
                .user(user)
                .baseId(baseId)
                .baseName(baseName)
                .itemCode(code)
                .side(side)
                .qty(qty)
                .price(price)
                .total(total)
                .cashback(cashback)
                .exact(true)
                .manual(true)
                .note(blankToNull(req.note()))
                .dealtAt(req.dealtAt() != null ? req.dealtAt() : LocalDateTime.now())
                .build());
        CraftItem item = marketService.catalogByCode().get(MarketService.normalize(code));
        return toDealRow(saved, item, baseName);
    }

    @Transactional
    public void delete(User user, Long id) {
        dealRepository.findByIdAndUserId(id, user.getId()).ifPresent(dealRepository::delete);
    }

    private static void allocateCashback(List<UserMarketDeal> deals, double cashback) {
        if (deals.isEmpty() || cashback <= 0) {
            return;
        }
        List<Integer> askIdx = new ArrayList<>();
        double askSum = 0.0;
        int bestAskIdx = -1;
        double bestAskTotal = -1.0;
        for (int i = 0; i < deals.size(); i++) {
            UserMarketDeal d = deals.get(i);
            if ("ask".equals(d.getSide())) {
                askIdx.add(i);
                askSum += d.getTotal();
                if (d.getTotal() > bestAskTotal) {
                    bestAskTotal = d.getTotal();
                    bestAskIdx = i;
                }
            }
        }
        if (askIdx.isEmpty()) {
            deals.get(0).setCashback(cashback);
            return;
        }
        if (askSum <= 0) {
            deals.get(askIdx.get(0)).setCashback(cashback);
            return;
        }
        double allocated = 0.0;
        for (int idx : askIdx) {
            double share = round2(cashback * deals.get(idx).getTotal() / askSum);
            deals.get(idx).setCashback(share);
            allocated = round2(allocated + share);
        }
        double residual = round2(cashback - allocated);
        if (Math.abs(residual) >= 0.005 && bestAskIdx >= 0) {
            deals.get(bestAskIdx).setCashback(round2(Math.max(0.0, deals.get(bestAskIdx).getCashback() + residual)));
        }
    }

    private MarketDealHistoryDto.DealRow toDealRow(UserMarketDeal d, CraftItem item, String hub) {
        return new MarketDealHistoryDto.DealRow(
                d.getId(),
                d.getOrderId(),
                d.getBaseId(),
                hub,
                d.getItemCode(),
                item != null ? item.getId() : null,
                item != null ? item.getName() : null,
                item != null ? item.getNameUz() : null,
                item != null ? item.getNameEn() : null,
                item != null ? item.getNameUzCyr() : null,
                item != null ? item.getImageUrl() : null,
                GameUnits.isPieces(d.getItemCode()),
                d.getSide(),
                round2(d.getQty()),
                round2(d.getPrice()),
                round2(d.getTotal()),
                round2(d.getCashback()),
                d.getBalance(),
                d.isExact(),
                d.isManual(),
                d.getNote(),
                d.getDealtAt());
    }

    private Map<String, String> resolveHubNames(List<String> baseIds) {
        if (baseIds.isEmpty()) {
            return Map.of();
        }
        Set<String> needed = Set.copyOf(baseIds);
        Map<String, String> out = new LinkedHashMap<>();
        for (MarketBaseDto b : marketService.bases()) {
            if (b.id() != null && needed.contains(b.id()) && b.name() != null && !b.name().isBlank()) {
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

    private static String normalizeSide(String raw, boolean required) {
        if (raw == null || raw.isBlank()) {
            if (required) {
                throw new IllegalArgumentException("Invalid deal side: " + raw);
            }
            return null;
        }
        String s = raw.trim().toLowerCase(Locale.ROOT);
        if ("ask".equals(s) || "bid".equals(s)) {
            return s;
        }
        if (!required && "all".equals(s)) {
            return null;
        }
        throw new IllegalArgumentException("Invalid deal side: " + raw);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }
}
