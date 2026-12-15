package com.crafttree.service.telegram;

import com.crafttree.dto.TelegramLinkDto;
import com.crafttree.dto.TelegramStatusDto;
import com.crafttree.entity.Notification;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.TelegramLink;
import com.crafttree.entity.TelegramLinkToken;
import com.crafttree.entity.TelegramMutedType;
import com.crafttree.entity.User;
import com.crafttree.repository.TelegramLinkRepository;
import com.crafttree.repository.TelegramLinkTokenRepository;
import com.crafttree.repository.TelegramMutedTypeRepository;
import com.crafttree.repository.UserRepository;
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
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/**
 * {@link TelegramService}: ulash havolasi, bot buyruqlari (webhook) va bildirishnomalarni
 * yuborish. Yuborish shu oqimda bajariladi ({@code setExecutor(Runnable::run)}).
 */
@ExtendWith(MockitoExtension.class)
class TelegramServiceTest {

    @Mock
    TelegramBotClient bot;
    @Mock
    TelegramLinkRepository links;
    @Mock
    TelegramLinkTokenRepository tokens;
    @Mock
    UserRepository users;
    @Mock
    TelegramMutedTypeRepository mutes;
    @Mock
    TelegramItemMediaService media;
    @InjectMocks
    TelegramService service;

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final long CHAT = 555L;
    private final User user = User.builder().id(1L).username("pilot").displayName("Pilot <1>").role("USER").build();

    @BeforeEach
    void setUp() {
        service.setExecutor(Runnable::run);
        service.setBackupExecutor(Runnable::run);
    }

    private static JsonNode update(String text, String chatType) throws Exception {
        return JSON.readTree("""
                {"update_id":1,"message":{"message_id":2,"text":%s,
                 "from":{"id":555,"username":"tg_pilot","first_name":"Ivan","language_code":"ru"},
                 "chat":{"id":555,"type":"%s"}}}""".formatted(JSON.writeValueAsString(text), chatType));
    }

    private static TelegramLinkToken token(String raw, LocalDateTime expiresAt) {
        return TelegramLinkToken.builder().tokenHash(TelegramService.sha256(raw)).userId(1L).lang("uz").expiresAt(expiresAt).build();
    }

    // ------------------------------------------------------------------ havola

    @Test
    @DisplayName("createLink — t.me havolasi; bazada token emas, uning xeshi; eski havolalar o'chadi")
    void createLink() {
        when(bot.isEnabled()).thenReturn(true);
        when(bot.getMeUsername()).thenReturn(Optional.of("erz_online_uz_bot"));

        TelegramLinkDto dto = service.createLink(user, "de");

        assertThat(dto.url()).matches("https://t\\.me/erz_online_uz_bot\\?start=[A-Za-z0-9_-]{32}");
        String raw = dto.url().substring(dto.url().indexOf("start=") + 6);
        ArgumentCaptor<TelegramLinkToken> saved = ArgumentCaptor.forClass(TelegramLinkToken.class);
        verify(tokens).deleteByUserIdOrExpired(eq(1L), any());
        verify(tokens).save(saved.capture());
        assertThat(saved.getValue().getTokenHash()).isEqualTo(TelegramService.sha256(raw)).doesNotContain(raw);
        assertThat(saved.getValue().getLang()).isEqualTo("ru"); // noma'lum til -> standart
        assertThat(saved.getValue().getExpiresAt()).isAfter(LocalDateTime.now().plusMinutes(14));
    }

    @Test
    @DisplayName("createLink — bot sozlanmagan bo'lsa 503")
    void createLinkDisabled() {
        when(bot.isEnabled()).thenReturn(false);

        assertThatThrownBy(() -> service.createLink(user, "ru"))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
        verifyNoInteractions(tokens);
    }

    // ------------------------------------------------------------------ webhook

