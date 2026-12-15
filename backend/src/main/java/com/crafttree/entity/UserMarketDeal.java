package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Foydalanuvchining o'yin bozoridagi xarid/sotuv bitimlari tarixi ({@code NotificationMarketDeals},
 * snapshot farqi yoki qo'lda kiritilgan yozuv).
 */
@Entity
@Table(name = "user_market_deals")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserMarketDeal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "order_id", length = 64)
    private String orderId;

    @Column(name = "base_id", length = 64)
    private String baseId;

    @Column(name = "base_name", length = 128)
    private String baseName;

    @Column(name = "item_code", nullable = false, length = 64)
    private String itemCode;

    @Column(nullable = false, length = 8)
    private String side;

    @Column(nullable = false)
    private double qty;

    @Column(nullable = false)
    private double price;

    @Column(nullable = false)
    private double total;

    @Column(nullable = false)
    @Builder.Default
    private double cashback = 0.0;

    private Double balance;

    @Column(nullable = false)
    @Builder.Default
    private boolean exact = true;

    @Column(nullable = false)
    @Builder.Default
    private boolean manual = false;

    @Column(length = 255)
    private String note;

    @Column(name = "dealt_at", nullable = false)
    private LocalDateTime dealtAt;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    void prePersist() {
        LocalDateTime now = LocalDateTime.now();
        if (dealtAt == null) {
            dealtAt = now;
        }
        if (createdAt == null) {
            createdAt = now;
        }
    }
}
