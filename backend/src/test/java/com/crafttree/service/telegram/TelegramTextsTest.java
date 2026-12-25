package com.crafttree.service.telegram;

import com.crafttree.entity.NotificationType;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link TelegramTexts}: narx bildirishnomasi matni — til, nom, narx formati, ekranlash. */
class TelegramTextsTest {

    private static final String PARAMS = """
            {"code":"Zircon","itemId":5,"name":"Циркон","nameUz":"Sirkon","nameEn":"Zircon","nameUzCyr":"Сиркон",
             "side":"bid","direction":"above","threshold":70.0,"price":72.5,"baseId":"base-123456789","hub":"Хаб Dia"}""";

    @Test
    @DisplayName("ru: sayt bildirishnomasi bilan bir xil qator, narx 2 kasr bilan, havola")
    void russian() {
        String html = TelegramTexts.priceAlert("ru", PARAMS, "https://erz-online.uz/market?base=b&item=Zircon");

        assertThat(html).startsWith("🔔 <b>Уведомление о цене</b>\n");
        assertThat(html).contains("Циркон: Покупка ≥ 70,00 ₣ — сейчас <b>72,50 ₣</b> (Хаб Dia)");
        assertThat(html).endsWith("<a href=\"https://erz-online.uz/market?base=b&amp;item=Zircon\">Открыть в маркете</a>");
    }

    @Test
    @DisplayName("uz / uz-cyr / en: tilga mos nom va matn")
    void otherLanguages() {
        assertThat(TelegramTexts.priceAlert("uz", PARAMS, null))
                .contains("Sirkon: Xarid ≥ 70,00 ₣ — hozir <b>72,50 ₣</b>")
                .doesNotContain("<a ");
        assertThat(TelegramTexts.priceAlert("uz-cyr", PARAMS, null)).contains("Сиркон: Харид ≥");
        assertThat(TelegramTexts.priceAlert("en", PARAMS, null)).contains("Zircon: Buy ≥ 70.00 ₣ — now <b>72.50 ₣</b>");
    }

    @Test
    @DisplayName("nom yo'q bo'lsa — rus nomi, u ham yo'q bo'lsa — o'qiladigan kod; hab nomsiz — #id oxiri")
    void fallbacks() {
        String noUz = """
                {"code":"MeteoricIron","name":"Метеоритное железо","side":"ask","direction":"below",
                 "threshold":1500,"price":1234.4,"baseId":"base-123456789"}""";
        assertThat(TelegramTexts.priceAlert("uz", noUz, null))
                .contains("Метеоритное железо: Sotish ≤")
                .contains("(#456789)");

        String noNames = """
                {"code":"MeteoricIron","side":"ask","direction":"below","threshold":1500,"price":1234.4,"baseId":"x"}""";
        assertThat(TelegramTexts.priceAlert("en", noNames, null))
                .contains("Meteoric Iron: Sell ≤ 1,500 ₣ — now <b>1,234 ₣</b>");
    }

    @Test
    @DisplayName("HTML ekranlanadi — o'yin/hab nomi xabarni buza olmaydi")
    void escapesHtml() {
        String evil = """
                {"code":"X","name":"<b>X & Y</b>","side":"bid","direction":"above","threshold":1,"price":2,"baseId":"b","hub":"<i>hub</i>"}""";
        assertThat(TelegramTexts.priceAlert("ru", evil, null))
                .contains("&lt;b&gt;X &amp; Y&lt;/b&gt;")
                .contains("(&lt;i&gt;hub&lt;/i&gt;)");
    }

    @Test
    @DisplayName("buzilgan params — xabar yo'q")
    void invalidParams() {
        assertThat(TelegramTexts.priceAlert("ru", null, null)).isNull();
        assertThat(TelegramTexts.priceAlert("ru", "not json", null)).isNull();
        assertThat(TelegramTexts.priceAlert("ru", "{\"code\":\"X\"}", null)).isNull();
    }

