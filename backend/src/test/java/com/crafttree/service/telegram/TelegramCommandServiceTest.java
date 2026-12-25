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
import com.crafttree.service.GameBotTrackService;
import com.crafttree.service.GameContractService;
import com.crafttree.service.MarketService;
import com.crafttree.service.OrderStanding;
import com.crafttree.service.RouteFinder;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * {@link TelegramCommandService}: interaktiv bot buyruqlari ({@code /bots}, {@code /orders},
 * {@code /price}, {@code /routes}, {@code /help}) va ruxsat tekshiruvi.
 */
@ExtendWith(MockitoExtension.class)
class TelegramCommandServiceTest {

    @Mock
    TelegramService telegram;
    @Mock
    TelegramLinkRepository links;
    @Mock
    UserRepository users;
    @Mock
    GameBotTrackService botTracks;
    @Mock
    OrderWatchRepository orderWatches;
    @Mock
    MarketService marketService;
    @Mock
    ContractService contractService;
    @Mock
    GameContractService gameContractService;
    @InjectMocks
    TelegramCommandService commands;

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final long CHAT = 777L;
    private static final Instant NOW = Instant.parse("2026-12-14T15:00:00Z");
    private final User user = User.builder().id(1L).username("pilot").role("USER").build();

    @BeforeEach
    void stubSiteUrl() {
        lenient().when(telegram.siteUrl(anyString())).thenAnswer(inv -> "https://erz-online.uz" + inv.getArgument(0));
        lenient().when(telegram.siteLine(anyString())).thenAnswer(inv -> "\nhttps://erz-online.uz" + inv.getArgument(0));
    }

    private static JsonNode update(String text, String chatType) throws Exception {
        return JSON.readTree("""
                {"update_id":1,"message":{"message_id":2,"text":%s,
                 "from":{"id":777,"username":"tg_pilot","language_code":"ru"},
                 "chat":{"id":777,"type":"%s"}}}""".formatted(JSON.writeValueAsString(text), chatType));
    }

    private void stubLinked(String lang) {
        when(links.findByChatId(CHAT)).thenReturn(Optional.of(
                TelegramLink.builder().userId(1L).chatId(CHAT).lang(lang).imageMode(TelegramLink.IMAGE_PREVIEW).build()));
        when(users.findById(1L)).thenReturn(Optional.of(user));
    }

    private String captureReply() {
        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(telegram).reply(eq(CHAT), html.capture());
        return html.getValue();
    }

    private String captureMediaReply(List<String> expectedCodes) {
        ArgumentCaptor<String> html = ArgumentCaptor.forClass(String.class);
        verify(telegram).reply(eq(CHAT), html.capture(), eq(TelegramLink.IMAGE_PREVIEW), eq(expectedCodes));
        return html.getValue();
    }

    @Test
    @DisplayName("guruh xabarlari e'tiborsiz")
    void ignoresNonPrivate() throws Exception {
        commands.handleUpdate(update("/bots", "group"), NOW);
        verifyNoInteractions(telegram, links, users, botTracks, orderWatches, marketService);
    }

    @Test
    @DisplayName("/start va /stop (@bot bilan ham) TelegramService'ga uzatiladi")
    void delegatesStartAndStop() throws Exception {
        JsonNode start = update("/start@erz_online_uz_bot tok", "private");
        JsonNode stop = update("/stop", "private");

        commands.handleUpdate(start, NOW);
        commands.handleUpdate(stop, NOW);

        verify(telegram).handleUpdate(start);
        verify(telegram).handleUpdate(stop);
        verifyNoInteractions(links, botTracks, orderWatches, marketService);
    }

