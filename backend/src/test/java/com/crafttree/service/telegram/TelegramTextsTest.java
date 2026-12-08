package com.crafttree.service.telegram;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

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
}
