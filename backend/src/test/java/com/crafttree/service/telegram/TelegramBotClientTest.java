package com.crafttree.service.telegram;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link TelegramBotClient}: soxta Bot API serveriga qarshi — so'rov tanasi va javob kodlari. */
class TelegramBotClientTest {

    private static final String TOKEN = "123456:TEST-token_value";
    private static final ObjectMapper JSON = new ObjectMapper();

    private HttpServer server;
    private final List<String> paths = new ArrayList<>();
    private final List<JsonNode> bodies = new ArrayList<>();
    private final List<String> rawBodies = new ArrayList<>();
    private final List<String> contentTypes = new ArrayList<>();
    /** Content-Length sarlavhasi (chunked emas — ba'zi serverlar chunked tanani o'qimaydi). */
    private final List<String> lengths = new ArrayList<>();
    /** Navbatdagi javoblar: [status, tana]. */
    private final Deque<Object[]> replies = new ArrayDeque<>();
    private TelegramBotClient client;

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", this::handle);
        server.start();
        client = new TelegramBotClient(TOKEN, "http://127.0.0.1:" + server.getAddress().getPort() + "/", JSON);
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    private void handle(HttpExchange ex) throws IOException {
        paths.add(ex.getRequestURI().getPath());
        lengths.add(ex.getRequestHeaders().getFirst("Content-Length"));
        String ct = ex.getRequestHeaders().getFirst("Content-Type");
        contentTypes.add(ct);
        byte[] raw = ex.getRequestBody().readAllBytes();
        rawBodies.add(new String(raw, StandardCharsets.UTF_8));
        if (ct != null && ct.startsWith("multipart/")) {
            bodies.add(JSON.createObjectNode());
        } else {
            bodies.add(JSON.readTree(raw));
        }
        Object[] r = replies.isEmpty() ? new Object[]{200, "{\"ok\":true,\"result\":{}}"} : replies.poll();
        byte[] b = ((String) r[1]).getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", "application/json");
        ex.sendResponseHeaders((int) r[0], b.length);
        ex.getResponseBody().write(b);
        ex.close();
    }

