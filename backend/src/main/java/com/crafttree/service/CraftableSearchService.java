package com.crafttree.service;

import com.crafttree.dto.CraftableItemDto;
import com.crafttree.dto.CraftableItemDto.ItemAmount;
import com.crafttree.dto.CraftableItemDto.MissingMaterial;
import com.crafttree.dto.CraftableSearchRequest.MaterialEntry;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.Recipe;
import com.crafttree.entity.RecipeIngredient;
import com.crafttree.repository.RecipeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;

/**
 * "Nima yasay olaman?" — foydalanuvchi materiallaridan bevosita (bir qadamlik retsept bilan)
 * yasash mumkin bo'lgan itemlarni topadi. Bevosita yasab bo'lmaydiganlari uchun — oraliq itemlarni
 * ham shu materiallardan yasab, yasash mumkinmi va nechta (bulk craft bilan bir xil yechim:
 * {@link RecipeTreeService#resolveCraft}).
 * <p>
 * Berilgan versiyadagi barcha retseptlar bir marta (JOIN FETCH bilan) yuklanadi va xotirada
 * solishtiriladi. Har bir retsept chiqishi 1 dona deb hisoblanadi (domendagi qoida).
 */
@Service
@RequiredArgsConstructor
public class CraftableSearchService {

    /** Oraliqlar orqali yasaladigan miqdor qidiruvining yuqori chegarasi. */
    static final int CHAIN_CAP = 100_000;

    private final RecipeRepository recipeRepository;
    private final GameVersionService gameVersionService;
    private final RecipeTreeService recipeTreeService;

    @Transactional(readOnly = true)
    public List<CraftableItemDto> search(List<MaterialEntry> materials, String version) {
        // Foydalanuvchi materiallari: itemId → jami miqdor (takror kiritilsa qo'shiladi).
        Map<Long, BigDecimal> have = new HashMap<>();
        if (materials != null) {
            for (MaterialEntry m : materials) {
                if (m.itemId() != null && m.quantity() != null && m.quantity().signum() > 0) {
                    have.merge(m.itemId(), m.quantity(), BigDecimal::add);
                }
            }
        }
        if (have.isEmpty()) {
            return List.of();
        }

        GameVersion gv = gameVersionService.resolveOrCurrent(version);
        List<Recipe> recipes = recipeRepository.findAllWithIngredientsByGameVersionId(gv.getId());
        Map<Long, Recipe> byResult = new HashMap<>();
        recipes.forEach(r -> byResult.putIfAbsent(r.getResultItem().getId(), r));
        Function<Long, Optional<Recipe>> recipeOf = id -> Optional.ofNullable(byResult.get(id));

        List<CraftableItemDto> result = new ArrayList<>();
        for (Recipe recipe : recipes) {
            List<RecipeIngredient> ingredients = recipe.getIngredients();
            if (ingredients == null || ingredients.isEmpty()) {
                continue;
            }

            boolean relevant = false;           // foydalanuvchi materiallaridan kamida bittasi ishlatiladi
            BigDecimal maxCraftable = null;      // min(have/required) bo'yicha
            BigDecimal completenessSum = BigDecimal.ZERO; // har ingredient bo'yicha min(have/required, 1) yig'indisi
            List<MissingMaterial> missing = new ArrayList<>();

            for (RecipeIngredient ri : ingredients) {
                BigDecimal required = ri.getQuantity();
                BigDecimal userHas = have.getOrDefault(ri.getIngredientItem().getId(), BigDecimal.ZERO);

                if (userHas.signum() > 0) {
                    relevant = true;
                }
                // Bu ingredientdan nechta to'plam chiqadi (butun songa pastga yaxlitlanadi).
                BigDecimal possible = (required != null && required.signum() > 0)
                        ? userHas.divide(required, 0, RoundingMode.FLOOR)
                        : BigDecimal.ZERO;
                maxCraftable = (maxCraftable == null) ? possible : maxCraftable.min(possible);

                // Tayyorlik ulushi: have/required (1 dan oshmaydi); required yo'q/0 bo'lsa — to'liq.
                BigDecimal ratio = (required != null && required.signum() > 0)
                        ? userHas.divide(required, 4, RoundingMode.HALF_UP).min(BigDecimal.ONE)
                        : BigDecimal.ONE;
                completenessSum = completenessSum.add(ratio);

                if (required != null && userHas.compareTo(required) < 0) {
                    missing.add(MissingMaterial.from(ri.getIngredientItem(), required, userHas));
                }
            }

            int max = (maxCraftable != null) ? maxCraftable.intValue() : 0;
            // Bevosita yetmasa — oraliq itemlarni ham yasab bo'ladimi
            CraftItem target = recipe.getResultItem();
            int chain = 0;
            List<ItemAmount> intermediates = List.of();
            List<ItemAmount> shortfall = List.of();
            if (max < 1) {
                RecipeTreeService.CraftResolution one = recipeTreeService.resolveCraft(target, BigDecimal.ONE, have, recipeOf);
                intermediates = intermediates(one, target);
                if (one.shortfall.isEmpty() && !intermediates.isEmpty()) {
                    chain = maxChain(target, have, recipeOf);
                } else {
                    intermediates = List.of();
                    // Oraliqlar ham yasab olinadi deb — aslida qaysi xomashyo yetmaydi
                    shortfall = one.shortfall.entrySet().stream()
                            .map(e -> ItemAmount.from(one.lookup.get(e.getKey()), BigDecimal.valueOf(e.getValue())))
                            .toList();
                }
            }

            // Faqat foydalanuvchi materiallariga aloqador (yoki oraliqlar orqali yasaladigan) retseptlar.
            if (relevant || chain > 0) {
                int total = ingredients.size();
                double completeness = total > 0
                        ? completenessSum.divide(BigDecimal.valueOf(total), 4, RoundingMode.HALF_UP).doubleValue()
                        : 0.0;
                result.add(CraftableItemDto.from(target, max, max >= 1, completeness, total, missing,
                        chain, intermediates, shortfall));
            }
        }

        // O'yinda hali chiqmagan itemlar (yasab bo'lmaydi) har doim oxirida. Qolganlarida avval
        // to'liq yasaladiganlar, keyin ko'proq yasaladiganlar, keyin tayyorligi yuqori
        // (eng yaqin), oxirida kamroq yetishmaydiganlar.
        result.sort(Comparator
                .comparing(CraftableItemDto::inGame).reversed()
                .thenComparing(Comparator.comparing(CraftableItemDto::fullyCraftable).reversed())
                .thenComparing(Comparator.comparingInt(CraftableItemDto::chainCraftable).reversed())
                .thenComparing(Comparator.comparingInt(CraftableItemDto::maxCraftable).reversed())
                .thenComparing(Comparator.comparingDouble(CraftableItemDto::completeness).reversed())
                .thenComparingInt(CraftableItemDto::missingCount));
        return result;
    }

