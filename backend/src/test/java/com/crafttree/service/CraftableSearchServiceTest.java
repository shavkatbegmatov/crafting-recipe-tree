package com.crafttree.service;

import com.crafttree.dto.CraftableItemDto;
import com.crafttree.dto.CraftableSearchRequest.MaterialEntry;
import com.crafttree.entity.Category;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.Recipe;
import com.crafttree.entity.RecipeIngredient;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.RecipeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.groups.Tuple.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/** {@link CraftableSearchService}: "Nima yasay olaman?" natijalari, tartibi va oraliqlar orqali yasash. */
@ExtendWith(MockitoExtension.class)
class CraftableSearchServiceTest {

    @Mock RecipeRepository recipeRepository;
    @Mock GameVersionService gameVersionService;
    @Mock CraftItemRepository craftItemRepository;
    CraftableSearchService service;

    @BeforeEach
    void setUp() {
        // Oraliqlar orqali yasash bulk craft yechimi bilan hisoblanadi — haqiqiy yechuvchi
        RecipeTreeService tree = new RecipeTreeService(craftItemRepository, recipeRepository, gameVersionService);
        service = new CraftableSearchService(recipeRepository, gameVersionService, tree);
    }

    private final GameVersion v = GameVersion.builder().id(2L).version("5.23.0").build();
    private final Category module = Category.builder().id(20L).code("MODULE").gameVersion(v).build();

    private final Category raw = Category.builder().id(10L).code("RAW").gameVersion(v).build();

    private CraftItem item(long id, String name, boolean inGame) {
        return CraftItem.builder().id(id).name(name).inGame(inGame).category(module).gameVersion(v).build();
    }

    private CraftItem rawItem(long id, String name) {
        return CraftItem.builder().id(id).name(name).inGame(true).category(raw).gameVersion(v).build();
    }

    private List<CraftableItemDto> search(Map<Long, Integer> stock) {
        return service.search(stock.entrySet().stream()
                .map(e -> new MaterialEntry(e.getKey(), BigDecimal.valueOf(e.getValue()))).toList(), null);
    }

    private CraftableItemDto find(List<CraftableItemDto> res, String name) {
        return res.stream().filter(c -> c.resultItemName().equals(name)).findFirst().orElse(null);
    }

    // Alumit (xomashyo) → Electronics (2 alumit) → Hyper Cap (10 Electronics) → Military Block (1 Hyper Cap)
    private final CraftItem alumite = rawItem(1L, "Alumite");
    private final CraftItem electronics = item(2L, "Electronics", true);
    private final CraftItem hyperCap = item(3L, "Hyper Cap", true);
    private final CraftItem military = item(4L, "Military Block", true);

    private void chainRecipes() {
        when(gameVersionService.resolveOrCurrent(any())).thenReturn(v);
        when(recipeRepository.findAllWithIngredientsByGameVersionId(2L)).thenReturn(List.of(
                recipe(20L, electronics, alumite, 2),
                recipe(21L, hyperCap, electronics, 10),
                recipe(22L, military, hyperCap, 1)));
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

    @Test
    @DisplayName("bevosita yetmasa — oraliq itemlarni ham yasab nechta yasash mumkin, avval nima yasaladi")
    void craftableThroughIntermediates() {
        chainRecipes();

        // 50 alumit: Electronics 25 ta bevosita; Hyper Cap — 1 tasiga 20 alumit → 2 ta
        List<CraftableItemDto> res = search(Map.of(1L, 50));

        CraftableItemDto cap = find(res, "Hyper Cap");
        assertThat(cap.fullyCraftable()).isFalse();
        assertThat(cap.chainCraftable()).isEqualTo(2);
        assertThat(cap.intermediates()).extracting(CraftableItemDto.ItemAmount::name, s -> s.quantity().intValue())
                .containsExactly(tuple("Electronics", 10));
        // Ikki pog'ona: avval Electronics (chuqurroq), keyin Hyper Cap
        CraftableItemDto block = find(res, "Military Block");
        assertThat(block.chainCraftable()).isEqualTo(2);
        assertThat(block.intermediates()).extracting(CraftableItemDto.ItemAmount::name)
                .containsExactly("Electronics", "Hyper Cap");
        // Bevosita yasaladigan itemda oraliq hisob yo'q
        CraftableItemDto el = find(res, "Electronics");
        assertThat(el.maxCraftable()).isEqualTo(25);
        assertThat(el.chainCraftable()).isZero();
        assertThat(el.intermediates()).isEmpty();
        // Tartib: bevosita yasaladigan, keyin oraliqlar orqali — ko'prog'i birinchi
        assertThat(res).extracting(CraftableItemDto::resultItemName)
                .startsWith("Electronics");
    }

    @Test
    @DisplayName("inventardagi tayyor oraliq item avval ishlatiladi, faqat yetmagani yasaladi")
    void usesIntermediatesInStock() {
        chainRecipes();

        // 5 ta Electronics bor: 1 Hyper Cap uchun yana 5 ta yasaladi (10 alumit). n ta uchun 20n − 10 ≤ 50 → 3
        CraftableItemDto cap = find(search(Map.of(1L, 50, 2L, 5)), "Hyper Cap");
        assertThat(cap.maxCraftable()).isZero();
        assertThat(cap.chainCraftable()).isEqualTo(3);
        assertThat(cap.intermediates()).extracting(CraftableItemDto.ItemAmount::name, s -> s.quantity().intValue())
                .containsExactly(tuple("Electronics", 5));
    }

    @Test
    @DisplayName("oraliqlar orqali ham yetmasa — natijaga kirmaydi; bevosita aloqador bo'lsa — 0 bilan")
    void notEnoughEvenThroughIntermediates() {
        chainRecipes();

        // 10 alumit — 1 Hyper Cap uchun 20 kerak
        List<CraftableItemDto> res = search(Map.of(1L, 10));
        assertThat(find(res, "Hyper Cap")).isNull();
        assertThat(find(res, "Military Block")).isNull();

        // Electronics bor (bevosita aloqador), lekin alumit yetmaydi
        List<CraftableItemDto> res2 = search(Map.of(1L, 10, 2L, 3));
        CraftableItemDto cap = find(res2, "Hyper Cap");
        assertThat(cap.chainCraftable()).isZero();
        assertThat(cap.intermediates()).isEmpty();
        assertThat(cap.missingCount()).isEqualTo(1);
        // Aslida yetmaydigani — Electronics emas, xomashyo: 3 ta bor, 7 tasini yasashga 14 alumit, 10 bor → 4
        assertThat(cap.rawShortfall()).extracting(CraftableItemDto.ItemAmount::name, s -> s.quantity().intValue())
                .containsExactly(tuple("Alumite", 4));
        // Bevosita yasaladigan itemda yetishmovchilik yo'q
        assertThat(find(res2, "Electronics").rawShortfall()).isEmpty();
    }

    @Test
    @DisplayName("oraliqlar orqali yasaladigan itemda xomashyo yetishmovchiligi bo'sh")
    void noShortfallWhenChainCraftable() {
        chainRecipes();

        CraftableItemDto cap = find(search(Map.of(1L, 50)), "Hyper Cap");
        assertThat(cap.chainCraftable()).isEqualTo(2);
        assertThat(cap.rawShortfall()).isEmpty();
    }
}
