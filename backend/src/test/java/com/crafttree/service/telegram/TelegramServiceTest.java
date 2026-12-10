package com.crafttree.service.telegram;

import com.crafttree.dto.TelegramLinkDto;
import com.crafttree.entity.Notification;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.TelegramLink;
import com.crafttree.entity.TelegramLinkToken;
import com.crafttree.entity.User;
import com.crafttree.repository.TelegramLinkRepository;
import com.crafttree.repository.TelegramLinkTokenRepository;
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

import java.time.LocalDateTime;
import java.util.Optional;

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
    @InjectMocks
    TelegramService service;

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final long CHAT = 555L;
    private final User user = User.builder().id(1L).username("pilot").displayName("Pilot <1>").role("USER").build();

    @BeforeEach
    void setUp() {
        service.setExecutor(Runnable::run);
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
}
