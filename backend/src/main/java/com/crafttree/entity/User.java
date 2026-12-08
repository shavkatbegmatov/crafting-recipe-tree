package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User implements UserDetails {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(unique = true, nullable = false, length = 50)
    private String username;

    @Column(name = "password_hash", nullable = false)
    private String passwordHash;

    @Column(nullable = false, length = 20)
    private String role;

    /** Akkaunt faolligi. false bo'lsa — bloklangan: login ham, JWT ham qabul qilinmaydi. */
    @Column(nullable = false)
    @Builder.Default
    private boolean enabled = true;

    /** Sahifa kontenti kengligi sozlamasi: CENTERED (markaz) yoki FULL (to'liq). */
    @Column(name = "layout_width", nullable = false, length = 20)
    @Builder.Default
    private String layoutWidth = LayoutWidth.CENTERED;

    @Column(name = "display_name", length = 50)
    private String displayName;

    @Column(name = "referral_code", unique = true, nullable = false, length = 12)
    private String referralCode;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "referred_by")
    private User referredBy;

    /**
     * Market recorder'i bilan ma'lumot yuborishga admin bergan ruxsat. Admin va super-admin'da
     * bu huquq rol orqali doim bor (qarang: {@code MarketTokenService#canRecord}).
     */
    @Column(name = "market_recorder", nullable = false)
    @Builder.Default
    private boolean marketRecorder = false;

    /** Chatda yozish taqiqlangan muddat. null yoki o'tmishdagi sana — yozishi mumkin. */
    @Column(name = "chat_muted_until")
    private LocalDateTime chatMutedUntil;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @PrePersist
    void prePersist() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + role));
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public boolean isAccountNonExpired() { return true; }

    @Override
    public boolean isAccountNonLocked() { return true; }

    @Override
    public boolean isCredentialsNonExpired() { return true; }

    @Override
    public boolean isEnabled() { return enabled; }
}
