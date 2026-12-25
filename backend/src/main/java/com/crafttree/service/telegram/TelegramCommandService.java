package com.crafttree.service.telegram;

import com.crafttree.dto.BotTelemetryDto;
import com.crafttree.dto.ContractDto;
import com.crafttree.dto.GameContractsDto;
import com.crafttree.dto.MarketBaseDto;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.OrderWatch;
import com.crafttree.entity.TelegramLink;
import com.crafttree.entity.User;
import com.crafttree.repository.OrderWatchRepository;
import com.crafttree.repository.TelegramLinkRepository;
import com.crafttree.repository.UserRepository;
import com.crafttree.service.ContractNames;
import com.crafttree.service.ContractService;
import com.crafttree.service.GameBotLiveService;
import com.crafttree.service.GameBotTrackService;
import com.crafttree.service.GameContractService;
import com.crafttree.service.MarketService;
import com.crafttree.service.MiningSale;
import com.crafttree.service.OrderStanding;
import com.crafttree.service.RouteFinder;
import com.crafttree.util.GameUnits;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static com.crafttree.service.telegram.TelegramTexts.esc;
import static com.crafttree.service.telegram.TelegramTexts.formatAge;
import static com.crafttree.service.telegram.TelegramTexts.formatCoord;
import static com.crafttree.service.telegram.TelegramTexts.formatInt;
import static com.crafttree.service.telegram.TelegramTexts.formatPrice;
import static com.crafttree.service.telegram.TelegramTexts.formatRemaining;
import static com.crafttree.service.telegram.TelegramTexts.hubName;
import static com.crafttree.service.telegram.TelegramTexts.humanizeCode;
import static com.crafttree.service.telegram.TelegramTexts.itemName;
import static com.crafttree.service.telegram.TelegramTexts.text;
import static com.crafttree.service.telegram.TelegramTexts.withLink;

/**
 * Interaktiv Telegram bot buyruqlari: {@code /bots}, {@code /orders}, {@code /price},
 * {@code /routes} va {@code /help}. {@code /start} / {@code /stop} {@link TelegramService}'ga
 * uzatiladi.
 * <p>
 * Bu servis faqat {@code TelegramController}'ga ulanadi (bildirishnoma servislariga teskari bog'lanish
 * va Spring Bean sikli bo'lmasligi uchun). {@link #handleUpdate} tranzaksiyasiz — har bir o'qish
 * servisi o'zining {@code readOnly} tranzaksiyasidan foydalanadi, {@code /start}/{@code /stop} esa
 * yozuvchi tranzaksiyani {@link TelegramService}'da ochadi.
 */
@Service
@RequiredArgsConstructor
public class TelegramCommandService {

    static final Duration FRESH = Duration.ofHours(6);
    static final int MAX_BODY_CHARS = 3400;
    static final int MAX_PRICE_MATCHES = 10;
    static final int MAX_PRICE_HUBS = 10;
    static final int MAX_ROUTES = 8;
    static final int MAX_UNDERCUT_ORDERS = 12;
    static final int MAX_BEST_ORDERS = 8;

    private final TelegramService telegram;
    private final TelegramLinkRepository links;
    private final UserRepository users;
    private final GameBotTrackService botTracks;
    private final OrderWatchRepository orderWatches;
    private final MarketService marketService;
    private final ContractService contractService;
    private final GameContractService gameContractService;

    public void handleUpdate(JsonNode update) {
        handleUpdate(update, Instant.now());
    }

    void handleUpdate(JsonNode update, Instant now) {
        JsonNode msg = update.path("message");
        JsonNode chat = msg.path("chat");
        if (msg.isMissingNode() || !"private".equals(chat.path("type").asText()) || !chat.path("id").canConvertToLong()) {
            return;
        }
        long chatId = chat.path("id").asLong();
        JsonNode from = msg.path("from");
        String[] parts = msg.path("text").asText("").trim().split("\\s+", 2);
        String cmd = parts[0].toLowerCase(Locale.ROOT).replaceFirst("@.*$", "");
        String arg = parts.length > 1 ? parts[1].trim() : "";

        if ("/start".equals(cmd) || "/stop".equals(cmd)) {
            telegram.handleUpdate(update);
            return;
        }

        Optional<TelegramLink> current = links.findByChatId(chatId);
        String lang = current.map(TelegramLink::getLang)
                .orElseGet(() -> TelegramTexts.fromTelegram(from.path("language_code").asText(null)));

        if ("/help".equals(cmd)) {
            telegram.reply(chatId, text(lang, "help"));
            return;
        }

        if (!"/bots".equals(cmd) && !"/orders".equals(cmd) && !"/price".equals(cmd)
                && !"/routes".equals(cmd) && !"/contracts".equals(cmd)) {
            telegram.reply(chatId, text(lang, "help"));
            return;
        }

        User user = current.flatMap(l -> users.findById(l.getUserId())).orElse(null);
        if (user == null) {
            telegram.reply(chatId, text(lang, "notLinked") + telegram.siteLine("/market"));
            return;
        }

        String imageMode = current.map(TelegramLink::getImageMode).orElse(TelegramLink.IMAGE_OFF);
        switch (cmd) {
            case "/bots" -> handleBots(chatId, user, lang, now);
            case "/orders" -> handleOrders(chatId, user, lang, imageMode);
            case "/price" -> handlePrice(chatId, arg, lang, imageMode, now);
            case "/routes" -> handleRoutes(chatId, arg, lang, imageMode, now);
            case "/contracts" -> handleContracts(chatId, user, lang, imageMode, now);
            default -> telegram.reply(chatId, text(lang, "help"));
        }
    }

