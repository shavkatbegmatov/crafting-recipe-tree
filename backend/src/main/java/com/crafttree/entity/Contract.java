package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Foydalanuvchining o'yin kontrakti (masalan, MAREX korporatsiyasining
 * "Tormoznaya sektsiya" topshirig'i): qaysi itemdan qancha topshirish kerak,
 * mukofot va muddat.
 * <p>
 * Kontrakt SHAXSIY — o'yinda har o'yinchining kontraktlari har xil. U bitta o'yin
 * versiyasiga tegishli, chunki talablar shu versiyaning itemlariga ishora qiladi.
 */
@Entity
@Table(name = "user_contracts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Contract {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "game_version_id", nullable = false)
    private GameVersion gameVersion;

    /** Kontrakt beruvchi korporatsiya, masalan "MAREX". */
    @Column(length = 100)
    private String corporation;

    /** Topshiriq nomi, masalan "Tormoznaya sektsiya". */
    @Column(nullable = false, length = 200)
    private String title;

    /** Topshiriq tegishli loyiha, masalan "Gruzovaya katapulta". */
    @Column(length = 200)
    private String project;

    /** O'yindagi kontrakt raqami, masalan "18207/23". */
    @Column(name = "reference_code", length = 50)
    private String referenceCode;

    /** Mukofot (o'yin valyutasi, F). */
    @Column(precision = 14, scale = 2)
    private BigDecimal reward;

    /** Topshirish muddati — mutlaq vaqt (UTC). */
    @Column
    private Instant deadline;

    @Column(length = 500)
    private String notes;

    @OneToMany(mappedBy = "contract", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("sortOrder ASC, id ASC")
    @Builder.Default
    private List<ContractRequirement> requirements = new ArrayList<>();

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private LocalDateTime updatedAt;
}