    @Test
    @DisplayName("tillar: sayt tili tekshiriladi, Telegram language_code moslanadi")
    void languages() {
        assertThat(TelegramTexts.normalizeLang("uz-cyr")).isEqualTo("uz-cyr");
        assertThat(TelegramTexts.normalizeLang("de")).isEqualTo("ru");
        assertThat(TelegramTexts.normalizeLang(null)).isEqualTo("ru");
        assertThat(TelegramTexts.fromTelegram("uz")).isEqualTo("uz");
        assertThat(TelegramTexts.fromTelegram("en-GB")).isEqualTo("en");
        assertThat(TelegramTexts.fromTelegram("ru")).isEqualTo("ru");
        assertThat(TelegramTexts.fromTelegram(null)).isEqualTo("ru");
    }

    // ------------------------------------------------------------------ foydali yo'llar

    private static final String ROUTE_PARAMS = """
            {"baseId":"dia","hub":"Хаб «Диа»","count":3,"routes":[
             {"code":"Ammonia","itemId":21,"name":"Аммиак","nameUz":"Ammiak","nameEn":"Ammonia",
              "from":"mareks","fromName":"Хаб «Марекс»","to":"dia","toName":"Хаб «Диа»","profit":5995.4,"qty":200},
             {"code":"RockSalt","from":"base-123456789","to":"dia","toName":"<Диа>","profit":1435,"qty":10}]}""";

    @Test
    @DisplayName("yo'llar: ro'yxat tilga mos nom bilan, qolganlari soni, savdo havolasi; nomsiz hab — #id oxiri")
    void routeAlert() {
        String html = TelegramTexts.notification("ru", NotificationType.ROUTE_ALERT, null, ROUTE_PARAMS,
                "https://erz-online.uz/trade?fresh=1");
        assertThat(html).isEqualTo("💰 <b>Выгодные маршруты</b>\n"
                + "• Аммиак: Хаб «Марекс» → Хаб «Диа» — <b>+" + TelegramTexts.formatPrice(5995.4, "ru") + " ₣</b>\n"
                + "• Rock Salt: #456789 → &lt;Диа&gt; — <b>+" + TelegramTexts.formatPrice(1435, "ru") + " ₣</b>\n"
                + "…и ещё 1\n"
                + "<a href=\"https://erz-online.uz/trade?fresh=1\">Открыть торговлю</a>");
        assertThat(TelegramTexts.routeAlert("uz", ROUTE_PARAMS, null))
                .startsWith("💰 <b>Foydali yo'llar</b>\n• Ammiak: ")
                .endsWith("…yana 1 ta");
        assertThat(TelegramTexts.routeAlert("en", ROUTE_PARAMS, null)).contains("<b>+5,995 ₣</b>");
        assertThat(TelegramTexts.routeAlert("ru", "not json", null)).isNull();
        assertThat(TelegramTexts.routeAlert("ru", "{\"routes\":[]}", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.ROUTE_ALERT)).isTrue();
    }

    // ------------------------------------------------------------------ orderlar raqobati

    private static final String ORDER_PARAMS = """
            {"baseId":"base-123456789","hub":null,"count":7,"orders":[
             {"code":"Alumite","itemId":5,"name":"Алюмит","nameEn":"Alumite","side":"ask","myPrice":2.0,"rivalPrice":1.95},
             {"code":"CarbonMass","side":"bid","myPrice":1500,"rivalPrice":1510.5}]}""";

    private static final String ORDER_FILLED_PARAMS = """
            {"baseId":"base-123456789","hub":"Хаб «Диа»","count":3,"fills":[
             {"code":"Alumite","itemId":5,"name":"Алюмит","nameUz":"Alyumit","nameEn":"Alumite","side":"ask","filledQty":320,"remainingQty":180,"price":2.5,"total":800,"pieces":false,"complete":false},
             {"code":"Drill","side":"bid","filledQty":2,"remainingQty":0,"price":1500,"total":3000,"pieces":true,"complete":true}]}""";

    private static final String WALLET_INCOME_PARAMS = """
            {"delta":6183.66,"balance":21340.34,"prevBalance":15156.68,"matches":[
             {"code":"Quartz","name":"Кварц","nameUz":"Kvars","nameEn":"Quartz","nameUzCyr":"Кварц","baseId":"base-123456789","hub":"<Диа>"}]}""";

