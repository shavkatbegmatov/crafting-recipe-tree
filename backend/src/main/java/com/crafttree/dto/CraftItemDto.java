package com.crafttree.dto;

import lombok.*;

import java.util.List;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CraftItemDto {
    private Long id;
    private String name;
    private String nameUz;
    private String nameEn;
    private String nameUzCyr;
    private String description;
    private String descriptionUz;
    private String descriptionEn;
    private String descriptionUzCyr;
    private String categoryCode;
    private String categoryNameRu;
    private String categoryNameUz;
    private String categoryNameEn;
    private String categoryNameUzCyr;
    private Integer craftTimeSeconds;
    private String imageUrl;
    /** O'yindagi kodi (masalan {@code WasteRock}); bog'lanmagan itemda null. */
    private String gameCode;
    /**
     * O'yinda dona bilan sanaladimi (bloklar, butlovchilar, modullar); aks holda kg.
     * O'yin kodidan olinadi ({@link com.crafttree.util.GameUnits}); kodsiz itemda false.
     */
    private boolean pieces;
    /** O'yinda bormi; {@code false} — qoidalarda bor, lekin hali chiqmagan. */
    @Builder.Default
    private boolean inGame = true;
    private List<TagDto> tags;
    private List<RecipeIngredientDto> ingredients;
}