    // ------------------------------------------------------------------ /bots

    private void handleBots(long chatId, User user, String lang, Instant now) {
        List<GameBotTrackService.BotSummary> bots = botTracks.summary(user);
        if (bots.isEmpty()) {
            telegram.reply(chatId, withLink(text(lang, "botsEmpty"), telegram.siteUrl("/map"), text(lang, "openMap")));
            return;
        }
        // nomlar va narxlar faqat kimdir qazayotgan bo'lsa olinadi
        MiningContext mining = bots.stream().anyMatch(b -> activeExtraction(b, now) != null)
                ? miningContext() : MiningContext.EMPTY;
        StringBuilder html = new StringBuilder(text(lang, "botsTitle", "n", bots.size()));
        int shown = 0;
        for (GameBotTrackService.BotSummary b : bots) {
            String line = "\n\n" + formatBotLine(b, lang, now, mining);
            if (shown > 0 && html.length() + line.length() > MAX_BODY_CHARS) {
                break;
            }
            html.append(line);
            shown++;
        }
        if (shown < bots.size()) {
            html.append("\n").append(text(lang, "routeMore", "n", bots.size() - shown));
        }
        telegram.reply(chatId, withLink(html.toString(), telegram.siteUrl("/map"), text(lang, "openMap")));
    }

    /** Qazilayotgan minerallar nomi va hablardagi xarid buyurtmalari — normallashtirilgan kod bo'yicha. */
    record MiningContext(Map<String, CraftItem> catalog, Map<String, List<List<RouteFinder.Order>>> bids) {
        static final MiningContext EMPTY = new MiningContext(Map.of(), Map.of());
    }

    private MiningContext miningContext() {
        List<String> hubs = marketService.bases().stream().map(MarketBaseDto::id).toList();
        return new MiningContext(marketService.catalogByCode(), MiningSale.bidsByCode(marketService.latestBooks(hubs)));
    }

    /** Joriy qazish seansi: bot qazish qadami {@link GameBotLiveService#EXTRACTION_STALE_MS} ichida bo'lsa. */
    static BotTelemetryDto.Extraction activeExtraction(GameBotTrackService.BotSummary b, Instant now) {
        BotTelemetryDto tel = b.telemetry();
        if (!isFresh(b.lastSeenAt(), now) || tel == null || tel.extraction() == null || tel.extraction().items().isEmpty()) {
            return null;
        }
        long seen = b.lastSeenAt() != null ? b.lastSeenAt().toEpochMilli() : tel.extraction().at();
        return seen - tel.extraction().at() <= GameBotLiveService.EXTRACTION_STALE_MS ? tel.extraction() : null;
    }

    static final int MAX_MINED_SHOWN = 4;
    /** Bot shundan beri ko'rinmagan bo'lsa, oxirgi holati (qazish, harakat) endi to'g'ri emas — to'xtagan. */
    static final Duration STATUS_FRESH = Duration.ofMinutes(3);

    private static boolean isFresh(Instant lastSeenAt, Instant now) {
        return lastSeenAt != null && Duration.between(lastSeenAt, now).compareTo(STATUS_FRESH) <= 0;
    }

