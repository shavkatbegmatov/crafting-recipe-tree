package com.crafttree.service;

import com.crafttree.dto.NotificationDto;
import com.crafttree.dto.PagedResponse;
import com.crafttree.entity.Notification;
import com.crafttree.entity.Role;
import com.crafttree.entity.User;
import com.crafttree.repository.NotificationRepository;
import com.crafttree.repository.UserRepository;
import com.crafttree.service.telegram.TelegramService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Bildirishnomalarni yaratish, yetkazish va o'qish biznes-mantiqi.
 * <p>
 * Har bir bildirishnoma DB'ga saqlanadi (tarix/offline) va shu zahoti egasining shaxsiy
 * STOMP kanaliga ({@code /user/queue/notifications}) yuboriladi.
 */
@Service
@RequiredArgsConstructor
public class NotificationService {

    /** Eganing shaxsiy STOMP kanali (Spring {@code /user} prefiksi bilan birga). */
    public static final String USER_QUEUE = "/queue/notifications";

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final SimpMessagingTemplate messaging;
    private final TelegramService telegramService;

    // ── Yaratish / yetkazish ──

    /** Bitta foydalanuvchiga bildirishnoma: DB'ga saqlaydi va real-vaqtda push qiladi. */
    @Transactional
    public void notifyUser(User recipient, String type, String actorUsername, String link) {
        notifyUser(recipient, type, actorUsername, link, null);
    }

    /** Parametrli bildirishnoma ({@code params} — JSON matn, frontend i18n o'qiydi). */
    @Transactional
    public void notifyUser(User recipient, String type, String actorUsername, String link, String params) {
        Notification n = Notification.builder()
                .recipient(recipient)
                .type(type)
                .actorUsername(actorUsername)
                .link(link)
                .params(params)
                .build();
        notificationRepository.save(n);
        messaging.convertAndSendToUser(recipient.getUsername(), USER_QUEUE, NotificationDto.from(n));
        // Akkauntga Telegram ulangan bo'lsa — u yerga ham (commit'dan keyin, alohida oqimda)
        telegramService.onNotification(recipient, n);
    }

    /** Barcha super-adminlarga bir xil bildirishnoma (masalan, yangi ariza keldi). */
    @Transactional
    public void notifySuperAdmins(String type, String actorUsername, String link) {
        for (User admin : userRepository.findByRole(Role.SUPER_ADMIN)) {
            notifyUser(admin, type, actorUsername, link);
        }
    }

    // ── O'qish / belgilash ──

    @Transactional(readOnly = true)
    public PagedResponse<NotificationDto> list(User recipient, int page, int size) {
        return list(recipient, page, size, null, false);
    }

    @Transactional(readOnly = true)
    public PagedResponse<NotificationDto> list(User recipient, int page, int size, List<String> types, boolean unreadOnly) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
        List<String> cleanTypes = types == null ? List.of()
                : types.stream().filter(t -> t != null && !t.isBlank()).map(String::trim).distinct().toList();
        Page<Notification> result;
        if (!cleanTypes.isEmpty()) {
            result = unreadOnly
                    ? notificationRepository.findByRecipientAndReadFalseAndTypeInOrderByCreatedAtDesc(recipient, cleanTypes, pageable)
                    : notificationRepository.findByRecipientAndTypeInOrderByCreatedAtDesc(recipient, cleanTypes, pageable);
        } else {
            result = unreadOnly
                    ? notificationRepository.findByRecipientAndReadFalseOrderByCreatedAtDesc(recipient, pageable)
                    : notificationRepository.findByRecipientOrderByCreatedAtDesc(recipient, pageable);
        }
        return PagedResponse.from(result, NotificationDto::from);
    }

    @Transactional(readOnly = true)
    public long unreadCount(User recipient) {
        return notificationRepository.countByRecipientAndReadFalse(recipient);
    }

    /** Bitta bildirishnomani o'qilgan deb belgilaydi (faqat egasi). Topilmasa — jimgina o'tadi. */
    @Transactional
    public void markRead(Long id, User recipient) {
        notificationRepository.findByIdAndRecipient(id, recipient).ifPresent(n -> {
            n.setRead(true);
            notificationRepository.save(n);
        });
    }

    @Transactional
    public void markAllRead(User recipient) {
        notificationRepository.markAllRead(recipient);
    }
}
