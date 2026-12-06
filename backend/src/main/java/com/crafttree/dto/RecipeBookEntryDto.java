package com.crafttree.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * Retseptlar kitobining bitta yozuvi: versiyadagi retsept ixcham ko'rinishda (faqat id va
 * miqdorlar). Mijoz butun daraxtni o'zi hisoblashi uchun — masalan, bozor narxlari bo'yicha
 * tannarx va foyda ({@code /profit} sahifasi).
 *
 * @param itemId           natija item
 * @param craftTimeSeconds 1 birlik yasash vaqti (sayt hisobidagidek: miqdorga ko'paytiriladi)
 * @param ingredients      1 birlik uchun kerak bo'lgan ingredientlar; item id bo'yicha tartiblangan
 */
public record RecipeBookEntryDto(Long itemId, int craftTimeSeconds, List<Ingredient> ingredients) {

    public record Ingredient(Long itemId, BigDecimal quantity) {
    }
}