    @Test
    @DisplayName("orderlar: tomon, item, sizning va raqib narxi; qolganlari soni; nomsiz hab — #id oxiri")
    void orderUndercut() {
        String html = TelegramTexts.notification("ru", NotificationType.ORDER_UNDERCUT, null, ORDER_PARAMS,
                "https://erz-online.uz/trade?mode=orders");
        assertThat(html).isEqualTo("📉 <b>Ваши ордера перебили</b> (#456789)\n"
                + "• Продажа Алюмит: ваша 2,00 ₣ → <b>1,95 ₣</b>\n"
                + "• Покупка Carbon Mass: ваша " + TelegramTexts.formatPrice(1500, "ru") + " ₣ → <b>"
                + TelegramTexts.formatPrice(1510.5, "ru") + " ₣</b>\n"
                + "…и ещё 5\n"
                + "<a href=\"https://erz-online.uz/trade?mode=orders\">Открыть мои ордера</a>");
        assertThat(TelegramTexts.orderUndercut("uz", ORDER_PARAMS, null))
                .startsWith("📉 <b>Orderlaringizdan yaxshiroq narx qo'yishdi</b> (#456789)\n• Sotish Алюмит: sizniki "
                        + TelegramTexts.formatPrice(2.0, "uz") + " ₣")
                .endsWith("…yana 5 ta");
        assertThat(TelegramTexts.orderUndercut("en", ORDER_PARAMS, null)).contains("• Buy Carbon Mass: yours 1,500 ₣ → <b>" + TelegramTexts.formatPrice(1510.5, "en") + " ₣</b>");
        assertThat(TelegramTexts.orderUndercut("ru", "not json", null)).isNull();
        assertThat(TelegramTexts.orderUndercut("ru", "{\"orders\":[{\"code\":\"X\"}]}", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.ORDER_UNDERCUT)).isTrue();
    }

    @Test
    @DisplayName("order bajarilishi: sotildi/olindi, qolgan yoki to'liq, dona/kg, buzilgan params")
    void orderFilled() {
        String html = TelegramTexts.notification("ru", NotificationType.ORDER_FILLED, null, ORDER_FILLED_PARAMS,
                "https://erz-online.uz/trade?mode=orders");
        assertThat(html)
                .contains("💰 <b>Сделки по вашим ордерам</b> (Хаб «Диа»)")
                .contains("Продано Алюмит:")
                .contains("Куплено Drill:")
                .contains("шт")
                .contains("(полностью)")
                .contains("…и ещё 1")
                .contains("<a href=\"https://erz-online.uz/trade?mode=orders\">Открыть мои ордера</a>");
        assertThat(TelegramTexts.orderFilled("uz", ORDER_FILLED_PARAMS, null))
                .contains("Orderlaringiz bajarildi")
                .contains("Sotildi — Alyumit:")
                .contains("(qoldi");
        assertThat(TelegramTexts.orderFilled("en", ORDER_FILLED_PARAMS, null))
                .contains("Your orders filled")
                .contains("Sold Alumite:")
                .contains("Bought Drill:");
        assertThat(TelegramTexts.orderFilled("ru", "not json", null)).isNull();
        assertThat(TelegramTexts.orderFilled("ru", "{\"fills\":[{\"code\":\"X\"}]}", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.ORDER_FILLED)).isTrue();
    }

