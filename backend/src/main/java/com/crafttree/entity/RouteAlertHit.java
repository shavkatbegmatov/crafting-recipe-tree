package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Foydalanuvchiga xabar berilgan yo'l (item, qaysi habdan, qaysi habga). Bir yo'l haqida takror
 * xabar bo'lmasligi uchun: yo'l chegaradan tushsa qator o'chadi, uzoq tasdiqlanmasa qayta xabar
 * beriladi ({@code RouteAlertService}).
 */
@Entity
@Table(name = "route_alert_hits")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class RouteAlertHit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "item_key", nullable = false, length = 32)
    private String itemKey;

    @Column(name = "from_base", nullable = false, length = 64)
    private String fromBase;

    @Column(name = "to_base", nullable = false, length = 64)
    private String toBase;

    @Column(nullable = false)
    private Double profit;

    @Column(name = "notified_at", nullable = false)
    private LocalDateTime notifiedAt;

    /** Yo'l oxirgi marta chegaradan foydali deb ko'rilgan vaqt. */
    @Column(name = "seen_at", nullable = false)
    private LocalDateTime seenAt;
}
