package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Foydalanuvchining botlarni kuzatish sozlamasi: to'xtab qolish ({@code idleMinutes}),
 * trum to'lishi ({@code cargoKg}) va energiya tugashi ({@code lowEnergy}) bo'yicha bildirishnoma.
 */
@Entity
@Table(name = "bot_watches")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class BotWatch {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(nullable = false)
    private Boolean enabled;

    @Column(name = "idle_minutes")
    private Integer idleMinutes;

    @Column(name = "cargo_kg")
    private Double cargoKg;

    @Column(name = "low_energy", nullable = false)
    private Boolean lowEnergy;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    @PrePersist
    void prePersist() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) {
            createdAt = now;
        }
        updatedAt = now;
    }

    @PreUpdate
    void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