    @Test
    @DisplayName("aniq order bitimi: = belgisi, (осталось 0) yo'q, keshbek va balans 4 tilda")
    void orderFilledExact() {
        String exactParams = """
                {"baseId":"dia","hub":"Хаб «Диа»","count":1,"cashback":12.5,"balance":114693.29,"fills":[
                 {"code":"Water","name":"Вода","nameUz":"Suv","nameEn":"Water","nameUzCyr":"Сув","side":"ask","filledQty":500,"price":15.99,"total":7995,"pieces":false,"exact":true}]}""";
        String ru = TelegramTexts.orderFilled("ru", exactParams, "https://erz-online.uz/trade?mode=history");
        assertThat(ru)
                .contains("Продано Вода:")
                .contains("= <b>" + TelegramTexts.formatPrice(7995.0, "ru") + " ₣</b>")
                .doesNotContain("≈")
                .doesNotContain("осталось")
                .contains("Кэшбэк комиссии: +<b>" + TelegramTexts.formatPrice(12.5, "ru") + " ₣</b>")
                .contains("Баланс: <b>" + TelegramTexts.formatPrice(114693.29, "ru") + " ₣</b>")
                .contains("<a href=\"https://erz-online.uz/trade?mode=history\">Открыть историю сделок</a>");
        assertThat(TelegramTexts.orderFilled("uz", exactParams, "https://erz-online.uz/trade?mode=history"))
                .contains("Sotildi — Suv:")
                .contains("Komissiya keshbeki:")
                .contains("Balans:")
                .contains("Bitimlar tarixini ochish")
                .doesNotContain("qoldi");
        assertThat(TelegramTexts.orderFilled("uz-cyr", exactParams, "https://erz-online.uz/trade?mode=history"))
                .contains("Сотилди — Сув:")
                .contains("Комиссия кешбеки:")
                .contains("Баланс:")
                .contains("Битимлар тарихини очиш");
        assertThat(TelegramTexts.orderFilled("en", exactParams, "https://erz-online.uz/trade?mode=history"))
                .contains("Sold Water:")
                .contains("Commission cashback:")
                .contains("Balance:")
                .contains("Open deal history");
    }

    @Test
    @DisplayName("balans to'ldirilishi: 4 til, ehtimoliy orderlar, HTML ekranlash, buzilgan params")
    void walletIncome() {
        String ru = TelegramTexts.notification("ru", NotificationType.WALLET_INCOME, null, WALLET_INCOME_PARAMS,
                "https://erz-online.uz/trade?mode=orders");
        assertThat(ru)
                .contains("💰 <b>Пополнение баланса</b>")
                .contains("+<b>" + TelegramTexts.formatPrice(6183.66, "ru") + " ₣</b>")
                .contains("<b>" + TelegramTexts.formatPrice(21340.34, "ru") + " ₣</b>")
                .contains("Возможно: Кварц (&lt;Диа&gt;)")
                .contains("<a href=\"https://erz-online.uz/trade?mode=orders\">Открыть мои ордера</a>");
        assertThat(TelegramTexts.walletIncome("uz", WALLET_INCOME_PARAMS, null))
                .contains("Balans to'ldirildi")
                .contains("Ehtimol: Kvars (&lt;Диа&gt;)");
        assertThat(TelegramTexts.walletIncome("uz-cyr", WALLET_INCOME_PARAMS, null))
                .contains("Баланс тўлдирилди")
                .contains("Эҳтимол: Кварц (&lt;Диа&gt;)");
        assertThat(TelegramTexts.walletIncome("en", "{\"delta\":50,\"balance\":150}", null))
                .contains("Balance increased")
                .doesNotContain("Possibly:");
        assertThat(TelegramTexts.walletIncome("ru", "{\"delta\":0,\"balance\":100}", null)).isNull();
        assertThat(TelegramTexts.walletIncome("ru", "bad", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.WALLET_INCOME)).isTrue();
    }

    private static final String BOT_IDLE_PARAMS = """
            {"kind":"idle","botId":"3f09f548-7377-4210-8211-8f1b1ac15c80","botName":"<Bot 2>","x":4903,"y":21578,"idleMinutes":7}""";
    private static final String BOT_CARGO_PARAMS = """
            {"kind":"cargo","botId":"3f09f548-7377-4210-8211-8f1b1ac15c80","botName":"Bot 2","x":4903,"y":21578,"cargoKg":6143.4,"thresholdKg":5000}""";
    private static final String BOT_ENERGY_PARAMS = """
            {"kind":"energy","botId":"3f09f548-7377-4210-8211-8f1b1ac15c80","botName":"Bot 2","x":4903,"y":21578,"energy":0}""";
    private static final String MAP_DEPOSIT_BOT_PARAMS = """
            {"trigger":"bot","botId":"3f09f548-7377-4210-8211-8f1b1ac15c80","botName":"Bot 1","rockKey":"silicateRock","rockCode":24,"x":5201,"y":21968,"satellite":"elara","cells":9}""";
    private static final String MAP_DEPOSIT_CHUNK_PARAMS = """
            {"trigger":"chunk","rockKey":"denseOre","rockCode":23,"x":1040,"y":1040,"satellite":"corda","cells":210}""";
    private static final String CONTRACT_DEADLINE_PARAMS = """
            {"key":"7|3h|1797268800","contractId":7,"corporation":"<MAREX>","title":"Тормозная секция","stage":"3h","minutesLeft":165,"progressPct":40,"remainingItems":2}""";