    private static String formatBotLine(GameBotTrackService.BotSummary b, String lang, Instant now,
                                        MiningContext mining) {
        String name = b.name() != null && !b.name().isBlank()
                ? b.name()
                : "Bot " + b.id().toString().substring(0, 8);
        BotTelemetryDto tel = b.telemetry();
        BotTelemetryDto.Extraction ext = activeExtraction(b, now);
        String statusText = formatBotStatus(tel, b.lastSeenAt(), now, lang);
        if (ext != null && tel != null && "mining".equals(tel.status())) {
            statusText += " · " + formatDuration(ext.at() - ext.startedAt());
        }
        StringBuilder sb = new StringBuilder("<b>").append(esc(name)).append("</b> — ").append(statusText);
        if (ext != null) {
            sb.append("\n").append(formatMined(ext, lang, mining));
        }

        List<String> metrics = new ArrayList<>();
        if (tel != null && tel.cargoKg() != null) {
            metrics.add("📦 " + text(lang, "botCargo", "kg", formatPrice(tel.cargoKg(), lang)));
        }
        if (tel != null && tel.energy() != null) {
            long energy = Math.round(tel.energy());
            metrics.add(BotTelemetryDto.outOfEnergy(tel.energy())
                    ? "⚡ <b>" + formatInt(energy) + "!</b>" : "⚡ " + formatInt(energy));
        }
        if (!metrics.isEmpty()) {
            sb.append("\n").append(String.join(" · ", metrics));
        }

        List<String> pos = new ArrayList<>();
        if (b.lastX() != null && b.lastY() != null) {
            pos.add(esc(formatCoord(b.lastX(), b.lastY())));
        }
        if (b.lastSeenAt() != null) {
            pos.add(esc(formatAge(b.lastSeenAt(), now, lang)));
        }
        if (!pos.isEmpty()) {
            sb.append("\n<i>").append(String.join(" · ", pos)).append("</i>");
        }
        return sb.toString();
    }

    /**
     * Qazilayotgan minerallar: hozir qazilayotganlari (tezligi bilan; bo'sh jins oxirida), qolganlari
     * "+N"; oxirida soatiga taxminiy qiymat ({@link MiningSale}) va olinmay qolganlar.
     */
    static String formatMined(BotTelemetryDto.Extraction ext, String lang, MiningContext mining) {
        List<BotTelemetryDto.ExtractionItem> got = ext.items().stream().filter(i -> i.amount() > 0.0).toList();
        List<BotTelemetryDto.ExtractionItem> active = got.stream().filter(i -> i.rate() > 0.0)
                .sorted(Comparator.comparing((BotTelemetryDto.ExtractionItem i) -> isWasteRock(i.code())))
                .toList();
        List<BotTelemetryDto.ExtractionItem> shown = active.isEmpty() ? got : active;
        List<String> parts = new ArrayList<>();
        for (BotTelemetryDto.ExtractionItem i : shown) {
            if (parts.size() >= MAX_MINED_SHOWN) {
                break;
            }
            String item = esc(itemName(mining.catalog().get(MarketService.normalize(i.code())), i.code(), lang));
            if (parts.isEmpty()) {
                item = "<b>" + item + "</b>";
            }
            parts.add(i.rate() > 0.0
                    ? text(lang, "minedItem", "item", item, "kg", formatKg(i.amount(), lang), "rate", formatRate(i.rate(), lang))
                    : text(lang, "minedItemTotal", "item", item, "kg", formatKg(i.amount(), lang)));
        }
        StringBuilder sb = new StringBuilder("⛏ ").append(String.join(", ", parts));
        int rest = got.size() - parts.size();
        if (rest > 0) {
            sb.append(" +").append(rest);
        }
        Map<String, Double> rates = new HashMap<>();
        active.forEach(i -> rates.merge(MarketService.normalize(i.code()), i.rate(), Double::sum));
        double value = MiningSale.valuePerHour(rates, mining.bids());
        if (value >= 1.0) {
            sb.append(" · ").append(text(lang, "minedValue", "value", formatPrice(value, lang)));
        }
        List<String> missed = ext.items().stream()
                .filter(i -> i.missed() != null && i.missed() > 0.0)
                .limit(MAX_MINED_SHOWN)
                .map(i -> esc(itemName(mining.catalog().get(MarketService.normalize(i.code())), i.code(), lang))
                        + " " + formatKg(i.missed(), lang))
                .toList();
        if (!missed.isEmpty()) {
            sb.append("\n").append(text(lang, "minedMissed", "items", String.join(", ", missed)));
        }
        return sb.toString();
    }

    private static boolean isWasteRock(String code) {
        return "wasterock".equals(MarketService.normalize(code));
    }

    /** Kg: 100 dan katta — butun, kichigi — 1 kasr (sayt {@code formatBotCargo} bilan bir xil). */
    static String formatKg(double kg, String lang) {
        java.text.NumberFormat f = java.text.NumberFormat.getNumberInstance(TelegramTexts.locale(lang));
        int digits = Math.abs(kg) >= 100 ? 0 : 1;
        f.setMinimumFractionDigits(digits);
        f.setMaximumFractionDigits(digits);
        return f.format(kg);
    }

    private static String formatRate(double perHour, String lang) {
        return perHour >= 10 ? formatInt(Math.round(perHour)) : formatKg(perHour, lang);
    }

    /** Seans davomiyligi o'yindagidek: "06:18", soatdan oshsa "1:02:03". */
    static String formatDuration(long ms) {
        long s = Math.max(0L, ms / 1000);
        long h = s / 3600;
        long m = (s % 3600) / 60;
        long sec = s % 60;
        return h > 0 ? String.format(Locale.ROOT, "%d:%02d:%02d", h, m, sec)
                : String.format(Locale.ROOT, "%02d:%02d", m, sec);
    }

