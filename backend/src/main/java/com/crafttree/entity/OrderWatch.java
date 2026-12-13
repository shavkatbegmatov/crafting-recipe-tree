package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * O'yindagi orderlarimni kuzatish: foydalanuvchiga bitta, o'yindagi niki bilan. Recorder snapshot
 * yuborganda shu nikdagi orderlar raqobati tekshiriladi ({@code OrderWatchService#check}).
 */
@Entity
@Table(name = "order_watches")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OrderWatch {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    /** O'yindagi nik — order kitobidagi egasi nomi bilan solishtiriladi (katta-kichik harf farqsiz). */
    @Column(nullable = false, length = 64)
    private String nick;

    /** Raqobat haqida bildirishnoma yuborilsinmi. */
    @Column(nullable = false)
    private Boolean notify;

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
