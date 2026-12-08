package com.crafttree.service;

import com.crafttree.dto.MarketTokenCreatedDto;
import com.crafttree.entity.MarketApiToken;
import com.crafttree.entity.Role;
import com.crafttree.entity.User;
import com.crafttree.repository.MarketApiTokenRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** {@link MarketTokenService}: token yaratish, tekshirish va bekor qilish. */
@ExtendWith(MockitoExtension.class)
class MarketTokenServiceTest {

    @Mock
    MarketApiTokenRepository repository;

    @InjectMocks
    MarketTokenService service;

    private static User user(long id, String role, boolean enabled) {
        return User.builder().id(id).username("u" + id).role(role).enabled(enabled).build();
    }

    private static MarketApiToken token(User owner, String raw) {
        return MarketApiToken.builder().id(5L).user(owner).name("pc")
                .tokenHash(MarketTokenService.hash(raw)).tokenPrefix(raw.substring(0, 11)).build();
    }

    @Test
    @DisplayName("create: tokenning o'zi emas, faqat xeshi saqlanadi; qiymat bir marta qaytadi")
    void createStoresHashOnly() {
        User admin = user(1, Role.ADMIN, true);
        when(repository.countByUserIdAndRevokedAtIsNull(1L)).thenReturn(0L);
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        MarketTokenCreatedDto created = service.create(admin, "  Uy kompyuteri ");

        ArgumentCaptor<MarketApiToken> saved = ArgumentCaptor.forClass(MarketApiToken.class);
        verify(repository).save(saved.capture());
        assertThat(created.token()).startsWith("erzm_").hasSizeGreaterThan(40);
        assertThat(saved.getValue().getTokenHash())
                .isEqualTo(MarketTokenService.hash(created.token()))
                .doesNotContain(created.token());
        assertThat(saved.getValue().getName()).isEqualTo("Uy kompyuteri");
        assertThat(created.token()).startsWith(saved.getValue().getTokenPrefix());
    }

    @Test
    @DisplayName("create: oddiy foydalanuvchi faqat admin ruxsat bersa token yaratadi")
    void createNeedsRecorderAccess() {
        User plain = user(7, Role.USER, true);
        assertThatThrownBy(() -> service.create(plain, "pc"))
                .isInstanceOf(AccessDeniedException.class)
                .hasMessage("MARKET_RECORDER_FORBIDDEN");
        verifyNoInteractions(repository);

        plain.setMarketRecorder(true);
        when(repository.countByUserIdAndRevokedAtIsNull(7L)).thenReturn(0L);
        when(repository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        assertThat(service.create(plain, "pc").token()).startsWith("erzm_");
    }

    @Test
    @DisplayName("canRecord: admin rol orqali, oddiy foydalanuvchi ruxsat bilan; bloklangan — hech qachon")
    void canRecord() {
        assertThat(MarketTokenService.canRecord(user(1, Role.ADMIN, true))).isTrue();
        assertThat(MarketTokenService.canRecord(user(2, Role.SUPER_ADMIN, true))).isTrue();
        User plain = user(3, Role.USER, true);
        assertThat(MarketTokenService.canRecord(plain)).isFalse();
        plain.setMarketRecorder(true);
        assertThat(MarketTokenService.canRecord(plain)).isTrue();
        plain.setEnabled(false);
        assertThat(MarketTokenService.canRecord(plain)).isFalse();
    }

    @Test
    @DisplayName("authenticate: ruxsat berilgan oddiy foydalanuvchining tokeni ishlaydi, ruxsat olinsa — 401")
    void authenticateRecorderUser() {
        String raw = "erzm_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG";
        User plain = user(4, Role.USER, true);
        plain.setMarketRecorder(true);
        when(repository.findByTokenHash(MarketTokenService.hash(raw))).thenReturn(Optional.of(token(plain, raw)));

        assertThat(service.authenticate(raw)).isSameAs(plain);
        plain.setMarketRecorder(false);
        assertUnauthorized(raw);
    }

    @Test
    @DisplayName("create: faol tokenlar limiti")
    void createLimit() {
        when(repository.countByUserIdAndRevokedAtIsNull(1L)).thenReturn((long) MarketTokenService.MAX_ACTIVE_TOKENS);
        assertThatThrownBy(() -> service.create(user(1, Role.ADMIN, true), "x"))
                .isInstanceOf(IllegalStateException.class);
        verify(repository, never()).save(any());
    }

    @Test
    @DisplayName("authenticate: to'g'ri token egasini qaytaradi va ishlatilgan vaqtini yozadi")
    void authenticateOk() {
        String raw = "erzm_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG";
        User admin = user(1, Role.SUPER_ADMIN, true);
        MarketApiToken t = token(admin, raw);
        when(repository.findByTokenHash(MarketTokenService.hash(raw))).thenReturn(Optional.of(t));

        assertThat(service.authenticate(raw)).isSameAs(admin);
        assertThat(t.getLastUsedAt()).isNotNull();
    }

    @Test
    @DisplayName("authenticate: bekor qilingan, bloklangan yoki recorder huquqi yo'q egasi — 401")
    void authenticateRejects() {
        String raw = "erzm_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG";

        MarketApiToken revoked = token(user(1, Role.ADMIN, true), raw);
        revoked.setRevokedAt(LocalDateTime.now());
        MarketApiToken demoted = token(user(2, Role.USER, true), raw);
        MarketApiToken disabled = token(user(3, Role.ADMIN, false), raw);

        for (MarketApiToken t : new MarketApiToken[]{revoked, demoted, disabled}) {
            when(repository.findByTokenHash(anyString())).thenReturn(Optional.of(t));
            assertUnauthorized(raw);
        }
        when(repository.findByTokenHash(anyString())).thenReturn(Optional.empty());
        assertUnauthorized(raw);
    }

    @Test
    @DisplayName("authenticate: sarlavha yo'q yoki formati noto'g'ri — bazaga murojaatsiz 401")
    void authenticateMalformed() {
        assertUnauthorized(null);
        assertUnauthorized("Bearer xyz");
        verifyNoInteractions(repository);
    }

    @Test
    @DisplayName("revoke: boshqa foydalanuvchining tokeni — 404")
    void revokeForeign() {
        MarketApiToken t = token(user(2, Role.ADMIN, true), "erzm_abcdefghijklmnop");
        when(repository.findById(5L)).thenReturn(Optional.of(t));

        assertThatThrownBy(() -> service.revoke(user(1, Role.ADMIN, true), 5L))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND));
        assertThat(t.getRevokedAt()).isNull();
    }

    @Test
    @DisplayName("revoke: o'z tokeni bekor qilinadi")
    void revokeOwn() {
        User admin = user(1, Role.ADMIN, true);
        MarketApiToken t = token(admin, "erzm_abcdefghijklmnop");
        when(repository.findById(5L)).thenReturn(Optional.of(t));

        service.revoke(admin, 5L);
        assertThat(t.getRevokedAt()).isNotNull();
    }

    private void assertUnauthorized(String raw) {
        assertThatThrownBy(() -> service.authenticate(raw))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(e -> assertThat(((ResponseStatusException) e).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED));
    }
}
