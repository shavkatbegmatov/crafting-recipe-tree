package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

/**
 * Foydalanuvchiga yuborilgan bot ogohlantirishi ({@code idle}, {@code cargo}, {@code energy}).
 * Holat normallashguncha takror xabar yuborilmasligi uchun saqlanadi ({@code BotWatchService}).
 */
@Entity
@Table(name = "bot_watch_hits")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BotWatchHit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "bot_id", nullable = false)
    private UUID botId;

    /** {@code idle}, {@code cargo} yoki {@code energy}. */
    @Column(nullable = false, length = 16)
    private String kind;

    @Column(name = "notified_at", nullable = false)
    private LocalDateTime notifiedAt;
}
