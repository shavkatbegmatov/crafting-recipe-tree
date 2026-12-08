package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/**
 * Akkauntga bog'langan Telegram chati: bildirishnomalar (masalan, narx shartlari) shu chatga
 * ham yuboriladi. Bitta akkaunt — bitta chat va aksincha.
 */
@Entity
@Table(name = "telegram_links")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TelegramLink {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Column(name = "chat_id", nullable = false, unique = true)
    private Long chatId;

    @Column(length = 64)
    private String username;

    @Column(name = "first_name", length = 128)
    private String firstName;

    /** Xabarlar tili: ru, uz, uz-cyr, en. */
    @Column(nullable = false, length = 8)
    private String lang;

    @Column(name = "linked_at", nullable = false)
    private LocalDateTime linkedAt;
}