    @Test
    @DisplayName("/help va noma'lum buyruq barcha buyruqlarni ko'rsatadi")
    void helpListsCommands() throws Exception {
        when(links.findByChatId(CHAT)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("uz").build()));
        commands.handleUpdate(update("/help", "private"), NOW);
        assertThat(captureReply())
                .contains("/bots")
                .contains("/orders")
                .contains("/price")
                .contains("/routes");
    }

    @Test
    @DisplayName("ulanmagan chat /bots, /orders, /price, /routes uchun rad javobini oladi")
    void unlinkedRejected() throws Exception {
        when(links.findByChatId(CHAT)).thenReturn(Optional.empty());

        commands.handleUpdate(update("/bots", "private"), NOW);

        assertThat(captureReply()).contains("не подключён").contains("https://erz-online.uz/market");
        verifyNoInteractions(botTracks, orderWatches, marketService);
    }

    @Test
    @DisplayName("/bots — soatlab jim turgan bot: energiyasiz qotgani aytiladi, eski «Добыча» ko'rsatilmaydi, yuki qoladi")
    void botsShowsStoppedBots() throws Exception {
        stubLinked("ru");
        long stopped = NOW.minusSeconds(4 * 3600).toEpochMilli();
        BotTelemetryDto.Extraction ext = new BotTelemetryDto.Extraction(stopped - 60_000L, stopped, List.of(
                new BotTelemetryDto.ExtractionItem("Iridium", 68.7, 40.0, null)));
        when(botTracks.summary(user)).thenReturn(List.of(
                new GameBotTrackService.BotSummary(UUID.fromString("11111111-1111-1111-1111-111111111111"), "Bot 1",
                        Instant.ofEpochMilli(stopped), 4587, 21064,
                        new BotTelemetryDto(4006.0, List.of(), 7.0, 267.0, null, null, false, 0, "mining", stopped, ext)),
                new GameBotTrackService.BotSummary(UUID.fromString("22222222-2222-2222-2222-222222222222"), "Bot 2",
                        Instant.ofEpochMilli(stopped), 4599, 20910,
                        new BotTelemetryDto(1266.0, List.of(), 90_000.0, 319.0, null, null, false, 0, "mining", stopped))));

        commands.handleUpdate(update("/bots", "private"), NOW);

        assertThat(captureReply())
                .contains("<b>Bot 1</b> — 🪫 Стоит без энергии")
                .contains("⚡ <b>7!</b>")
                .contains("<b>Bot 2</b> — ⏸ Нет связи")
                .contains("4\u00A0006")
                .doesNotContain("Добыча");
        verifyNoInteractions(marketService);
    }

    @Test
    @DisplayName("/bots — barcha holatlar (docked, mining, idle zZz, energy 0!, offline) va HTML ekranlash")
    void botsFormatsStatuses() throws Exception {
        stubLinked("ru");
        UUID id1 = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID id2 = UUID.fromString("22222222-2222-2222-2222-222222222222");
        UUID id3 = UUID.fromString("33333333-3333-3333-3333-333333333333");
        UUID id4 = UUID.fromString("44444444-4444-4444-4444-444444444444");
        when(botTracks.summary(user)).thenReturn(List.of(
                new GameBotTrackService.BotSummary(id1, "<Bot 1>", NOW.minusSeconds(20), 1000, 2000,
                        new BotTelemetryDto(0.0, List.of(), 5000.0, 100.0, "dia", "Хаб <Диа>", false, 0, "docked", NOW.toEpochMilli())),
                new GameBotTrackService.BotSummary(id2, "Bot 2", NOW.minusSeconds(120), 4903, 21578,
                        new BotTelemetryDto(3400.5, List.of(), 0.0, 90.0, null, null, false, 0, "idle",
                                NOW.minusSeconds(600).toEpochMilli())),
                new GameBotTrackService.BotSummary(id3, "Bot 3", NOW.minusSeconds(30), 1200, 3000,
                        new BotTelemetryDto(150.0, List.of(), 2400.0, 100.0, null, null, true, 2, "mining", NOW.toEpochMilli())),
                new GameBotTrackService.BotSummary(id4, null, NOW.minusSeconds(7200), 10, 20, null)
        ));

        commands.handleUpdate(update("/bots", "private"), NOW);

        String reply = captureReply();
        assertThat(reply)
                .contains("Боты (4)")
                .contains("<b>&lt;Bot 1&gt;</b> — 🏠 На базе: Хаб &lt;Диа&gt;")
                .contains("<b>Bot 2</b> — 💤 Простой zZz (8 мин)")
                .contains("⚡ <b>0!</b>")
                .contains("<b>Bot 3</b> — ⛏️ Добыча")
                .contains("<b>Bot 44444444</b> — ⏸ Нет связи")
                .contains("4\u202F903 : 21\u202F578")
                .contains("href=\"https://erz-online.uz/map\"");
        // hech kim qazish seansida emas \u2014 narx va katalog so'ralmaydi
        verifyNoInteractions(marketService);
    }

    @Test
    @DisplayName("/bots \u2014 qazilayotgan minerallar: nomi, seans jami, tezlik, +N, \u20A3/soat, olinmagani va seans vaqti")
    void botsShowsMinedMinerals() throws Exception {
        stubLinked("ru");
        long at = NOW.minusSeconds(3).toEpochMilli();
        BotTelemetryDto.Extraction ext = new BotTelemetryDto.Extraction(at - 378_000L, at, List.of(
                new BotTelemetryDto.ExtractionItem("Chalcopyrite", 55.38, 411.6, null),
                new BotTelemetryDto.ExtractionItem("WasteRock", 2.04, 47.5, null),
                new BotTelemetryDto.ExtractionItem("Alumite", 7.41, 93.5, null),
                new BotTelemetryDto.ExtractionItem("Molybdenite", 4.42, 55.9, null),
                new BotTelemetryDto.ExtractionItem("Cobaltite", 1.02, 9.5, 0.3),
                new BotTelemetryDto.ExtractionItem("Bismuth", 3.15, 0.0, null)));
        UUID id = UUID.fromString("55555555-5555-4555-8555-555555555555");
        when(botTracks.summary(user)).thenReturn(List.of(
                new GameBotTrackService.BotSummary(id, "Bot 1", NOW.minusSeconds(1), 8212, 26132,
                        new BotTelemetryDto(69.8, List.of(), 5000.0, 100.0, null, null, true, 2, "mining",
                                at, ext))));
        when(marketService.catalogByCode()).thenReturn(Map.of(
                "chalcopyrite", CraftItem.builder().gameCode("Chalcopyrite").name("\u041C\u0435\u0434\u043D\u0430\u044F \u0440\u0443\u0434\u0430").build(),
                "alumite", CraftItem.builder().gameCode("Alumite").name("\u0410\u043B\u0443\u043D\u0438\u0442").build()));
        when(marketService.bases()).thenReturn(List.of(
                new MarketBaseDto("dia", "Диа", 1, NOW, NOW), new MarketBaseDto("carpo", "Карпо", 1, NOW, NOW)));
        when(marketService.latestBooks(List.of("dia", "carpo"))).thenReturn(Map.of(
                "dia", Map.of("chalcopyrite", new RouteFinder.Book("Chalcopyrite", List.of(),
                        List.of(new RouteFinder.Order(10.0, 5000)))),
                "carpo", Map.of(
                        "chalcopyrite", new RouteFinder.Book("Chalcopyrite", List.of(),
                                List.of(new RouteFinder.Order(50.0, 1), new RouteFinder.Order(11.0, 5000))),
                        "alumite", new RouteFinder.Book("Alumite", List.of(new RouteFinder.Order(9.0, 5000)), List.of()))));

        commands.handleUpdate(update("/bots", "private"), NOW);

        String reply = captureReply();
        assertThat(reply)
                .contains("<b>Bot 1</b> \u2014 \u26CF\uFE0F \u0414\u043E\u0431\u044B\u0447\u0430 \u00B7 06:18")
                // bo'sh jins hozir qazilsa ham oxirida \u2014 "+N" ga tushadi
                .contains("\u26CF <b>\u041C\u0435\u0434\u043D\u0430\u044F \u0440\u0443\u0434\u0430</b> 55,4 \u043A\u0433 (412/\u0447), \u0410\u043B\u0443\u043D\u0438\u0442 7,4 \u043A\u0433 (94/\u0447), Molybdenite 4,4 \u043A\u0433 (56/\u0447), "
                        + "Cobaltite 1,0 \u043A\u0433 (9,5/\u0447) +2")
                .contains("\u26A0\uFE0F \u043D\u0435 \u0441\u043E\u0431\u0440\u0430\u043D\u043E: Cobaltite 0,3")
                .contains("\uD83D\uDCE6 \u0442\u0440\u044E\u043C 69,80 \u043A\u0433");
        // 1 000 kg yukda 666 kg mis rudasi: 1 kg 50 \u20A3 dan, qolgani 11 \u20A3 dan \u2248 4 552 \u20A3/soat (50 \u20A3 bo'yicha 20 580 emas)
        assertThat(reply).containsPattern("\\+2 \u00B7 \u2248 4\\D552 \u20A3/\u0447");
    }

    @Test
    @DisplayName("/orders — nik yo'qligi, o'zib ketilgan va eng yaxshi orderlar")
    void ordersShowsUndercutFirst() throws Exception {
        stubLinked("ru");
        when(orderWatches.findByUser(user)).thenReturn(Optional.empty());

        commands.handleUpdate(update("/orders", "private"), NOW);
        assertThat(captureReply()).contains("Ник в игре не указан").contains("trade?mode=orders");

        reset(telegram);
        lenient().when(telegram.siteUrl(anyString())).thenAnswer(inv -> "https://erz-online.uz" + inv.getArgument(0));
        when(orderWatches.findByUser(user)).thenReturn(Optional.of(OrderWatch.builder().nick("Trader<1>").notify(true).build()));
        when(marketService.bases()).thenReturn(List.of(
                new MarketBaseDto("dia", "Диа", 5, NOW, NOW),
                new MarketBaseDto("empty", "Пусто", 0, null, null)));
        when(marketService.catalogByCode()).thenReturn(Map.of(
                "zircon", CraftItem.builder().gameCode("Zircon").name("Циркон").nameEn("Zircon").build(),
                "iron", CraftItem.builder().gameCode("Iron").name("Железо").nameEn("Iron").build()));
        when(marketService.latestOwnedBook("dia")).thenReturn(Map.of(
                "zircon", new OrderStanding.Book("Zircon",
                        List.of(new OrderStanding.Order(90.0, 10, "Rival", false),
                                new OrderStanding.Order(95.0, 20, "Trader<1>", false)),
                        List.of()),
                "iron", new OrderStanding.Book("Iron",
                        List.of(),
                        List.of(new OrderStanding.Order(15.0, 50, "Trader<1>", false),
                                new OrderStanding.Order(14.0, 50, "Other", false)))));

        commands.handleUpdate(update("/orders", "private"), NOW);

        String reply = captureMediaReply(List.of("Zircon", "Iron"));
        assertThat(reply)
                .contains("Мои ордера</b> (Trader&lt;1&gt;)")
                .contains("всего 2, перебито: <b>1</b>")
                .contains("🔴 Диа: Продажа Циркон")
                .contains("90,00 ₣")
                .contains("🟢 Диа: Покупка Железо");
        assertThat(reply.indexOf("🔴")).isLessThan(reply.indexOf("🟢"));
    }

    @Test
    @DisplayName("/price — bo'sh so'rov, noaniq moslik va aniq item narxlari")
    void priceSearchAndDetails() throws Exception {
        stubLinked("ru");
        commands.handleUpdate(update("/price", "private"), NOW);
        assertThat(captureReply()).contains("/price циркон");

        reset(telegram);
        lenient().when(telegram.siteUrl(anyString())).thenAnswer(inv -> "https://erz-online.uz" + inv.getArgument(0));
        CraftItem iron = CraftItem.builder().gameCode("Iron").name("Железо").nameEn("Iron").build();
        CraftItem ironOre = CraftItem.builder().gameCode("IronOre").name("Железная руда").nameEn("Iron Ore").build();
        when(marketService.catalogByCode()).thenReturn(Map.of("iron", iron, "ironore", ironOre));
        when(marketService.latestPrices()).thenReturn(List.of(
                new MarketService.LatestHubPrice("dia", "Диа", NOW.minusSeconds(120), "Iron", 20.5, 18.0, 100.0, 50.0),
                new MarketService.LatestHubPrice("mareks", "Марекс", NOW.minusSeconds(3600), "Iron", 18.0, 19.2, 80.0, 40.0),
                new MarketService.LatestHubPrice("dia", "Диа", NOW.minusSeconds(120), "IronOre", 50.0, 45.0, 10.0, 10.0)));

        // qisman prefiks ikkalasini topadi
        commands.handleUpdate(update("/price жел", "private"), NOW);
        assertThat(captureReply())
                .contains("Найдено несколько предметов")
                .contains("<code>/price Железная руда</code>")
                .contains("<code>/price Железо</code>");

        // aniq so'rov bitta itemni tanlaydi
        reset(telegram);
        lenient().when(telegram.siteUrl(anyString())).thenAnswer(inv -> "https://erz-online.uz" + inv.getArgument(0));
        commands.handleUpdate(update("/price железо", "private"), NOW);
        String detail = captureMediaReply(List.of("Iron"));
        assertThat(detail)
                .contains("💎 <b>Железо</b>")
                .contains("Купить дешевле: <b>18,00 ₣</b> — Марекс")
                .contains("Продать дороже: <b>19,20 ₣</b> — Марекс")
                .contains("Диа (2 мин)")
                .contains("https://erz-online.uz/market?base=mareks&amp;item=Iron");
    }

    @Test
    @DisplayName("/routes — yangi hablar (≤6 s), kam bo'lganda ogohlantirish va /routes all")
    void routesFreshAndAll() throws Exception {
        stubLinked("uz");
        // faqat 1 ta yangi hab (6 soat ichida), bittasi eski (10 soat)
        when(marketService.bases()).thenReturn(List.of(
                new MarketBaseDto("dia", "Dia", 5, NOW.minusSeconds(600), NOW.minusSeconds(600)),
                new MarketBaseDto("old", "Old", 5, NOW.minusSeconds(36000), NOW.minusSeconds(36000))));

        commands.handleUpdate(update("/routes", "private"), NOW);
        assertThat(captureReply()).contains("/routes all");

        // /routes all eski hablarni ham oladi
        reset(telegram);
        lenient().when(telegram.siteUrl(anyString())).thenAnswer(inv -> "https://erz-online.uz" + inv.getArgument(0));
        when(marketService.latestBooks(List.of("dia", "old"))).thenReturn(Map.of(
                "dia", Map.of("zircon", new RouteFinder.Book("Zircon",
                        List.of(new RouteFinder.Order(10.0, 100)), List.of())),
                "old", Map.of("zircon", new RouteFinder.Book("Zircon",
                        List.of(), List.of(new RouteFinder.Order(25.0, 50))))));
        when(marketService.catalogByCode()).thenReturn(Map.of(
                "zircon", CraftItem.builder().gameCode("Zircon").name("Циркон").nameUz("Sirkon").build()));

        commands.handleUpdate(update("/routes all", "private"), NOW);
        assertThat(captureMediaReply(List.of("Zircon")))
                .contains("Eng foydali yo'llar (barcha hablar)")
                .contains("Sirkon: Dia → Old — <b>+750,00 ₣</b> (50,00 kg)")
                .contains("https://erz-online.uz/trade");
    }

    @Test
    @DisplayName("/contracts — bo'sh holat, faol va muddati o'tgan kontraktlar")
    void contractsList() throws Exception {
        stubLinked("ru");
        ContractDto done = new ContractDto(1L, "X", "Готовый", null, null, new BigDecimal("100"),
                NOW.plusSeconds(3600), null, true, LocalDateTime.now(), LocalDateTime.now(),
                List.of(new ContractDto.ContractRequirementDto(5L, new BigDecimal("10"), new BigDecimal("10"))));
        ContractDto active = new ContractDto(2L, "<MAREX>", "Секция", null, null, new BigDecimal("5000"),
                NOW.plusSeconds(4 * 3600), null, false, LocalDateTime.now(), LocalDateTime.now(),
                List.of(new ContractDto.ContractRequirementDto(5L, new BigDecimal("10"), new BigDecimal("5"))));
        ContractDto expired = new ContractDto(3L, null, "Старый", null, null, null,
                NOW.minusSeconds(3600), null, false, LocalDateTime.now(), LocalDateTime.now(),
                List.of(new ContractDto.ContractRequirementDto(6L, new BigDecimal("2"), BigDecimal.ZERO)));
        when(contractService.list(user, null)).thenReturn(List.of(done, active, expired));
        when(gameContractService.get(user)).thenReturn(game(List.of(), List.of()));
        when(marketService.catalogByCode()).thenReturn(Map.of(
                "steel", CraftItem.builder().id(5L).gameCode("SteelPlate").build()));

        commands.handleUpdate(update("/contracts", "private"), NOW);

        String reply = captureMediaReply(List.of("SteelPlate"));
        assertThat(reply)
                .contains("Контракты (2)")
                .doesNotContain("Готовый")
                .contains("📌 <b>&lt;MAREX&gt; — Секция</b>")
                .contains("50% · осталось поз.: 1 · 🪙 5")
                .contains("⏰ 4 ч")
                .contains("⚠️ <b>Старый</b>")
                .contains("просрочен")
                .contains("https://erz-online.uz/contracts");
        assertThat(reply.indexOf("📌")).isLessThan(reply.indexOf("⚠️"));
    }

    private static GameContractsDto.Stage stage(String company, String template) {
        return new GameContractsDto.Stage(company, "CargoCatapult", ContractNames.project("CargoCatapult"),
                template, ContractNames.template(template), null, 1);
    }

    private static GameContractsDto game(List<GameContractsDto.Offer> offers, List<GameContractsDto.Active> active) {
        return new GameContractsDto(NOW.minusSeconds(300), offers, active, List.of(), null, null,
                new GameContractsDto.ShiftBonus(false, null, 3));
    }

    @Test
    @DisplayName("/contracts — o'yindagi olingan kontrakt: talablar, bonusli mukofot, muddat")
    void gameContract() throws Exception {
        stubLinked("ru");
        when(contractService.list(user, null)).thenReturn(List.of());
        when(marketService.catalogByCode()).thenReturn(Map.of(
                "quartz", CraftItem.builder().id(5L).name("Кварц").gameCode("Quartz").build()));
        when(gameContractService.get(user)).thenReturn(game(List.of(), List.of(new GameContractsDto.Active(
                stage("Marex", "PourFoundation"), UUID.randomUUID(),
                List.of(new GameContractsDto.Requirement("Quartz", 5L, false, 50, 12.5),
                        new GameContractsDto.Requirement("Block", null, true, 4, 4)),
                2500, 1, 4, 10, null, NOW, NOW.plusSeconds(4 * 3600), 0, 0, 3, true, "Base", 0, 0, List.of(),
                false, 62))));

        commands.handleUpdate(update("/contracts", "private"), NOW);

        assertThat(captureMediaReply(List.of("Quartz")))
                .contains("Из игры</b> · 5")
                .contains("<b>Marex — Заливка фундамента</b>")
                .containsPattern("62% · 🪙 7.?500 ₣ · ⏰ 4 ч")
                .contains("• Кварц: 12.5 / 50 кг")
                .contains("✔ Block: 4 / 4 шт")
                .doesNotContain("Активных контрактов");
    }

    @Test
    @DisplayName("/contracts — kontrakt olinmagan bo'lsa takliflar")
    void gameOffers() throws Exception {
        stubLinked("en");
        when(contractService.list(user, null)).thenReturn(List.of());
        when(gameContractService.get(user)).thenReturn(game(List.of(new GameContractsDto.Offer(
                stage("Valtera", "SetAnchors"), List.of(), 900, 1, 0, 5, null, false, 86400L, 0)), List.of()));

        commands.handleUpdate(update("/contracts", "private"), NOW);

        assertThat(captureReply())
                .contains("Company offers")
                .contains("<b>Valtera — Anchoring</b> · 🪙 900.00 ₣");
    }
}
