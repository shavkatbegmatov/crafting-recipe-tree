package com.crafttree.service;

import com.crafttree.dto.MarketTokenCreatedDto;
import com.crafttree.dto.MarketTokenDto;
import com.crafttree.entity.MarketApiToken;
import com.crafttree.entity.Role;
import com.crafttree.entity.User;
import com.crafttree.repository.MarketApiTokenRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;

/**
 * Market recorder'i uchun API tokenlar.
 * <p>
 * Tokenni foydalanuvchi o'zi uchun yaratadi — agar recorder huquqi bo'lsa ({@link #canRecord}):
 * admin va super-admin'da u doim bor, oddiy foydalanuvchiga admin beradi. Token faqat recorder
 * yuboradigan ma'lumot uchun ishlaydi (narxlar, hab nomlari, xarita — umumiy; ombor va botlar —
 * token egasiniki). Egasi bloklansa yoki huquqi olinsa, tokenlari ham darhol ishlamay qoladi —
 * huquq har so'rovda tekshiriladi.
 */
@Service
@RequiredArgsConstructor
public class MarketTokenService {

    static final String TOKEN_PREFIX = "erzm_";
    static final int MAX_ACTIVE_TOKENS = 10;
    /** "Oxirgi ishlatilgan" vaqti shu aniqlikda yangilanadi. */
    static final java.time.Duration LAST_USED_PRECISION = java.time.Duration.ofMinutes(1);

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
        if (!canRecord(user)) {
            throw new AccessDeniedException("MARKET_RECORDER_FORBIDDEN");
        }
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
     * @throws ResponseStatusException 401 — token yo'q/noto'g'ri/bekor qilingan yoki egasining
     *                                 recorder huquqi endi yo'q
     */
    @Transactional
    public User authenticate(String rawToken) {
        return authenticateRecorder(rawToken).owner();
    }

    /** Tekshirilgan recorder: qaysi token (bir foydalanuvchining bir nechta kompyuteri bo'lishi mumkin) va egasi. */
    public record RecorderAuth(Long tokenId, String tokenName, User owner) {
    }

    /**
     * {@link #authenticate} kabi, lekin tokenning o'zini ham qaytaradi — recorder holati
     * (heartbeat) har kompyuter uchun alohida kuzatiladi.
     */
    @Transactional
    public RecorderAuth authenticateRecorder(String rawToken) {
        if (rawToken == null || !rawToken.startsWith(TOKEN_PREFIX) || rawToken.length() > 128) {
            throw unauthorized();
        }
        MarketApiToken token = tokenRepository.findByTokenHash(hash(rawToken.trim()))
                .orElseThrow(MarketTokenService::unauthorized);
        User owner = token.getUser();
        if (!token.isActive() || !canRecord(owner)) {
            throw unauthorized();
        }
        // Botlar joyi har necha soniyada keladi — vaqt daqiqasiga bir marta yozilsin (ortiqcha UPDATE'siz)
        LocalDateTime now = LocalDateTime.now();
        if (token.getLastUsedAt() == null || token.getLastUsedAt().isBefore(now.minus(LAST_USED_PRECISION))) {
            token.setLastUsedAt(now);
        }
        return new RecorderAuth(token.getId(), token.getName(), owner);
    }

    static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Recorder huquqi: faol akkaunt va admin (yoki undan yuqori) yoki admin ruxsat bergan foydalanuvchi.
     */
    public static boolean canRecord(User u) {
        return u.isEnabled() && (u.isMarketRecorder() || isAdminOrAbove(u));
    }

    private static boolean isAdminOrAbove(User u) {
        return Role.ADMIN.equals(u.getRole()) || Role.SUPER_ADMIN.equals(u.getRole());
    }

    private static ResponseStatusException unauthorized() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "INVALID_MARKET_TOKEN");
    }

    private static MarketTokenDto toDto(MarketApiToken t) {
        return new MarketTokenDto(t.getId(), t.getName(), t.getTokenPrefix(),
                instant(t.getCreatedAt()), instant(t.getLastUsedAt()), instant(t.getRevokedAt()), null);
    }

    /** Vaqt JVM soat mintaqasida yozilgan — brauzerga mintaqasiz LocalDateTime emas, aniq lahza. */
    private static Instant instant(LocalDateTime t) {
        return t == null ? null : t.atZone(ZoneId.systemDefault()).toInstant();
    }
}