    private static String formatBotStatus(BotTelemetryDto tel, Instant lastSeenAt, Instant now, String lang) {
        if (tel == null || tel.status() == null) {
            return "⏸ " + text(lang, "botOffline");
        }
        if (!isFresh(lastSeenAt, now) && !"docked".equals(tel.status())) {
            return BotTelemetryDto.outOfEnergy(tel.energy())
                    ? "🪫 " + text(lang, "botNoEnergy")
                    : "⏸ " + text(lang, "botOffline");
        }
        return switch (tel.status()) {
            case "docked" -> {
                String base = tel.baseName();
                yield base != null && !base.isBlank()
                        ? "🏠 " + text(lang, "botDocked", "base", esc(base))
                        : "🏠 " + text(lang, "botDockedUnknown");
            }
            case "mining" -> "⛏️ " + text(lang, "botMining");
            case "idle" -> {
                if (tel.activeAt() != null && lastSeenAt != null) {
                    long mins = Math.max(0L, Duration.between(Instant.ofEpochMilli(tel.activeAt()), lastSeenAt).toMinutes());
                    if (mins >= 1) {
                        yield "💤 " + text(lang, "botIdleMin", "min", mins);
                    }
                }
                yield "💤 " + text(lang, "botIdle");
            }
            default -> "🚀 " + text(lang, "botMoving");
        };
    }

    // ------------------------------------------------------------------ /orders

    private record HubOrder(String hub, String itemName, OrderStanding.Standing s) {
    }

    private void handleOrders(long chatId, User user, String lang, String imageMode) {
        String link = telegram.siteUrl("/trade?mode=orders");
        String linkLabel = text(lang, "openOrders");
        Optional<OrderWatch> watch = orderWatches.findByUser(user);
        String nick = watch.map(OrderWatch::getNick).map(String::strip).filter(s -> !s.isEmpty()).orElse(null);
        if (nick == null) {
            telegram.reply(chatId, withLink(text(lang, "ordersNoNick"), link, linkLabel));
            return;
        }

        List<MarketBaseDto> bases = marketService.bases();
        Map<String, CraftItem> catalog = marketService.catalogByCode();
        List<HubOrder> undercut = new ArrayList<>();
        List<HubOrder> best = new ArrayList<>();
        for (MarketBaseDto b : bases) {
            if (b.snapshotCount() <= 0) {
                continue;
            }
            String hub = hubName(b.name(), b.id());
            for (OrderStanding.Standing s : OrderStanding.standings(marketService.latestOwnedBook(b.id()), nick)) {
                String item = itemName(catalog.get(s.key()), s.code(), lang);
                HubOrder ho = new HubOrder(hub, item, s);
                if (s.undercut()) {
                    undercut.add(ho);
                } else {
                    best.add(ho);
                }
            }
        }

        int total = undercut.size() + best.size();
        if (total == 0) {
            telegram.reply(chatId, withLink(text(lang, "ordersEmpty", "nick", esc(nick)), link, linkLabel));
            return;
        }

        Comparator<HubOrder> cmp = Comparator.comparing(HubOrder::hub).thenComparing(HubOrder::itemName)
                .thenComparing(o -> o.s().side());
        undercut.sort(cmp);
        best.sort(cmp);

        StringBuilder html = new StringBuilder(text(lang, "ordersTitle", "nick", esc(nick)));
        html.append("\n").append(undercut.isEmpty()
                ? text(lang, "ordersAllBest", "total", total)
                : text(lang, "ordersSummary", "total", total, "undercut", undercut.size()));

        int shown = 0;
        Set<String> codes = new LinkedHashSet<>();
        for (int i = 0; i < undercut.size() && i < MAX_UNDERCUT_ORDERS; i++) {
            HubOrder o = undercut.get(i);
            String side = text(lang, "bid".equals(o.s().side()) ? "sideBid" : "sideAsk");
            String line = "\n" + text(lang, "ordersUndercutLine",
                    "hub", esc(o.hub()),
                    "side", side,
                    "item", esc(o.itemName()),
                    "mine", formatPrice(o.s().myPrice(), lang),
                    "rival", formatPrice(o.s().rivalPrice(), lang));
            if (shown > 0 && html.length() + line.length() > MAX_BODY_CHARS) {
                break;
            }
            html.append(line);
            addCode(codes, o.s().code());
            shown++;
        }
        for (int i = 0; i < best.size() && i < MAX_BEST_ORDERS; i++) {
            HubOrder o = best.get(i);
            String side = text(lang, "bid".equals(o.s().side()) ? "sideBid" : "sideAsk");
            String line = "\n" + text(lang, "ordersBestLine",
                    "hub", esc(o.hub()),
                    "side", side,
                    "item", esc(o.itemName()),
                    "mine", formatPrice(o.s().myPrice(), lang));
            if (shown > 0 && html.length() + line.length() > MAX_BODY_CHARS) {
                break;
            }
            html.append(line);
            addCode(codes, o.s().code());
            shown++;
        }
        if (shown < total) {
            html.append("\n").append(text(lang, "routeMore", "n", total - shown));
        }
        telegram.reply(chatId, withLink(html.toString(), link, linkLabel), imageMode, List.copyOf(codes));
    }

