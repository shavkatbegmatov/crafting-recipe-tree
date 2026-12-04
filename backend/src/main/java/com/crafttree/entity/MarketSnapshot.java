package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.time.Instant;
import java.time.LocalDateTime;

/**
 * Market order kitobining bir lahzadagi holati. Order'lar va har item bo'yicha eng yaxshi
 * narxlar ({@code market_orders}, {@code market_prices}) JDBC orqali yoziladi va o'qiladi —
 * ular ko'p qatorli, faqat ommaviy qo'shiladi.
 */
@Entity
@Table(name = "market_snapshots")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class MarketSnapshot {

    public static final String SOURCE_CAPTURE = "capture";
    public static final String SOURCE_SCREENSHOT = "screenshot";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "base_id", nullable = false)
    private MarketBase base;

    /** O'yinda kuzatilgan vaqt (UTC). */
    @Column(name = "captured_at", nullable = false)
    private Instant capturedAt;

    @Column(nullable = false, length = 16)
    private String source;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "uploaded_by")
    private User uploadedBy;

    @Column(length = 255)
    private String note;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @PrePersist
    void prePersist() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}
