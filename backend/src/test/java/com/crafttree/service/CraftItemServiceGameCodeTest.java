package com.crafttree.service;

import com.crafttree.dto.BulkCreateItemsRequest;
import com.crafttree.dto.BulkCreateResultDto;
import com.crafttree.dto.BulkCreateResultDto.Row;
import com.crafttree.dto.CraftItemDto;
import com.crafttree.dto.CreateItemRequest;
import com.crafttree.dto.UpdateItemRequest;
import com.crafttree.entity.Category;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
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
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * {@link CraftItemService}: itemning o'yin kodi ({@code game_code}).
 * <p>
 * Kafolatlar: kod versiya ichida noyob, yaroqsiz kod yozilmaydi, katalogni qayta
 * joylashtirish bir xil itemni ikkinchi marta yaratmaydi.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class CraftItemServiceGameCodeTest {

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
    Category raw;

    @BeforeEach
    void setUp() {
        v = GameVersion.builder().id(2L).version("5.9.0").build();
        raw = Category.builder().id(20L).code("RAW").nameRu("Сырьё").nameUz("Xomashyo").gameVersion(v).build();
        when(gameVersionService.resolveOrCurrent(any())).thenReturn(v);
        when(gameVersionService.getCurrent()).thenReturn(v);
        when(categoryRepository.findByCodeAndGameVersionId("RAW", 2L)).thenReturn(Optional.of(raw));
        when(craftItemRepository.save(any(CraftItem.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    private static CreateItemRequest row(String name, String gameCode) {
        CreateItemRequest r = new CreateItemRequest();
        r.setName(name);
        r.setNameEn(name);
        r.setCategoryCode("RAW");
        r.setGameCode(gameCode);
        return r;
    }

    private CraftItem stored(long id, String name, String gameCode) {
        return CraftItem.builder().id(id).name(name).gameCode(gameCode)
                .category(raw).gameVersion(v).craftTimeSeconds(0).build();
    }

    @Test
    @DisplayName("ommaviy: yaroqsiz, band va ro'yxatda takror kodlar alohida sabab bilan belgilanadi")
    void bulkMarksGameCodeProblems() {
        when(craftItemRepository.existsByGameCodeAndGameVersionId("Platinum", 2L)).thenReturn(true);
        BulkCreateItemsRequest req = new BulkCreateItemsRequest();
        req.setItems(List.of(
                row("Meteoric Iron", "MeteoricIron"),
                row("Meteoric Iron 2", "MeteoricIron"),
                row("Zircon", "Zir con"),
                row("Platinum", "Platinum"),
                row("Quartz", null)));

        BulkCreateResultDto res = service.createItemsBulk(req, true, null);

        assertThat(res.rows()).extracting(Row::status).containsExactly(
                Row.NEW, Row.DUPLICATE, Row.INVALID, Row.DUPLICATE, Row.NEW);
        assertThat(res.rows()).extracting(Row::reason).containsExactly(
                null, Row.DUP_IN_LIST, Row.GAME_CODE_INVALID, Row.GAME_CODE_EXISTS, null);
        assertThat(res.rows().get(2).detail()).isEqualTo("Zir con");
        assertThat(res.rows().get(3).detail()).isEqualTo("Platinum");
        assertThat(res.willCreate()).isEqualTo(2);
        assertThat(res.duplicates()).isEqualTo(2);
        assertThat(res.invalid()).isEqualTo(1);
        verify(craftItemRepository, never()).save(any());
    }

    @Test
    @DisplayName("ommaviy: kod itemga yoziladi")
    void bulkStoresGameCode() {
        BulkCreateItemsRequest req = new BulkCreateItemsRequest();
        req.setItems(List.of(row("Meteoric Iron", " MeteoricIron ")));

        service.createItemsBulk(req, false, null);

        ArgumentCaptor<CraftItem> saved = ArgumentCaptor.forClass(CraftItem.class);
        verify(craftItemRepository).save(saved.capture());
        assertThat(saved.getValue().getGameCode()).isEqualTo("MeteoricIron");
    }

    @Test
    @DisplayName("bittalab: versiyada band kod rad etiladi")
    void createRejectsTakenCode() {
        when(craftItemRepository.existsByGameCodeAndGameVersionId("Platinum", 2L)).thenReturn(true);

        assertThatThrownBy(() -> service.createItem(row("Платина", "Platinum"), null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Platinum");
        verify(craftItemRepository, never()).save(any());
    }

    @Test
    @DisplayName("tahrirlash: boshqa itemdagi kod rad etiladi, o'zidagi kod qayta saqlanadi")
    void updateChecksUniqueness() {
        CraftItem iron = stored(1L, "Meteoric Iron", "MeteoricIron");
        CraftItem other = stored(2L, "Platinum", "Platinum");
        when(craftItemRepository.findById(1L)).thenReturn(Optional.of(iron));
        when(craftItemRepository.findByGameCodeAndGameVersionId("Platinum", 2L)).thenReturn(Optional.of(other));
        when(craftItemRepository.findByGameCodeAndGameVersionId("MeteoricIron", 2L)).thenReturn(Optional.of(iron));

        UpdateItemRequest taken = new UpdateItemRequest();
        taken.setGameCode("Platinum");
        assertThatThrownBy(() -> service.updateItem(1L, taken))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Platinum");
        assertThat(iron.getGameCode()).isEqualTo("MeteoricIron");

        UpdateItemRequest same = new UpdateItemRequest();
        same.setGameCode("MeteoricIron");
        CraftItemDto dto = service.updateItem(1L, same);
        assertThat(dto.getGameCode()).isEqualTo("MeteoricIron");
    }

    @Test
    @DisplayName("tahrirlash: bo'sh satr kodni olib tashlaydi, null esa tegmaydi")
    void updateClearsOrKeepsCode() {
        CraftItem iron = stored(1L, "Meteoric Iron", "MeteoricIron");
        when(craftItemRepository.findById(1L)).thenReturn(Optional.of(iron));

        service.updateItem(1L, new UpdateItemRequest());
        assertThat(iron.getGameCode()).isEqualTo("MeteoricIron");

        UpdateItemRequest clear = new UpdateItemRequest();
        clear.setGameCode("");
        service.updateItem(1L, clear);
        assertThat(iron.getGameCode()).isNull();
        verify(craftItemRepository, never()).findByGameCodeAndGameVersionId(anyString(), anyLong());
    }

    @Test
    @DisplayName("tahrirlash: yaroqsiz kod yozilmaydi")
    void updateRejectsInvalidCode() {
        CraftItem iron = stored(1L, "Meteoric Iron", null);
        when(craftItemRepository.findById(1L)).thenReturn(Optional.of(iron));
        UpdateItemRequest bad = new UpdateItemRequest();
        bad.setGameCode("Метеорит");

        assertThatThrownBy(() -> service.updateItem(1L, bad)).isInstanceOf(IllegalArgumentException.class);
        assertThat(iron.getGameCode()).isNull();
        verify(craftItemRepository, never()).save(eq(iron));
    }

    @Test
    @DisplayName("DTO: dona itemlar o'yin kodidan belgilanadi, kg va kodsiz itemlar — yo'q")
    void dtoMarksPieces() {
        assertThat(service.toDto(stored(1L, "Block", "Block")).isPieces()).isTrue();
        assertThat(service.toDto(stored(2L, "Plastic", "Plastic")).isPieces()).isFalse();
        assertThat(service.toDto(stored(3L, "Ugol", null)).isPieces()).isFalse();
    }
}