    // ------------------------------------------------------------------ /price

    private record ItemGroup(String key, String sampleCode, CraftItem catalogItem,
                             List<MarketService.LatestHubPrice> prices) {
    }

    private void handlePrice(long chatId, String query, String lang, String imageMode, Instant now) {
        String qNorm = searchNorm(query);
        if (qNorm.isEmpty()) {
            telegram.reply(chatId, text(lang, "priceUsage"));
            return;
        }

        List<MarketService.LatestHubPrice> rows = marketService.latestPrices();
        if (rows.isEmpty()) {
            telegram.reply(chatId, withLink(text(lang, "priceNotFound", "q", esc(query)),
                    telegram.siteUrl("/market"), text(lang, "open")));
            return;
        }

        Map<String, CraftItem> catalog = marketService.catalogByCode();
        Map<String, List<MarketService.LatestHubPrice>> grouped = new LinkedHashMap<>();
        for (MarketService.LatestHubPrice row : rows) {
            grouped.computeIfAbsent(MarketService.normalize(row.itemCode()), k -> new ArrayList<>()).add(row);
        }

        List<ItemGroup> exact = new ArrayList<>();
        List<ItemGroup> prefix = new ArrayList<>();
        List<ItemGroup> partial = new ArrayList<>();
        for (Map.Entry<String, List<MarketService.LatestHubPrice>> e : grouped.entrySet()) {
            String sampleCode = e.getValue().get(0).itemCode();
            ItemGroup group = new ItemGroup(e.getKey(), sampleCode, catalog.get(e.getKey()), e.getValue());
            int tier = matchTier(group, qNorm);
            if (tier == 3) {
                exact.add(group);
            } else if (tier == 2) {
                prefix.add(group);
            } else if (tier == 1) {
                partial.add(group);
            }
        }

        List<ItemGroup> matches = !exact.isEmpty() ? exact : (!prefix.isEmpty() ? prefix : partial);
        if (matches.isEmpty()) {
            telegram.reply(chatId, withLink(text(lang, "priceNotFound", "q", esc(query)),
                    telegram.siteUrl("/market"), text(lang, "open")));
            return;
        }
        if (matches.size() > 1) {
            matches.sort(Comparator.comparing(g -> itemName(g.catalogItem(), g.sampleCode(), lang)));
            StringBuilder html = new StringBuilder("🔍 ").append(text(lang, "priceMultiple"));
            int shown = 0;
            for (int i = 0; i < matches.size() && i < MAX_PRICE_MATCHES; i++) {
                ItemGroup g = matches.get(i);
                String name = itemName(g.catalogItem(), g.sampleCode(), lang);
                String line = "\n• <code>/price " + esc(name) + "</code>";
                if (shown > 0 && html.length() + line.length() > MAX_BODY_CHARS) {
                    break;
                }
                html.append(line);
                shown++;
            }
            if (shown < matches.size()) {
                html.append("\n").append(text(lang, "routeMore", "n", matches.size() - shown));
            }
            telegram.reply(chatId, html.toString());
            return;
        }

        ItemGroup item = matches.get(0);
        String displayName = itemName(item.catalogItem(), item.sampleCode(), lang);
        MarketService.LatestHubPrice bestAsk = null;
        MarketService.LatestHubPrice bestBid = null;
        for (MarketService.LatestHubPrice p : item.prices()) {
            if (positive(p.bestAsk()) && (bestAsk == null || p.bestAsk() < bestAsk.bestAsk())) {
                bestAsk = p;
            }
            if (positive(p.bestBid()) && (bestBid == null || p.bestBid() > bestBid.bestBid())) {
                bestBid = p;
            }
        }

        StringBuilder html = new StringBuilder("💎 <b>").append(esc(displayName)).append("</b>");
        if (bestAsk != null) {
            html.append("\n").append(text(lang, "priceBestBuy",
                    "price", formatPrice(bestAsk.bestAsk(), lang),
                    "hub", esc(hubName(bestAsk.baseName(), bestAsk.baseId())),
                    "age", esc(formatAge(bestAsk.seenAt(), now, lang))));
        }
        if (bestBid != null) {
            html.append("\n").append(text(lang, "priceBestSell",
                    "price", formatPrice(bestBid.bestBid(), lang),
                    "hub", esc(hubName(bestBid.baseName(), bestBid.baseId())),
                    "age", esc(formatAge(bestBid.seenAt(), now, lang))));
        }

        List<MarketService.LatestHubPrice> hubRows = new ArrayList<>(item.prices());
        hubRows.sort(Comparator.comparing(MarketService.LatestHubPrice::seenAt,
                Comparator.nullsLast(Comparator.reverseOrder())));
        html.append("\n\n").append(text(lang, "priceByHub"));
        String askShort = text(lang, "priceAskShort");
        String bidShort = text(lang, "priceBidShort");
        int shown = 0;
        for (int i = 0; i < hubRows.size() && i < MAX_PRICE_HUBS; i++) {
            MarketService.LatestHubPrice p = hubRows.get(i);
            String ask = positive(p.bestAsk()) ? formatPrice(p.bestAsk(), lang) + " ₣" : "—";
            String bid = positive(p.bestBid()) ? formatPrice(p.bestBid(), lang) + " ₣" : "—";
            String line = "\n• " + esc(hubName(p.baseName(), p.baseId()))
                    + " (" + esc(formatAge(p.seenAt(), now, lang)) + "): "
                    + askShort + " <b>" + ask + "</b> / "
                    + bidShort + " <b>" + bid + "</b>";
            if (shown > 0 && html.length() + line.length() > MAX_BODY_CHARS) {
                break;
            }
            html.append(line);
            shown++;
        }
        if (shown < hubRows.size()) {
            html.append("\n").append(text(lang, "routeMore", "n", hubRows.size() - shown));
        }

        String refBase = bestAsk != null ? bestAsk.baseId()
                : (bestBid != null ? bestBid.baseId() : hubRows.get(0).baseId());
        String path = "/market?base=" + urlEnc(refBase) + "&item=" + urlEnc(item.sampleCode());
        telegram.reply(chatId, withLink(html.toString(), telegram.siteUrl(path), text(lang, "open")),
                imageMode, List.of(item.sampleCode()));
    }