    @Test
    @DisplayName("/start <token> — chat akkauntga ulanadi, token o'chadi, tasdiq tokendagi tilda")
    void startLinks() throws Exception {
        String raw = "abcdefghijklmnopqrstuvwxyz012345";
        TelegramLinkToken t = token(raw, LocalDateTime.now().plusMinutes(5));
        when(links.findByChatId(CHAT)).thenReturn(Optional.empty());
        when(tokens.findById(TelegramService.sha256(raw))).thenReturn(Optional.of(t));
        when(users.findById(1L)).thenReturn(Optional.of(user));
        when(links.findById(1L)).thenReturn(Optional.empty());

        service.handleUpdate(update("/start " + raw, "private"));

        verify(tokens).delete(t);
        ArgumentCaptor<TelegramLink> saved = ArgumentCaptor.forClass(TelegramLink.class);
        verify(links).save(saved.capture());
        assertThat(saved.getValue().getUserId()).isEqualTo(1L);
        assertThat(saved.getValue().getChatId()).isEqualTo(CHAT);
        assertThat(saved.getValue().getUsername()).isEqualTo("tg_pilot");
        assertThat(saved.getValue().getLang()).isEqualTo("uz");
        verify(bot).sendMessage(eq(CHAT), contains("<b>Pilot &lt;1&gt;</b> akkauntiga ulandi"));
    }

    @Test
    @DisplayName("/start — muddati o'tgan yoki noma'lum token: ulanmaydi, xabar beriladi")
    void startExpired() throws Exception {
        String raw = "abcdefghijklmnopqrstuvwxyz012345";
        TelegramLinkToken t = token(raw, LocalDateTime.now().minusMinutes(1));
        when(links.findByChatId(CHAT)).thenReturn(Optional.empty());
        when(tokens.findById(TelegramService.sha256(raw))).thenReturn(Optional.of(t));

        service.handleUpdate(update("/start " + raw, "private"));

        verify(tokens).delete(t); // muddati o'tgan ham o'chiriladi
        verify(links, never()).save(any());
        verify(bot).sendMessage(eq(CHAT), contains("Ссылка устарела"));

        service.handleUpdate(update("/start bad!token", "private"));
        verify(tokens, never()).findById(TelegramService.sha256("bad!token"));
    }

    @Test
    @DisplayName("/start — chat boshqa akkauntga ulangan bo'lsa, o'sha bog'lanish o'chadi (flush bilan)")
    void startMovesChat() throws Exception {
        String raw = "abcdefghijklmnopqrstuvwxyz012345";
        TelegramLink old = TelegramLink.builder().userId(2L).chatId(CHAT).lang("ru").build();
        when(links.findByChatId(CHAT)).thenReturn(Optional.of(old));
        when(tokens.findById(TelegramService.sha256(raw))).thenReturn(Optional.of(token(raw, LocalDateTime.now().plusMinutes(5))));
        when(users.findById(1L)).thenReturn(Optional.of(user));
        when(links.findById(1L)).thenReturn(Optional.empty());

        service.handleUpdate(update("/start " + raw, "private"));

        var order = inOrder(links);
        order.verify(links).delete(old);
        order.verify(links).flush();
        order.verify(links).save(argThat(l -> l.getUserId() == 1L && l.getChatId() == CHAT));
    }

    @Test
    @DisplayName("/stop — bog'lanish o'chadi; ulanmagan chatga — tushuntirish")
    void stop() throws Exception {
        TelegramLink link = TelegramLink.builder().userId(1L).chatId(CHAT).lang("en").build();
        when(links.findByChatId(CHAT)).thenReturn(Optional.of(link));
        when(users.findById(1L)).thenReturn(Optional.of(user));

        service.handleUpdate(update("/stop", "private"));

        verify(links).delete(link);
        verify(bot).sendMessage(eq(CHAT), contains("disconnected from account"));

        when(links.findByChatId(CHAT)).thenReturn(Optional.empty());
        service.handleUpdate(update("/stop", "private"));
        verify(bot).sendMessage(eq(CHAT), contains("не подключён"));
    }

    @Test
    @DisplayName("guruh chatlari e'tiborsiz")
    void ignoresGroups() throws Exception {
        service.handleUpdate(update("/start abcdefghijklmnopqrstuvwxyz012345", "group"));

        verifyNoInteractions(links, tokens, bot);
    }