    /** Yechimdagi oraliq itemlar (maqsadning o'zisiz): chuqurrog'i — avval yasaladigani — birinchi. */
    private static List<ItemAmount> intermediates(RecipeTreeService.CraftResolution res, CraftItem target) {
        return res.toCraft.values().stream()
                .filter(s -> !s.item.getId().equals(target.getId()))
                .sorted(Comparator.comparingInt((RecipeTreeService.ResolvedStep s) -> s.maxDepth).reversed())
                .map(s -> ItemAmount.from(s.item, s.quantity))
                .toList();
    }

    /**
     * Oraliqlar orqali nechta yasash mumkin (1 tasi mumkinligi oldindan ma'lum): avval ikki baravardan
     * oshirib chegarani topamiz, keyin ikkiga bo'lib qidiramiz — yetishmovchilik miqdor bilan monoton.
     */
    private int maxChain(CraftItem target, Map<Long, BigDecimal> have, Function<Long, Optional<Recipe>> recipeOf) {
        int ok = 1;
        int fail = 2;
        while (fits(target, fail, have, recipeOf)) {
            ok = fail;
            if (fail >= CHAIN_CAP) {
                return CHAIN_CAP;
            }
            fail = Math.min(fail * 2, CHAIN_CAP);
        }
        while (fail - ok > 1) {
            int mid = ok + (fail - ok) / 2;
            if (fits(target, mid, have, recipeOf)) {
                ok = mid;
            } else {
                fail = mid;
            }
        }
        return ok;
    }

    private boolean fits(CraftItem target, int quantity, Map<Long, BigDecimal> have,
                         Function<Long, Optional<Recipe>> recipeOf) {
        return recipeTreeService.resolveCraft(target, BigDecimal.valueOf(quantity), have, recipeOf)
                .shortfall.isEmpty();
    }
}