    @Test
    @DisplayName("bot holati: idle / cargo / energy har bir tilda, ekranlash va buzilgan params")
    void botAlert() {
        String idle = TelegramTexts.notification("ru", NotificationType.BOT_ALERT, null, BOT_IDLE_PARAMS,
                "https://erz-online.uz/map?x=4903&y=21578&z=6");
        assertThat(idle).isEqualTo("💤 <b>Бот простаивает</b>\n"
                + "<b>&lt;Bot 2&gt;</b> стоит без дела <b>7 мин</b> (4\u202F903 : 21\u202F578)\n"
                + "<a href=\"https://erz-online.uz/map?x=4903&amp;y=21578&amp;z=6\">Открыть на карте</a>");
        assertThat(TelegramTexts.botAlert("uz", BOT_CARGO_PARAMS, null))
                .contains("Bot trumi to'ldi").contains("6\u00A0143 kg");
        assertThat(TelegramTexts.botAlert("en", BOT_ENERGY_PARAMS, null))
                .isEqualTo("⚡ <b>Bot out of energy</b>\n<b>Bot 2</b> has stopped (4\u202F903 : 21\u202F578)");
        assertThat(TelegramTexts.botAlert("ru", BOT_ENERGY_PARAMS.replace("\"energy\":0", "\"energy\":7,\"cargoKg\":4006.5"), null))
                .startsWith("⚡ <b>Закончилась энергия бота</b>\n<b>Bot 2</b> остановился, в трюме <b>4\u00A000")
                .endsWith("</b> кг (4\u202F903 : 21\u202F578)");
        assertThat(TelegramTexts.botAlert("ru", "not json", null)).isNull();
        assertThat(TelegramTexts.botAlert("ru", "{\"kind\":\"unknown\"}", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.BOT_ALERT)).isTrue();
    }

