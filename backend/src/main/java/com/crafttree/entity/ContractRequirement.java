package com.crafttree.entity;

import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

/**
 * Kontraktning bitta talabi: qaysi itemdan qancha kerak va qanchasi allaqachon
 * topshirilgan. Bir kontraktda bir item bir marta ({@code uq_contract_requirement_item}).
 */
@Entity
@Table(name = "user_contract_requirements")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ContractRequirement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contract_id", nullable = false)
    private Contract contract;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "craft_item_id", nullable = false)
    private CraftItem item;

    @Column(name = "required_quantity", nullable = false, precision = 14, scale = 4)
    private BigDecimal requiredQuantity;

    @Column(name = "delivered_quantity", nullable = false, precision = 14, scale = 4)
    private BigDecimal deliveredQuantity;

    @Column(name = "sort_order", nullable = false)
    private Integer sortOrder;
}
