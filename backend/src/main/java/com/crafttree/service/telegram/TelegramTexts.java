package com.crafttree.service.telegram;

import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.text.NumberFormat;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

/**
 * Bot xabarlari matnlari (sayt tillari: ru, uz, uz-cyr, en) va bildirishnomalarni formatlash.
 * <p>
 * Saytda matn frontend i18n'da hosil qilinadi; Telegram'ga esa tayyor matn ketadi, shuning uchun
 * har bir tur qatori frontend'dagi {@code notification.type.<TUR>} bilan bir xil tuzilgan.
 * Xabarlar HTML ({@code parse_mode=HTML}) — foydalanuvchi va o'yin ma'lumotlari {@link #esc}
 * bilan ekranlanadi.
 */
public final class TelegramTexts {

    public static final Set<String> LANGS = Set.of("ru", "uz", "uz-cyr", "en");
    static final String DEFAULT_LANG = "ru";

    /** Telegram'ga yuboriladigan bildirishnoma turlari ({@link #notification} shularni formatlaydi). */
    static final Set<String> NOTIFICATION_TYPES = Set.of(
            NotificationType.PRICE_ALERT,
            NotificationType.ROUTE_ALERT,
            NotificationType.ORDER_UNDERCUT,
            NotificationType.ORDER_FILLED,
            NotificationType.WALLET_INCOME,
            NotificationType.BOT_ALERT,
            NotificationType.MAP_DEPOSIT_ALERT,
            NotificationType.CONTRACT_DEADLINE,
            NotificationType.RECORDER_ALERT,
            NotificationType.CHAT_MENTION,
            NotificationType.ACCESS_REQUEST_SUBMITTED,
            NotificationType.ACCESS_REQUEST_APPROVED,
            NotificationType.ACCESS_REQUEST_REJECTED);

    /** Chat eslatmasidagi iqtibosning eng katta uzunligi (belgi). */
    static final int QUOTE_MAX = 300;

    private static final ObjectMapper JSON = new ObjectMapper();

    /** Oddiy jins nomlari (frontend {@code map.cell.*} bilan bir xil), tillar tartibi — {@link #ROCK_LANGS}. */
    private static final List<String> ROCK_LANGS = List.of("ru", "uz", "uz-cyr", "en");
    private static final Map<String, List<String>> ROCK_NAMES = Map.ofEntries(
            Map.entry("regolith", List.of("Реголит", "Regolit", "Реголит", "Regolith")),
            Map.entry("chondrite", List.of("Хондрит", "Xondrit", "Хондрит", "Chondrite")),
            Map.entry("breccia", List.of("Брекчия", "Brekchiya", "Брекчия", "Breccia")),
            Map.entry("sinterCrust", List.of("Спёкшаяся корка", "Pishgan qobiq", "Пишган қобиқ", "Sinter Crust")),
            Map.entry("sulfideRock", List.of("Сульфидная порода", "Sulfid jinsi", "Сульфид жинси", "Sulfide Rock")),
            Map.entry("metallicRock", List.of("Металлическая порода", "Metall jinsi", "Металл жинси", "Metallic Rock")),
            Map.entry("phosphateRock", List.of("Фосфатная порода", "Fosfat jinsi", "Фосфат жинси", "Phosphate Rock")),
            Map.entry("denseOre", List.of("Плотная руда", "Zich ruda", "Зич руда", "Dense Ore")),
            Map.entry("silicateRock", List.of("Силикатная порода", "Silikat jinsi", "Силикат жинси", "Silicate Rock")),
            Map.entry("consolidatedRock", List.of("Уплотнённая порода", "Zichlashgan jins", "Зичлашган жинс", "Consolidated Rock")),
            Map.entry("waterIce", List.of("Водяной лёд", "Suv muzi", "Сув музи", "Water Ice")),
            Map.entry("carbonaceousRock", List.of("Углистая порода", "Uglerodli jins", "Углеродли жинс", "Carbonaceous Rock")),
            Map.entry("cryoIce", List.of("Криолёд", "Kriomuz", "Криомуз", "Cryo-Ice")),
            Map.entry("pressurizedIce", List.of("Сжатый лёд", "Siqilgan muz", "Сиқилган муз", "Pressurized Ice")),
            Map.entry("reactiveSulfide", List.of("Реактивный сульфид", "Reaktiv sulfid", "Реактив сульфид", "Reactive Sulfide")));

