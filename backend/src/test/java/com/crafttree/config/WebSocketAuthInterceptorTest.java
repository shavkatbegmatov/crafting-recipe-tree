package com.crafttree.config;

import com.crafttree.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

/** {@link WebSocketAuthInterceptor}: market jonli kanaliga faqat kirgan foydalanuvchi obuna bo'ladi. */
class WebSocketAuthInterceptorTest {

    private final WebSocketAuthInterceptor interceptor =
            new WebSocketAuthInterceptor(mock(JwtService.class), mock(UserRepository.class));

    private static Message<byte[]> subscribe(String destination, boolean loggedIn) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setDestination(destination);
        accessor.setSubscriptionId("sub-0");
        if (loggedIn) {
            accessor.setUser(new UsernamePasswordAuthenticationToken("ann", null, List.of()));
        }
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    @Test
    @DisplayName("mehmon /topic/market ga obuna bo'la olmaydi")
    void guestCannotSubscribeMarket() {
        assertThatThrownBy(() -> interceptor.preSend(subscribe("/topic/market", false), null))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("kirgan foydalanuvchi /topic/market ga obuna bo'ladi; boshqa kanallar o'zgarmagan")
    void loggedInSubscribes() {
        Message<byte[]> market = subscribe("/topic/market", true);
        assertThat(interceptor.preSend(market, null)).isSameAs(market);
        Message<byte[]> chat = subscribe("/topic/chat", false);
        assertThat(interceptor.preSend(chat, null)).isSameAs(chat);
    }
}
