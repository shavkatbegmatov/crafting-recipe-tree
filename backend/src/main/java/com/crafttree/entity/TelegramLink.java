package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.Locale;
import java.util.Set;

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

    public static final String IMAGE_OFF = "off";
    public static final String IMAGE_PREVIEW = "preview";
    public static final String IMAGE_PHOTO = "photo";
    public static final Set<String> IMAGE_MODES = Set.of(IMAGE_OFF, IMAGE_PREVIEW, IMAGE_PHOTO);

    /** Noma'lum yoki null rejimda standart {@code preview} qaytariladi. */
    public static String normalizeImageMode(String mode) {
        if (mode == null) {
            return IMAGE_PREVIEW;
        }
        String norm = mode.strip().toLowerCase(Locale.ROOT);
        return IMAGE_MODES.contains(norm) ? norm : IMAGE_PREVIEW;
    }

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

    /** Material rasmlarini ko'rsatish rejimi: preview, photo yoki off. */
    @Builder.Default
    @Column(name = "image_mode", nullable = false, length = 16)
    private String imageMode = IMAGE_PREVIEW;

    @Column(name = "linked_at", nullable = false)
    private LocalDateTime linkedAt;
}
