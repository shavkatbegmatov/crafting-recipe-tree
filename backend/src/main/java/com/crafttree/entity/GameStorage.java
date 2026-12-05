package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

/**
 * O'yindagi bitta baza omborining oxirgi holati (recorder o'yin trafigidan yuboradi).
 * Har foydalanuvchi va baza uchun bitta yozuv — {@code uq_game_storage}.
 */
@Entity
@Table(name = "game_storages")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GameStorage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "base_id", nullable = false, length = 64)
    private String baseId;

    @Column(name = "base_name", length = 128)
    private String baseName;

    /** O'yinchining uy bazasi — inventar shu ombordan sinxronlanadi. */
    @Column(nullable = false)
    private boolean home;

    @Column(name = "captured_at", nullable = false)
    private Instant capturedAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;

    /** O'yin kodi → miqdor (kg). */
    @ElementCollection
    @CollectionTable(name = "game_storage_items", joinColumns = @JoinColumn(name = "storage_id"))
    @MapKeyColumn(name = "item_code", length = 32)
    @Column(name = "amount_kg", nullable = false, precision = 16, scale = 2)
    @Builder.Default
    private Map<String, BigDecimal> items = new HashMap<>();
}
