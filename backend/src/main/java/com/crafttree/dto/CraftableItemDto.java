package com.crafttree.dto;

import com.crafttree.entity.CraftItem;
import com.crafttree.util.GameUnits;
import lombok.Builder;

import java.math.BigDecimal;
import java.util.List;

/**
 * Teskari qidiruv natijasi: foydalanuvchi materiallaridan yasash mumkin (yoki deyarli mumkin)
 * bo'lgan bitta item.
 */
@Builder
public record CraftableItemDto(
        Long resultItemId,
        String resultItemName,
        String resultItemNameUz,
        String resultItemNameEn,
        String resultItemNameUzCyr,
        String categoryCode,
        String imageUrl,
        /** Natija item o'yinda bormi; {@code false} — hali chiqmagan. */
        boolean inGame,
        /**
         * Natija item o'yinda dona bilan sanaladimi (aks holda kg) — {@code maxCraftable} birligi.
         * O'yin kodi bo'lmasa birlik noma'lum: {@code null}.
         */
        Boolean pieces,
        /** Mavjud materiallardan nechta birlik (dona yoki kg) yasash mumkin (0 — hozircha yetmaydi). */
        int maxCraftable,
        /** Kamida 1 dona to'liq yasaladimi. */
        boolean fullyCraftable,
        /** 0..1 — o'rtacha tayyorlik darajasi (har ingredient bo'yicha have/required, 1 dan oshmaydi). */
        double completeness,
        /** Retseptdagi jami ingredient turlari soni. */
        int totalIngredients,
        /** Yetishmayotgan ingredient turlari soni. */
        int missingCount,
        /** Yetishmayotgan ingredientlar (bo'sh bo'lsa — hammasi yetarli). */
        List<MissingMaterial> missing,
        /**
         * Bevosita yasab bo'lmasa: oraliq itemlarni ham inventardan yasab, nechta birlik yasash mumkin
         * (bulk craft yechimi bilan bir xil hisob). 0 — oraliqlar orqali ham yetmaydi; bevosita
         * yasaladigan itemda ham 0.
         */
        int chainCraftable,
        /** 1 birlik yasash uchun avval yasaladigan oraliq itemlar (avval yasalishi kerakligi birinchi). */
        List<ItemAmount> intermediates,
        /**
         * Oraliqlar orqali ham yasab bo'lmasa: 1 birlik uchun aslida yetishmaydigan xomashyo (oraliq
         * itemlar yasab olinadi deb hisoblangan; bulk craft yechimi bilan bir xil, butun songa
         * yuqoriga yaxlitlangan). Bevosita yoki oraliqlar orqali yasaladigan itemda bo'sh.
         */
        List<ItemAmount> rawShortfall
) {
    public static CraftableItemDto from(CraftItem item, int maxCraftable, boolean fully,
                                        double completeness, int totalIngredients, List<MissingMaterial> missing,
                                        int chainCraftable, List<ItemAmount> intermediates,
                                        List<ItemAmount> rawShortfall) {
        return CraftableItemDto.builder()
                .resultItemId(item.getId())
                .resultItemName(item.getName())
                .resultItemNameUz(item.getNameUz())
                .resultItemNameEn(item.getNameEn())
                .resultItemNameUzCyr(item.getNameUzCyr())
                .categoryCode(item.getCategory().getCode())
                .imageUrl(item.getImageUrl())
                .inGame(item.isInGame())
                .pieces(item.getGameCode() == null ? null : GameUnits.isPieces(item.getGameCode()))
                .maxCraftable(maxCraftable)
                .fullyCraftable(fully)
                .completeness(completeness)
                .totalIngredients(totalIngredients)
                .missingCount(missing.size())
                .missing(missing)
                .chainCraftable(chainCraftable)
                .intermediates(intermediates)
                .rawShortfall(rawShortfall)
                .build();
    }

    /** Item va miqdor — oraliq qadam yoki yetishmaydigan xomashyo (birligi: {@code pieces} — dona, aks holda kg). */
    @Builder
    public record ItemAmount(
            Long itemId,
            String name,
            String nameUz,
            String nameEn,
            String nameUzCyr,
            BigDecimal quantity,
            Boolean pieces
    ) {
        public static ItemAmount from(CraftItem item, BigDecimal quantity) {
            return ItemAmount.builder()
                    .itemId(item.getId())
                    .name(item.getName())
                    .nameUz(item.getNameUz())
                    .nameEn(item.getNameEn())
                    .nameUzCyr(item.getNameUzCyr())
                    .quantity(quantity)
                    .pieces(item.getGameCode() == null ? null : GameUnits.isPieces(item.getGameCode()))
                    .build();
        }
    }

    /** Yetishmayotgan ingredient: nechta kerak va foydalanuvchida nechta bor. */
    @Builder
    public record MissingMaterial(
            Long itemId,
            String name,
            String nameUz,
            String nameEn,
            String nameUzCyr,
            BigDecimal required,
            BigDecimal have
    ) {
        public static MissingMaterial from(CraftItem item, BigDecimal required, BigDecimal have) {
            return MissingMaterial.builder()
                    .itemId(item.getId())
                    .name(item.getName())
                    .nameUz(item.getNameUz())
                    .nameEn(item.getNameEn())
                    .nameUzCyr(item.getNameUzCyr())
                    .required(required)
                    .have(have)
                    .build();
        }
    }
}