    private static int matchTier(ItemGroup g, String qNorm) {
        CraftItem ci = g.catalogItem();
        List<String> candidates = new ArrayList<>();
        if (ci != null) {
            addIfText(candidates, ci.getName());
            addIfText(candidates, ci.getNameUz());
            addIfText(candidates, ci.getNameUzCyr());
            addIfText(candidates, ci.getNameEn());
            addIfText(candidates, ci.getGameCode());
        }
        addIfText(candidates, g.sampleCode());
        addIfText(candidates, humanizeCode(g.sampleCode()));

        int best = 0;
        for (String c : candidates) {
            String cn = searchNorm(c);
            if (cn.isEmpty()) {
                continue;
            }
            if (cn.equals(qNorm)) {
                return 3;
            }
            if (cn.startsWith(qNorm)) {
                best = Math.max(best, 2);
            } else if (cn.contains(qNorm)) {
                best = Math.max(best, 1);
            }
        }
        return best;
    }

    private static void addIfText(List<String> list, String v) {
        if (v != null && !v.isBlank()) {
            list.add(v);
        }
    }

    static String searchNorm(String s) {
        if (s == null) {
            return "";
        }
        return s.toLowerCase(Locale.ROOT)
                .replace('ё', 'е')
                .replaceAll("[^\\p{L}\\p{Nd}]+", "");
    }

    private static boolean positive(Double v) {
        return v != null && Double.isFinite(v) && v > 0.0;
    }

    // ------------------------------------------------------------------ /routes

