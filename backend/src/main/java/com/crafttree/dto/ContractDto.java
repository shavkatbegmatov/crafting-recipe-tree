package com.crafttree.dto;

import com.crafttree.entity.Contract;
import com.crafttree.entity.ContractRequirement;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;

/**
 * Kontrakt — frontend uchun. Talablar faqat item id bilan beriladi: nom va rasmni
 * frontend allaqachon yuklagan itemlar ro'yxatidan oladi (inventar kabi).
 */
public record ContractDto(
        Long id,
        String corporation,
        String title,
        String project,
        String referenceCode,
        BigDecimal reward,
        Instant deadline,
        String notes,
        /** Barcha talablar to'liq topshirilganmi. */
        boolean completed,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        List<ContractRequirementDto> requirements
) {

    public static ContractDto from(Contract c) {
        List<ContractRequirementDto> reqs = c.getRequirements().stream()
                .sorted(Comparator.comparing(ContractRequirement::getSortOrder)
                        .thenComparing(ContractRequirement::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .map(ContractRequirementDto::from)
                .toList();
        boolean completed = !reqs.isEmpty() && reqs.stream()
                .allMatch(r -> r.deliveredQuantity().compareTo(r.requiredQuantity()) >= 0);
        return new ContractDto(
                c.getId(),
                c.getCorporation(),
                c.getTitle(),
                c.getProject(),
                c.getReferenceCode(),
                c.getReward(),
                c.getDeadline(),
                c.getNotes(),
                completed,
                c.getCreatedAt(),
                c.getUpdatedAt(),
                reqs);
    }

    /** Bitta talab: item, kerakli va topshirilgan miqdor. */
    public record ContractRequirementDto(Long itemId, BigDecimal requiredQuantity, BigDecimal deliveredQuantity) {

        static ContractRequirementDto from(ContractRequirement r) {
            // getItem().getId() lazy proxy'ni yuklamaydi — qo'shimcha SELECT bo'lmaydi.
            return new ContractRequirementDto(r.getItem().getId(), r.getRequiredQuantity(), r.getDeliveredQuantity());
        }
    }
}