    @Test
    @DisplayName("xaritadagi kon xabari: bot va yangi hudud holatlari 4 tilda")
    void mapDepositAlert() {
        String botHtml = TelegramTexts.notification("ru", NotificationType.MAP_DEPOSIT_ALERT, null, MAP_DEPOSIT_BOT_PARAMS,
                "https://erz-online.uz/map?x=5201&y=21968&z=6");
        assertThat(botHtml)
                .contains("💎 <b>Бот у богатой жилы</b>")
                .contains("Bot 1")
                .contains("Силикатная порода (Алюмит · Кварц, Берилл, Циркон)")
                .contains("Гималия")
                .contains("5\u202F201 : 21\u202F968")
                .contains("Открыть на карте");
        assertThat(TelegramTexts.mapDepositAlert("uz", MAP_DEPOSIT_CHUNK_PARAMS, null))
                .contains("Yangi boy kon topildi")
                .contains("Zich ruda (Magnit massa · Koltan, Volframit, Uraninit)")
                .contains("Korda");
        // o'yin qoidalarida bu ikki jins uchun ruda yo'q — faqat nomi, qavssiz
        Map<String, List<String>> names = Map.of(
                "reactiveSulfide", List.of("Реактивный сульфид", "Reaktiv sulfid", "Реактив сульфид", "Reactive Sulfide"),
                "pressurizedIce", List.of("Сжатый лёд", "Siqilgan muz", "Сиқилган муз", "Pressurized Ice"));
        List<String> langs = List.of("ru", "uz", "uz-cyr", "en");
        names.forEach((rock, labels) -> {
            for (int i = 0; i < langs.size(); i++) {
                String params = MAP_DEPOSIT_CHUNK_PARAMS.replace("denseOre", rock);
                assertThat(TelegramTexts.mapDepositAlert(langs.get(i), params, null))
                        .contains(labels.get(i)).doesNotContain(labels.get(i) + " (").doesNotContain("·");
            }
        });
        // protofluid — kon emas, o'rnida keyin yangi jins paydo bo'ladi
        assertThat(TelegramTexts.mapDepositAlert("ru", MAP_DEPOSIT_BOT_PARAMS.replace("silicateRock", "protofluid"), null))
                .isEqualTo("🌋 <b>Протофлюид: здесь формируется новая порода</b>\n"
                        + "<b>Bot 1</b> рядом (Гималия, 5\u202F201 : 21\u202F968)");
        Map<String, String> protofluid = Map.of(
                "ru", "Протофлюид: здесь формируется новая порода</b>\nКорда, ",
                "uz", "Protoflyuid: bu yerda yangi jins hosil bo'lmoqda</b>\nKorda, ",
                "uz-cyr", "Протофлюид: бу ерда янги жинс ҳосил бўлмоқда</b>\nКорда, ",
                "en", "Protofluid: new rock is forming here</b>\nKorda, ");
        protofluid.forEach((lang, text) -> assertThat(TelegramTexts.mapDepositAlert(lang,
                MAP_DEPOSIT_CHUNK_PARAMS.replace("denseOre", "protofluid"), null)).contains(text).doesNotContain("💎"));
        // o'rnida kutilayotgan jinslar; notanish kalit tashlab ketiladi
        String likely = MAP_DEPOSIT_CHUNK_PARAMS.replace("denseOre", "protofluid")
                .replaceFirst("\\{", "{\"likely\":[\"carbonaceousRock\",\"xyz\",\"regolith\"],");
        Map.of("ru", "\nСкорее всего появится: <b>Углистая порода, Реголит</b>",
                "uz", "\nKatta ehtimol bilan paydo bo'ladi: <b>Uglerodli jins, Regolit</b>",
                "uz-cyr", "\nКатта эҳтимол билан пайдо бўлади: <b>Углеродли жинс, Реголит</b>",
                "en", "\nMost likely to appear: <b>Carbonaceous Rock, Regolith</b>")
                .forEach((lang, text) -> assertThat(TelegramTexts.mapDepositAlert(lang, likely, null)).contains(text));
        assertThat(TelegramTexts.mapDepositAlert("ru", "not json", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.MAP_DEPOSIT_ALERT)).isTrue();
    }

    // ------------------------------------------------------------------ boshqa turlar

    @Test
    @DisplayName("barcha turlar har bir tilda matnga ega (sayt bildirishnomasi bilan bir xil)")
    void allTypesInAllLanguages() {
        for (String lang : TelegramTexts.LANGS) {
            for (String type : TelegramTexts.NOTIFICATION_TYPES) {
                String params = NotificationType.PRICE_ALERT.equals(type) ? PARAMS
                        : NotificationType.ROUTE_ALERT.equals(type) ? ROUTE_PARAMS
                        : NotificationType.ORDER_UNDERCUT.equals(type) ? ORDER_PARAMS
                        : NotificationType.ORDER_FILLED.equals(type) ? ORDER_FILLED_PARAMS
                        : NotificationType.WALLET_INCOME.equals(type) ? WALLET_INCOME_PARAMS
                        : NotificationType.BOT_ALERT.equals(type) ? BOT_IDLE_PARAMS
                        : NotificationType.MAP_DEPOSIT_ALERT.equals(type) ? MAP_DEPOSIT_BOT_PARAMS
                        : NotificationType.CONTRACT_DEADLINE.equals(type) ? CONTRACT_DEADLINE_PARAMS
                        : NotificationType.RECORDER_ALERT.equals(type) ? RECORDER_NO_TRAFFIC_PARAMS : null;
                assertThat(TelegramTexts.notification(lang, type, "pilot", params, null))
                        .as("%s / %s", lang, type).isNotBlank();
            }
        }
        assertThat(TelegramTexts.notification("ru", NotificationType.ACCESS_REQUEST_APPROVED, "boss", null, null))
                .isEqualTo("🎉 Вам выданы права администратора");
        assertThat(TelegramTexts.notification("en", NotificationType.ACCESS_REQUEST_REJECTED, "boss", null, null))
                .isEqualTo("❌ Your admin access request was rejected");
        assertThat(TelegramTexts.notification("uz-cyr", NotificationType.CHAT_MENTION, "pilot", null, null))
                .isEqualTo("💬 <b>pilot</b> сизни чатда эслатди");
    }

