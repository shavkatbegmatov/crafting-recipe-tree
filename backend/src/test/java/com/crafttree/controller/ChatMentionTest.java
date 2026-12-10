package com.crafttree.controller;

import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/** {@link ChatController#extractMentions} — @username ajratish mantiqining unit testlari. */
class ChatMentionTest {

    @Test
    void extractsSingleAndMultipleMentions() {
        assertThat(ChatController.extractMentions("Salom @admin va @bot!"))
                .containsExactly("admin", "bot");
    }

    @Test
    void dedupesRepeatedMentions() {
        assertThat(ChatController.extractMentions("@admin @admin @admin"))
                .containsExactly("admin");
    }

    @Test
    void ignoresEmailLikeText() {
        // @ oldidan harf bo'lsa (email manzili) — bu mention emas.
        assertThat(ChatController.extractMentions("yozing user@example.com manzilga")).isEmpty();
    }

    @Test
    void stopsAtPunctuation() {
        assertThat(ChatController.extractMentions("@admin, @bot. @user_2?"))
                .containsExactly("admin", "bot", "user_2");
    }

    @Test
    void returnsEmptyWhenNoMention() {
        assertThat(ChatController.extractMentions("oddiy xabar matni")).isEmpty();
        assertThat(ChatController.extractMentions(null)).isEmpty();
        assertThat(ChatController.extractMentions("")).isEmpty();
    }

    @Test
    void resultIsAlwaysMutable() {
        // Regressiya: @ bo'lmaganda ham natija remove() bilan ishlatilishi mumkin bo'lishi shart.
        // Avval Set.of() (o'zgarmas) qaytarib, notifyMentions'dagi remove() UnsupportedOperationException
        // berardi — bu har bir @siz oddiy xabarni saqlanmasligiga olib kelardi.
        Set<String> noMention = ChatController.extractMentions("oddiy xabar, @ yo'q");
        assertThatCode(() -> noMention.remove("kimdir")).doesNotThrowAnyException();

        Set<String> withMention = ChatController.extractMentions("@admin salom");
        assertThatCode(() -> withMention.remove("admin")).doesNotThrowAnyException();
    }

    @Test
    void mentionParamsKeepMessageText() {
        // Telegram xabarida iqtibos sifatida ko'rsatiladi — JSON to'g'ri ekranlanadi
        assertThat(ChatController.mentionParams("  @admin \"salom\"\nqalay?  "))
                .isEqualTo("{\"text\":\"@admin \\\"salom\\\"\\nqalay?\"}");
        assertThat(ChatController.mentionParams(null)).isNull();
        assertThat(ChatController.mentionParams("   ")).isNull();
    }

    @Test
    void mentionParamsTruncateLongText() {
        String params = ChatController.mentionParams("@admin " + "x".repeat(2000));
        assertThat(params).hasSize("{\"text\":\"\"}".length() + ChatController.MENTION_TEXT_MAX);

        // emoji chegarada bo'lsa — yarim surrogat qolmaydi
        String emojiAtEdge = "a".repeat(ChatController.MENTION_TEXT_MAX - 1) + "😀tail";
        assertThat(ChatController.mentionParams(emojiAtEdge)).doesNotContain("\\ud83d").endsWith("a\"}");
    }
}