    @Test
    @DisplayName("webhook sarlavhasi — faqat to'g'ri kalit")
    void webhookSecret() {
        when(bot.webhookSecret()).thenReturn("s3cret");

        assertThat(service.isValidWebhookSecret("s3cret")).isTrue();
        assertThat(service.isValidWebhookSecret("wrong")).isFalse();
        assertThat(service.isValidWebhookSecret(null)).isFalse();
    }

    @Test
    @DisplayName("connect — bot nomi, webhook va buyruqlar menyusini ro'yxatdan o'tkazadi")
    void connectRegistersCommands() {
        when(bot.getMeUsername()).thenReturn(Optional.of("erz_online_uz_bot"));

        service.connect();

        verify(bot).getMeUsername();
        verify(bot).setMyCommands(argThat(c -> c.size() == 7), isNull());
        verify(bot).setMyCommands(argThat(c -> c.size() == 7), eq("uz"));
        verify(bot).setMyCommands(argThat(c -> c.size() == 7), eq("en"));
        verify(bot, never()).setWebhook(anyString(), anyString());
    }

    // ------------------------------------------------------------------ bildirishnomalar

    @Test
    @DisplayName("PRICE_ALERT — ulangan chatga foydalanuvchi tilida, saytga havola bilan")
    void priceAlertSent() {
        service.setPublicUrl("https://erz-online.uz/");
        when(bot.isEnabled()).thenReturn(true);
        when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("uz").build()));
        Notification n = Notification.builder().type(NotificationType.PRICE_ALERT).link("/market?base=b&item=Zircon")
                .params("{\"code\":\"Zircon\",\"nameUz\":\"Sirkon\",\"side\":\"bid\",\"direction\":\"above\","
                        + "\"threshold\":70,\"price\":72.5,\"baseId\":\"b\",\"hub\":\"Dia\"}")
                .build();

        service.onNotification(user, n);

        verify(bot).sendMessage(eq(CHAT), argThat(html -> html.contains("Sirkon: Xarid ≥ 70,00 ₣")
                && html.contains("href=\"https://erz-online.uz/market?base=b&amp;item=Zircon\"")));
    }

    @Test
    @DisplayName("CHAT_MENTION — kim eslatgani, xabar iqtibosi va saytga havola bilan")
    void chatMentionSent() {
        service.setPublicUrl("https://erz-online.uz");
        when(bot.isEnabled()).thenReturn(true);
        when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").build()));
        Notification n = Notification.builder().type(NotificationType.CHAT_MENTION).actorUsername("trader")
                .link("/").params("{\"text\":\"@pilot <b>продам</b> цирконий\"}").build();

        service.onNotification(user, n);

        verify(bot).sendMessage(eq(CHAT), argThat(html -> html.startsWith("💬 <b>trader</b> упомянул вас в чате")
                && html.contains("<blockquote>@pilot &lt;b&gt;продам&lt;/b&gt; цирконий</blockquote>")
                && html.endsWith("<a href=\"https://erz-online.uz/\">Открыть на сайте</a>")));
    }

    @Test
    @DisplayName("ACCESS_REQUEST_SUBMITTED — adminga arizalar sahifasi havolasi bilan")
    void accessRequestSent() {
        when(bot.isEnabled()).thenReturn(true);
        when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("uz").build()));

        service.onNotification(user, Notification.builder().type(NotificationType.ACCESS_REQUEST_SUBMITTED)
                .actorUsername("newbie").link("/admin/access-requests").build());

        // public-url berilmagan — havolasiz
        verify(bot).sendMessage(CHAT, "🛡 <b>newbie</b> admin huquqini so'radi");
    }

    @Test
    @DisplayName("noma'lum turdagi bildirishnoma yoki ulanmagan akkaunt — yuborilmaydi")
    void otherNotificationsSkipped() {
        when(bot.isEnabled()).thenReturn(true);
        service.onNotification(user, Notification.builder().type("SOMETHING_NEW").build());
        service.onNotification(user, Notification.builder().build());
        verifyNoInteractions(links);

        when(links.findById(1L)).thenReturn(Optional.empty());
        service.onNotification(user, Notification.builder().type(NotificationType.PRICE_ALERT).params("{}").build());
        verify(bot, never()).sendMessage(anyLong(), anyString());
    }

    @Test
    @DisplayName("bot bloklangan — bog'lanish o'chiriladi (faqat chat o'sha bo'lsa)")
    void blockedUnlinks() {
        when(bot.sendMessage(CHAT, "x")).thenReturn(TelegramBotClient.SendResult.BLOCKED);

        service.deliver(1L, CHAT, "x");

        verify(links).deleteByUserIdAndChatId(1L, CHAT);
    }

    @Test
    @DisplayName("sinov xabari — bloklangan bo'lsa 410 va bog'lanish o'chadi")
    void testMessageBlocked() {
        when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").build()));
        when(bot.sendMessage(eq(CHAT), contains("Тестовое сообщение"))).thenReturn(TelegramBotClient.SendResult.BLOCKED);

        assertThatThrownBy(() -> service.sendTest(user))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.GONE));
        verify(links).deleteByUserIdAndChatId(1L, CHAT);
    }

    // ------------------------------------------------------------------ o'chirilgan turlar

    private static TelegramMutedType mute(long id, String type) {
        return TelegramMutedType.builder().id(id).userId(1L).type(type).build();
    }

    @Test
    @DisplayName("o'chirilgan tur Telegram'ga ketmaydi, boshqasi ketadi")
    void mutedTypeSkipped() {
        when(bot.isEnabled()).thenReturn(true);
        when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("uz").build()));
        when(mutes.existsByUserIdAndType(1L, NotificationType.ACCESS_REQUEST_SUBMITTED)).thenReturn(true);

        service.onNotification(user, Notification.builder().type(NotificationType.ACCESS_REQUEST_SUBMITTED)
                .actorUsername("newbie").build());
        verify(bot, never()).sendMessage(anyLong(), anyString());

        service.onNotification(user, Notification.builder().type(NotificationType.CHAT_MENTION)
                .actorUsername("trader").params("{\"text\":\"hi\"}").build());
        verify(bot).sendMessage(eq(CHAT), contains("trader"));
    }

    @Test
    @DisplayName("holat — o'chirilgan turlar alifbo tartibida, ulanmagan bo'lsa ham; noma'lum tur chiqmaydi")
    void statusMutedTypes() {
        when(bot.isEnabled()).thenReturn(true);
        when(links.findById(1L)).thenReturn(Optional.empty());
        when(mutes.findByUserId(1L)).thenReturn(List.of(
                mute(1, NotificationType.ROUTE_ALERT), mute(2, "OLD_TYPE"), mute(3, NotificationType.CHAT_MENTION)));

        TelegramStatusDto dto = service.status(user);

        assertThat(dto.linked()).isFalse();
        assertThat(dto.mutedTypes()).containsExactly(NotificationType.CHAT_MENTION, NotificationType.ROUTE_ALERT);
    }

    @Test
    @DisplayName("setMuted — faqat farq yoziladi: chiqarilgani o'chadi, yangisi qo'shiladi")
    void setMutedDiff() {
        when(bot.isEnabled()).thenReturn(true);
        TelegramMutedType price = mute(1, NotificationType.PRICE_ALERT);
        TelegramMutedType chat = mute(2, NotificationType.CHAT_MENTION);
        when(mutes.findByUserId(1L)).thenReturn(List.of(price, chat),
                List.of(chat, mute(3, NotificationType.ROUTE_ALERT)));
        when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").build()));

        TelegramStatusDto dto = service.setMuted(user,
                List.of(NotificationType.CHAT_MENTION, NotificationType.ROUTE_ALERT, NotificationType.ROUTE_ALERT));

        verify(mutes).deleteAll(List.of(price));
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<TelegramMutedType>> saved = ArgumentCaptor.forClass(List.class);
        verify(mutes).saveAll(saved.capture());
        assertThat(saved.getValue()).singleElement().satisfies(m -> {
            assertThat(m.getUserId()).isEqualTo(1L);
            assertThat(m.getType()).isEqualTo(NotificationType.ROUTE_ALERT);
        });
        assertThat(dto.mutedTypes()).containsExactly(NotificationType.CHAT_MENTION, NotificationType.ROUTE_ALERT);
    }

    @Test
    @DisplayName("setMuted — noma'lum tur yoki ro'yxatsiz so'rov 400, hech narsa yozilmaydi")
    void setMutedInvalid() {
        assertThatThrownBy(() -> service.setMuted(user, List.of(NotificationType.PRICE_ALERT, "SOMETHING_NEW")))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        assertThatThrownBy(() -> service.setMuted(user, null))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        verifyNoInteractions(mutes);
    }

    // ------------------------------------------------------------------ backup

    @Test
    @DisplayName("sendBackup / sendBackupParts — bitta fayl va katta faylni qismlarga bo'lib yuboradi; xatolarda 400/410")
    void sendsAndSplitsBackup() throws Exception {
        Path file = Files.createTempFile("srv-bkp-", ".dump");
        try {
            Files.write(file, "ABCDEFGHIJ".getBytes()); // 10 bayt

            when(bot.isEnabled()).thenReturn(true);
            when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").build()));
            when(bot.sendDocument(eq(CHAT), eq(file), eq("db.dump"), eq("cap"))).thenReturn(TelegramBotClient.SendResult.OK);

            assertThat(service.sendBackup(user, file, "db.dump", "cap")).isEqualTo(1);

            // 4 baytdan bo'lganda 3 qism (.part00, .part01, .part02)
            List<String> names = new ArrayList<>();
            when(bot.sendDocument(eq(CHAT), any(Path.class), anyString(), anyString())).thenAnswer(inv -> {
                names.add(inv.getArgument(2));
                return TelegramBotClient.SendResult.OK;
            });
            assertThat(service.sendBackupParts(CHAT, 1L, file, "db.dump", "cap", 4L)).isEqualTo(3);
            assertThat(names).containsExactly("db.dump.part00", "db.dump.part01", "db.dump.part02");

            // Ulanmagan -> 400
            when(links.findById(1L)).thenReturn(Optional.empty());
            assertThatThrownBy(() -> service.sendBackup(user, file, "db.dump", "cap"))
                    .isInstanceOfSatisfying(ResponseStatusException.class,
                            e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));

            // Bloklangan -> bog'lanish o'chadi va 410
            when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").build()));
            when(bot.sendDocument(eq(CHAT), eq(file), eq("db.dump"), eq("cap"))).thenReturn(TelegramBotClient.SendResult.BLOCKED);
            assertThatThrownBy(() -> service.sendBackup(user, file, "db.dump", "cap"))
                    .isInstanceOfSatisfying(ResponseStatusException.class,
                            e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.GONE));
            verify(links).deleteByUserIdAndChatId(1L, CHAT);
        } finally {
            Files.deleteIfExists(file);
        }
    }

    @Test
    @DisplayName("sendBackupAsync — ulanmagan bo'lsa false, ulangan bo'lsa yuborib onComplete ni albatta chaqiradi")
    void sendsBackupAsyncAndAlwaysReleases() throws Exception {
        Path file = Files.createTempFile("srv-async-", ".dump");
        try {
            Files.writeString(file, "123");
            when(bot.isEnabled()).thenReturn(true);
            when(links.findById(1L)).thenReturn(Optional.empty());
            AtomicBoolean done = new AtomicBoolean(false);

            assertThat(service.sendBackupAsync(user, file, "db.dump", "cap", () -> done.set(true))).isFalse();
            assertThat(done.get()).isFalse();

            when(links.findById(1L)).thenReturn(Optional.of(TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").build()));
            when(bot.sendDocument(eq(CHAT), eq(file), eq("db.dump"), eq("cap"))).thenReturn(TelegramBotClient.SendResult.FAILED);
            assertThat(service.sendBackupAsync(user, file, "db.dump", "cap", () -> done.set(true))).isTrue();
            assertThat(done.get()).isTrue();
        } finally {
            Files.deleteIfExists(file);
        }
    }

    @Test
    @DisplayName("setImageMode — preview/photo/off saqlanadi; noma'lum rejim 400, ulanmagan 404")
    void setImageModeValidationAndSave() {
        when(bot.isEnabled()).thenReturn(true);
        TelegramLink link = TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").imageMode("preview").build();
        when(links.findById(1L)).thenReturn(Optional.of(link));
        when(mutes.findByUserId(1L)).thenReturn(List.of());

        TelegramStatusDto updated = service.setImageMode(user, "photo");
        assertThat(link.getImageMode()).isEqualTo("photo");
        assertThat(updated.imageMode()).isEqualTo("photo");

        assertThatThrownBy(() -> service.setImageMode(user, "gif"))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));

        when(links.findById(1L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.setImageMode(user, "off"))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
    }

    @Test
    @DisplayName("onNotification — preview/photo/off rejimlari va sendPhoto xatosida matn fallback")
    void notificationImageModes() {
        service.setPublicUrl("https://erz-online.uz");
        when(bot.isEnabled()).thenReturn(true);
        when(mutes.existsByUserIdAndType(1L, NotificationType.PRICE_ALERT)).thenReturn(false);

        Notification n = Notification.builder()
                .recipient(user)
                .type(NotificationType.PRICE_ALERT)
                .params("{\"code\":\"Borate\",\"side\":\"ask\",\"direction\":\"below\",\"threshold\":2000,\"price\":1900,\"hub\":\"Dia\"}")
                .link("/market?item=Borate")
                .build();

        // preview rejimi: link_preview_options bilan sendMessage
        when(links.findById(1L)).thenReturn(Optional.of(
                TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").imageMode("preview").build()));
        when(media.previewPath(List.of("Borate"))).thenReturn("/api/telegram/media/Borate.png");
        when(bot.sendMessage(eq(CHAT), anyString(), eq("https://erz-online.uz/api/telegram/media/Borate.png")))
                .thenReturn(TelegramBotClient.SendResult.OK);

        service.onNotification(user, n);
        verify(bot).sendMessage(eq(CHAT), contains("Borate"), eq("https://erz-online.uz/api/telegram/media/Borate.png"));

        // photo rejimi: sendPhoto; agar FAILED qaytsa -> prevyu bilan sendMessage fallback
        byte[] png = new byte[]{1, 2, 3};
        when(links.findById(1L)).thenReturn(Optional.of(
                TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").imageMode("photo").build()));
        when(media.renderPhotoStrip(List.of("Borate"))).thenReturn(png);
        when(bot.sendPhoto(eq(CHAT), eq(png), eq("item.png"), anyString()))
                .thenReturn(TelegramBotClient.SendResult.OK, TelegramBotClient.SendResult.FAILED);

        service.onNotification(user, n);
        verify(bot).sendPhoto(eq(CHAT), eq(png), eq("item.png"), contains("Borate"));

        service.onNotification(user, n);
        verify(bot, times(2)).sendMessage(eq(CHAT), contains("Borate"),
                eq("https://erz-online.uz/api/telegram/media/Borate.png"));

        // off rejimi: media chaqirilmaydi, oddiy sendMessage
        reset(bot, media);
        when(bot.isEnabled()).thenReturn(true);
        when(links.findById(1L)).thenReturn(Optional.of(
                TelegramLink.builder().userId(1L).chatId(CHAT).lang("ru").imageMode("off").build()));
        when(bot.sendMessage(eq(CHAT), anyString())).thenReturn(TelegramBotClient.SendResult.OK);

        service.onNotification(user, n);
        verifyNoInteractions(media);
        verify(bot).sendMessage(eq(CHAT), contains("Borate"));
    }
}
