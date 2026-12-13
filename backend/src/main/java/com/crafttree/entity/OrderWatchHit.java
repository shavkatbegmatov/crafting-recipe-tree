package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Foydalanuvchiga xabar berilgan raqobat: shu hab, item va tomondagi orderidan yaxshiroq narx
 * qo'yilgan. Takror xabar bo'lmasligi uchun; order yana eng yaxshi bo'lsa qator o'chadi
 * ({@code OrderWatchService}).
 */
@Entity
@Table(name = "order_watch_hits")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OrderWatchHit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "base_id", nullable = false, length = 64)
    private String baseId;

    @Column(name = "item_key", nullable = false, length = 32)
    private String itemKey;

    /** {@code ask} — sotyapman, {@code bid} — sotib olyapman. */
    @Column(nullable = false, length = 3)
    private String side;

    @Column(name = "my_price", nullable = false)
    private Double myPrice;

    @Column(name = "rival_price", nullable = false)
    private Double rivalPrice;

    @Column(name = "notified_at", nullable = false)
    private LocalDateTime notifiedAt;
}
