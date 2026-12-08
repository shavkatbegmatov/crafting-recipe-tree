package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Bir martalik ulash havolasi: {@code t.me/<bot>?start=<token>}. Token o'zi saqlanmaydi —
 * faqat SHA-256 xeshi, ishlatilgach yoki muddati o'tgach o'chiriladi.
 */
@Entity
@Table(name = "telegram_link_tokens")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TelegramLinkToken {

    @Id
    @Column(name = "token_hash", length = 64)
    private String tokenHash;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(nullable = false, length = 8)
    private String lang;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;
}
