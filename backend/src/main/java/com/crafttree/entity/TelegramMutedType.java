package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

/**
 * Foydalanuvchi Telegram'ga yubormaslikni tanlagan bildirishnoma turi. Saytdagi bildirishnoma
 * o'zgarmaydi — faqat Telegram nusxasi ketmaydi ({@code TelegramService.onNotification}).
 */
@Entity
@Table(name = "telegram_muted_types")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class TelegramMutedType {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    /** {@link NotificationType} qiymati. */
    @Column(nullable = false, length = 40)
    private String type;
}
