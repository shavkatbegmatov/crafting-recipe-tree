package com.crafttree.service;

import com.crafttree.dto.CraftableItemDto;
import com.crafttree.dto.CraftableSearchRequest.MaterialEntry;
import com.crafttree.entity.Category;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.Recipe;
import com.crafttree.entity.RecipeIngredient;
import com.crafttree.repository.RecipeRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.groups.Tuple.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/** {@link CraftableSearchService}: "Nima yasay olaman?" natijalari tartibi. */
@ExtendWith(MockitoExtension.class)
class CraftableSearchServiceTest {

    @Mock RecipeRepository recipeRepository;
    @Mock GameVersionService gameVersionService;
    @InjectMocks CraftableSearchService service;

    private final GameVersion v = GameVersion.builder().id(2L).version("5.23.0").build();
    private final Category module = Category.builder().id(20L).code("MODULE").gameVersion(v).build();

    private CraftItem item(long id, String name, boolean inGame) {
        return CraftItem.builder().id(id).name(name).inGame(inGame).category(module).gameVersion(v).build();
    }

    private Recipe recipe(long id, CraftItem result, CraftItem ingredient, int quantity) {
        Recipe r = Recipe.builder().id(id).resultItem(result).gameVersion(v).build();
        r.getIngredients().add(RecipeIngredient.builder()
                .recipe(r).ingredientItem(ingredient).quantity(BigDecimal.valueOf(quantity)).build());
        return r;
    }

    @Test
    @DisplayName("o'yinda hali chiqmagan item, to'liq yasalsa ham, ro'yxat oxirida turadi")
    void unreleasedItemsGoLast() {
        CraftItem alumite = item(1L, "Alumite", true);
        CraftItem osmotic = item(2L, "Electro Osmotic", false);
        CraftItem block = item(3L, "Block", true);
        when(gameVersionService.resolveOrCurrent(any())).thenReturn(v);
        when(recipeRepository.findAllWithIngredientsByGameVersionId(2L)).thenReturn(List.of(
                recipe(10L, osmotic, alumite, 1),     // 10 dona yasaladi, lekin o'yinda yo'q
                recipe(11L, block, alumite, 20)));     // yetmaydi (10/20)

        List<CraftableItemDto> res = service.search(
                List.of(new MaterialEntry(1L, BigDecimal.TEN)), null);

        assertThat(res).extracting(CraftableItemDto::resultItemName, CraftableItemDto::inGame,
                        CraftableItemDto::fullyCraftable)
                .containsExactly(
                        tuple("Block", true, false),
                        tuple("Electro Osmotic", false, true));
    }

    @Test
    @DisplayName("natija birligi o'yin kodidan: dona yoki kg; kodsiz itemda noma'lum")
    void resultUnitFromGameCode() {
        CraftItem alumite = item(1L, "Alumite", true);
        CraftItem block = item(2L, "Block", true);
        block.setGameCode("Block");
        CraftItem plastic = item(3L, "Plastic", true);
        plastic.setGameCode("Plastic");
        CraftItem custom = item(4L, "Custom", true);
        when(gameVersionService.resolveOrCurrent(any())).thenReturn(v);
        when(recipeRepository.findAllWithIngredientsByGameVersionId(2L)).thenReturn(List.of(
                recipe(10L, block, alumite, 1),
                recipe(11L, plastic, alumite, 1),
                recipe(12L, custom, alumite, 1)));

        List<CraftableItemDto> res = service.search(
                List.of(new MaterialEntry(1L, BigDecimal.TEN)), null);

        assertThat(res).extracting(CraftableItemDto::resultItemName, CraftableItemDto::pieces)
                .containsExactlyInAnyOrder(
                        tuple("Block", true),
                        tuple("Plastic", false),
                        tuple("Custom", null));
    }
}
