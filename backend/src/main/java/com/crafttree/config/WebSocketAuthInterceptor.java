package com.crafttree.config;

import com.crafttree.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;

/**
 * Intercepts STOMP CONNECT frames, validates the JWT token passed
 * in the "Authorization" header, and sets the authenticated user principal.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class WebSocketAuthInterceptor implements ChannelInterceptor {

    private static final String MARKET_TOPIC = "/topic/market";

    private final JwtService jwtService;
    private final UserRepository userRepository;

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);

        if (accessor != null && StompCommand.CONNECT.equals(accessor.getCommand())) {
            String authHeader = accessor.getFirstNativeHeader("Authorization");
            if (authHeader != null && authHeader.startsWith("Bearer ")) {
                String token = authHeader.substring(7);
                try {
                    String username = jwtService.extractUsername(token);
                    UserDetails user = userRepository.findByUsername(username).orElse(null);
                    // isEnabled() tekshiruvi REST'dagi JwtAuthFilter bilan izchil bo'lishi shart —
                    // aks holda bloklangan foydalanuvchi WebSocket (chat) orqali kira olaveradi.
                    if (user != null && user.isEnabled() && jwtService.isTokenValid(token, user)) {
                        UsernamePasswordAuthenticationToken auth =
                                new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
                        accessor.setUser(auth);
                        log.debug("WebSocket authenticated: {}", username);
                    }
                } catch (Exception e) {
                    log.warn("WebSocket JWT validation failed: {}", e.getMessage());
                }
            }
        }
        // Market narxlari REST'da faqat kirganlarga ochiq — jonli yangiliklari ham shunday
        if (accessor != null && StompCommand.SUBSCRIBE.equals(accessor.getCommand())
                && accessor.getDestination() != null && accessor.getDestination().startsWith(MARKET_TOPIC)
                && accessor.getUser() == null) {
            throw new AccessDeniedException("Market updates require login");
        }
        return message;
    }
}