    private static final Map<String, Map<String, String>> TEXTS = Map.of(
            "ru", Map.ofEntries(
                    Map.entry("orderTitle", "Ваши ордера перебили"),
                    Map.entry("orderLine", "{side} {item}: ваша {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("orderFilledTitle", "Сделки по вашим ордерам"),
                    Map.entry("orderFilledAsk", "Продано {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledBid", "Куплено {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledAskExact", "Продано {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledBidExact", "Куплено {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledCashback", "Кэшбэк комиссии: +<b>{cashback} ₣</b>"),
                    Map.entry("orderFilledBalance", "Баланс: <b>{balance} ₣</b>"),
                    Map.entry("orderFilledLeft", " (осталось {rem} {unit})"),
                    Map.entry("orderFilledFull", " (полностью)"),
                    Map.entry("walletIncomeTitle", "Пополнение баланса"),
                    Map.entry("walletIncomeLine", "+<b>{delta} ₣</b> (сейчас <b>{balance} ₣</b>)"),
                    Map.entry("walletIncomeMaybe", "Возможно: {items}"),
                    Map.entry("openOrders", "Открыть мои ордера"),
                    Map.entry("openDeals", "Открыть историю сделок"),
                    Map.entry("botIdleTitle", "Бот простаивает"),
                    Map.entry("botIdleLine", "<b>{bot}</b> стоит без дела <b>{minutes} мин</b> ({coords})"),
                    Map.entry("botCargoTitle", "Трюм бота заполнен"),
                    Map.entry("botCargoLine", "<b>{bot}</b>: в трюме <b>{cargo} кг</b> (порог {threshold} кг, {coords})"),
                    Map.entry("botEnergyTitle", "Закончилась энергия бота"),
                    Map.entry("botEnergyLine", "<b>{bot}</b> остановился ({coords})"),
                    Map.entry("botEnergyCargoLine", "<b>{bot}</b> остановился, в трюме <b>{cargo}</b> кг ({coords})"),
                    Map.entry("depositBotTitle", "Бот у богатой жилы"),
                    Map.entry("depositBotLine", "<b>{bot}</b>: <b>{rock}</b> ({place}, {coords})"),
                    Map.entry("depositChunkTitle", "Найдена богатая жила"),
                    Map.entry("depositChunkLine", "<b>{rock}</b> ({place}, {coords})"),
                    Map.entry("protofluidTitle", "Протофлюид: здесь формируется новая порода"),
                    Map.entry("protofluidBotLine", "<b>{bot}</b> рядом ({place}, {coords})"),
                    Map.entry("protofluidChunkLine", "{place}, {coords}"),
                    Map.entry("protofluidLikely", "Скорее всего появится: <b>{rocks}</b>"),
                    Map.entry("openMap", "Открыть на карте"),
                    Map.entry("recorderNoTrafficTitle", "Рекордер не видит игру"),
                    Map.entry("recorderNoTrafficLine", "<b>{recorder}</b>: игра подключена к серверу, но трафика нет уже <b>{time}</b> — цены, склады и боты на сайт не приходят. Перезапустите рекордер."),
                    Map.entry("recorderResumedTitle", "Рекордер снова работает"),
                    Map.entry("recorderResumedLine", "<b>{recorder}</b> снова видит трафик игры."),
                    Map.entry("routeTitle", "Выгодные маршруты"),
                    Map.entry("routeLine", "{item}: {from} → {to} — <b>+{profit} ₣</b>"),
                    Map.entry("routeMore", "…и ещё {n}"),
                    Map.entry("openTrade", "Открыть торговлю"),
                    Map.entry("alertTitle", "Уведомление о цене"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — сейчас <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Покупка"),
                    Map.entry("sideAsk", "Продажа"),
                    Map.entry("open", "Открыть в маркете"),
                    Map.entry("openSite", "Открыть на сайте"),
                    Map.entry("openRequests", "Открыть заявки"),
                    Map.entry("accessRequestSubmitted", "🛡 <b>{actor}</b> запросил права администратора"),
                    Map.entry("accessRequestApproved", "🎉 Вам выданы права администратора"),
                    Map.entry("accessRequestRejected", "❌ Ваш запрос на права администратора отклонён"),
                    Map.entry("chatMention", "💬 <b>{actor}</b> упомянул вас в чате"),
                    Map.entry("linked", "✅ Telegram подключён к аккаунту <b>{user}</b>.\nСюда будут приходить уведомления сайта: о ценах, упоминания в чате и другие. Отключить — /stop или на сайте."),
                    Map.entry("linkInvalid", "Ссылка устарела или уже использована. Получите новую на сайте: «Подключить Telegram»."),
                    Map.entry("welcome", "Это бот ERZ Online. Чтобы получать уведомления сайта (о ценах, упоминания в чате и другие), нажмите «Подключить Telegram» на сайте."),
                    Map.entry("notLinked", "Этот чат не подключён к аккаунту. Нажмите «Подключить Telegram» на сайте ERZ Online."),
                    Map.entry("alreadyLinked", "Telegram уже подключён к аккаунту <b>{user}</b>. Отключить — /stop."),
                    Map.entry("help", "<b>Команды ERZ Online:</b>\n"
                            + "/bots — статус ваших ботов (добыча, zZz, трюм, энергия)\n"
                            + "/orders — ваши ордера на хабах\n"
                            + "/price &lt;название&gt; — цены предмета по хабам\n"
                            + "/routes — топ маршрутов (≤6 ч; <code>/routes all</code> — все)\n"
                            + "/contracts — активные контракты и сроки\n"
                            + "/help — список команд\n"
                            + "/stop — отключить уведомления"),
                    Map.entry("cmdBots", "Статус ботов (добыча, zZz, трюм, энергия)"),
                    Map.entry("cmdOrders", "Мои ордера по хабам"),
                    Map.entry("cmdPrice", "Цены предмета: /price <название>"),
                    Map.entry("cmdRoutes", "Топ выгодных маршрутов"),
                    Map.entry("cmdContracts", "Активные контракты и сроки"),
                    Map.entry("cmdHelp", "Список команд"),
                    Map.entry("cmdStop", "Отключить уведомления"),
                    Map.entry("botsTitle", "🤖 <b>Боты ({n})</b>"),
                    Map.entry("botsEmpty", "Боты ещё не зафиксированы. Запустите рекордер в игре."),
                    Map.entry("botDocked", "На базе: {base}"),
                    Map.entry("botDockedUnknown", "На базе"),
                    Map.entry("botMining", "Добыча"),
                    Map.entry("botMoving", "В движении"),
                    Map.entry("botIdle", "Простой zZz"),
                    Map.entry("botIdleMin", "Простой zZz ({min} мин)"),
                    Map.entry("botOffline", "Нет связи"),
                    Map.entry("botNoEnergy", "Стоит без энергии"),
                    Map.entry("botCargo", "трюм {kg} кг"),
                    Map.entry("minedItem", "{item} {kg} кг ({rate}/ч)"),
                    Map.entry("minedItemTotal", "{item} {kg} кг"),
                    Map.entry("minedValue", "≈ {value} ₣/ч"),
                    Map.entry("minedMissed", "⚠️ не собрано: {items}"),
                    Map.entry("ordersTitle", "📋 <b>Мои ордера</b> ({nick})"),
                    Map.entry("ordersNoNick", "Ник в игре не указан. Задайте его в разделе «Мои ордера» на сайте."),
                    Map.entry("ordersEmpty", "Активных ордеров для <b>{nick}</b> сейчас не найдено."),
                    Map.entry("ordersSummary", "всего {total}, перебито: <b>{undercut}</b>"),
                    Map.entry("ordersAllBest", "все {total} на лучшей цене"),
                    Map.entry("ordersUndercutLine", "🔴 {hub}: {side} {item} — {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("ordersBestLine", "🟢 {hub}: {side} {item} — <b>{mine} ₣</b>"),
                    Map.entry("priceUsage", "Укажите предмет, например:\n<code>/price циркон</code>\n<code>/price Zircon</code>"),
                    Map.entry("priceNotFound", "Предмет «{q}» не найден в актуальных ценах рынка."),
                    Map.entry("priceMultiple", "Найдено несколько предметов — уточните:"),
                    Map.entry("priceBestBuy", "Купить дешевле: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceBestSell", "Продать дороже: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceByHub", "По хабам:"),
                    Map.entry("priceAskShort", "прод"),
                    Map.entry("priceBidShort", "пок"),
                    Map.entry("routesTitleFresh", "💰 <b>Топ маршрутов (≤6 ч)</b>"),
                    Map.entry("routesTitleAll", "💰 <b>Топ маршрутов (все хабы)</b>"),
                    Map.entry("routesNotEnoughFresh", "Менее 2 свежих хабов (≤6 ч, сейчас: {n}). Попробуйте <code>/routes all</code>."),
                    Map.entry("routesEmptyFresh", "Выгодных маршрутов среди свежих хабов (≤6 ч) сейчас нет. Попробуйте <code>/routes all</code>."),
                    Map.entry("routesEmptyAll", "Выгодных маршрутов сейчас нет."),
                    Map.entry("routesLine", "• {item}: {from} → {to} — <b>+{profit} ₣</b> ({qty} {unit})"),
                    Map.entry("contractDeadlineTitle", "Истекает срок контракта"),
                    Map.entry("contractDeadlineLine", "осталось <b>{time}</b> · выполнено {pct}% (поз.: {rem})"),
                    Map.entry("openContracts", "Открыть контракты"),
                    Map.entry("contractsTitle", "📑 <b>Контракты ({n})</b>"),
                    Map.entry("contractsEmpty", "Активных контрактов сейчас нет."),
                    Map.entry("contractsExpired", "просрочен"),
                    Map.entry("contractsNoDeadline", "без срока"),
                    Map.entry("contractsRemainingCount", "осталось поз.: {n}"),
                    Map.entry("contractsGame", "🛰 <b>Из игры</b> · {age}"),
                    Map.entry("contractsOffers", "📋 <b>Предложения компаний</b> · {age}"),
                    Map.entry("contractsReceived", "получено {sum} ₣ (сдач: {n})"),
                    Map.entry("contractsClaim", "можно забрать награду"),
                    Map.entry("contractsManual", "📝 <b>Добавленные вручную ({n})</b>"),
                    Map.entry("durDayHour", "{d} дн {h} ч"),
                    Map.entry("durHourMin", "{h} ч {m} мин"),
                    Map.entry("durHour", "{h} ч"),
                    Map.entry("durMin", "{m} мин"),
                    Map.entry("unitKg", "кг"),
                    Map.entry("unitPcs", "шт"),
                    Map.entry("ageNow", "сейчас"),
                    Map.entry("ageMin", "{n} мин"),
                    Map.entry("ageHour", "{n} ч"),
                    Map.entry("ageDay", "{n} дн"),
                    Map.entry("stopDone", "Telegram отключён от аккаунта <b>{user}</b>. Уведомления больше не придут."),
                    Map.entry("stopNotLinked", "Этот чат не подключён ни к одному аккаунту."),
                    Map.entry("unlinkedFromSite", "Telegram отключён на сайте. Уведомления больше не придут."),
                    Map.entry("test", "🔔 Тестовое сообщение. Уведомления ERZ Online приходят сюда.")),
            "uz", Map.ofEntries(
                    Map.entry("orderTitle", "Orderlaringizdan yaxshiroq narx qo'yishdi"),
                    Map.entry("orderLine", "{side} {item}: sizniki {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("orderFilledTitle", "Orderlaringiz bajarildi"),
                    Map.entry("orderFilledAsk", "Sotildi — {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledBid", "Sotib olindi — {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledAskExact", "Sotildi — {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledBidExact", "Sotib olindi — {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledCashback", "Komissiya keshbeki: +<b>{cashback} ₣</b>"),
                    Map.entry("orderFilledBalance", "Balans: <b>{balance} ₣</b>"),
                    Map.entry("orderFilledLeft", " (qoldi {rem} {unit})"),
                    Map.entry("orderFilledFull", " (to'liq)"),
                    Map.entry("walletIncomeTitle", "Balans to'ldirildi"),
                    Map.entry("walletIncomeLine", "+<b>{delta} ₣</b> (hozir <b>{balance} ₣</b>)"),
                    Map.entry("walletIncomeMaybe", "Ehtimol: {items}"),
                    Map.entry("openOrders", "Orderlarimni ochish"),
                    Map.entry("openDeals", "Bitimlar tarixini ochish"),
                    Map.entry("botIdleTitle", "Bot to'xtab qoldi"),
                    Map.entry("botIdleLine", "<b>{bot}</b> <b>{minutes} daq</b> dan beri harakatsiz ({coords})"),
                    Map.entry("botCargoTitle", "Bot trumi to'ldi"),
                    Map.entry("botCargoLine", "<b>{bot}</b>: trumda <b>{cargo} kg</b> (chegara {threshold} kg, {coords})"),
                    Map.entry("botEnergyTitle", "Bot energiyasi tugadi"),
                    Map.entry("botEnergyLine", "<b>{bot}</b> to'xtadi ({coords})"),
                    Map.entry("botEnergyCargoLine", "<b>{bot}</b> to'xtadi, trumida <b>{cargo}</b> kg ({coords})"),
                    Map.entry("depositBotTitle", "Bot boy kon yonida"),
                    Map.entry("depositBotLine", "<b>{bot}</b>: <b>{rock}</b> ({place}, {coords})"),
                    Map.entry("depositChunkTitle", "Yangi boy kon topildi"),
                    Map.entry("depositChunkLine", "<b>{rock}</b> ({place}, {coords})"),
                    Map.entry("protofluidTitle", "Protoflyuid: bu yerda yangi jins hosil bo'lmoqda"),
                    Map.entry("protofluidBotLine", "<b>{bot}</b> yonida ({place}, {coords})"),
                    Map.entry("protofluidChunkLine", "{place}, {coords}"),
                    Map.entry("protofluidLikely", "Katta ehtimol bilan paydo bo'ladi: <b>{rocks}</b>"),
                    Map.entry("openMap", "Xaritada ochish"),
                    Map.entry("recorderNoTrafficTitle", "Recorder o'yinni ko'rmayapti"),
                    Map.entry("recorderNoTrafficLine", "<b>{recorder}</b>: o'yin serverga ulangan, lekin <b>{time}</b> davomida trafik yo'q — narxlar, omborlar va botlar saytga kelmayapti. Recorder'ni qayta ishga tushiring."),
                    Map.entry("recorderResumedTitle", "Recorder yana ishlayapti"),
                    Map.entry("recorderResumedLine", "<b>{recorder}</b> o'yin trafigini yana ko'ryapti."),
                    Map.entry("routeTitle", "Foydali yo'llar"),
                    Map.entry("routeLine", "{item}: {from} → {to} — <b>+{profit} ₣</b>"),
                    Map.entry("routeMore", "…yana {n} ta"),
                    Map.entry("openTrade", "Savdoni ochish"),
                    Map.entry("alertTitle", "Narx bildirishnomasi"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — hozir <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Xarid"),
                    Map.entry("sideAsk", "Sotish"),
                    Map.entry("open", "Bozorda ochish"),
                    Map.entry("openSite", "Saytda ochish"),
                    Map.entry("openRequests", "Arizalarni ochish"),
                    Map.entry("accessRequestSubmitted", "🛡 <b>{actor}</b> admin huquqini so'radi"),
                    Map.entry("accessRequestApproved", "🎉 Admin huquqingiz tasdiqlandi"),
                    Map.entry("accessRequestRejected", "❌ Admin huquqi arizangiz rad etildi"),
                    Map.entry("chatMention", "💬 <b>{actor}</b> sizni chatda eslatdi"),
                    Map.entry("linked", "✅ Telegram <b>{user}</b> akkauntiga ulandi.\nSayt bildirishnomalari — narxlar, chatdagi eslatishlar va boshqalar — shu yerga keladi. Uzish — /stop yoki saytda."),
                    Map.entry("linkInvalid", "Havola eskirgan yoki allaqachon ishlatilgan. Saytda yangisini oling: «Telegram'ni ulash»."),
                    Map.entry("welcome", "Bu ERZ Online boti. Sayt bildirishnomalarini (narxlar, chatdagi eslatishlar va boshqalar) olish uchun saytda «Telegram'ni ulash» tugmasini bosing."),
                    Map.entry("notLinked", "Bu chat akkauntga ulanmagan. ERZ Online saytida «Telegram'ni ulash» tugmasini bosing."),
                    Map.entry("alreadyLinked", "Telegram allaqachon <b>{user}</b> akkauntiga ulangan. Uzish — /stop."),
                    Map.entry("help", "<b>ERZ Online buyruqlari:</b>\n"
                            + "/bots — botlaringiz holati (qazish, zZz, trum, energiya)\n"
                            + "/orders — hablardagi orderlaringiz\n"
                            + "/price &lt;nomi&gt; — predmet narxlari\n"
                            + "/routes — eng foydali yo'llar (≤6 s; <code>/routes all</code> — hammasi)\n"
                            + "/contracts — faol kontraktlar va muddatlar\n"
                            + "/help — buyruqlar ro'yxati\n"
                            + "/stop — bildirishnomalarni o'chirish"),
                    Map.entry("cmdBots", "Botlar holati (qazish, zZz, trum, energiya)"),
                    Map.entry("cmdOrders", "Hablardagi orderlarim"),
                    Map.entry("cmdPrice", "Predmet narxlari: /price <nomi>"),
                    Map.entry("cmdRoutes", "Eng foydali savdo yo'llari"),
                    Map.entry("cmdContracts", "Faol kontraktlar va muddatlar"),
                    Map.entry("cmdHelp", "Buyruqlar ro'yxati"),
                    Map.entry("cmdStop", "Bildirishnomalarni o'chirish"),
                    Map.entry("botsTitle", "🤖 <b>Botlar ({n})</b>"),
                    Map.entry("botsEmpty", "Botlar hali qayd etilmagan. O'yinda recorder'ni yoqing."),
                    Map.entry("botDocked", "Bazada: {base}"),
                    Map.entry("botDockedUnknown", "Bazada"),
                    Map.entry("botMining", "Qazish"),
                    Map.entry("botMoving", "Harakatda"),
                    Map.entry("botIdle", "To'xtagan zZz"),
                    Map.entry("botIdleMin", "To'xtagan zZz ({min} daq)"),
                    Map.entry("botOffline", "Aloqa yo'q"),
                    Map.entry("botNoEnergy", "Energiyasiz turibdi"),
                    Map.entry("botCargo", "trum {kg} kg"),
                    Map.entry("minedItem", "{item} {kg} kg ({rate}/soat)"),
                    Map.entry("minedItemTotal", "{item} {kg} kg"),
                    Map.entry("minedValue", "≈ {value} ₣/soat"),
                    Map.entry("minedMissed", "⚠️ olinmay qoldi: {items}"),
                    Map.entry("ordersTitle", "📋 <b>Orderlarim</b> ({nick})"),
                    Map.entry("ordersNoNick", "O'yindagi nik ko'rsatilmagan. Uni saytdagi «Orderlarim» bo'limida kiriting."),
                    Map.entry("ordersEmpty", "<b>{nick}</b> uchun faol orderlar topilmadi."),
                    Map.entry("ordersSummary", "jami {total}, o'zib ketilgan: <b>{undercut}</b>"),
                    Map.entry("ordersAllBest", "barcha {total} ta eng yaxshi narxda"),
                    Map.entry("ordersUndercutLine", "🔴 {hub}: {side} {item} — {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("ordersBestLine", "🟢 {hub}: {side} {item} — <b>{mine} ₣</b>"),
                    Map.entry("priceUsage", "Predmet nomini yozing, masalan:\n<code>/price sirkon</code>\n<code>/price Zircon</code>"),
                    Map.entry("priceNotFound", "«{q}» bozor narxlarida topilmadi."),
                    Map.entry("priceMultiple", "Bir nechta predmet topildi — aniqlashtiring:"),
                    Map.entry("priceBestBuy", "Arzonroq olish: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceBestSell", "Qimmatroq sotish: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceByHub", "Hablar bo'yicha:"),
                    Map.entry("priceAskShort", "sot"),
                    Map.entry("priceBidShort", "xar"),
                    Map.entry("routesTitleFresh", "💰 <b>Eng foydali yo'llar (≤6 s)</b>"),
                    Map.entry("routesTitleAll", "💰 <b>Eng foydali yo'llar (barcha hablar)</b>"),
                    Map.entry("routesNotEnoughFresh", "Yangi hablar 2 tadan kam (≤6 s, hozir: {n}). <code>/routes all</code> ni sinab ko'ring."),
                    Map.entry("routesEmptyFresh", "Yangi hablar (≤6 s) orasida foydali yo'llar yo'q. <code>/routes all</code> ni sinab ko'ring."),
                    Map.entry("routesEmptyAll", "Hozircha foydali yo'llar yo'q."),
                    Map.entry("routesLine", "• {item}: {from} → {to} — <b>+{profit} ₣</b> ({qty} {unit})"),
                    Map.entry("contractDeadlineTitle", "Kontrakt muddati tugayapti"),
                    Map.entry("contractDeadlineLine", "qoldi <b>{time}</b> · bajarildi {pct}% (qoldi: {rem})"),
                    Map.entry("openContracts", "Kontraktlarni ochish"),
                    Map.entry("contractsTitle", "📑 <b>Kontraktlar ({n})</b>"),
                    Map.entry("contractsEmpty", "Hozircha faol kontraktlar yo'q."),
                    Map.entry("contractsExpired", "muddati o'tgan"),
                    Map.entry("contractsNoDeadline", "muddatsiz"),
                    Map.entry("contractsRemainingCount", "qolgan poz.: {n}"),
                    Map.entry("contractsGame", "🛰 <b>O'yindan</b> · {age}"),
                    Map.entry("contractsOffers", "📋 <b>Kompaniyalar takliflari</b> · {age}"),
                    Map.entry("contractsReceived", "{sum} ₣ olindi (topshirish: {n})"),
                    Map.entry("contractsClaim", "mukofotni olish mumkin"),
                    Map.entry("contractsManual", "📝 <b>Qo'lda qo'shilganlar ({n})</b>"),
                    Map.entry("durDayHour", "{d} kun {h} s"),
                    Map.entry("durHourMin", "{h} s {m} daq"),
                    Map.entry("durHour", "{h} s"),
                    Map.entry("durMin", "{m} daq"),
                    Map.entry("unitKg", "kg"),
                    Map.entry("unitPcs", "dona"),
                    Map.entry("ageNow", "hozir"),
                    Map.entry("ageMin", "{n} daq"),
                    Map.entry("ageHour", "{n} s"),
                    Map.entry("ageDay", "{n} kun"),
                    Map.entry("stopDone", "Telegram <b>{user}</b> akkauntidan uzildi. Bildirishnomalar endi kelmaydi."),
                    Map.entry("stopNotLinked", "Bu chat hech qaysi akkauntga ulanmagan."),
                    Map.entry("unlinkedFromSite", "Telegram saytda uzildi. Bildirishnomalar endi kelmaydi."),
                    Map.entry("test", "🔔 Sinov xabari. ERZ Online bildirishnomalari shu yerga keladi.")),
            "uz-cyr", Map.ofEntries(
                    Map.entry("orderTitle", "Ордерларингиздан яхшироқ нарх қўйишди"),
                    Map.entry("orderLine", "{side} {item}: сизники {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("orderFilledTitle", "Ордерларингиз бажарилди"),
                    Map.entry("orderFilledAsk", "Сотилди — {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledBid", "Сотиб олинди — {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledAskExact", "Сотилди — {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledBidExact", "Сотиб олинди — {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledCashback", "Комиссия кешбеки: +<b>{cashback} ₣</b>"),
                    Map.entry("orderFilledBalance", "Баланс: <b>{balance} ₣</b>"),
                    Map.entry("orderFilledLeft", " (қолди {rem} {unit})"),
                    Map.entry("orderFilledFull", " (тўлиқ)"),
                    Map.entry("walletIncomeTitle", "Баланс тўлдирилди"),
                    Map.entry("walletIncomeLine", "+<b>{delta} ₣</b> (ҳозир <b>{balance} ₣</b>)"),
                    Map.entry("walletIncomeMaybe", "Эҳтимол: {items}"),
                    Map.entry("openOrders", "Ордерларимни очиш"),
                    Map.entry("openDeals", "Битимлар тарихини очиш"),
                    Map.entry("botIdleTitle", "Бот тўхтаб қолди"),
                    Map.entry("botIdleLine", "<b>{bot}</b> <b>{minutes} дақ</b> дан бери ҳаракатсиз ({coords})"),
                    Map.entry("botCargoTitle", "Бот трюми тўлди"),
                    Map.entry("botCargoLine", "<b>{bot}</b>: трюмда <b>{cargo} кг</b> (чегара {threshold} кг, {coords})"),
                    Map.entry("botEnergyTitle", "Бот энергияси тугади"),
                    Map.entry("botEnergyLine", "<b>{bot}</b> тўхтади ({coords})"),
                    Map.entry("botEnergyCargoLine", "<b>{bot}</b> тўхтади, трюмида <b>{cargo}</b> кг ({coords})"),
                    Map.entry("depositBotTitle", "Бот бой кон ёнида"),
                    Map.entry("depositBotLine", "<b>{bot}</b>: <b>{rock}</b> ({place}, {coords})"),
                    Map.entry("depositChunkTitle", "Янги бой кон топилди"),
                    Map.entry("depositChunkLine", "<b>{rock}</b> ({place}, {coords})"),
                    Map.entry("protofluidTitle", "Протофлюид: бу ерда янги жинс ҳосил бўлмоқда"),
                    Map.entry("protofluidBotLine", "<b>{bot}</b> ёнида ({place}, {coords})"),
                    Map.entry("protofluidChunkLine", "{place}, {coords}"),
                    Map.entry("protofluidLikely", "Катта эҳтимол билан пайдо бўлади: <b>{rocks}</b>"),
                    Map.entry("openMap", "Харитада очиш"),
                    Map.entry("recorderNoTrafficTitle", "Рекордер ўйинни кўрмаяпти"),
                    Map.entry("recorderNoTrafficLine", "<b>{recorder}</b>: ўйин серверга уланган, лекин <b>{time}</b> давомида трафик йўқ — нархлар, омборлар ва ботлар сайтга келмаяпти. Рекордерни қайта ишга туширинг."),
                    Map.entry("recorderResumedTitle", "Рекордер яна ишлаяпти"),
                    Map.entry("recorderResumedLine", "<b>{recorder}</b> ўйин трафигини яна кўряпти."),
                    Map.entry("routeTitle", "Фойдали йўллар"),
                    Map.entry("routeLine", "{item}: {from} → {to} — <b>+{profit} ₣</b>"),
                    Map.entry("routeMore", "…яна {n} та"),
                    Map.entry("openTrade", "Савдони очиш"),
                    Map.entry("alertTitle", "Нарх билдиришномаси"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — ҳозир <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Харид"),
                    Map.entry("sideAsk", "Сотиш"),
                    Map.entry("open", "Бозорда очиш"),
                    Map.entry("openSite", "Сайтда очиш"),
                    Map.entry("openRequests", "Аризаларни очиш"),
                    Map.entry("accessRequestSubmitted", "🛡 <b>{actor}</b> админ ҳуқуқини сўради"),
                    Map.entry("accessRequestApproved", "🎉 Админ ҳуқуқингиз тасдиқланди"),
                    Map.entry("accessRequestRejected", "❌ Админ ҳуқуқи аризангиз рад этилди"),
                    Map.entry("chatMention", "💬 <b>{actor}</b> сизни чатда эслатди"),
                    Map.entry("linked", "✅ Telegram <b>{user}</b> аккаунтига уланди.\nСайт билдиришномалари — нархлар, чатдаги эслатишлар ва бошқалар — шу ерга келади. Узиш — /stop ёки сайтда."),
                    Map.entry("linkInvalid", "Ҳавола эскирган ёки аллақачон ишлатилган. Сайтда янгисини олинг: «Telegram'ни улаш»."),
                    Map.entry("welcome", "Бу ERZ Online боти. Сайт билдиришномаларини (нархлар, чатдаги эслатишлар ва бошқалар) олиш учун сайтда «Telegram'ни улаш» тугмасини босинг."),
                    Map.entry("notLinked", "Бу чат аккаунтга уланмаган. ERZ Online сайтида «Telegram'ни улаш» тугмасини босинг."),
                    Map.entry("alreadyLinked", "Telegram аллақачон <b>{user}</b> аккаунтига уланган. Узиш — /stop."),
                    Map.entry("help", "<b>ERZ Online буйруқлари:</b>\n"
                            + "/bots — ботларингиз ҳолати (қазиш, zZz, трюм, энергия)\n"
                            + "/orders — ҳаблардаги ордерларингиз\n"
                            + "/price &lt;номи&gt; — предмет нархлари\n"
                            + "/routes — энг фойдали йўллар (≤6 с; <code>/routes all</code> — ҳаммаси)\n"
                            + "/contracts — фаол контрактлар ва муддатлар\n"
                            + "/help — буйруқлар рўйхати\n"
                            + "/stop — билдиришномаларни ўчириш"),
                    Map.entry("cmdBots", "Ботлар ҳолати (қазиш, zZz, трюм, энергия)"),
                    Map.entry("cmdOrders", "Ҳаблардаги ордерларим"),
                    Map.entry("cmdPrice", "Предмет нархлари: /price <номи>"),
                    Map.entry("cmdRoutes", "Энг фойдали савдо йўллари"),
                    Map.entry("cmdContracts", "Фаол контрактлар ва муддатлар"),
                    Map.entry("cmdHelp", "Буйруқлар рўйхати"),
                    Map.entry("cmdStop", "Билдиришномаларни ўчириш"),
                    Map.entry("botsTitle", "🤖 <b>Ботлар ({n})</b>"),
                    Map.entry("botsEmpty", "Ботлар ҳали қайд этилмаган. Ўйинда recorder'ни ёқинг."),
                    Map.entry("botDocked", "Базада: {base}"),
                    Map.entry("botDockedUnknown", "Базада"),
                    Map.entry("botMining", "Қазиш"),
                    Map.entry("botMoving", "Ҳаракатда"),
                    Map.entry("botIdle", "Тўхтаган zZz"),
                    Map.entry("botIdleMin", "Тўхтаган zZz ({min} дақ)"),
                    Map.entry("botOffline", "Алоқа йўқ"),
                    Map.entry("botNoEnergy", "Энергиясиз турибди"),
                    Map.entry("botCargo", "трюм {kg} кг"),
                    Map.entry("minedItem", "{item} {kg} кг ({rate}/соат)"),
                    Map.entry("minedItemTotal", "{item} {kg} кг"),
                    Map.entry("minedValue", "≈ {value} ₣/соат"),
                    Map.entry("minedMissed", "⚠️ олинмай қолди: {items}"),
                    Map.entry("ordersTitle", "📋 <b>Ордерларим</b> ({nick})"),
                    Map.entry("ordersNoNick", "Ўйиндаги ник кўрсатилмаган. Уни сайтдаги «Ордерларим» бўлимида киритинг."),
                    Map.entry("ordersEmpty", "<b>{nick}</b> учун фаол ордерлар топилмади."),
                    Map.entry("ordersSummary", "жами {total}, ўзиб кетилган: <b>{undercut}</b>"),
                    Map.entry("ordersAllBest", "барча {total} та энг яхши нархда"),
                    Map.entry("ordersUndercutLine", "🔴 {hub}: {side} {item} — {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("ordersBestLine", "🟢 {hub}: {side} {item} — <b>{mine} ₣</b>"),
                    Map.entry("priceUsage", "Предмет номини ёзинг, масалан:\n<code>/price сиркон</code>\n<code>/price Zircon</code>"),
                    Map.entry("priceNotFound", "«{q}» бозор нархларида топилмади."),
                    Map.entry("priceMultiple", "Бир нечта предмет топилди — аниқлаштиринг:"),
                    Map.entry("priceBestBuy", "Арзонроқ олиш: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceBestSell", "Қимматроқ сотиш: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceByHub", "Ҳаблар бўйича:"),
                    Map.entry("priceAskShort", "сот"),
                    Map.entry("priceBidShort", "хар"),
                    Map.entry("routesTitleFresh", "💰 <b>Энг фойдали йўллар (≤6 с)</b>"),
                    Map.entry("routesTitleAll", "💰 <b>Энг фойдали йўллар (барча ҳаблар)</b>"),
                    Map.entry("routesNotEnoughFresh", "Янги ҳаблар 2 тадан кам (≤6 с, ҳозир: {n}). <code>/routes all</code> ни синаб кўринг."),
                    Map.entry("routesEmptyFresh", "Янги ҳаблар (≤6 с) орасида фойдали йўллар йўқ. <code>/routes all</code> ни синаб кўринг."),
                    Map.entry("routesEmptyAll", "Ҳозирча фойдали йўллар йўқ."),
                    Map.entry("routesLine", "• {item}: {from} → {to} — <b>+{profit} ₣</b> ({qty} {unit})"),
                    Map.entry("contractDeadlineTitle", "Контракт муддати тугаяпти"),
                    Map.entry("contractDeadlineLine", "қолди <b>{time}</b> · бажарилди {pct}% (қолди: {rem})"),
                    Map.entry("openContracts", "Контрактларни очиш"),
                    Map.entry("contractsTitle", "📑 <b>Контрактлар ({n})</b>"),
                    Map.entry("contractsEmpty", "Ҳозирча фаол контрактлар йўқ."),
                    Map.entry("contractsExpired", "муддати ўтган"),
                    Map.entry("contractsNoDeadline", "муддатсиз"),
                    Map.entry("contractsRemainingCount", "қолган поз.: {n}"),
                    Map.entry("contractsGame", "🛰 <b>Ўйиндан</b> · {age}"),
                    Map.entry("contractsOffers", "📋 <b>Компаниялар таклифлари</b> · {age}"),
                    Map.entry("contractsReceived", "{sum} ₣ олинди (топшириш: {n})"),
                    Map.entry("contractsClaim", "мукофотни олиш мумкин"),
                    Map.entry("contractsManual", "📝 <b>Қўлда қўшилганлар ({n})</b>"),
                    Map.entry("durDayHour", "{d} кун {h} с"),
                    Map.entry("durHourMin", "{h} с {m} дақ"),
                    Map.entry("durHour", "{h} с"),
                    Map.entry("durMin", "{m} дақ"),
                    Map.entry("unitKg", "кг"),
                    Map.entry("unitPcs", "дона"),
                    Map.entry("ageNow", "ҳозир"),
                    Map.entry("ageMin", "{n} дақ"),
                    Map.entry("ageHour", "{n} с"),
                    Map.entry("ageDay", "{n} кун"),
                    Map.entry("stopDone", "Telegram <b>{user}</b> аккаунтидан узилди. Билдиришномалар энди келмайди."),
                    Map.entry("stopNotLinked", "Бу чат ҳеч қайси аккаунтга уланмаган."),
                    Map.entry("unlinkedFromSite", "Telegram сайтда узилди. Билдиришномалар энди келмайди."),
                    Map.entry("test", "🔔 Синов хабари. ERZ Online билдиришномалари шу ерга келади.")),
            "en", Map.ofEntries(
                    Map.entry("orderTitle", "Your orders were beaten"),
                    Map.entry("orderLine", "{side} {item}: yours {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("orderFilledTitle", "Your orders filled"),
                    Map.entry("orderFilledAsk", "Sold {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledBid", "Bought {item}: {qty} {unit} × {price} ₣ ≈ <b>{total} ₣</b>"),
                    Map.entry("orderFilledAskExact", "Sold {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledBidExact", "Bought {item}: {qty} {unit} × {price} ₣ = <b>{total} ₣</b>"),
                    Map.entry("orderFilledCashback", "Commission cashback: +<b>{cashback} ₣</b>"),
                    Map.entry("orderFilledBalance", "Balance: <b>{balance} ₣</b>"),
                    Map.entry("orderFilledLeft", " ({rem} {unit} left)"),
                    Map.entry("orderFilledFull", " (filled)"),
                    Map.entry("walletIncomeTitle", "Balance increased"),
                    Map.entry("walletIncomeLine", "+<b>{delta} ₣</b> (now <b>{balance} ₣</b>)"),
                    Map.entry("walletIncomeMaybe", "Possibly: {items}"),
                    Map.entry("openOrders", "Open my orders"),
                    Map.entry("openDeals", "Open deal history"),
                    Map.entry("botIdleTitle", "Bot is idle"),
                    Map.entry("botIdleLine", "<b>{bot}</b> idle for <b>{minutes} min</b> ({coords})"),
                    Map.entry("botCargoTitle", "Bot cargo full"),
                    Map.entry("botCargoLine", "<b>{bot}</b>: cargo <b>{cargo} kg</b> (limit {threshold} kg, {coords})"),
                    Map.entry("botEnergyTitle", "Bot out of energy"),
                    Map.entry("botEnergyLine", "<b>{bot}</b> has stopped ({coords})"),
                    Map.entry("botEnergyCargoLine", "<b>{bot}</b> has stopped with <b>{cargo}</b> kg on board ({coords})"),
                    Map.entry("depositBotTitle", "Bot near rich vein"),
                    Map.entry("depositBotLine", "<b>{bot}</b>: <b>{rock}</b> ({place}, {coords})"),
                    Map.entry("depositChunkTitle", "Rich deposit discovered"),
                    Map.entry("depositChunkLine", "<b>{rock}</b> ({place}, {coords})"),
                    Map.entry("protofluidTitle", "Protofluid: new rock is forming here"),
                    Map.entry("protofluidBotLine", "<b>{bot}</b> is nearby ({place}, {coords})"),
                    Map.entry("protofluidChunkLine", "{place}, {coords}"),
                    Map.entry("protofluidLikely", "Most likely to appear: <b>{rocks}</b>"),
                    Map.entry("openMap", "Open on map"),
                    Map.entry("recorderNoTrafficTitle", "Recorder can't see the game"),
                    Map.entry("recorderNoTrafficLine", "<b>{recorder}</b>: the game is connected, but there has been no traffic for <b>{time}</b> — prices, storages and bots aren't reaching the site. Restart the recorder."),
                    Map.entry("recorderResumedTitle", "Recorder is working again"),
                    Map.entry("recorderResumedLine", "<b>{recorder}</b> sees game traffic again."),
                    Map.entry("routeTitle", "Profitable routes"),
                    Map.entry("routeLine", "{item}: {from} → {to} — <b>+{profit} ₣</b>"),
                    Map.entry("routeMore", "…and {n} more"),
                    Map.entry("openTrade", "Open trade"),
                    Map.entry("alertTitle", "Price alert"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — now <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Buy"),
                    Map.entry("sideAsk", "Sell"),
                    Map.entry("open", "Open in market"),
                    Map.entry("openSite", "Open on site"),
                    Map.entry("openRequests", "Open requests"),
                    Map.entry("accessRequestSubmitted", "🛡 <b>{actor}</b> requested admin access"),
                    Map.entry("accessRequestApproved", "🎉 You've been granted admin access"),
                    Map.entry("accessRequestRejected", "❌ Your admin access request was rejected"),
                    Map.entry("chatMention", "💬 <b>{actor}</b> mentioned you in chat"),
                    Map.entry("linked", "✅ Telegram is connected to account <b>{user}</b>.\nSite notifications — prices, chat mentions and more — will arrive here. To disconnect — /stop or on the site."),
                    Map.entry("linkInvalid", "This link has expired or was already used. Get a new one on the site: “Connect Telegram”."),
                    Map.entry("welcome", "This is the ERZ Online bot. To receive site notifications (prices, chat mentions and more), press “Connect Telegram” on the site."),
                    Map.entry("notLinked", "This chat is not connected to any account. Press “Connect Telegram” on the ERZ Online site."),
                    Map.entry("alreadyLinked", "Telegram is already connected to account <b>{user}</b>. To disconnect — /stop."),
                    Map.entry("help", "<b>ERZ Online commands:</b>\n"
                            + "/bots — your bots status (mining, zZz, cargo, energy)\n"
                            + "/orders — your orders across hubs\n"
                            + "/price &lt;item&gt; — item prices across hubs\n"
                            + "/routes — top routes (≤6h; <code>/routes all</code> — all hubs)\n"
                            + "/contracts — active contracts and deadlines\n"
                            + "/help — command list\n"
                            + "/stop — turn off notifications"),
                    Map.entry("cmdBots", "Bots status (mining, zZz, cargo, energy)"),
                    Map.entry("cmdOrders", "My orders across hubs"),
                    Map.entry("cmdPrice", "Item prices: /price <name>"),
                    Map.entry("cmdRoutes", "Top profitable routes"),
                    Map.entry("cmdContracts", "Active contracts and deadlines"),
                    Map.entry("cmdHelp", "Command list"),
                    Map.entry("cmdStop", "Turn off notifications"),
                    Map.entry("botsTitle", "🤖 <b>Bots ({n})</b>"),
                    Map.entry("botsEmpty", "No bots recorded yet. Start the recorder in-game."),
                    Map.entry("botDocked", "Docked: {base}"),
                    Map.entry("botDockedUnknown", "Docked"),
                    Map.entry("botMining", "Mining"),
                    Map.entry("botMoving", "Moving"),
                    Map.entry("botIdle", "Idle zZz"),
                    Map.entry("botIdleMin", "Idle zZz ({min} min)"),
                    Map.entry("botOffline", "Offline"),
                    Map.entry("botNoEnergy", "Stopped, out of energy"),
                    Map.entry("botCargo", "cargo {kg} kg"),
                    Map.entry("minedItem", "{item} {kg} kg ({rate}/h)"),
                    Map.entry("minedItemTotal", "{item} {kg} kg"),
                    Map.entry("minedValue", "≈ {value} ₣/h"),
                    Map.entry("minedMissed", "⚠️ not collected: {items}"),
                    Map.entry("ordersTitle", "📋 <b>My orders</b> ({nick})"),
                    Map.entry("ordersNoNick", "In-game nick is not set. Enter it in “My orders” on the site."),
                    Map.entry("ordersEmpty", "No active orders found for <b>{nick}</b>."),
                    Map.entry("ordersSummary", "total {total}, beaten: <b>{undercut}</b>"),
                    Map.entry("ordersAllBest", "all {total} at best price"),
                    Map.entry("ordersUndercutLine", "🔴 {hub}: {side} {item} — {mine} ₣ → <b>{rival} ₣</b>"),
                    Map.entry("ordersBestLine", "🟢 {hub}: {side} {item} — <b>{mine} ₣</b>"),
                    Map.entry("priceUsage", "Specify an item, for example:\n<code>/price zircon</code>\n<code>/price циркон</code>"),
                    Map.entry("priceNotFound", "Item “{q}” not found in market prices."),
                    Map.entry("priceMultiple", "Multiple items found — please specify:"),
                    Map.entry("priceBestBuy", "Best buy: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceBestSell", "Best sell: <b>{price} ₣</b> — {hub} ({age})"),
                    Map.entry("priceByHub", "By hub:"),
                    Map.entry("priceAskShort", "sell"),
                    Map.entry("priceBidShort", "buy"),
                    Map.entry("routesTitleFresh", "💰 <b>Top routes (≤6h)</b>"),
                    Map.entry("routesTitleAll", "💰 <b>Top routes (all hubs)</b>"),
                    Map.entry("routesNotEnoughFresh", "Fewer than 2 fresh hubs (≤6h, now: {n}). Try <code>/routes all</code>."),
                    Map.entry("routesEmptyFresh", "No profitable routes across fresh hubs (≤6h). Try <code>/routes all</code>."),
                    Map.entry("routesEmptyAll", "No profitable routes right now."),
                    Map.entry("routesLine", "• {item}: {from} → {to} — <b>+{profit} ₣</b> ({qty} {unit})"),
                    Map.entry("contractDeadlineTitle", "Contract deadline approaching"),
                    Map.entry("contractDeadlineLine", "<b>{time}</b> left · {pct}% done ({rem} item(s) left)"),
                    Map.entry("openContracts", "Open contracts"),
                    Map.entry("contractsTitle", "📑 <b>Contracts ({n})</b>"),
                    Map.entry("contractsEmpty", "No active contracts right now."),
                    Map.entry("contractsExpired", "overdue"),
                    Map.entry("contractsNoDeadline", "no deadline"),
                    Map.entry("contractsRemainingCount", "{n} item(s) left"),
                    Map.entry("contractsGame", "🛰 <b>From the game</b> · {age}"),
                    Map.entry("contractsOffers", "📋 <b>Company offers</b> · {age}"),
                    Map.entry("contractsReceived", "{sum} ₣ received (deliveries: {n})"),
                    Map.entry("contractsClaim", "reward ready to claim"),
                    Map.entry("contractsManual", "📝 <b>Added manually ({n})</b>"),
                    Map.entry("durDayHour", "{d}d {h}h"),
                    Map.entry("durHourMin", "{h}h {m}m"),
                    Map.entry("durHour", "{h}h"),
                    Map.entry("durMin", "{m} min"),
                    Map.entry("unitKg", "kg"),
                    Map.entry("unitPcs", "pcs"),
                    Map.entry("ageNow", "now"),
                    Map.entry("ageMin", "{n} min"),
                    Map.entry("ageHour", "{n}h"),
                    Map.entry("ageDay", "{n}d"),
                    Map.entry("stopDone", "Telegram is disconnected from account <b>{user}</b>. Notifications will no longer arrive."),
                    Map.entry("stopNotLinked", "This chat is not connected to any account."),
                    Map.entry("unlinkedFromSite", "Telegram was disconnected on the site. Notifications will no longer arrive."),
                    Map.entry("test", "🔔 Test message. ERZ Online notifications arrive here."))
    );

    private TelegramTexts() {
    }

    /** Sayt tili (frontend {@code i18n.language}) — noma'lum bo'lsa standart. */
    public static String normalizeLang(String lang) {
        return lang != null && LANGS.contains(lang) ? lang : DEFAULT_LANG;
    }

    /** Telegram foydalanuvchisining {@code language_code} — hali akkauntga ulanmagan chat uchun. */
    public static String fromTelegram(String languageCode) {
        if (languageCode == null) {
            return DEFAULT_LANG;
        }
        String code = languageCode.toLowerCase(Locale.ROOT);
        if (code.startsWith("uz")) {
            return "uz";
        }
        if (code.startsWith("en")) {
            return "en";
        }
        return DEFAULT_LANG;
    }

    /** Matn: {@code {nom}} o'rinlari qiymatlar bilan almashtiriladi (qiymatlar ekranlanmaydi — chaqiruvchi ekranlaydi). */
    public static String text(String lang, String key, Object... pairs) {
        String s = TEXTS.get(normalizeLang(lang)).get(key);
        if (s == null) {
            throw new IllegalArgumentException("Unknown text key: " + key);
        }
        for (int i = 0; i + 1 < pairs.length; i += 2) {
            s = s.replace("{" + pairs[i] + "}", String.valueOf(pairs[i + 1]));
        }
        return s;
    }

    /** HTML ekranlash (Telegram {@code parse_mode=HTML} faqat &amp;, &lt;, &gt; ni talab qiladi). */
    public static String esc(String s) {
        if (s == null) {
            return "";
        }
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    /** Narx: kichik qiymatlarda 2 kasr, kattalarda butun (frontend {@code formatPrice} bilan bir xil). */
    public static String formatPrice(double v, String lang) {
        NumberFormat f = NumberFormat.getNumberInstance(locale(lang));
        int digits = Math.abs(v) >= 1000 ? 0 : 2;
        f.setMinimumFractionDigits(digits);
        f.setMaximumFractionDigits(digits);
        return f.format(v);
    }

    static Locale locale(String lang) {
        return switch (normalizeLang(lang)) {
            case "ru" -> Locale.forLanguageTag("ru-RU");
            case "uz" -> Locale.forLanguageTag("uz-Latn-UZ");
            case "uz-cyr" -> Locale.forLanguageTag("uz-Cyrl-UZ");
            default -> Locale.forLanguageTag("en-US");
        };
    }

    /** O'yin kodi → o'qiladigan nom: "MeteoricIron" → "Meteoric Iron" (frontend {@code humanizeCode}). */
    static String humanizeCode(String code) {
        return code == null ? "" : code.replaceAll("([a-z])([A-Z])", "$1 $2").replaceAll("([A-Za-z])(\\d)", "$1 $2");
    }

    /** Bu turdagi bildirishnoma Telegram'ga yuboriladimi. */
    public static boolean supports(String type) {
        return type != null && NOTIFICATION_TYPES.contains(type);
    }

    /**
     * Bildirishnoma xabari — turiga qarab. Noma'lum tur yoki buzilgan params bo'lsa null
     * (xabar yuborilmaydi).
     *
     * @param actor  voqeani keltirib chiqargan foydalanuvchi (eslatgan, ariza bergan) yoki null
     * @param params tur parametrlari (JSON) yoki null
     * @param url    bildirishnoma havolasining to'liq manzili yoki null
     */
    public static String notification(String lang, String type, String actor, String params, String url) {
        if (!supports(type)) {
            return null;
        }
        String l = normalizeLang(lang);
        String who = esc(actor == null || actor.isBlank() ? "—" : actor);
        return switch (type) {
            case NotificationType.PRICE_ALERT -> priceAlert(l, params, url);
            case NotificationType.ROUTE_ALERT -> routeAlert(l, params, url);
            case NotificationType.ORDER_UNDERCUT -> orderUndercut(l, params, url);
            case NotificationType.ORDER_FILLED -> orderFilled(l, params, url);
            case NotificationType.WALLET_INCOME -> walletIncome(l, params, url);
            case NotificationType.BOT_ALERT -> botAlert(l, params, url);
            case NotificationType.MAP_DEPOSIT_ALERT -> mapDepositAlert(l, params, url);
            case NotificationType.CONTRACT_DEADLINE -> contractDeadline(l, params, url);
            case NotificationType.RECORDER_ALERT -> recorderAlert(l, params, url);
            case NotificationType.CHAT_MENTION ->
                    withLink(text(l, "chatMention", "actor", who) + quote(paramText(params, "text")), url, text(l, "openSite"));
            case NotificationType.ACCESS_REQUEST_SUBMITTED ->
                    withLink(text(l, "accessRequestSubmitted", "actor", who), url, text(l, "openRequests"));
            case NotificationType.ACCESS_REQUEST_APPROVED -> withLink(text(l, "accessRequestApproved"), url, text(l, "openSite"));
            case NotificationType.ACCESS_REQUEST_REJECTED -> withLink(text(l, "accessRequestRejected"), url, text(l, "openSite"));
            default -> null;
        };
    }

    /**
     * Narx bildirishnomasi xabari ({@code PriceAlertService} params JSON'idan). Params buzilgan
     * bo'lsa null — xabar yuborilmaydi.
     *
     * @param url bozordagi item sahifasi (to'liq manzil) yoki null
     */
    public static String priceAlert(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("code").isTextual() || !p.path("price").isNumber()) {
            return null;
        }
        String l = normalizeLang(lang);
        String item = itemName(p, l);
        String hub = firstNonBlank(p.path("hub").asText(null), shortId(p.path("baseId").asText(null)), "—");

        String line = text(l, "alertLine",
                "item", esc(item),
                "side", text(l, "bid".equals(p.path("side").asText()) ? "sideBid" : "sideAsk"),
                "sign", "above".equals(p.path("direction").asText()) ? "≥" : "≤",
                "threshold", formatPrice(p.path("threshold").asDouble(), l),
                "price", formatPrice(p.path("price").asDouble(), l),
                "hub", esc(hub));
        return withLink("🔔 <b>" + text(l, "alertTitle") + "</b>\n" + line, url, text(l, "open"));
    }

    /**
     * Foydali yo'llar xabari ({@code RouteAlertService} params JSON'idan): eng foydali yo'llar
     * ro'yxati, qolganlari soni bilan. Params buzilgan yoki yo'l bo'lmasa null.
     *
     * @param url savdo sahifasi (to'liq manzil) yoki null
     */
    public static String routeAlert(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("routes").isArray()) {
            return null;
        }
        String l = normalizeLang(lang);
        StringBuilder html = new StringBuilder("💰 <b>").append(text(l, "routeTitle")).append("</b>");
        int listed = 0;
        for (JsonNode r : p.path("routes")) {
            if (!r.path("code").isTextual() || !r.path("profit").isNumber()) {
                continue;
            }
            html.append("\n• ").append(text(l, "routeLine",
                    "item", esc(itemName(r, l)),
                    "from", esc(firstNonBlank(r.path("fromName").asText(null), shortId(r.path("from").asText(null)), "—")),
                    "to", esc(firstNonBlank(r.path("toName").asText(null), shortId(r.path("to").asText(null)), "—")),
                    "profit", formatPrice(r.path("profit").asDouble(), l)));
            listed++;
        }
        if (listed == 0) {
            return null;
        }
        int more = p.path("count").asInt(listed) - listed;
        if (more > 0) {
            html.append("\n").append(text(l, "routeMore", "n", more));
        }
        return withLink(html.toString(), url, text(l, "openTrade"));
    }

    /**
     * Orderlar raqobati xabari ({@code OrderWatchService} params JSON'idan): hab va o'zib ketilgan
     * orderlar — sizning narxingiz va raqib narxi. Params buzilgan yoki order bo'lmasa null.
     *
     * @param url "Мои ордера" sahifasi (to'liq manzil) yoki null
     */
    public static String orderUndercut(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("orders").isArray()) {
            return null;
        }
        String l = normalizeLang(lang);
        String hub = firstNonBlank(p.path("hub").asText(null), shortId(p.path("baseId").asText(null)), "—");
        StringBuilder html = new StringBuilder("📉 <b>").append(text(l, "orderTitle")).append("</b> (")
                .append(esc(hub)).append(")");
        int listed = 0;
        for (JsonNode o : p.path("orders")) {
            if (!o.path("code").isTextual() || !o.path("myPrice").isNumber() || !o.path("rivalPrice").isNumber()) {
                continue;
            }
            html.append("\n• ").append(text(l, "orderLine",
                    "side", text(l, "bid".equals(o.path("side").asText()) ? "sideBid" : "sideAsk"),
                    "item", esc(itemName(o, l)),
                    "mine", formatPrice(o.path("myPrice").asDouble(), l),
                    "rival", formatPrice(o.path("rivalPrice").asDouble(), l)));
            listed++;
        }
        if (listed == 0) {
            return null;
        }
        int more = p.path("count").asInt(listed) - listed;
        if (more > 0) {
            html.append("\n").append(text(l, "routeMore", "n", more));
        }
        String linkKey = url != null && url.contains("mode=history") ? "openDeals" : "openOrders";
        return withLink(html.toString(), url, text(l, linkKey));
    }

    /**
     * Bajarilgan (qisman/to'liq sotilgan yoki olingan) orderlar xabari ({@code OrderWatchService} params JSON'idan).
     *
     * @param url "Мои ордера" sahifasi (to'liq manzil) yoki null
     */
    public static String orderFilled(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("fills").isArray()) {
            return null;
        }
        String l = normalizeLang(lang);
        String hub = firstNonBlank(p.path("hub").asText(null), shortId(p.path("baseId").asText(null)), "—");
        StringBuilder html = new StringBuilder("💰 <b>").append(text(l, "orderFilledTitle")).append("</b> (")
                .append(esc(hub)).append(")");
        int listed = 0;
        for (JsonNode f : p.path("fills")) {
            if (!f.path("code").isTextual() || !f.path("filledQty").isNumber()
                    || !f.path("price").isNumber() || !f.path("total").isNumber()) {
                continue;
            }
            boolean pieces = f.path("pieces").asBoolean(false);
            String unit = text(l, pieces ? "unitPcs" : "unitKg");
            double qty = f.path("filledQty").asDouble();
            String qtyStr = pieces && Math.abs(qty - Math.rint(qty)) < 1e-6
                    ? formatInt(Math.round(qty))
                    : formatPrice(qty, l);
            boolean bid = "bid".equals(f.path("side").asText());
            boolean exact = f.path("exact").asBoolean(false);
            String lineKey = bid
                    ? (exact ? "orderFilledBidExact" : "orderFilledBid")
                    : (exact ? "orderFilledAskExact" : "orderFilledAsk");
            String line = text(l, lineKey,
                    "item", esc(itemName(f, l)),
                    "qty", qtyStr,
                    "unit", unit,
                    "price", formatPrice(f.path("price").asDouble(), l),
                    "total", formatPrice(f.path("total").asDouble(), l));
            String tail;
            if (f.path("complete").asBoolean(false)) {
                tail = text(l, "orderFilledFull");
            } else if (f.path("remainingQty").isNumber()) {
                double rem = f.path("remainingQty").asDouble(0);
                String remStr = pieces && Math.abs(rem - Math.rint(rem)) < 1e-6
                        ? formatInt(Math.round(rem))
                        : formatPrice(rem, l);
                tail = text(l, "orderFilledLeft", "rem", remStr, "unit", unit);
            } else {
                tail = "";
            }
            html.append("\n• ").append(line).append(tail);
            listed++;
        }
        if (listed == 0) {
            return null;
        }
        int more = p.path("count").asInt(listed) - listed;
        if (more > 0) {
            html.append("\n").append(text(l, "routeMore", "n", more));
        }
        if (p.path("cashback").isNumber() && p.path("cashback").asDouble() > 0.005) {
            html.append("\n").append(text(l, "orderFilledCashback",
                    "cashback", formatPrice(p.path("cashback").asDouble(), l)));
        }
        if (p.path("balance").isNumber()) {
            html.append("\n").append(text(l, "orderFilledBalance",
                    "balance", formatPrice(p.path("balance").asDouble(), l)));
        }
        String linkKey = url != null && url.contains("mode=history") ? "openDeals" : "openOrders";
        return withLink(html.toString(), url, text(l, linkKey));
    }

    /**
     * O'yindagi ₣ balansi oshganda yuboriladigan xabar ({@code WalletAlertService} params JSON'idan).
     *
     * @param url "Мои ордера" sahifasi (to'liq manzil) yoki null
     */
    public static String walletIncome(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("delta").isNumber() || !p.path("balance").isNumber()
                || p.path("delta").asDouble() <= 0) {
            return null;
        }
        String l = normalizeLang(lang);
        StringBuilder html = new StringBuilder("💰 <b>").append(text(l, "walletIncomeTitle")).append("</b>\n")
                .append(text(l, "walletIncomeLine",
                        "delta", formatPrice(p.path("delta").asDouble(), l),
                        "balance", formatPrice(p.path("balance").asDouble(), l)));
        JsonNode matches = p.path("matches");
        if (matches.isArray() && !matches.isEmpty()) {
            StringBuilder items = new StringBuilder();
            for (JsonNode m : matches) {
                if (!m.path("code").isTextual()) {
                    continue;
                }
                if (!items.isEmpty()) {
                    items.append(", ");
                }
                items.append(esc(itemName(m, l)));
                String hub = firstNonBlank(m.path("hub").asText(null), shortId(m.path("baseId").asText(null)), null);
                if (hub != null) {
                    items.append(" (").append(esc(hub)).append(")");
                }
            }
            if (!items.isEmpty()) {
                html.append("\n").append(text(l, "walletIncomeMaybe", "items", items.toString()));
            }
        }
        String linkKey = url != null && url.contains("mode=history") ? "openDeals" : "openOrders";
        return withLink(html.toString(), url, text(l, linkKey));
    }

    /**
     * Bot holati haqida xabar ({@code BotWatchService} params JSON'idan): to'xtab qolish ({@code idle}),
     * trum to'lishi ({@code cargo}) yoki energiya tugashi ({@code energy}). Params buzilgan bo'lsa null.
     *
     * @param url xarita sahifasi (to'liq manzil) yoki null
     */
    public static String botAlert(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("kind").isTextual()) {
            return null;
        }
        String l = normalizeLang(lang);
        String kind = p.path("kind").asText();
        String botName = firstNonBlank(p.path("botName").asText(null), shortId(p.path("botId").asText(null)), "Bot");
        String coords = p.path("x").isNumber() && p.path("y").isNumber()
                ? formatCoord(p.path("x").asLong(), p.path("y").asLong())
                : "—";
        String body = switch (kind) {
            case "idle" -> {
                if (!p.path("idleMinutes").isNumber()) {
                    yield null;
                }
                yield "💤 <b>" + text(l, "botIdleTitle") + "</b>\n" + text(l, "botIdleLine",
                        "bot", esc(botName),
                        "minutes", p.path("idleMinutes").asLong(),
                        "coords", esc(coords));
            }
            case "cargo" -> {
                if (!p.path("cargoKg").isNumber() || !p.path("thresholdKg").isNumber()) {
                    yield null;
                }
                yield "📦 <b>" + text(l, "botCargoTitle") + "</b>\n" + text(l, "botCargoLine",
                        "bot", esc(botName),
                        "cargo", formatPrice(p.path("cargoKg").asDouble(), l),
                        "threshold", formatPrice(p.path("thresholdKg").asDouble(), l),
                        "coords", esc(coords));
            }
            case "energy" -> "⚡ <b>" + text(l, "botEnergyTitle") + "</b>\n" + (p.path("cargoKg").isNumber()
                    ? text(l, "botEnergyCargoLine",
                            "bot", esc(botName),
                            "cargo", formatPrice(p.path("cargoKg").asDouble(), l),
                            "coords", esc(coords))
                    : text(l, "botEnergyLine",
                            "bot", esc(botName),
                            "coords", esc(coords)));
            default -> null;
        };
        return body == null ? null : withLink(body, url, text(l, "openMap"));
    }

    /**
     * Xaritadagi boy/noyob kon haqida xabar ({@code MapDepositAlertService} params JSON'idan).
     *
     * @param url xarita sahifasi (to'liq manzil) yoki null
     */
    public static String mapDepositAlert(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("rockKey").isTextual() || !p.path("x").isNumber() || !p.path("y").isNumber()) {
            return null;
        }
        String l = normalizeLang(lang);
        String rock = depositRockLabel(p.path("rockKey").asText(), l);
        String coords = formatCoord(p.path("x").asLong(), p.path("y").asLong());
        String sat = satelliteLabel(p.path("satellite").asText(null), l);
        String place = sat != null ? sat : "—";
        boolean byBot = "bot".equals(p.path("trigger").asText());
        String botName = firstNonBlank(p.path("botName").asText(null), shortId(p.path("botId").asText(null)), "Bot");
        String body;
        if ("protofluid".equals(p.path("rockKey").asText())) {
            // o'zi qazilmaydi — o'rnida keyin yangi jins paydo bo'ladi
            body = "🌋 <b>" + text(l, "protofluidTitle") + "</b>\n"
                    + text(l, byBot ? "protofluidBotLine" : "protofluidChunkLine",
                    "bot", esc(botName),
                    "place", esc(place),
                    "coords", esc(coords));
            String rocks = StreamSupport.stream(p.path("likely").spliterator(), false)
                    .map(k -> ROCK_NAMES.get(k.asText()))
                    .filter(Objects::nonNull)
                    .map(names -> names.get(ROCK_LANGS.indexOf(l)))
                    .collect(Collectors.joining(", "));
            if (!rocks.isEmpty()) {
                body += "\n" + text(l, "protofluidLikely", "rocks", esc(rocks));
            }
        } else if (byBot) {
            body = "💎 <b>" + text(l, "depositBotTitle") + "</b>\n" + text(l, "depositBotLine",
                    "bot", esc(botName),
                    "rock", esc(rock),
                    "place", esc(place),
                    "coords", esc(coords));
        } else {
            body = "💎 <b>" + text(l, "depositChunkTitle") + "</b>\n" + text(l, "depositChunkLine",
                    "rock", esc(rock),
                    "place", esc(place),
                    "coords", esc(coords));
        }
        return withLink(body, url, text(l, "openMap"));
    }

    /** Jins nomi, qavsda — rudalari (reaktiv sulfid va siqilgan muz uchun o'yin qoidalarida ruda yo'q). */
    private static String depositRockLabel(String key, String lang) {
        boolean cyr = "ru".equals(lang) || "uz-cyr".equals(lang);
        return switch (key) {
            case "reactiveSulfide" -> switch (lang) {
                case "uz" -> "Reaktiv sulfid";
                case "uz-cyr" -> "Реактив сульфид";
                case "en" -> "Reactive Sulfide";
                default -> "Реактивный сульфид";
            };
            case "denseOre" -> switch (lang) {
                case "uz" -> "Zich ruda (Magnit massa · Koltan, Volframit, Uraninit)";
                case "uz-cyr" -> "Зич руда (Магнит масса · Колтан, Вольфрамит, Уранинит)";
                case "en" -> "Dense Ore (Magnetic Mass · Coltan, Wolframite, Uraninite)";
                default -> "Плотная руда (Магнитная масса · Колтан, Вольфрамит, Уранинит)";
            };
            case "silicateRock" -> switch (lang) {
                case "uz" -> "Silikat jins (Alyumit · Kvars, Berill, Sirkon)";
                case "uz-cyr" -> "Силикат жинс (Алюмит · Кварц, Берилл, Циркон)";
                case "en" -> "Silicate Rock (Alumite · Quartz, Beryl, Zircon)";
                default -> "Силикатная порода (Алюмит · Кварц, Берилл, Циркон)";
            };
            case "cryoIce" -> switch (lang) {
                case "uz" -> "Kriomuz (CO₂ · Ammiak, Metan, Inert gazlar)";
                case "uz-cyr" -> "Криомуз (CO₂ · Аммиак, Метан, Инерт газлар)";
                case "en" -> "Cryo-Ice (CO₂ · Ammonia, Methane, Noble Gases)";
                default -> "Криолёд (CO₂ · Аммиак, Метан, Инертные газы)";
            };
            case "pressurizedIce" -> switch (lang) {
                case "uz" -> "Siqilgan muz";
                case "uz-cyr" -> "Сиқилган муз";
                case "en" -> "Pressurized Ice";
                default -> "Сжатый лёд";
            };
            default -> cyr ? key : humanizeCode(key);
        };
    }

    private static String satelliteLabel(String id, String lang) {
        if (id == null || id.isBlank()) {
            return null;
        }
        boolean cyr = "ru".equals(lang) || "uz-cyr".equals(lang);
        return switch (id) {
            case "corda" -> cyr ? "Корда" : "Korda";
            case "valetudo" -> cyr ? "Валетудо" : "Valetudo";
            case "karpo" -> cyr ? "Карпо" : "Carpo";
            case "dia" -> cyr ? "Диа" : "Dia";
            case "harpalyke" -> cyr ? "Гарпалика" : "Harpalyke";
            case "euporie" -> cyr ? "Эупорие" : "Euporie";
            case "elara" -> cyr ? "Гималия" : "Himalia";
            case "callirrhoe" -> cyr ? "Каллирроя" : "Callirrhoe";
            case "helike" -> cyr ? "Гелике" : "Helike";
            case "thyone" -> cyr ? "Тиона" : "Thyone";
            case "nz2" -> cyr ? "Учебная зона" : "Noob zone";
            default -> id;
        };
    }

    /**
     * Kontrakt muddati eslatmasi ({@code ContractDeadlineService} params JSON'idan). Params buzilgan
     * bo'lsa null — xabar yuborilmaydi.
     *
     * @param url kontraktlar sahifasi (to'liq manzil) yoki null
     */
    public static String contractDeadline(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("title").isTextual() || !p.path("minutesLeft").isNumber()) {
            return null;
        }
        String l = normalizeLang(lang);
        String corp = p.path("corporation").asText(null);
        String title = localizedTitle(p, l);
        String label = corp != null && !corp.isBlank() ? corp + " — " + title : title;
        String timeLeft = formatDurationMinutes(Math.max(1L, p.path("minutesLeft").asLong()), l);
        long pct = Math.max(0L, Math.min(100L, p.path("progressPct").asLong(0L)));
        long rem = Math.max(1L, p.path("remainingItems").asLong(1L));

        String html = "⏰ <b>" + text(l, "contractDeadlineTitle") + "</b>\n"
                + "<b>" + esc(label) + "</b> — "
                + text(l, "contractDeadlineLine",
                "time", esc(timeLeft),
                "pct", pct,
                "rem", rem);
        return withLink(html, url, text(l, "openContracts"));
    }

    /** O'yindan kelgan kontrakt nomi to'rt tilda; qo'lda kiritilganida faqat {@code title}. */
    private static String localizedTitle(JsonNode p, String lang) {
        String field = switch (lang) {
            case "uz" -> "titleUz";
            case "uz-cyr" -> "titleUzCyr";
            case "en" -> "titleEn";
            default -> "title";
        };
        return firstNonBlank(p.path(field).asText(null), p.path("title").asText());
    }

    /**
     * Recorder holati haqida xabar ({@code RecorderHealthService} params JSON'idan): o'yin ulangan,
     * lekin trafik yo'q ({@code no_traffic}) yoki yana ishlayapti ({@code resumed}).
     *
     * @param url recorder ulanishi bo'lgan sahifa (to'liq manzil) yoki null
     */
    public static String recorderAlert(String lang, String paramsJson, String url) {
        JsonNode p;
        try {
            p = paramsJson == null ? null : JSON.readTree(paramsJson);
        } catch (Exception e) {
            return null;
        }
        if (p == null || !p.path("kind").isTextual()) {
            return null;
        }
        String l = normalizeLang(lang);
        String recorder = firstNonBlank(p.path("recorder").asText(null), "Recorder");
        String body = switch (p.path("kind").asText()) {
            case "no_traffic" -> "📡 <b>" + text(l, "recorderNoTrafficTitle") + "</b>\n" + text(l, "recorderNoTrafficLine",
                    "recorder", esc(recorder),
                    "time", esc(formatDurationMinutes(Math.max(1L, p.path("minutes").asLong(1L)), l)));
            case "resumed" -> "✅ <b>" + text(l, "recorderResumedTitle") + "</b>\n" + text(l, "recorderResumedLine",
                    "recorder", esc(recorder));
            default -> null;
        };
        return body == null ? null : withLink(body, url, text(l, "openSite"));
    }

    /** Telegram "/" buyruqlar menyusi uchun ro'yxat. */
    public static List<TelegramBotClient.BotCommand> botCommands(String lang) {
        String l = normalizeLang(lang);
        return List.of(
                new TelegramBotClient.BotCommand("bots", text(l, "cmdBots")),
                new TelegramBotClient.BotCommand("orders", text(l, "cmdOrders")),
                new TelegramBotClient.BotCommand("price", text(l, "cmdPrice")),
                new TelegramBotClient.BotCommand("routes", text(l, "cmdRoutes")),
                new TelegramBotClient.BotCommand("contracts", text(l, "cmdContracts")),
                new TelegramBotClient.BotCommand("help", text(l, "cmdHelp")),
                new TelegramBotClient.BotCommand("stop", text(l, "cmdStop")));
    }

    static String formatDurationMinutes(long totalMins, String lang) {
        String l = normalizeLang(lang);
        long mins = Math.max(1L, totalMins);
        long totalHours = mins / 60;
        long remMins = mins % 60;
        if (totalHours >= 24) {
            long days = totalHours / 24;
            long remHours = totalHours % 24;
            return text(l, "durDayHour", "d", days, "h", remHours);
        }
        if (totalHours > 0) {
            return remMins > 0
                    ? text(l, "durHourMin", "h", totalHours, "m", remMins)
                    : text(l, "durHour", "h", totalHours);
        }
        return text(l, "durMin", "m", mins);
    }

    static String formatRemaining(Instant deadline, Instant now, String lang) {
        if (deadline == null) {
            return null;
        }
        Duration d = Duration.between(now, deadline);
        if (d.isZero() || d.isNegative()) {
            return null;
        }
        return formatDurationMinutes(Math.max(1L, d.toMinutes()), lang);
    }

    static String formatCoord(long x, long y) {
        return formatIntGrouped(x) + " : " + formatIntGrouped(y);
    }

    static String formatInt(long v) {
        return formatIntGrouped(v);
    }

    static String formatAge(Instant at, Instant now, String lang) {
        if (at == null) {
            return "—";
        }
        long mins = Math.max(0L, Duration.between(at, now).toMinutes());
        String l = normalizeLang(lang);
        if (mins < 1) {
            return text(l, "ageNow");
        }
        if (mins < 60) {
            return text(l, "ageMin", "n", mins);
        }
        long hours = mins / 60;
        if (hours < 48) {
            return text(l, "ageHour", "n", hours);
        }
        return text(l, "ageDay", "n", hours / 24);
    }

    static String hubName(String name, String baseId) {
        return firstNonBlank(name, shortId(baseId), "—");
    }

    static String itemName(CraftItem item, String code, String lang) {
        if (item == null) {
            return firstNonBlank(humanizeCode(code), code, "—");
        }
        String localized = switch (normalizeLang(lang)) {
            case "uz" -> item.getNameUz();
            case "uz-cyr" -> item.getNameUzCyr();
            case "en" -> item.getNameEn();
            default -> item.getName();
        };
        return firstNonBlank(localized, item.getName(), humanizeCode(code), code, "—");
    }

    private static String formatIntGrouped(long n) {
        String s = Long.toString(Math.abs(n));
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            if (i > 0 && (s.length() - i) % 3 == 0) {
                out.append('\u202F');
            }
            out.append(s.charAt(i));
        }
        return n < 0 ? "-" + out : out.toString();
    }

    /** Item nomi sayt tilida (params'da bo'lsa), aks holda o'yin kodidan. */
    private static String itemName(JsonNode p, String lang) {
        String nameField = switch (lang) {
            case "uz" -> "nameUz";
            case "uz-cyr" -> "nameUzCyr";
            case "en" -> "nameEn";
            default -> "name";
        };
        return firstNonBlank(p.path(nameField).asText(null), p.path("name").asText(null),
                humanizeCode(p.path("code").asText()));
    }

    /** Xabar oxiriga sayt havolasi (url bo'lmasa — havolasiz). */
    static String withLink(String html, String url, String label) {
        return url == null ? html : html + "\n<a href=\"" + esc(url) + "\">" + label + "</a>";
    }

    /** Iqtibos bloki (chat xabari matni) — bo'sh bo'lsa hech narsa; juda uzun bo'lsa qisqartiriladi. */
    static String quote(String s) {
        if (s == null || s.isBlank()) {
            return "";
        }
        String t = s.strip();
        if (t.length() > QUOTE_MAX) {
            // emoji (surrogat juftlik) o'rtasidan kesilmasin
            int end = Character.isHighSurrogate(t.charAt(QUOTE_MAX - 1)) ? QUOTE_MAX - 1 : QUOTE_MAX;
            t = t.substring(0, end).stripTrailing() + "…";
        }
        return "\n<blockquote>" + esc(t) + "</blockquote>";
    }

    /** Params JSON'idagi matn maydoni — JSON buzilgan yoki maydon yo'q bo'lsa null. */
    private static String paramText(String paramsJson, String field) {
        if (paramsJson == null) {
            return null;
        }
        try {
            JsonNode v = JSON.readTree(paramsJson).path(field);
            return v.isTextual() ? v.asText() : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static String shortId(String id) {
        return id == null || id.isBlank() ? null : "#" + id.substring(Math.max(0, id.length() - 6));
    }

    private static String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v;
            }
        }
        return null;
    }
}
