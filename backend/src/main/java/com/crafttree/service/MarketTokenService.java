package com.crafttree.service;

import com.crafttree.dto.MarketTokenCreatedDto;
import com.crafttree.dto.MarketTokenDto;
import com.crafttree.entity.MarketApiToken;
import com.crafttree.entity.Role;
import com.crafttree.entity.User;
import com.crafttree.repository.MarketApiTokenRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;

/**
 * Market recorder'i uchun API tokenlar.
 * <p>
 * Token faqat admin (yoki undan yuqori) tomonidan o'zi uchun yaratiladi va narx yuborish
 * ({@code POST /api/market/snapshots}) uchungina ishlaydi. Egasi bloklansa yoki admin
 * huquqidan mahrum bo'lsa, tokenlari ham darhol ishlamay qoladi — rol har so'rovda tekshiriladi.
 */
@Service
@RequiredArgsConstructor
public class MarketTokenService {

    static final String TOKEN_PREFIX = "erzm_";
    static final int MAX_ACTIVE_TOKENS = 10;

    private static final SecureRandom RANDOM = new SecureRandom();

    private final MarketApiTokenRepository tokenRepository;

    @Transactional(readOnly = true)
    public List<MarketTokenDto> list(User user) {
        return tokenRepository.findByUserIdOrderByCreatedAtDesc(user.getId()).stream()
                .map(MarketTokenService::toDto)
                .toList();
    }

    @Transactional
    public MarketTokenCreatedDto create(User user, String name) {
        if (tokenRepository.countByUserIdAndRevokedAtIsNull(user.getId()) >= MAX_ACTIVE_TOKENS) {
            throw new IllegalStateException("MARKET_TOKEN_LIMIT");
        }
        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        String token = TOKEN_PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(raw);

        MarketApiToken saved = tokenRepository.save(MarketApiToken.builder()
                .user(user)
                .name(name.trim())
                .tokenHash(hash(token))
                .tokenPrefix(token.substring(0, TOKEN_PREFIX.length() + 6))
                .build());
        return new MarketTokenCreatedDto(toDto(saved), token);
    }

    @Transactional
    public void revoke(User user, Long id) {
        MarketApiToken token = tokenRepository.findById(id)
                .filter(t -> t.getUser().getId().equals(user.getId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "MARKET_TOKEN_NOT_FOUND"));
        if (token.getRevokedAt() == null) {
            token.setRevokedAt(LocalDateTime.now());
        }
    }

    /**
     * Recorder yuborgan tokenni tekshiradi va egasini qaytaradi.
     *
     * @throws ResponseStatusException 401 — token yo'q/noto'g'ri/bekor qilingan yoki egasi
     *                                 endi admin emas
     */
    @Transactional
    public User authenticate(String rawToken) {
        if (rawToken == null || !rawToken.startsWith(TOKEN_PREFIX) || rawToken.length() > 128) {
            throw unauthorized();
        }
        MarketApiToken token = tokenRepository.findByTokenHash(hash(rawToken.trim()))
                .orElseThrow(MarketTokenService::unauthorized);
        User owner = token.getUser();
        if (!token.isActive() || !owner.isEnabled() || !isAdminOrAbove(owner)) {
            throw unauthorized();
        }
        token.setLastUsedAt(LocalDateTime.now());
        return owner;
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static boolean isAdminOrAbove(User u) {
        return Role.ADMIN.equals(u.getRole()) || Role.SUPER_ADMIN.equals(u.getRole());
    }

    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "INVALID_MARKET_TOKEN");
    }

    private static MarketTokenDto toDto(MarketApiToken t) {
        return new MarketTokenDto(t.getId(), t.getName(), t.getTokenPrefix(),
                t.getCreatedAt(), t.getLastUsedAt(), t.getRevokedAt());
    }
}
