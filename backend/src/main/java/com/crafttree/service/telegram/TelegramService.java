package com.crafttree.service.telegram;

import com.crafttree.dto.TelegramLinkDto;
import com.crafttree.dto.TelegramStatusDto;
import com.crafttree.entity.Notification;
import com.crafttree.entity.TelegramLink;
import com.crafttree.entity.TelegramLinkToken;
import com.crafttree.entity.TelegramMutedType;
import com.crafttree.entity.User;
import com.crafttree.repository.TelegramLinkRepository;
import com.crafttree.repository.TelegramLinkTokenRepository;
import com.crafttree.repository.TelegramMutedTypeRepository;
import com.crafttree.repository.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

import static com.crafttree.service.telegram.TelegramTexts.esc;
import static com.crafttree.service.telegram.TelegramTexts.text;

/**
 * Telegram orqali bildirishnomalar: akkauntni chatga ulash, bot buyruqlari (webhook) va
 * bildirishnomalarni chatga yuborish.
 * <p>
 * <b>Ulash:</b> saytda bir martalik havola ({@code t.me/<bot>?start=<token>}) olinadi, foydalanuvchi
 * botda Start bosadi — Telegram {@code /start <token>} ni webhook'ga yuboradi va chat akkauntga
 * bog'lanadi. Token 15 daqiqa amal qiladi va bir marta ishlatiladi.
 * <p>
 * <b>Yuborish:</b> Telegram'ga so'rovlar alohida oqimda, tranzaksiya commit bo'lgandan keyin
 * ketadi — snapshot qabul qilish yoki webhook javobi Telegram'ni kutib qolmaydi. Foydalanuvchi
 * botni bloklasa, bog'lanish o'zi o'chiriladi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class TelegramService {

    static final Duration LINK_TTL = Duration.ofMinutes(15);
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{16,64}");
    private static final SecureRandom RANDOM = new SecureRandom();

    static final int MAX_PHOTO_CAPTION = 1000;

    private final TelegramBotClient bot;
    private final TelegramLinkRepository links;
    private final TelegramLinkTokenRepository tokens;
    private final UserRepository users;
    private final TelegramMutedTypeRepository mutes;
    private final TelegramItemMediaService media;

    /** Telegram yangilanishlarni yuboradigan ochiq HTTPS manzil. Bo'sh — webhook o'rnatilmaydi. */
    @Value("${app.telegram.webhook-url:}")
    private String webhookUrl;

    /** Saytning ochiq manzili — xabarlardagi havolalar uchun. Bo'sh — havolasiz. */
    @Value("${app.public-url:}")
    private String publicUrl;

    private volatile String botUsername;
    private Executor executor = newSender();
    private Executor backupExecutor = newBackupSender();

    // ------------------------------------------------------------------ ishga tushish

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        if (!bot.isEnabled()) {
            log.info("TELEGRAM_BOT_TOKEN berilmagan — Telegram bildirishnomalari o'chiq");
            return;
        }
        executor.execute(this::connect);
    }

    /** Bot nomini oladi va webhook'ni o'rnatadi (bir xil parametrlar bilan qayta chaqirish xavfsiz). */
    void connect() {
        botUsername = bot.getMeUsername().orElse(null);
        if (botUsername == null) {
            log.warn("Telegram getMe javob bermadi — bot nomi birinchi ulash so'rovida qayta so'raladi");
        } else {
            log.info("Telegram bot: @{}", botUsername);
        }
        if (webhookUrl == null || webhookUrl.isBlank()) {
            log.info("app.telegram.webhook-url berilmagan — webhook o'rnatilmadi");
        } else if (bot.setWebhook(webhookUrl, bot.webhookSecret())) {
            log.info("Telegram webhook: {}", webhookUrl);
        }
        registerCommands();
    }

    private void registerCommands() {
        bot.setMyCommands(TelegramTexts.botCommands("ru"), null);
        bot.setMyCommands(TelegramTexts.botCommands("uz"), "uz");
        bot.setMyCommands(TelegramTexts.botCommands("en"), "en");
    }

    @PreDestroy
    void shutdown() throws InterruptedException {
        if (executor instanceof ExecutorService es) {
            es.shutdown();
            es.awaitTermination(10, TimeUnit.SECONDS);
        }
        if (backupExecutor instanceof ExecutorService bes) {
            bes.shutdown();
            bes.awaitTermination(10, TimeUnit.SECONDS);
        }
    }

    // ------------------------------------------------------------------ sayt (foydalanuvchi)

    @Transactional(readOnly = true)
    public TelegramStatusDto status(User user) {
        if (!bot.isEnabled()) {
            return TelegramStatusDto.disabled();
        }
        List<String> muted = mutedTypes(user.getId());
        return links.findById(user.getId())
                .map(l -> new TelegramStatusDto(
                        true,
                        true,
                        l.getUsername(),
                        l.getFirstName(),
                        l.getLang(),
                        l.getLinkedAt(),
                        muted,
                        TelegramLink.normalizeImageMode(l.getImageMode())))
                .orElseGet(() -> TelegramStatusDto.notLinked(muted));
    }

    /** Bir martalik ulash havolasi. Foydalanuvchining oldingi havolalari bekor qilinadi. */
    @Transactional
    public TelegramLinkDto createLink(User user, String lang) {
        String username = botUsername();
        LocalDateTime now = LocalDateTime.now();
        tokens.deleteByUserIdOrExpired(user.getId(), now);
        String token = randomToken();
        LocalDateTime expiresAt = now.plus(LINK_TTL);
        tokens.save(TelegramLinkToken.builder()
                .tokenHash(sha256(token))
                .userId(user.getId())
                .lang(TelegramTexts.normalizeLang(lang))
                .expiresAt(expiresAt)
                .build());
        return new TelegramLinkDto("https://t.me/" + username + "?start=" + token, expiresAt);
    }

    @Transactional
    public TelegramStatusDto setLang(User user, String lang) {
        TelegramLink link = links.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Telegram is not linked"));
        link.setLang(TelegramTexts.normalizeLang(lang));
        return status(user);
    }

    /** Bot xabarlarida material rasmlarini ko'rsatish rejimini saqlaydi (`preview`, `photo`, `off`). */
    @Transactional
    public TelegramStatusDto setImageMode(User user, String mode) {
        if (mode == null || !TelegramLink.IMAGE_MODES.contains(mode.strip().toLowerCase(Locale.ROOT))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown image mode");
        }
        TelegramLink link = links.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Telegram is not linked"));
        link.setImageMode(TelegramLink.normalizeImageMode(mode));
        return status(user);
    }

    /**
     * Telegram'ga yuborilmaydigan turlar — oldingi ro'yxat to'liq almashtiriladi. Faqat Telegram'ga
     * ketadigan turlar ({@link TelegramTexts#supports}) qabul qilinadi, boshqasi — 400. Chat
     * ulanmagan bo'lsa ham saqlanadi (keyin ulanganda amal qiladi).
     */
    @Transactional
    public TelegramStatusDto setMuted(User user, List<String> types) {
        if (types == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "types is required");
        }
        Set<String> wanted = new HashSet<>();
        for (String type : types) {
            if (!TelegramTexts.supports(type)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown notification type");
            }
            wanted.add(type);
        }
        // Faqat farq yoziladi: bitta tur ham o'chirilib, ham qo'shilmaydi — UNIQUE buzilmaydi
        List<TelegramMutedType> current = mutes.findByUserId(user.getId());
        mutes.deleteAll(current.stream().filter(m -> !wanted.contains(m.getType())).toList());
        current.forEach(m -> wanted.remove(m.getType()));
        mutes.saveAll(wanted.stream()
                .map(type -> TelegramMutedType.builder().userId(user.getId()).type(type).build())
                .toList());
        return status(user);
    }

    @Transactional
    public void unlink(User user) {
        links.findById(user.getId()).ifPresent(l -> {
            links.delete(l);
            sendAfterCommit(null, l.getChatId(), text(l.getLang(), "unlinkedFromSite"));
        });
    }

    /**
     * Sinov xabari — sinxron, natija foydalanuvchiga ko'rsatiladi. Bot bloklangan bo'lsa
     * bog'lanish o'chiriladi va 410 qaytadi.
     */
    public void sendTest(User user) {
        TelegramLink link = links.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Telegram is not linked"));
        List<String> sample = media == null ? List.of() : media.sampleTestCode();
        TelegramBotClient.SendResult res = sendWithMedia(
                link.getChatId(), text(link.getLang(), "test"), link.getImageMode(), sample);
        switch (res) {
            case OK -> { }
            case BLOCKED -> {
                links.deleteByUserIdAndChatId(link.getUserId(), link.getChatId());
                throw new ResponseStatusException(HttpStatus.GONE, "Bot is blocked in Telegram");
            }
            case FAILED -> throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Telegram did not accept the message");
        }
    }

    public boolean isLinked(User user) {
        return user != null && bot.isEnabled() && links.findById(user.getId()).isPresent();
    }

    /**
     * Baza zaxirasini foydalanuvchining Telegram chatiga sinxron yuboradi (katta fayl bo'lsa bo'lib).
     * Qaytaradi: yuborilgan qismlar soni.
     */
    public int sendBackup(User user, Path file, String filename, String caption) {
        if (!bot.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Telegram is not configured");
        }
        TelegramLink link = links.findById(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Telegram is not linked"));
        return sendBackupParts(link.getChatId(), link.getUserId(), file, filename, caption,
                TelegramBotClient.MAX_DOCUMENT_BYTES);
    }

    /**
     * Baza zaxirasini fonda Telegram'ga yuboradi (brauzerga yuklab olish bilan parallel).
     * {@code true} qaytsa — vazifa navbatga qo'yildi va tugagach {@code onComplete} chaqiriladi.
     */
    public boolean sendBackupAsync(User user, Path file, String filename, String caption, Runnable onComplete) {
        if (user == null || !bot.isEnabled()) {
            return false;
        }
        Optional<TelegramLink> linkOpt = links.findById(user.getId());
        if (linkOpt.isEmpty()) {
            return false;
        }
        TelegramLink link = linkOpt.get();
        try {
            backupExecutor.execute(() -> {
                try {
                    sendBackupParts(link.getChatId(), link.getUserId(), file, filename, caption,
                            TelegramBotClient.MAX_DOCUMENT_BYTES);
                } catch (RuntimeException e) {
                    log.warn("Telegram'ga backup yuborilmadi (user {}): {}", link.getUserId(), bot.redact(e.getMessage()));
                } finally {
                    onComplete.run();
                }
            });
            return true;
        } catch (RejectedExecutionException e) {
            log.warn("Telegram backup navbati to'la: {}", e.getMessage());
            return false;
        }
    }

    int sendBackupParts(long chatId, Long userId, Path file, String filename, String caption, long maxPartBytes) {
        final long size;
        try {
            size = Files.size(file);
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Backup file is unreadable");
        }
        if (size <= maxPartBytes) {
            handleUploadResult(userId, chatId, bot.sendDocument(chatId, file, filename, caption));
            return 1;
        }
        int total = (int) ((size + maxPartBytes - 1) / maxPartBytes);
        byte[] buf = new byte[64 * 1024];
        try (InputStream in = Files.newInputStream(file)) {
            for (int idx = 0; idx < total; idx++) {
                long remaining = Math.min(maxPartBytes, size - (long) idx * maxPartBytes);
                Path partFile = Files.createTempFile("tg-backup-part-", ".bin");
                try {
                    try (OutputStream out = Files.newOutputStream(partFile)) {
                        while (remaining > 0) {
                            int read = in.read(buf, 0, (int) Math.min(buf.length, remaining));
                            if (read == -1) {
                                break;
                            }
                            out.write(buf, 0, read);
                            remaining -= read;
                        }
                    }
                    String partName = String.format("%s.part%02d", filename, idx);
                    String partCaption = (caption == null ? filename : caption) + " (" + (idx + 1) + "/" + total + ")";
                    handleUploadResult(userId, chatId, bot.sendDocument(chatId, partFile, partName, partCaption));
                } finally {
                    Files.deleteIfExists(partFile);
                }
            }
        } catch (IOException e) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to split backup");
        }
        return total;
    }

    private void handleUploadResult(Long userId, long chatId, TelegramBotClient.SendResult res) {
        switch (res) {
            case OK -> { }
            case BLOCKED -> {
                if (userId != null) {
                    links.deleteByUserIdAndChatId(userId, chatId);
                }
                throw new ResponseStatusException(HttpStatus.GONE, "Bot is blocked in Telegram");
            }
            case FAILED -> throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Telegram did not accept backup");
        }
    }

    // ------------------------------------------------------------------ webhook (Telegram)

    /** So'rov haqiqatan Telegram'dan: {@code X-Telegram-Bot-Api-Secret-Token} sarlavhasi. */
    public boolean isValidWebhookSecret(String header) {
        String expected = bot.webhookSecret();
        return expected != null && header != null
                && MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), header.getBytes(StandardCharsets.UTF_8));
    }

    /** Botga kelgan xabar: {@code /start <token>} — ulash, {@code /stop} — uzish, boshqasi — yordam. */
    @Transactional
    public void handleUpdate(JsonNode update) {
        JsonNode msg = update.path("message");
        JsonNode chat = msg.path("chat");
        if (msg.isMissingNode() || !"private".equals(chat.path("type").asText()) || !chat.path("id").canConvertToLong()) {
            return; // guruhlar va boshqa turdagi yangilanishlar e'tiborsiz
        }
        long chatId = chat.path("id").asLong();
        JsonNode from = msg.path("from");
        String[] parts = msg.path("text").asText("").trim().split("\\s+", 2);
        String cmd = parts[0].toLowerCase(Locale.ROOT).replaceFirst("@.*$", "");
        String arg = parts.length > 1 ? parts[1].trim() : "";

        Optional<TelegramLink> current = links.findByChatId(chatId);
        String lang = current.map(TelegramLink::getLang)
                .orElseGet(() -> TelegramTexts.fromTelegram(from.path("language_code").asText(null)));

        switch (cmd) {
            case "/start" -> {
                if (!arg.isEmpty()) {
                    link(chatId, from, arg, lang);
                } else if (current.isPresent()) {
                    reply(chatId, text(lang, "alreadyLinked", "user", esc(displayName(current.get().getUserId()))));
                } else {
                    reply(chatId, text(lang, "welcome") + siteLine("/market"));
                }
            }
            case "/stop" -> {
                if (current.isEmpty()) {
                    reply(chatId, text(lang, "stopNotLinked"));
                } else {
                    String who = displayName(current.get().getUserId());
                    links.delete(current.get());
                    reply(chatId, text(lang, "stopDone", "user", esc(who)));
                }
            }
            default -> reply(chatId, text(lang, "help"));
        }
    }

    private void link(long chatId, JsonNode from, String token, String lang) {
        Optional<TelegramLinkToken> found = TOKEN.matcher(token).matches()
                ? tokens.findById(sha256(token))
                : Optional.empty();
        found.ifPresent(tokens::delete); // bir martalik — muddati o'tgan bo'lsa ham
        Optional<User> user = found
                .filter(t -> t.getExpiresAt().isAfter(LocalDateTime.now()))
                .flatMap(t -> users.findById(t.getUserId()));
        if (user.isEmpty()) {
            reply(chatId, text(lang, "linkInvalid"));
            return;
        }
        Long userId = user.get().getId();
        // Shu chat boshqa akkauntga ulangan bo'lsa — o'sha bog'lanish bekor. flush shart: aks holda
        // Hibernate yangi qatorni eskisini o'chirishdan oldin yozadi va chat_id UNIQUE buziladi.
        links.findByChatId(chatId).filter(l -> !l.getUserId().equals(userId)).ifPresent(old -> {
            links.delete(old);
            links.flush();
        });
        TelegramLink link = links.findById(userId).orElseGet(() -> TelegramLink.builder().userId(userId).build());
        link.setChatId(chatId);
        link.setUsername(truncate(from.path("username").asText(null), 64));
        link.setFirstName(truncate(from.path("first_name").asText(null), 128));
        link.setLang(found.get().getLang());
        link.setLinkedAt(LocalDateTime.now());
        links.save(link);
        log.info("Telegram: user {} chatga ulandi", userId);
        reply(chatId, text(link.getLang(), "linked", "user", esc(displayName(user.get()))));
    }

    // ------------------------------------------------------------------ bildirishnomalar

    /**
     * {@code NotificationService} har bir bildirishnomada chaqiradi. Saytdagi barcha turlar
     * ({@link TelegramTexts#supports}) Telegram'ga ham ketadi — foydalanuvchi o'chirganlaridan
     * tashqari ({@link #setMuted}). Xato bildirishnomaning o'zini buzmaydi.
     */
    public void onNotification(User recipient, Notification n) {
        if (!bot.isEnabled() || !TelegramTexts.supports(n.getType())) {
            return;
        }
        try {
            links.findById(recipient.getId())
                    .filter(link -> !mutes.existsByUserIdAndType(link.getUserId(), n.getType()))
                    .ifPresent(link -> {
                        String html = TelegramTexts.notification(link.getLang(), n.getType(), n.getActorUsername(),
                                n.getParams(), siteUrl(n.getLink()));
                        if (html != null) {
                            List<String> codes = TelegramItemMediaService.extractCodes(n.getType(), n.getParams());
                            sendAfterCommit(link.getUserId(), link.getChatId(), html, link.getImageMode(), codes);
                        }
                    });
        } catch (RuntimeException e) {
            log.warn("Telegram bildirishnomasi tayyorlanmadi: {}", e.toString());
        }
    }

    // ------------------------------------------------------------------ ichki

    /** O'chirilgan turlar (alifbo tartibida); endi Telegram'ga ketmaydigan eski turlar chiqmaydi. */
    private List<String> mutedTypes(Long userId) {
        return mutes.findByUserId(userId).stream()
                .map(TelegramMutedType::getType)
                .filter(TelegramTexts::supports)
                .distinct()
                .sorted()
                .toList();
    }

    void reply(long chatId, String html) {
        sendAfterCommit(null, chatId, html, TelegramLink.IMAGE_OFF, List.of());
    }

    void reply(long chatId, String html, String imageMode, List<String> itemCodes) {
        sendAfterCommit(null, chatId, html, imageMode, itemCodes);
    }

    /** Tranzaksiya commit bo'lgach (bo'lmasa — darhol) yuborish oqimiga qo'yadi. */
    private void sendAfterCommit(Long userId, long chatId, String html) {
        sendAfterCommit(userId, chatId, html, TelegramLink.IMAGE_OFF, List.of());
    }

    private void sendAfterCommit(Long userId, long chatId, String html, String imageMode, List<String> itemCodes) {
        List<String> safeCodes = itemCodes == null ? List.of() : List.copyOf(itemCodes);
        Runnable task = () -> {
            try {
                deliver(userId, chatId, html, imageMode, safeCodes);
            } catch (RuntimeException e) {
                log.warn("Telegram yuborishda xato: {}", bot.redact(e.toString()));
            }
        };
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    executor.execute(task);
                }
            });
        } else {
            executor.execute(task);
        }
    }

    /** Yuboradi; foydalanuvchi botni bloklagan bo'lsa uning bog'lanishini o'chiradi. */
    void deliver(Long userId, long chatId, String html) {
        deliver(userId, chatId, html, TelegramLink.IMAGE_OFF, List.of());
    }

    void deliver(Long userId, long chatId, String html, String imageMode, List<String> itemCodes) {
        if (sendWithMedia(chatId, html, imageMode, itemCodes) == TelegramBotClient.SendResult.BLOCKED
                && userId != null && links.deleteByUserIdAndChatId(userId, chatId) > 0) {
            log.info("Telegram: bot bloklangan — user {} bog'lanishi o'chirildi", userId);
        }
    }

    private TelegramBotClient.SendResult sendWithMedia(
            long chatId, String html, String imageMode, List<String> itemCodes) {
        String mode = TelegramLink.normalizeImageMode(imageMode);
        if (media == null || itemCodes == null || itemCodes.isEmpty() || TelegramLink.IMAGE_OFF.equals(mode)) {
            return bot.sendMessage(chatId, html);
        }
        if (TelegramLink.IMAGE_PHOTO.equals(mode)
                && TelegramItemMediaService.plainTextLength(html) <= MAX_PHOTO_CAPTION) {
            byte[] png = media.renderPhotoStrip(itemCodes);
            if (png != null) {
                TelegramBotClient.SendResult res = bot.sendPhoto(chatId, png, "item.png", html);
                if (res != TelegramBotClient.SendResult.FAILED) {
                    return res;
                }
            }
        }
        String previewPath = media.previewPath(itemCodes);
        String previewUrl = previewPath == null ? null : siteUrl(previewPath);
        if (previewUrl != null && (TelegramLink.IMAGE_PREVIEW.equals(mode) || TelegramLink.IMAGE_PHOTO.equals(mode))) {
            return bot.sendMessage(chatId, html, previewUrl);
        }
        return bot.sendMessage(chatId, html);
    }

    private String botUsername() {
        if (!bot.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Telegram is not configured");
        }
        String name = botUsername;
        if (name == null) {
            name = bot.getMeUsername()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Telegram is unavailable"));
            botUsername = name;
        }
        return name;
    }

    private String displayName(Long userId) {
        return users.findById(userId).map(this::displayName).orElse("—");
    }

    private String displayName(User u) {
        return u.getDisplayName() != null && !u.getDisplayName().isBlank() ? u.getDisplayName() : u.getUsername();
    }

    /** Sayt sahifasining to'liq manzili ({@code /market?...}) yoki null. */
    String siteUrl(String path) {
        if (path == null || publicUrl == null || publicUrl.isBlank()) {
            return null;
        }
        return publicUrl.replaceAll("/+$", "") + path;
    }

    String siteLine(String path) {
        String url = siteUrl(path);
        return url == null ? "" : "\n" + esc(url);
    }

    static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String randomToken() {
        byte[] b = new byte[24];
        RANDOM.nextBytes(b);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b); // 32 belgi: A-Z a-z 0-9 _ -
    }

    private static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }

    private static Executor newSender() {
        return new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(1000),
                r -> {
                    Thread t = new Thread(r, "telegram-sender");
                    t.setDaemon(true);
                    return t;
                },
                (r, ex) -> log.warn("Telegram yuborish navbati to'la — xabar tashlab yuborildi"));
    }

    private static Executor newBackupSender() {
        return new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(8),
                r -> {
                    Thread t = new Thread(r, "telegram-backup-sender");
                    t.setDaemon(true);
                    return t;
                },
                new ThreadPoolExecutor.AbortPolicy());
    }

    /** Testlar uchun: yuborishni shu oqimda bajarish. */
    void setExecutor(Executor executor) {
        this.executor = executor;
    }

    void setBackupExecutor(Executor backupExecutor) {
        this.backupExecutor = backupExecutor;
    }

    void setPublicUrl(String publicUrl) {
        this.publicUrl = publicUrl;
    }
}
