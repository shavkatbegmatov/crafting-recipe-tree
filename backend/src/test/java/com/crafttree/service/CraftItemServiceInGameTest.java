package com.crafttree.service;

import com.crafttree.dto.UpdateItemRequest;
import com.crafttree.dto.UsedInDto;
import com.crafttree.entity.Category;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.Recipe;
import com.crafttree.entity.RecipeIngredient;
import com.crafttree.repository.CategoryRepository;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.CraftLogRepository;
import com.crafttree.repository.FavoriteRepository;
import com.crafttree.repository.InventoryRepository;
import com.crafttree.repository.RecipeIngredientRepository;
import com.crafttree.repository.RecipeRepository;
import com.crafttree.repository.TagRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * {@link CraftItemService}: "o'yinda bor" belgisi ({@code in_game}).
 * <p>
 * Qoidalarda bor, lekin o'yinda hali chiqmagan itemlar saytda ajratib ko'rsatiladi —
 * belgi DTO'larga yetib borishi va admin tahririda o'zgarishi shart.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class CraftItemServiceInGameTest {

    @Mock CraftItemRepository craftItemRepository;
    @Mock CategoryRepository categoryRepository;
    @Mock RecipeIngredientRepository recipeIngredientRepository;
    @Mock RecipeRepository recipeRepository;
    @Mock GameVersionService gameVersionService;
    @Mock TagRepository tagRepository;
    @Mock FavoriteRepository favoriteRepository;
    @Mock InventoryRepository inventoryRepository;
    @Mock CraftLogRepository craftLogRepository;
    @Mock AuditService auditService;
    @InjectMocks CraftItemService service;

    GameVersion v;
    Category module;

    @BeforeEach
    void setUp() {
        v = GameVersion.builder().id(2L).version("5.23.0").build();
        module = Category.builder().id(20L).code("MODULE").nameRu("Модуль").gameVersion(v).build();
        when(gameVersionService.resolveOrCurrent(any())).thenReturn(v);
        when(gameVersionService.getCurrent()).thenReturn(v);
        when(craftItemRepository.save(any(CraftItem.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private CraftItem stored(long id, String name, boolean inGame) {
        return CraftItem.builder().id(id).name(name).inGame(inGame)
                .category(module).gameVersion(v).craftTimeSeconds(0).build();
    }

    @Test
    @DisplayName("yangi item sukut bo'yicha o'yinda bor deb olinadi")
    void defaultsToInGame() {
        CraftItem item = CraftItem.builder().id(1L).name("Ugol").category(module).gameVersion(v).build();
        assertThat(item.isInGame()).isTrue();
        assertThat(service.toDto(item).isInGame()).isTrue();
    }

    @Test
    @DisplayName("DTO: chiqmagan item belgisi uzatiladi")
    void dtoCarriesFlag() {
        assertThat(service.toDto(stored(1L, "Electro Osmotic", false)).isInGame()).isFalse();
    }

    @Test
    @DisplayName("tahrirlash: null belgiga tegmaydi, true/false o'zgartiradi")
    void updateTogglesFlag() {
        CraftItem item = stored(1L, "Electro Osmotic", false);
        when(craftItemRepository.findById(1L)).thenReturn(Optional.of(item));

        service.updateItem(1L, new UpdateItemRequest());
        assertThat(item.isInGame()).isFalse();

        UpdateItemRequest released = new UpdateItemRequest();
        released.setInGame(true);
        assertThat(service.updateItem(1L, released).isInGame()).isTrue();
        assertThat(item.isInGame()).isTrue();

        UpdateItemRequest hidden = new UpdateItemRequest();
        hidden.setInGame(false);
        service.updateItem(1L, hidden);
        assertThat(item.isInGame()).isFalse();
    }

    @Test
    @DisplayName("\"qayerda ishlatiladi\": natija itemning belgisi ko'rsatiladi")
    void usedInCarriesFlag() {
        CraftItem alumite = stored(1L, "Alumite", true);
        CraftItem osmotic = stored(2L, "Electro Osmotic", false);
        CraftItem block = stored(3L, "Block", true);
        Recipe r1 = Recipe.builder().id(10L).resultItem(osmotic).gameVersion(v).build();
        Recipe r2 = Recipe.builder().id(11L).resultItem(block).gameVersion(v).build();
        when(craftItemRepository.existsById(1L)).thenReturn(true);
        when(recipeIngredientRepository.findByIngredientItemIdAndGameVersionId(1L, 2L)).thenReturn(List.of(
                RecipeIngredient.builder().recipe(r1).ingredientItem(alumite).quantity(BigDecimal.ONE).build(),
                RecipeIngredient.builder().recipe(r2).ingredientItem(alumite).quantity(BigDecimal.TEN).build()));

        List<UsedInDto> used = service.getUsedIn(1L, null);

        assertThat(used).extracting(UsedInDto::getItemName, UsedInDto::isInGame).containsExactly(
                org.assertj.core.groups.Tuple.tuple("Electro Osmotic", false),
                org.assertj.core.groups.Tuple.tuple("Block", true));
    }
}
