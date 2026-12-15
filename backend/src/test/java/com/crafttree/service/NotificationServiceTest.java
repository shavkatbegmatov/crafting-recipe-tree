package com.crafttree.service;

import com.crafttree.entity.Notification;
import com.crafttree.entity.User;
import com.crafttree.repository.NotificationRepository;
import com.crafttree.repository.UserRepository;
import com.crafttree.service.telegram.TelegramService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NotificationServiceTest {

    @Mock
    NotificationRepository notificationRepository;
    @Mock
    UserRepository userRepository;
    @Mock
    SimpMessagingTemplate messaging;
    @Mock
    TelegramService telegramService;
    @InjectMocks
    NotificationService service;

    private final User user = User.builder().id(1L).username("pilot").role("USER").build();

    @Test
    @DisplayName("list — tur va o'qilmagan filtrlarining 4 xil kombinatsiyasini to'g'ri repository metodiga yo'naltiradi")
    void filtersByTypesAndUnread() {
        Notification sample = Notification.builder().id(10L).recipient(user).type("ORDER_FILLED").build();
        PageImpl<Notification> page = new PageImpl<>(List.of(sample), PageRequest.of(0, 20), 1);

        when(notificationRepository.findByRecipientOrderByCreatedAtDesc(eq(user), any())).thenReturn(page);
        when(notificationRepository.findByRecipientAndReadFalseOrderByCreatedAtDesc(eq(user), any())).thenReturn(page);
        when(notificationRepository.findByRecipientAndTypeInOrderByCreatedAtDesc(eq(user), any(), any())).thenReturn(page);
        when(notificationRepository.findByRecipientAndReadFalseAndTypeInOrderByCreatedAtDesc(eq(user), any(), any())).thenReturn(page);

        assertThat(service.list(user, 0, 20).content()).hasSize(1);
        verify(notificationRepository).findByRecipientOrderByCreatedAtDesc(eq(user), any());

        assertThat(service.list(user, 0, 20, null, true).content()).hasSize(1);
        verify(notificationRepository).findByRecipientAndReadFalseOrderByCreatedAtDesc(eq(user), any());

        assertThat(service.list(user, 0, 20, List.of(" ORDER_FILLED ", "", "WALLET_INCOME"), false).content()).hasSize(1);
        verify(notificationRepository).findByRecipientAndTypeInOrderByCreatedAtDesc(eq(user), eq(List.of("ORDER_FILLED", "WALLET_INCOME")), any());

        assertThat(service.list(user, 0, 20, List.of("ORDER_FILLED"), true).content()).hasSize(1);
        verify(notificationRepository).findByRecipientAndReadFalseAndTypeInOrderByCreatedAtDesc(eq(user), eq(List.of("ORDER_FILLED")), any());
    }
}