    @Test
    @DisplayName("sendMessage — bot yo'li, HTML rejimi, chat va matn")
    void sendsMessage() {
        assertThat(client.sendMessage(42L, "<b>salom</b>")).isEqualTo(TelegramBotClient.SendResult.OK);

        assertThat(paths).containsExactly("/bot" + TOKEN + "/sendMessage");
        assertThat(lengths.get(0)).isNotNull().matches("\\d+");
        JsonNode body = bodies.get(0);
        assertThat(body.path("chat_id").asLong()).isEqualTo(42L);
        assertThat(body.path("text").asText()).isEqualTo("<b>salom</b>");
        assertThat(body.path("parse_mode").asText()).isEqualTo("HTML");
        assertThat(body.path("link_preview_options").path("is_disabled").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("403 (bot bloklangan) va 400 chat not found — BLOCKED; boshqa xato — FAILED")
    void errors() {
        replies.add(new Object[]{403, "{\"ok\":false,\"error_code\":403,\"description\":\"Forbidden: bot was blocked by the user\"}"});
        replies.add(new Object[]{400, "{\"ok\":false,\"error_code\":400,\"description\":\"Bad Request: chat not found\"}"});
        replies.add(new Object[]{400, "{\"ok\":false,\"error_code\":400,\"description\":\"Bad Request: can't parse entities\"}"});

        assertThat(client.sendMessage(1L, "x")).isEqualTo(TelegramBotClient.SendResult.BLOCKED);
        assertThat(client.sendMessage(1L, "x")).isEqualTo(TelegramBotClient.SendResult.BLOCKED);
        assertThat(client.sendMessage(1L, "x")).isEqualTo(TelegramBotClient.SendResult.FAILED);
    }

    @Test
    @DisplayName("429 — retry_after kutib bir marta qayta uradi")
    void retriesAfter429() {
        replies.add(new Object[]{429, "{\"ok\":false,\"error_code\":429,\"parameters\":{\"retry_after\":1}}"});

        assertThat(client.sendMessage(1L, "x")).isEqualTo(TelegramBotClient.SendResult.OK);
        assertThat(paths).hasSize(2);
    }

    @Test
    @DisplayName("getMe va setWebhook — username, url, maxfiy kalit, faqat message yangilanishlari")
    void getMeAndWebhook() {
        replies.add(new Object[]{200, "{\"ok\":true,\"result\":{\"id\":1,\"is_bot\":true,\"username\":\"erz_online_uz_bot\"}}"});

        assertThat(client.getMeUsername()).contains("erz_online_uz_bot");
        assertThat(client.setWebhook("https://api.example/api/telegram/webhook", client.webhookSecret())).isTrue();

        JsonNode wh = bodies.get(1);
        assertThat(wh.path("url").asText()).isEqualTo("https://api.example/api/telegram/webhook");
        assertThat(wh.path("secret_token").asText()).isEqualTo(client.webhookSecret());
        assertThat(wh.path("allowed_updates").toString()).isEqualTo("[\"message\"]");
    }

    @Test
    @DisplayName("tarmoq xatosi — FAILED; token xato matnidan olib tashlanadi")
    void networkErrorAndRedaction() {
        server.stop(0);

        assertThat(client.sendMessage(1L, "x")).isEqualTo(TelegramBotClient.SendResult.FAILED);
        assertThat(client.redact("I/O error on POST request for \"http://h/bot" + TOKEN + "/sendMessage\""))
                .doesNotContain(TOKEN)
                .contains("/bot***/sendMessage");
    }

    @Test
    @DisplayName("webhook kaliti — tokendan barqaror hosil qilinadi; token yo'q bo'lsa funksiya o'chiq")
    void secretAndDisabled() {
        String secret = client.webhookSecret();
        assertThat(secret).matches("[0-9a-f]{64}").isEqualTo(new TelegramBotClient(TOKEN, "http://x", JSON).webhookSecret());
        assertThat(new TelegramBotClient("other:token", "http://x", JSON).webhookSecret()).isNotEqualTo(secret);

        TelegramBotClient disabled = new TelegramBotClient("  ", "http://x", JSON);
        assertThat(disabled.isEnabled()).isFalse();
        assertThat(disabled.webhookSecret()).isNull();
        assertThat(disabled.sendMessage(1L, "x")).isEqualTo(TelegramBotClient.SendResult.FAILED);
    }

    @Test
    @DisplayName("sendDocument — multipart oqim, Content-Length, fayl nomi/tarkibi, 429 retry va 403 BLOCKED")
    void sendsDocument() throws IOException {
        Path tmp = Files.createTempFile("tg-doc-", ".dump");
        try {
            Files.writeString(tmp, "PGDMP-PAYLOAD-DATA", StandardCharsets.UTF_8);

            assertThat(client.sendDocument(77L, tmp, "crafttree-test.dump", "Backup · 18 B"))
                    .isEqualTo(TelegramBotClient.SendResult.OK);
            assertThat(paths).containsExactly("/bot" + TOKEN + "/sendDocument");
            assertThat(contentTypes.get(0)).startsWith("multipart/form-data; boundary=");
            assertThat(lengths.get(0)).isNotNull().matches("\\d+");
            String body = rawBodies.get(0);
            assertThat(body)
                    .contains("name=\"chat_id\"\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n77\r\n")
                    .contains("name=\"caption\"\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nBackup · 18 B\r\n")
                    .contains("name=\"document\"; filename=\"crafttree-test.dump\"")
                    .contains("PGDMP-PAYLOAD-DATA");

            replies.add(new Object[]{429, "{\"ok\":false,\"error_code\":429,\"parameters\":{\"retry_after\":1}}"});
            assertThat(client.sendDocument(77L, tmp, "a.dump", null)).isEqualTo(TelegramBotClient.SendResult.OK);
            assertThat(paths).hasSize(3);

            replies.add(new Object[]{403, "{\"ok\":false,\"error_code\":403,\"description\":\"Forbidden: bot was blocked\"}"});
            assertThat(client.sendDocument(77L, tmp, "a.dump", null)).isEqualTo(TelegramBotClient.SendResult.BLOCKED);

            TelegramBotClient disabled = new TelegramBotClient("", "http://x", JSON);
            assertThat(disabled.sendDocument(77L, tmp, "a.dump", null)).isEqualTo(TelegramBotClient.SendResult.FAILED);
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    @Test
    @DisplayName("setMyCommands — buyruqlar menyusi va ixtiyoriy til kodi yuboriladi")
    void setsMyCommands() {
        List<TelegramBotClient.BotCommand> cmds = List.of(
                new TelegramBotClient.BotCommand("bots", "Bots"),
                new TelegramBotClient.BotCommand("help", "Help"));

        assertThat(client.setMyCommands(cmds, null)).isTrue();
        assertThat(client.setMyCommands(cmds, "en")).isTrue();

        assertThat(paths).containsExactly("/bot" + TOKEN + "/setMyCommands", "/bot" + TOKEN + "/setMyCommands");
        assertThat(bodies.get(0).path("commands")).hasSize(2);
        assertThat(bodies.get(0).has("language_code")).isFalse();
        assertThat(bodies.get(1).path("language_code").asText()).isEqualTo("en");
    }

    @Test
    @DisplayName("sendMessage(previewUrl) — prefer_small_media prevyu parametrlarini qo'shadi")
    void sendsMessageWithSmallMediaPreview() {
        String preview = "https://erz-online.uz/api/telegram/media/Borate.png";
        assertThat(client.sendMessage(42L, "<b>Borate</b>", preview)).isEqualTo(TelegramBotClient.SendResult.OK);

        JsonNode opts = bodies.get(0).path("link_preview_options");
        assertThat(opts.path("is_disabled").asBoolean()).isFalse();
        assertThat(opts.path("url").asText()).isEqualTo(preview);
        assertThat(opts.path("prefer_small_media").asBoolean()).isTrue();
        assertThat(opts.path("show_above_text").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("sendPhoto — multipart PNG, HTML caption, 429 retry va 403 BLOCKED")
    void sendsPhoto() {
        byte[] png = new byte[]{(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
        assertThat(client.sendPhoto(55L, png, "borate.png", "<b>Borate</b>"))
                .isEqualTo(TelegramBotClient.SendResult.OK);

        assertThat(paths).containsExactly("/bot" + TOKEN + "/sendPhoto");
        assertThat(contentTypes.get(0)).startsWith("multipart/form-data; boundary=");
        assertThat(lengths.get(0)).isNotNull().matches("\\d+");
        assertThat(rawBodies.get(0))
                .contains("name=\"chat_id\"\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n55\r\n")
                .contains("name=\"parse_mode\"\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nHTML\r\n")
                .contains("name=\"caption\"\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n<b>Borate</b>\r\n")
                .contains("name=\"photo\"; filename=\"borate.png\"\r\nContent-Type: image/png");

        replies.add(new Object[]{429, "{\"ok\":false,\"error_code\":429,\"parameters\":{\"retry_after\":1}}"});
        assertThat(client.sendPhoto(55L, png, "a.png", null)).isEqualTo(TelegramBotClient.SendResult.OK);
        assertThat(paths).hasSize(3);

        replies.add(new Object[]{403, "{\"ok\":false,\"error_code\":403,\"description\":\"Forbidden: bot was blocked\"}"});
        assertThat(client.sendPhoto(55L, png, "a.png", null)).isEqualTo(TelegramBotClient.SendResult.BLOCKED);
    }
}
