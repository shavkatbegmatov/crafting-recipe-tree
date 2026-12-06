package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Narx bildirishnomasi sharti: item, tomon (xaridorlar/sotuvchilar), yo'nalish (yuqori/past),
 * chegara narx va ixtiyoriy hab. Recorder snapshot yuborganda tekshiriladi
 * ({@code PriceAlertService#check}).
 * <p>
 * Shart bajarilsa bir marta xabar beriladi ({@code triggered}); narx chegaradan qaytsa yana
 * qurollanadi — har snapshotda takroriy bildirishnoma bo'lmaydi.
 */
@Entity
@Table(name = "price_alerts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PriceAlert {

    public static final String SIDE_BID = "bid";
    public static final String SIDE_ASK = "ask";
    public static final String ABOVE = "above";
    public static final String BELOW = "below";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "item_code", nullable = false, length = 32)
    private String itemCode;

    /** Solishtirish kaliti — {@code PriceAlertService#key}. */
    @Column(name = "item_key", nullable = false, length = 32)
    private String itemKey;

    @Column(nullable = false, length = 3)
    private String side;

    @Column(nullable = false, length = 5)
    private String direction;

    @Column(nullable = false)
    private Double threshold;

    /** Bitta hab; {@code null} — istalgan hab. */
    @Column(name = "base_id", length = 64)
    private String baseId;

    @Column(nullable = false)
    @Builder.Default
    private boolean triggered = false;

    @Column(name = "triggered_base_id", length = 64)
    private String triggeredBaseId;

    @Column(name = "last_triggered_at")
    private LocalDateTime lastTriggeredAt;

    @Column(name = "last_price")
    private Double lastPrice;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    void prePersist() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
