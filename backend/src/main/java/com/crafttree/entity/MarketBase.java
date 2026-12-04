package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * O'yindagi hab (market joylashgan baza). {@code id} — o'yin UUID'si yoki hali aniqlanmagan
 * hab uchun vaqtinchalik kalit ({@code pending:...}); recorder yuboradi.
 */
@Entity
@Table(name = "market_bases")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MarketBase {

    @Id
    @Column(length = 64)
    private String id;

    @Column(length = 128)
    private String name;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    void prePersist() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