    @Test
    @DisplayName("ariza: adminlar sahifasiga havola; noma'lum tur — null")
    void accessRequestAndUnknown() {
        assertThat(TelegramTexts.notification("ru", NotificationType.ACCESS_REQUEST_SUBMITTED, "newbie", null,
                "https://erz-online.uz/admin/access-requests"))
                .isEqualTo("🛡 <b>newbie</b> запросил права администратора\n"
                        + "<a href=\"https://erz-online.uz/admin/access-requests\">Открыть заявки</a>");
        assertThat(TelegramTexts.notification("ru", "SOMETHING_NEW", "x", null, null)).isNull();
        assertThat(TelegramTexts.notification("ru", null, "x", null, null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.CHAT_MENTION)).isTrue();
        assertThat(TelegramTexts.supports("SOMETHING_NEW")).isFalse();
    }

    @Test
    @DisplayName("eslatma: iqtibos ekranlanadi va qisqartiriladi; params buzilgan bo'lsa — iqtibossiz")
    void chatMentionQuote() {
        assertThat(TelegramTexts.notification("en", NotificationType.CHAT_MENTION, "<script>", "{\"text\":\"a & <b>\"}", null))
                .isEqualTo("💬 <b>&lt;script&gt;</b> mentioned you in chat\n<blockquote>a &amp; &lt;b&gt;</blockquote>");
        assertThat(TelegramTexts.notification("en", NotificationType.CHAT_MENTION, "pilot", "not json", null))
                .isEqualTo("💬 <b>pilot</b> mentioned you in chat");
        assertThat(TelegramTexts.notification("en", NotificationType.CHAT_MENTION, null, null, null))
                .isEqualTo("💬 <b>—</b> mentioned you in chat");

        String quoted = TelegramTexts.quote("y".repeat(TelegramTexts.QUOTE_MAX + 50));
        assertThat(quoted).isEqualTo("\n<blockquote>" + "y".repeat(TelegramTexts.QUOTE_MAX) + "…</blockquote>");
        String emojiAtEdge = TelegramTexts.quote("y".repeat(TelegramTexts.QUOTE_MAX - 1) + "😀😀");
        assertThat(emojiAtEdge).isEqualTo("\n<blockquote>" + "y".repeat(TelegramTexts.QUOTE_MAX - 1) + "…</blockquote>");
    }

    @Test
    @DisplayName("buyruqlar menyusi, yordam va vaqt formati barcha 4 tilda")
    void commandsAndAgeInAllLanguages() {
        List<String> keys = List.of(
                "notLinked", "help", "botsTitle", "botsEmpty", "botDocked", "botDockedUnknown",
                "botMining", "botMoving", "botIdle", "botIdleMin", "botOffline", "botCargo",
                "ordersTitle", "ordersNoNick", "ordersEmpty", "ordersSummary", "ordersAllBest",
                "ordersUndercutLine", "ordersBestLine",
                "priceUsage", "priceNotFound", "priceMultiple", "priceBestBuy", "priceBestSell",
                "priceByHub", "priceAskShort", "priceBidShort",
                "routesTitleFresh", "routesTitleAll", "routesNotEnoughFresh",
                "routesEmptyFresh", "routesEmptyAll", "routesLine",
                "contractDeadlineTitle", "contractDeadlineLine", "openContracts",
                "contractsTitle", "contractsEmpty", "contractsExpired", "contractsNoDeadline",
                "contractsRemainingCount", "durDayHour", "durHourMin", "durHour", "durMin",
                "unitKg", "unitPcs",
                "ageNow", "ageMin", "ageHour", "ageDay");
        for (String lang : TelegramTexts.LANGS) {
            List<TelegramBotClient.BotCommand> cmds = TelegramTexts.botCommands(lang);
            assertThat(cmds).extracting(TelegramBotClient.BotCommand::command)
                    .containsExactly("bots", "orders", "price", "routes", "contracts", "help", "stop");
            for (TelegramBotClient.BotCommand c : cmds) {
                assertThat(c.description()).isNotBlank();
            }
            for (String k : keys) {
                assertThat(TelegramTexts.text(lang, k)).as("%s / %s", lang, k).isNotBlank();
            }
        }
        Instant now = Instant.parse("2026-12-14T12:00:00Z");
        assertThat(TelegramTexts.formatAge(now.minusSeconds(30), now, "ru")).isEqualTo("сейчас");
        assertThat(TelegramTexts.formatAge(now.minusSeconds(15 * 60), now, "uz")).isEqualTo("15 daq");
        assertThat(TelegramTexts.formatAge(now.minusSeconds(5 * 3600), now, "en")).isEqualTo("5h");
        assertThat(TelegramTexts.formatAge(now.minusSeconds(72 * 3600), now, "ru")).isEqualTo("3 дн");
    }

