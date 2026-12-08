package com.crafttree.service;

import com.crafttree.dto.AdminUserDto;
import com.crafttree.entity.AuditAction;
import com.crafttree.entity.Role;
import com.crafttree.entity.User;
import com.crafttree.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** {@link UserAdminService#updateMarketRecorder}: market recorder huquqini berish va olish. */
@ExtendWith(MockitoExtension.class)
class UserAdminMarketRecorderTest {

    @Mock
    UserRepository userRepository;

    @Mock
    PasswordEncoder passwordEncoder;

    @Mock
    AuditService auditService;

    @InjectMocks
    UserAdminService service;

    private static User user(long id, String role) {
        return User.builder().id(id).username("u" + id).role(role).build();
    }

    @Test
    @DisplayName("admin oddiy foydalanuvchiga huquq beradi va oladi — har biri audit jurnaliga yoziladi")
    void grantAndRevoke() {
        User admin = user(1, Role.ADMIN);
        User player = user(2, Role.USER);
        when(userRepository.findById(2L)).thenReturn(Optional.of(player));

        AdminUserDto granted = service.updateMarketRecorder(2L, true, admin);
        assertThat(granted.marketRecorder()).isTrue();
        assertThat(player.isMarketRecorder()).isTrue();
        verify(auditService).log(eq(AuditAction.PERMISSION_CHANGE), eq("USER"), eq(2L), contains("berildi"));

        service.updateMarketRecorder(2L, false, admin);
        assertThat(player.isMarketRecorder()).isFalse();
        verify(auditService).log(eq(AuditAction.PERMISSION_CHANGE), eq("USER"), eq(2L), contains("olindi"));
        verify(userRepository, times(2)).save(player);
    }

    @Test
    @DisplayName("holat o'zgarmasa — saqlanmaydi va auditga yozilmaydi")
    void unchanged() {
        User player = user(2, Role.USER);
        when(userRepository.findById(2L)).thenReturn(Optional.of(player));

        service.updateMarketRecorder(2L, false, user(1, Role.ADMIN));

        verify(userRepository, never()).save(any());
        verifyNoInteractions(auditService);
    }

    @Test
    @DisplayName("admin boshqa admin huquqini o'zgartira olmaydi")
    void adminCannotManageAdmin() {
        when(userRepository.findById(3L)).thenReturn(Optional.of(user(3, Role.ADMIN)));

        assertThatThrownBy(() -> service.updateMarketRecorder(3L, true, user(1, Role.ADMIN)))
                .isInstanceOf(AccessDeniedException.class);
        verify(auditService, never()).log(anyString(), anyString(), any(), anyString());
    }
}
