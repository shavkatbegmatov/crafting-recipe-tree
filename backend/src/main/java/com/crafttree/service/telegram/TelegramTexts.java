package com.crafttree.service.telegram;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.text.NumberFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Bot xabarlari matnlari (sayt tillari: ru, uz, uz-cyr, en) va narx bildirishnomasini formatlash.
 * <p>
 * Saytda matn frontend i18n'da hosil qilinadi; Telegram'ga esa tayyor matn ketadi, shuning uchun
 * narx bildirishnomasi qatori frontend'dagi {@code notification.type.PRICE_ALERT} bilan bir xil
 * tuzilgan. Xabarlar HTML ({@code parse_mode=HTML}) — foydalanuvchi va o'yin ma'lumotlari
 * {@link #esc} bilan ekranlanadi.
 */
public final class TelegramTexts {

    public static final Set<String> LANGS = Set.of("ru", "uz", "uz-cyr", "en");
    static final String DEFAULT_LANG = "ru";

    private static final ObjectMapper JSON = new ObjectMapper();

    private static final Map<String, Map<String, String>> TEXTS = Map.of(
            "ru", Map.ofEntries(
                    Map.entry("alertTitle", "Уведомление о цене"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — сейчас <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Покупка"),
                    Map.entry("sideAsk", "Продажа"),
                    Map.entry("open", "Открыть в маркете"),
                    Map.entry("linked", "✅ Telegram подключён к аккаунту <b>{user}</b>.\nСюда будут приходить уведомления о цене. Отключить — /stop или на сайте."),
                    Map.entry("linkInvalid", "Ссылка устарела или уже использована. Получите новую на сайте: «Подключить Telegram»."),
                    Map.entry("welcome", "Это бот ERZ Online. Чтобы получать уведомления о цене, нажмите «Подключить Telegram» на сайте."),
                    Map.entry("alreadyLinked", "Telegram уже подключён к аккаунту <b>{user}</b>. Отключить — /stop."),
                    Map.entry("help", "Команды:\n/stop — отключить уведомления\nПодключение и настройки — на сайте ERZ Online."),
                    Map.entry("stopDone", "Telegram отключён от аккаунта <b>{user}</b>. Уведомления больше не придут."),
                    Map.entry("stopNotLinked", "Этот чат не подключён ни к одному аккаунту."),
                    Map.entry("unlinkedFromSite", "Telegram отключён на сайте. Уведомления больше не придут."),
                    Map.entry("test", "🔔 Тестовое сообщение. Уведомления ERZ Online приходят сюда.")),
            "uz", Map.ofEntries(
                    Map.entry("alertTitle", "Narx bildirishnomasi"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — hozir <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Xarid"),
                    Map.entry("sideAsk", "Sotish"),
                    Map.entry("open", "Bozorda ochish"),
                    Map.entry("linked", "✅ Telegram <b>{user}</b> akkauntiga ulandi.\nNarx bildirishnomalari shu yerga keladi. Uzish — /stop yoki saytda."),
                    Map.entry("linkInvalid", "Havola eskirgan yoki allaqachon ishlatilgan. Saytda yangisini oling: «Telegram'ni ulash»."),
                    Map.entry("welcome", "Bu ERZ Online boti. Narx bildirishnomalarini olish uchun saytda «Telegram'ni ulash» tugmasini bosing."),
                    Map.entry("alreadyLinked", "Telegram allaqachon <b>{user}</b> akkauntiga ulangan. Uzish — /stop."),
                    Map.entry("help", "Buyruqlar:\n/stop — bildirishnomalarni o'chirish\nUlash va sozlamalar — ERZ Online saytida."),
                    Map.entry("stopDone", "Telegram <b>{user}</b> akkauntidan uzildi. Bildirishnomalar endi kelmaydi."),
                    Map.entry("stopNotLinked", "Bu chat hech qaysi akkauntga ulanmagan."),
                    Map.entry("unlinkedFromSite", "Telegram saytda uzildi. Bildirishnomalar endi kelmaydi."),
                    Map.entry("test", "🔔 Sinov xabari. ERZ Online bildirishnomalari shu yerga keladi.")),
            "uz-cyr", Map.ofEntries(
                    Map.entry("alertTitle", "Нарх билдиришномаси"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — ҳозир <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Харид"),
                    Map.entry("sideAsk", "Сотиш"),
                    Map.entry("open", "Бозорда очиш"),
                    Map.entry("linked", "✅ Telegram <b>{user}</b> аккаунтига уланди.\nНарх билдиришномалари шу ерга келади. Узиш — /stop ёки сайтда."),
                    Map.entry("linkInvalid", "Ҳавола эскирган ёки аллақачон ишлатилган. Сайтда янгисини олинг: «Telegram'ни улаш»."),
                    Map.entry("welcome", "Бу ERZ Online боти. Нарх билдиришномаларини олиш учун сайтда «Telegram'ни улаш» тугмасини босинг."),
                    Map.entry("alreadyLinked", "Telegram аллақачон <b>{user}</b> аккаунтига уланган. Узиш — /stop."),
                    Map.entry("help", "Буйруқлар:\n/stop — билдиришномаларни ўчириш\nУлаш ва созламалар — ERZ Online сайтида."),
                    Map.entry("stopDone", "Telegram <b>{user}</b> аккаунтидан узилди. Билдиришномалар энди келмайди."),
                    Map.entry("stopNotLinked", "Бу чат ҳеч қайси аккаунтга уланмаган."),
                    Map.entry("unlinkedFromSite", "Telegram сайтда узилди. Билдиришномалар энди келмайди."),
                    Map.entry("test", "🔔 Синов хабари. ERZ Online билдиришномалари шу ерга келади.")),
            "en", Map.ofEntries(
                    Map.entry("alertTitle", "Price alert"),
                    Map.entry("alertLine", "{item}: {side} {sign} {threshold} ₣ — now <b>{price} ₣</b> ({hub})"),
                    Map.entry("sideBid", "Buy"),
                    Map.entry("sideAsk", "Sell"),
                    Map.entry("open", "Open in market"),
                    Map.entry("linked", "✅ Telegram is connected to account <b>{user}</b>.\nPrice alerts will arrive here. To disconnect — /stop or on the site."),
                    Map.entry("linkInvalid", "This link has expired or was already used. Get a new one on the site: “Connect Telegram”."),
                    Map.entry("welcome", "This is the ERZ Online bot. To receive price alerts, press “Connect Telegram” on the site."),
                    Map.entry("alreadyLinked", "Telegram is already connected to account <b>{user}</b>. To disconnect — /stop."),
                    Map.entry("help", "Commands:\n/stop — turn off notifications\nConnecting and settings — on the ERZ Online site."),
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
        String nameField = switch (l) {
            case "uz" -> "nameUz";
            case "uz-cyr" -> "nameUzCyr";
            case "en" -> "nameEn";
            default -> "name";
        };
        String item = firstNonBlank(p.path(nameField).asText(null), p.path("name").asText(null),
                humanizeCode(p.path("code").asText()));
        String hub = firstNonBlank(p.path("hub").asText(null), shortId(p.path("baseId").asText(null)), "—");

        String line = text(l, "alertLine",
                "item", esc(item),
                "side", text(l, "bid".equals(p.path("side").asText()) ? "sideBid" : "sideAsk"),
                "sign", "above".equals(p.path("direction").asText()) ? "≥" : "≤",
                "threshold", formatPrice(p.path("threshold").asDouble(), l),
                "price", formatPrice(p.path("price").asDouble(), l),
                "hub", esc(hub));
        StringBuilder sb = new StringBuilder("🔔 <b>").append(text(l, "alertTitle")).append("</b>\n").append(line);
        if (url != null) {
            sb.append("\n<a href=\"").append(esc(url)).append("\">").append(text(l, "open")).append("</a>");
        }
        return sb.toString();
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