    @Test
    @DisplayName("kontrakt muddati eslatmasi: 4 til, HTML ekranlash va buzilgan params")
    void contractDeadlineAlert() {
        String ru = TelegramTexts.notification("ru", NotificationType.CONTRACT_DEADLINE, null,
                CONTRACT_DEADLINE_PARAMS, "https://erz-online.uz/contracts");
        assertThat(ru).isEqualTo("⏰ <b>Истекает срок контракта</b>\n"
                + "<b>&lt;MAREX&gt; — Тормозная секция</b> — осталось <b>2 ч 45 мин</b> · выполнено 40% (поз.: 2)\n"
                + "<a href=\"https://erz-online.uz/contracts\">Открыть контракты</a>");
        assertThat(TelegramTexts.contractDeadline("uz", CONTRACT_DEADLINE_PARAMS, null))
                .contains("Kontrakt muddati tugayapti")
                .contains("2 s 45 daq");
        assertThat(TelegramTexts.contractDeadline("en", CONTRACT_DEADLINE_PARAMS, null))
                .contains("2h 45m");
        assertThat(TelegramTexts.contractDeadline("ru", "bad", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.CONTRACT_DEADLINE)).isTrue();
    }

    private static final String RECORDER_NO_TRAFFIC_PARAMS =
            "{\"kind\":\"no_traffic\",\"tokenId\":5,\"recorder\":\"Ish <PC>\",\"minutes\":12}";

    @Test
    @DisplayName("recorder holati: trafik yo'q / yana ishlayapti, 4 til, ekranlash, noma'lum kind — null")
    void recorderAlert() {
        assertThat(TelegramTexts.notification("ru", NotificationType.RECORDER_ALERT, null,
                RECORDER_NO_TRAFFIC_PARAMS, "https://erz-online.uz/market"))
                .isEqualTo("📡 <b>Рекордер не видит игру</b>\n"
                        + "<b>Ish &lt;PC&gt;</b>: игра подключена к серверу, но трафика нет уже <b>12 мин</b> — "
                        + "цены, склады и боты на сайт не приходят. Перезапустите рекордер.\n"
                        + "<a href=\"https://erz-online.uz/market\">Открыть на сайте</a>");
        assertThat(TelegramTexts.recorderAlert("uz", RECORDER_NO_TRAFFIC_PARAMS, null))
                .contains("Recorder o'yinni ko'rmayapti")
                .contains("<b>12 daq</b> davomida");
        String resumed = "{\"kind\":\"resumed\",\"tokenId\":5,\"recorder\":\"Uy\"}";
        assertThat(TelegramTexts.recorderAlert("en", resumed, null))
                .isEqualTo("✅ <b>Recorder is working again</b>\n<b>Uy</b> sees game traffic again.");
        assertThat(TelegramTexts.recorderAlert("uz-cyr", resumed, null)).contains("Рекордер яна ишлаяпти");
        assertThat(TelegramTexts.recorderAlert("ru", "{\"kind\":\"other\"}", null)).isNull();
        assertThat(TelegramTexts.recorderAlert("ru", "bad", null)).isNull();
        assertThat(TelegramTexts.supports(NotificationType.RECORDER_ALERT)).isTrue();
    }
}
