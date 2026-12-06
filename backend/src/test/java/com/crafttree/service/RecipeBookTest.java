package com.crafttree.service;

import com.crafttree.dto.RecipeBookEntryDto;
import com.crafttree.dto.RecipeBookEntryDto.Ingredient;
import com.crafttree.entity.GameVersion;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.RecipeIngredientRepository;
import com.crafttree.repository.RecipeRepository;
import com.crafttree.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

/**
 * {@link RecipeService#listForVersion}: retseptlar kitobi — skalyar qatorlardan har item uchun
 * bitta yozuv, barqaror tartib bilan.
 */
@ExtendWith(MockitoExtension.class)
class RecipeBookTest {

    @Mock RecipeRepository recipeRepository;
    @Mock RecipeIngredientRepository recipeIngredientRepository;
    @Mock CraftItemRepository craftItemRepository;
    @Mock UserRepository userRepository;
    @Mock GameVersionService gameVersionService;
    @InjectMocks RecipeService service;

    private static Object[] row(long item, Integer time, Long ingredient, String qty) {
        return new Object[]{item, time, ingredient, qty == null ? null : new BigDecimal(qty)};
    }

    @Test
    @DisplayName("qatorlar item bo'yicha guruhlanadi, item va ingredientlar id bo'yicha tartiblanadi")
    void groupsAndSorts() {
        GameVersion v = GameVersion.builder().id(3L).version("5.23.0").build();
        when(gameVersionService.resolveOrCurrent("5.23.0")).thenReturn(v);
        when(recipeRepository.findBookRowsByGameVersionId(3L)).thenReturn(List.of(
                row(20, 35, 7L, "0.9000"),
                row(10, 3, 5L, "2.0000"),
                row(20, 35, 4L, "0.1000"),
                row(10, 3, 1L, "1.0000"),
                // ingredientsiz retsept (LEFT JOIN) va vaqti yo'q retsept
                row(15, null, null, null)));

        List<RecipeBookEntryDto> book = service.listForVersion("5.23.0");

        assertThat(book).extracting(RecipeBookEntryDto::itemId).containsExactly(10L, 15L, 20L);
        assertThat(book.get(0).craftTimeSeconds()).isEqualTo(3);
        assertThat(book.get(0).ingredients()).containsExactly(
                new Ingredient(1L, new BigDecimal("1.0000")), new Ingredient(5L, new BigDecimal("2.0000")));
        assertThat(book.get(1).craftTimeSeconds()).isZero();
        assertThat(book.get(1).ingredients()).isEmpty();
        assertThat(book.get(2).ingredients()).extracting(Ingredient::itemId).containsExactly(4L, 7L);
    }

    @Test
    @DisplayName("noma'lum versiya — xato (400)")
    void unknownVersion() {
        when(gameVersionService.resolveOrCurrent("9.9.9"))
                .thenThrow(new IllegalArgumentException("Unknown game version: 9.9.9"));

        assertThatThrownBy(() -> service.listForVersion("9.9.9")).isInstanceOf(IllegalArgumentException.class);
    }
}