    private void handleRoutes(long chatId, String arg, String lang, String imageMode, Instant now) {
        boolean all = "all".equalsIgnoreCase(arg) || "все".equalsIgnoreCase(arg) || "hammasi".equalsIgnoreCase(arg);
        String link = telegram.siteUrl(all ? "/trade" : "/trade?fresh=1");
        String linkLabel = text(lang, "openTrade");

        Instant freshFrom = now.minus(FRESH);
        Map<String, String> names = new LinkedHashMap<>();
        List<String> ids = new ArrayList<>();
        for (MarketBaseDto b : marketService.bases()) {
            names.put(b.id(), hubName(b.name(), b.id()));
            if (all) {
                if (b.snapshotCount() > 0) {
                    ids.add(b.id());
                }
            } else if (b.lastSeenAt() != null && !b.lastSeenAt().isBefore(freshFrom)) {
                ids.add(b.id());
            }
        }

        if (!all && ids.size() < 2) {
            telegram.reply(chatId, withLink(text(lang, "routesNotEnoughFresh", "n", ids.size()), link, linkLabel));
            return;
        }

        List<RouteFinder.Route> routes = ids.size() < 2
                ? List.of()
                : RouteFinder.routes(marketService.latestBooks(ids), null);
        if (routes.isEmpty()) {
            telegram.reply(chatId, withLink(text(lang, all ? "routesEmptyAll" : "routesEmptyFresh"), link, linkLabel));
            return;
        }

        Map<String, CraftItem> catalog = marketService.catalogByCode();
        StringBuilder html = new StringBuilder(text(lang, all ? "routesTitleAll" : "routesTitleFresh"));
        int shown = 0;
        Set<String> codes = new LinkedHashSet<>();
        for (int i = 0; i < routes.size() && i < MAX_ROUTES; i++) {
            RouteFinder.Route r = routes.get(i);
            String item = itemName(catalog.get(r.key()), r.code(), lang);
            String from = names.getOrDefault(r.from(), hubName(null, r.from()));
            String to = names.getOrDefault(r.to(), hubName(null, r.to()));
            String unit = text(lang, GameUnits.isPieces(r.code()) ? "unitPcs" : "unitKg");
            String qty = GameUnits.isPieces(r.code())
                    ? formatInt(Math.round(r.qty()))
                    : formatPrice(r.qty(), lang);
            String line = "\n" + text(lang, "routesLine",
                    "item", esc(item),
                    "from", esc(from),
                    "to", esc(to),
                    "profit", formatPrice(r.profit(), lang),
                    "qty", esc(qty),
                    "unit", esc(unit));
            if (shown > 0 && html.length() + line.length() > MAX_BODY_CHARS) {
                break;
            }
            html.append(line);
            addCode(codes, r.code());
            shown++;
        }
        if (shown < routes.size()) {
            html.append("\n").append(text(lang, "routeMore", "n", routes.size() - shown));
        }
        telegram.reply(chatId, withLink(html.toString(), link, linkLabel), imageMode, List.copyOf(codes));
    }

    // ------------------------------------------------------------------ /contracts

    private void handleContracts(long chatId, User user, String lang, String imageMode, Instant now) {
        String link = telegram.siteUrl("/contracts");
        String linkLabel = text(lang, "openContracts");
        List<ContractDto> open = contractService.list(user, null).stream()
                .filter(c -> !c.completed())
                .toList();
        Map<String, CraftItem> catalog = marketService.catalogByCode();
        Set<String> codes = new LinkedHashSet<>();
        String game = formatGameContracts(gameContractService.get(user), catalog, codes, lang, now);
        if (open.isEmpty()) {
            String body = game.isEmpty() ? text(lang, "contractsEmpty") : game;
            if (codes.isEmpty()) {
                telegram.reply(chatId, withLink(body, link, linkLabel));
            } else {
                telegram.reply(chatId, withLink(body, link, linkLabel), imageMode, List.copyOf(codes));
            }
            return;
        }
        List<ContractDto> active = new ArrayList<>();
        List<ContractDto> expired = new ArrayList<>();
        for (ContractDto c : open) {
            if (c.deadline() != null && !c.deadline().isAfter(now)) {
                expired.add(c);
            } else {
                active.add(c);
            }
        }
        List<ContractDto> ordered = new ArrayList<>(open.size());
        ordered.addAll(active);
        ordered.addAll(expired);

        Map<Long, String> codeById = new HashMap<>();
        if (catalog != null) {
            for (CraftItem ci : catalog.values()) {
                if (ci.getId() != null && ci.getGameCode() != null && !ci.getGameCode().isBlank()) {
                    codeById.putIfAbsent(ci.getId(), ci.getGameCode().strip());
                }
            }
        }

        StringBuilder html = new StringBuilder(game.isEmpty()
                ? text(lang, "contractsTitle", "n", ordered.size())
                : game + "\n\n" + text(lang, "contractsManual", "n", ordered.size()));
        int shown = 0;
        for (ContractDto c : ordered) {
            String line = "\n\n" + formatContractLine(c, lang, now);
            if (shown > 0 && html.length() + line.length() > MAX_BODY_CHARS) {
                break;
            }
            html.append(line);
            for (ContractDto.ContractRequirementDto req : c.requirements()) {
                if (req.deliveredQuantity().compareTo(req.requiredQuantity()) < 0) {
                    addCode(codes, codeById.get(req.itemId()));
                }
            }
            shown++;
        }
        if (shown < ordered.size()) {
            html.append("\n").append(text(lang, "routeMore", "n", ordered.size() - shown));
        }
        telegram.reply(chatId, withLink(html.toString(), link, linkLabel), imageMode, List.copyOf(codes));
    }

