package com.crafttree.service.telegram;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Telegram Bot API bilan HTTP aloqa ({@code @erz_online_uz_bot}).
 * <p>
 * Token bo'lmasa ({@code TELEGRAM_BOT_TOKEN} berilmagan — lokal dev) funksiya o'chiq:
 * {@link #isEnabled()} false, hech qanday so'rov yuborilmaydi.
 * <p>
 * <b>Token logga tushmasligi shart:</b> u so'rov URL'ida bo'ladi, HTTP xatolari esa URL'ni
 * matnga qo'shadi — shuning uchun barcha xatolar {@link #redact} orqali yoziladi.
 */
@Slf4j
@Component
public class TelegramBotClient {

    /** Xabar yuborish natijasi. BLOCKED — foydalanuvchi botni bloklagan yoki chat yo'q (403/400). */
    public enum SendResult { OK, BLOCKED, FAILED }

    /** Bot buyruq menyusi elementi ({@code setMyCommands}). */
    public record BotCommand(String command, String description) {
    }

    /** 429 da Telegram aytgan kutish shundan uzun bo'lsa — qayta urinmaymiz. */
    static final int MAX_RETRY_AFTER_SECONDS = 30;
    /** Bot API bitta faylni 50 MB gacha qabul qiladi; sarlavha/multipart zaxirasi bilan 45 MB. */
    public static final long MAX_DOCUMENT_BYTES = 45L * 1024 * 1024;
    private static final int UPLOAD_CONNECT_TIMEOUT_MS = 10_000;
    private static final int UPLOAD_READ_TIMEOUT_MS = 300_000;

    private final String token;
    private final String baseUrl;
    private final ObjectMapper json;
    private final RestClient client;

    public TelegramBotClient(@Value("${app.telegram.bot-token:}") String token,
                             @Value("${app.telegram.api-url:https://api.telegram.org}") String apiUrl,
                             ObjectMapper json) {
        this.token = token == null ? "" : token.trim();
        this.json = json;
        if (this.token.isEmpty()) {
            this.baseUrl = null;
            this.client = null;
            return;
        }
        this.baseUrl = apiUrl.replaceAll("/+$", "") + "/bot" + this.token;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(20));
        this.client = RestClient.builder()
                .baseUrl(this.baseUrl)
                .requestFactory(factory)
                .build();
    }

    public boolean isEnabled() {
        return client != null;
    }

    /**
     * Webhook so'rovlari haqiqatan Telegram'dan kelganini tekshirish uchun maxfiy kalit
     * ({@code X-Telegram-Bot-Api-Secret-Token}). Tokendan HMAC bilan hosil qilinadi — alohida
     * env o'zgaruvchisi shart emas, token almashsa kalit ham almashadi.
     */
    public String webhookSecret() {
        if (!isEnabled()) {
            return null;
        }
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(token.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal("crafttree-telegram-webhook".getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Botning username'i ({@code getMe}) — ulash havolasi uchun. */
    public Optional<String> getMeUsername() {
        Response r = call("getMe", json.createObjectNode());
        return r.ok() ? Optional.ofNullable(r.body().path("result").path("username").asText(null)) : Optional.empty();
    }

    /** Webhook'ni o'rnatadi: Telegram faqat shaxsiy xabarlarni (message) shu manzilga yuboradi. */
    public boolean setWebhook(String url, String secret) {
        ObjectNode body = json.createObjectNode();
        body.put("url", url);
        body.put("secret_token", secret);
        body.set("allowed_updates", json.valueToTree(List.of("message")));
        Response r = call("setWebhook", body);
        if (!r.ok()) {
            log.warn("Telegram setWebhook muvaffaqiyatsiz: {}", r.describe());
        }
        return r.ok();
    }

    /** Telegram chatidagi "/" buyruqlar menyusini ro'yxatdan o'tkazadi. */
    public boolean setMyCommands(List<BotCommand> commands, String languageCode) {
        ObjectNode body = json.createObjectNode();
        body.set("commands", json.valueToTree(commands));
        if (languageCode != null && !languageCode.isBlank()) {
            body.put("language_code", languageCode);
        }
        Response r = call("setMyCommands", body);
        if (!r.ok()) {
            log.warn("Telegram setMyCommands muvaffaqiyatsiz: {}", r.describe());
        }
        return r.ok();
    }

    /** HTML formatdagi xabar. 429 bo'lsa Telegram aytgan vaqtni kutib bir marta qayta uradi. */
    public SendResult sendMessage(long chatId, String html) {
        ObjectNode body = json.createObjectNode();
        body.put("chat_id", chatId);
        body.put("text", html);
        body.put("parse_mode", "HTML");
        body.set("link_preview_options", json.createObjectNode().put("is_disabled", true));

        Response r = call("sendMessage", body);
        if (r.status() == 429) {
            int wait = r.body().path("parameters").path("retry_after").asInt(1);
            if (wait <= MAX_RETRY_AFTER_SECONDS) {
                sleep(Duration.ofSeconds(Math.max(wait, 1)));
                r = call("sendMessage", body);
            }
        }
        if (r.ok()) {
            return SendResult.OK;
        }
        // 403: bot bloklangan / foydalanuvchi o'chirilgan; 400 "chat not found" — chat endi yo'q
        if (r.status() == 403 || (r.status() == 400 && r.describe().contains("chat not found"))) {
            return SendResult.BLOCKED;
        }
        log.warn("Telegram sendMessage muvaffaqiyatsiz: {}", r.describe());
        return SendResult.FAILED;
    }

    /**
     * Faylni oqim (streaming) orqali yuboradi — butun fayl xotiraga yuklanmaydi.
     * 429 bo'lsa {@link #MAX_RETRY_AFTER_SECONDS} gacha kutib bir marta qayta uradi.
     */
    public SendResult sendDocument(long chatId, Path file, String filename, String caption) {
        if (!isEnabled()) {
            return SendResult.FAILED;
        }
        Response r = uploadDocument(chatId, file, filename, caption);
        if (r.status() == 429) {
            int wait = r.body().path("parameters").path("retry_after").asInt(1);
            if (wait <= MAX_RETRY_AFTER_SECONDS) {
                sleep(Duration.ofSeconds(Math.max(wait, 1)));
                r = uploadDocument(chatId, file, filename, caption);
            }
        }
        if (r.ok()) {
            return SendResult.OK;
        }
        if (r.status() == 403 || (r.status() == 400 && r.describe().contains("chat not found"))) {
            return SendResult.BLOCKED;
        }
        log.warn("Telegram sendDocument muvaffaqiyatsiz: {}", r.describe());
        return SendResult.FAILED;
    }

    private Response uploadDocument(long chatId, Path file, String filename, String caption) {
        String boundary = "----crafttree-" + UUID.randomUUID().toString().replace("-", "");
        String safeName = sanitizeFilename(filename, file);
        StringBuilder prefix = new StringBuilder();
        appendFormField(prefix, boundary, "chat_id", String.valueOf(chatId));
        if (caption != null && !caption.isBlank()) {
            appendFormField(prefix, boundary, "caption", caption);
        }
        String fileHeader = "--" + boundary + "\r\n"
                + "Content-Disposition: form-data; name=\"document\"; filename=\"" + safeName + "\"\r\n"
                + "Content-Type: application/octet-stream\r\n\r\n";
        byte[] prefixBytes = (prefix + fileHeader).getBytes(StandardCharsets.UTF_8);
        byte[] trailerBytes = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);

        HttpURLConnection conn = null;
        try {
            long fileSize = Files.size(file);
            long totalLength = prefixBytes.length + fileSize + trailerBytes.length;
            conn = (HttpURLConnection) URI.create(baseUrl + "/sendDocument").toURL().openConnection();
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(UPLOAD_CONNECT_TIMEOUT_MS);
            conn.setReadTimeout(UPLOAD_READ_TIMEOUT_MS);
            conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
            conn.setFixedLengthStreamingMode(totalLength);

            try (OutputStream out = conn.getOutputStream(); InputStream in = Files.newInputStream(file)) {
                out.write(prefixBytes);
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                out.write(trailerBytes);
            }

            int status = conn.getResponseCode();
            InputStream respStream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            JsonNode parsed = json.createObjectNode();
            if (respStream != null) {
                try (respStream) {
                    parsed = json.readTree(respStream);
                } catch (Exception ignored) {
                    parsed = json.createObjectNode();
                }
            }
            return new Response(status, parsed == null ? json.createObjectNode() : parsed);
        } catch (IOException | RuntimeException e) {
            log.warn("Telegram sendDocument so'rovi yiqildi: {}", redact(e.toString()));
            return new Response(0, json.createObjectNode());
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static void appendFormField(StringBuilder sb, String boundary, String name, String value) {
        sb.append("--").append(boundary).append("\r\n")
                .append("Content-Disposition: form-data; name=\"").append(name).append("\"\r\n")
                .append("Content-Type: text/plain; charset=UTF-8\r\n\r\n")
                .append(value).append("\r\n");
    }

    private static String sanitizeFilename(String filename, Path file) {
        String raw = filename != null && !filename.isBlank() ? filename : file.getFileName().toString();
        String clean = raw.replaceAll("[\"\r\n\\\\/]+", "_").strip();
        return clean.isEmpty() ? "backup.dump" : clean;
    }

    // ------------------------------------------------------------------ ichki

    /** Bot API javobi: HTTP holati va JSON tanasi (tarmoq xatosida status 0). */
    record Response(int status, JsonNode body) {
        boolean ok() {
            return status == 200 && body.path("ok").asBoolean(false);
        }

        String describe() {
            return status + " " + body.path("description").asText("");
        }
    }

    Response call(String method, JsonNode body) {
        if (!isEnabled()) {
            return new Response(0, json.createObjectNode());
        }
        try {
            // Baytlar bilan — Content-Length aniq bo'ladi (JsonNode'ni to'g'ridan-to'g'ri berilsa
            // HttpURLConnection chunked yuboradi; ba'zi proksi/serverlar tanani o'qimaydi)
            byte[] payload = json.writeValueAsBytes(body);
            return client.post()
                    .uri("/" + method)
                    .contentType(MediaType.APPLICATION_JSON)
                    .contentLength(payload.length)
                    .body(payload)
                    .exchange((req, res) -> {
                        JsonNode parsed;
                        try {
                            parsed = json.readTree(res.getBody());
                        } catch (Exception e) {
                            parsed = json.createObjectNode();
                        }
                        return new Response(res.getStatusCode().value(), parsed == null ? json.createObjectNode() : parsed);
                    });
        } catch (RuntimeException | JsonProcessingException e) {
            log.warn("Telegram {} so'rovi yiqildi: {}", method, redact(e.toString()));
            return new Response(0, json.createObjectNode());
        }
    }

    /** Matndan bot tokenini olib tashlaydi (xato xabarlarida URL bilan birga keladi). */
    String redact(String text) {
        return text == null || token.isEmpty() ? text : text.replace(token, "***");
    }

    private static void sleep(Duration d) {
        try {
            Thread.sleep(d.toMillis());
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