    /** O'yindagi olingan kontrakt; olinmagan bo'lsa — kompaniyalar takliflari. Ma'lumot bo'lmasa — bo'sh matn. */
    private static String formatGameContracts(GameContractsDto game, Map<String, CraftItem> catalog, Set<String> codes,
                                              String lang, Instant now) {
        String age = formatAge(game.capturedAt(), now, lang);
        List<GameContractsDto.Active> active = game.active().stream()
                .filter(c -> c.expiresAt() == null || c.expiresAt().isAfter(now))
                .toList();
        if (!active.isEmpty()) {
            StringBuilder sb = new StringBuilder(text(lang, "contractsGame", "age", age));
            for (GameContractsDto.Active c : active) {
                sb.append("\n📌 <b>").append(esc(stageLabel(c.stage(), lang))).append("</b>");
                List<String> meta = new ArrayList<>();
                meta.add(c.progressPct() + "%");
                meta.add("🪙 " + formatPrice(c.reward() * (c.deliveredCount() == 0 && c.bonusCoef() > 1
                        ? c.bonusCoef() : 1), lang) + " ₣");
                meta.add(c.expiresAt() == null ? "∞ " + text(lang, "contractsNoDeadline")
                        : "⏰ " + esc(formatRemaining(c.expiresAt(), now, lang)));
                sb.append("\n").append(String.join(" · ", meta));
                if (c.claimable()) {
                    sb.append("\n✅ ").append(text(lang, "contractsClaim"));
                }
                if (c.deliveredCount() > 0) {
                    sb.append("\n").append(text(lang, "contractsReceived",
                            "sum", formatPrice(c.deliveredFed(), lang), "n", c.deliveredCount()));
                }
                for (GameContractsDto.Requirement r : c.requirements()) {
                    sb.append("\n").append(r.delivered() >= r.required() ? "✔ " : "• ").append(esc(itemName(
                                    catalog.get(MarketService.normalize(r.code())), r.code(), lang)))
                            .append(": ").append(formatQty(r.delivered())).append(" / ").append(formatQty(r.required()))
                            .append(" ").append(text(lang, r.pieces() ? "unitPcs" : "unitKg"));
                    if (r.delivered() < r.required()) {
                        addCode(codes, r.code());
                    }
                }
            }
            return sb.toString();
        }
        if (game.offers().isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder(text(lang, "contractsOffers", "age", age));
        for (GameContractsDto.Offer o : game.offers()) {
            sb.append("\n• <b>").append(esc(stageLabel(o.stage(), lang))).append("</b>");
            if (o.reward() > 0) {
                sb.append(" · 🪙 ").append(formatPrice(o.reward(), lang)).append(" ₣");
            }
        }
        return sb.toString();
    }

    private static String stageLabel(GameContractsDto.Stage s, String lang) {
        return s.company() + " — " + ContractNames.in(s.templateName(), lang);
    }

    /** Miqdor ortiqcha nolsiz: 12.5, 50, 1200. */
    private static String formatQty(double v) {
        return BigDecimal.valueOf(v).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
    }

    private static void addCode(Set<String> codes, String code) {
        if (code != null && !code.isBlank() && codes.size() < TelegramItemMediaService.MAX_ITEMS) {
            codes.add(code.strip());
        }
    }

    private static String formatContractLine(ContractDto c, String lang, Instant now) {
        String label = c.corporation() != null && !c.corporation().isBlank()
                ? c.corporation() + " — " + c.title()
                : c.title();
        boolean overdue = c.deadline() != null && !c.deadline().isAfter(now);
        String icon = overdue ? "⚠️ " : "📌 ";

        double sum = 0.0;
        int remCount = 0;
        for (ContractDto.ContractRequirementDto r : c.requirements()) {
            double req = r.requiredQuantity().doubleValue();
            double del = r.deliveredQuantity().doubleValue();
            if (req <= 0.0) {
                sum += 1.0;
                continue;
            }
            if (del < req) {
                remCount++;
            }
            sum += Math.min(1.0, Math.max(0.0, del / req));
        }
        long pct = c.requirements().isEmpty() ? 0L : Math.round((sum / c.requirements().size()) * 100.0);

        String deadlineText;
        if (c.deadline() == null) {
            deadlineText = "∞ " + text(lang, "contractsNoDeadline");
        } else if (overdue) {
            deadlineText = text(lang, "contractsExpired");
        } else {
            String rem = formatRemaining(c.deadline(), now, lang);
            deadlineText = "⏰ " + (rem != null ? rem : text(lang, "contractsExpired"));
        }

        StringBuilder sb = new StringBuilder(icon).append("<b>").append(esc(label)).append("</b>");
        List<String> meta = new ArrayList<>();
        meta.add(pct + "%");
        meta.add(text(lang, "contractsRemainingCount", "n", remCount));
        if (c.reward() != null) {
            meta.add("🪙 " + formatPrice(c.reward().doubleValue(), lang) + " ₣");
        }
        meta.add(esc(deadlineText));
        sb.append("\n").append(String.join(" · ", meta));
        return sb.toString();
    }

    private static String urlEnc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }
}
