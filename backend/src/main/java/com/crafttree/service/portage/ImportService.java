package com.crafttree.service.portage;

import com.crafttree.dto.portage.ExportCategoryDto;
import com.crafttree.dto.portage.ExportItemDto;
import com.crafttree.dto.portage.ExportManifestDto;
import com.crafttree.dto.portage.ExportPackageDto;
import com.crafttree.dto.portage.ExportTagDto;
import com.crafttree.dto.portage.ImportOptionsDto;
import com.crafttree.dto.portage.ImportReportDto;
import com.crafttree.dto.portage.ImportReportDto.Action;
import com.crafttree.dto.portage.ImportReportDto.RowDto;
import com.crafttree.dto.portage.ImportReportDto.SectionSummaryDto;
import com.crafttree.entity.Category;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.Recipe;
import com.crafttree.entity.RecipeIngredient;
import com.crafttree.entity.Tag;
import com.crafttree.repository.CategoryRepository;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.repository.RecipeIngredientRepository;
import com.crafttree.repository.RecipeRepository;
import com.crafttree.repository.TagRepository;
import com.crafttree.service.GameVersionService;
import com.crafttree.util.GameCodes;
import com.crafttree.util.ItemKeys;
import lombok.RequiredArgsConstructor;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ImportService {

    private static final Logger log = LoggerFactory.getLogger(ImportService.class);

    private final CategoryRepository categoryRepository;
    private final TagRepository tagRepository;
    private final CraftItemRepository craftItemRepository;
    private final RecipeRepository recipeRepository;
    private final RecipeIngredientRepository recipeIngredientRepository;
    private final GameVersionService gameVersionService;
    private final TransactionTemplate transactionTemplate;

    @Value("${app.uploads.path:uploads}")
    private String uploadsPath;

    public ImportReportDto run(ExportPackageDto pkg,
                               Map<String, byte[]> archiveImages,
                               ImportOptionsDto options) {

        boolean dryRun = options.isDryRun();
        ImportReportDto report = transactionTemplate.execute(status -> {
            ImportReportDto r = applyInternal(pkg, archiveImages, options);
            if (dryRun) status.setRollbackOnly();
            return r;
        });
        if (report != null) report.setDryRun(dryRun);
        return report;
    }

    private ImportReportDto applyInternal(ExportPackageDto pkg,
                                          Map<String, byte[]> archiveImages,
                                          ImportOptionsDto options) {
        ImportReportDto report = ImportReportDto.builder()
                .manifest(summary(pkg.getManifest(), archiveImages.size()))
                .build();

        // Kategoriyalar versiyaga bog'langan: faqat MAQSAD versiyanikilarini olamiz,
        // aks holda boshqa versiyaning kategoriyasiga ulanib qolardik.
        GameVersion targetVersion = gameVersionService.getCurrent();
        Map<String, Category> existingCats = new HashMap<>();
        for (Category c : categoryRepository.findByGameVersionIdOrderBySortOrderAsc(targetVersion.getId())) {
            existingCats.put(c.getCode(), c);
        }
        Map<String, Tag> existingTags = new HashMap<>();
        for (Tag t : tagRepository.findAll()) existingTags.put(t.getCode(), t);
        // Itemlar versiyaga bog'langan: "mavjud" deb faqat SHU versiyadagilar hisoblanadi,
        // aks holda boshqa versiyadagi bir xil nomli item yangilanib ketardi.
        Map<String, CraftItem> existingItems = new HashMap<>();
        // Nomi o'zgartirilgan item ham o'yin kodi orqali topilsin — aks holda takror yaratilardi.
        Map<String, CraftItem> existingByGameCode = new HashMap<>();
        for (CraftItem i : craftItemRepository.findAllByVersion(gameVersionService.getCurrent().getId())) {
            existingItems.put(i.getName(), i);
            if (i.getGameCode() != null) existingByGameCode.put(i.getGameCode(), i);
        }

        report.setCategories(new SectionSummaryDto());
        report.setTags(new SectionSummaryDto());
        report.setItems(new SectionSummaryDto());
        report.setRecipes(new SectionSummaryDto());
        report.setImages(new SectionSummaryDto());

        for (ExportCategoryDto dto : pkg.getCategories()) {
            try {
                Category existing = existingCats.get(dto.getCode());
                Action action = upsertCategory(existing, dto, options.getConflictMode(), targetVersion);
                applyToSummary(report.getCategories(), action);
                report.getCategoryRows().add(row(dto.getCode(), action, null));
                if (existing == null) {
                    existingCats.put(dto.getCode(), categoryRepository
                            .findByCodeAndGameVersionId(dto.getCode(), targetVersion.getId())
                            .orElse(null));
                }
            } catch (Exception ex) {
                log.warn("Category import failed for {}: {}", dto.getCode(), ex.getMessage());
                applyToSummary(report.getCategories(), Action.FAIL);
                report.getCategoryRows().add(row(dto.getCode(), Action.FAIL, ex.getMessage()));
                report.getErrors().add("category " + dto.getCode() + ": " + ex.getMessage());
            }
        }

        for (ExportTagDto dto : pkg.getTags()) {
            try {
                Tag existing = existingTags.get(dto.getCode());
                Action action = upsertTag(existing, dto, options.getConflictMode());
                applyToSummary(report.getTags(), action);
                report.getTagRows().add(row(dto.getCode(), action, null));
                if (existing == null) {
                    tagRepository.findAll().stream()
                            .filter(t -> dto.getCode().equals(t.getCode()))
                            .findFirst().ifPresent(t -> existingTags.put(t.getCode(), t));
                }
            } catch (Exception ex) {
                log.warn("Tag import failed for {}: {}", dto.getCode(), ex.getMessage());
                applyToSummary(report.getTags(), Action.FAIL);
                report.getTagRows().add(row(dto.getCode(), Action.FAIL, ex.getMessage()));
                report.getErrors().add("tag " + dto.getCode() + ": " + ex.getMessage());
            }
        }

        Path uploadsDir = Paths.get(uploadsPath).toAbsolutePath().normalize();
        if (options.isImportImages() && !options.isDryRun()) {
            try {
                Files.createDirectories(uploadsDir);
            } catch (IOException ex) {
                report.getWarnings().add("Cannot create uploads dir: " + ex.getMessage());
            }
        }

        Map<String, CraftItem> resolvedAfter = new HashMap<>(existingItems);
        for (ExportItemDto dto : pkg.getItems()) {
            try {
                CraftItem existing = existingItems.get(dto.getName());
                if (existing == null && dto.getGameCode() != null && GameCodes.isValid(dto.getGameCode())) {
                    existing = existingByGameCode.get(dto.getGameCode().trim());
                }
                ItemUpsertResult res = upsertItem(existing, dto, options, archiveImages,
                        existingCats, existingTags, uploadsDir, report);
                applyToSummary(report.getItems(), res.action);
                report.getItemRows().add(row(dto.getName(), res.action, res.detail));
                if (res.entity != null) {
                    resolvedAfter.put(dto.getName(), res.entity);
                }
            } catch (Exception ex) {
                log.warn("Item import failed for {}: {}", dto.getName(), ex.getMessage());
                applyToSummary(report.getItems(), Action.FAIL);
                report.getItemRows().add(row(dto.getName(), Action.FAIL, ex.getMessage()));
                report.getErrors().add("item " + dto.getName() + ": " + ex.getMessage());
            }
        }

        for (ExportItemDto dto : pkg.getItems()) {
            try {
                CraftItem owner = resolvedAfter.get(dto.getName());
                if (owner == null) continue;
                int recipeWriteCount = upsertRecipe(owner, dto.getRecipe(),
                        resolvedAfter, options.getConflictMode(), report);
                report.getRecipes().setTotal(report.getRecipes().getTotal() + recipeWriteCount);
            } catch (Exception ex) {
                String msg = unwrapRoot(ex);
                log.warn("Recipe import failed for {}: {}", dto.getName(), msg);
                applyToSummary(report.getRecipes(), Action.FAIL);
                report.getErrors().add("recipe of " + dto.getName() + ": " + msg);
            }
        }

        return report;
    }

    private static String unwrapRoot(Throwable t) {
        Throwable cur = t;
        while (cur.getCause() != null && cur.getCause() != cur) cur = cur.getCause();
        String msg = cur.getMessage();
        return msg == null ? cur.getClass().getSimpleName() : msg.split("\\n")[0];
    }

    private Action upsertCategory(Category existing, ExportCategoryDto dto,
                                  ImportOptionsDto.ConflictMode mode, GameVersion targetVersion) {
        if (existing == null) {
            Category c = Category.builder()
                    .gameVersion(targetVersion)
                    .code(dto.getCode())
                    .nameRu(orFallback(dto.getNameRu(), dto.getCode()))
                    .nameUz(orFallback(dto.getNameUz(), dto.getCode()))
                    .nameEn(dto.getNameEn())
                    .nameUzCyr(dto.getNameUzCyr())
                    .color(dto.getColor())
                    .icon(dto.getIcon())
                    .sortOrder(dto.getSortOrder())
                    .build();
            categoryRepository.save(c);
            return Action.CREATE;
        }
        if (mode == ImportOptionsDto.ConflictMode.SKIP) {
            return Action.SKIP;
        }
        boolean changed = false;
        changed |= setIfChanged(existing.getNameRu(), dto.getNameRu(), existing::setNameRu, mode);
        changed |= setIfChanged(existing.getNameUz(), dto.getNameUz(), existing::setNameUz, mode);
        changed |= setIfChanged(existing.getNameEn(), dto.getNameEn(), existing::setNameEn, mode);
        changed |= setIfChanged(existing.getNameUzCyr(), dto.getNameUzCyr(), existing::setNameUzCyr, mode);
        changed |= setIfChanged(existing.getColor(), dto.getColor(), existing::setColor, mode);
        changed |= setIfChanged(existing.getIcon(), dto.getIcon(), existing::setIcon, mode);
        if (mode == ImportOptionsDto.ConflictMode.REPLACE
                && !Objects.equals(existing.getSortOrder(), dto.getSortOrder())) {
            existing.setSortOrder(dto.getSortOrder());
            changed = true;
        } else if (existing.getSortOrder() == null && dto.getSortOrder() != null) {
            existing.setSortOrder(dto.getSortOrder());
            changed = true;
        }
        if (changed) {
            categoryRepository.save(existing);
            return mode == ImportOptionsDto.ConflictMode.REPLACE ? Action.REPLACE : Action.UPDATE;
        }
        return Action.UNCHANGED;
    }

    private Action upsertTag(Tag existing, ExportTagDto dto, ImportOptionsDto.ConflictMode mode) {
        if (existing == null) {
            Tag t = Tag.builder()
                    .code(dto.getCode())
                    .nameRu(orFallback(dto.getNameRu(), dto.getCode()))
                    .nameUz(dto.getNameUz())
                    .nameEn(dto.getNameEn())
                    .nameUzCyr(dto.getNameUzCyr())
                    .color(dto.getColor())
                    .sortOrder(dto.getSortOrder())
                    .build();
            tagRepository.save(t);
            return Action.CREATE;
        }
        if (mode == ImportOptionsDto.ConflictMode.SKIP) return Action.SKIP;
        boolean changed = false;
        changed |= setIfChanged(existing.getNameRu(), dto.getNameRu(), existing::setNameRu, mode);
        changed |= setIfChanged(existing.getNameUz(), dto.getNameUz(), existing::setNameUz, mode);
        changed |= setIfChanged(existing.getNameEn(), dto.getNameEn(), existing::setNameEn, mode);
        changed |= setIfChanged(existing.getNameUzCyr(), dto.getNameUzCyr(), existing::setNameUzCyr, mode);
        changed |= setIfChanged(existing.getColor(), dto.getColor(), existing::setColor, mode);
        if (mode == ImportOptionsDto.ConflictMode.REPLACE
                && !Objects.equals(existing.getSortOrder(), dto.getSortOrder())) {
            existing.setSortOrder(dto.getSortOrder());
            changed = true;
        } else if (existing.getSortOrder() == null && dto.getSortOrder() != null) {
            existing.setSortOrder(dto.getSortOrder());
            changed = true;
        }
        if (changed) {
            tagRepository.save(existing);
            return mode == ImportOptionsDto.ConflictMode.REPLACE ? Action.REPLACE : Action.UPDATE;
        }
        return Action.UNCHANGED;
    }

    private record ItemUpsertResult(Action action, CraftItem entity, String detail) {}

    private ItemUpsertResult upsertItem(CraftItem existing,
                                        ExportItemDto dto,
                                        ImportOptionsDto options,
                                        Map<String, byte[]> archiveImages,
                                        Map<String, Category> existingCats,
                                        Map<String, Tag> existingTags,
                                        Path uploadsDir,
                                        ImportReportDto report) {
        Category category = existingCats.get(dto.getCategoryCode());
        if (category == null) {
            return new ItemUpsertResult(Action.FAIL, null,
                    "category not found: " + dto.getCategoryCode());
        }
        Set<Tag> tagSet = new HashSet<>();
        if (dto.getTagCodes() != null) {
            for (String code : dto.getTagCodes()) {
                Tag t = existingTags.get(code);
                if (t != null) tagSet.add(t);
                else report.getWarnings().add("tag missing: " + code + " (item " + dto.getName() + ")");
            }
        }

        ImportOptionsDto.ConflictMode mode = options.getConflictMode();
        String gameCode = importedGameCode(dto, report);

        if (existing == null) {
            GameVersion targetVersion = gameVersionService.getCurrent();
            if (gameCode != null && craftItemRepository.existsByGameCodeAndGameVersionId(gameCode, targetVersion.getId())) {
                report.getWarnings().add("game code taken: " + gameCode + " (item " + dto.getName() + ") — kodsiz yaratildi");
                gameCode = null;
            }
            // Kalit inglizcha nomdan hosil qilinadi (kirill bo'lsa asl nomdan) — shu tufayli
            // xuddi shu item boshqa versiyaga import qilinganda ham bir xil kalit chiqadi.
            String keySource = (dto.getNameEn() != null && !dto.getNameEn().isBlank())
                    ? dto.getNameEn() : dto.getName();
            String itemKey = ItemKeys.unique(keySource,
                    k -> craftItemRepository.existsByItemKeyAndGameVersionId(k, targetVersion.getId()));

            CraftItem c = CraftItem.builder()
                    .name(dto.getName())
                    .nameUz(dto.getNameUz())
                    .nameEn(dto.getNameEn())
                    .nameUzCyr(dto.getNameUzCyr())
                    .description(dto.getDescription())
                    .descriptionUz(dto.getDescriptionUz())
                    .descriptionEn(dto.getDescriptionEn())
                    .descriptionUzCyr(dto.getDescriptionUzCyr())
                    .category(category)
                    .gameVersion(targetVersion)
                    .itemKey(itemKey)
                    .gameCode(gameCode)
                    .inGame(!Boolean.FALSE.equals(dto.getInGame()))
                    .craftTimeSeconds(dto.getCraftTimeSeconds())
                    .tags(tagSet)
                    .createdAt(LocalDateTime.now())
                    .updatedAt(LocalDateTime.now())
                    .build();

            String imageNote = handleImage(c, dto, archiveImages, uploadsDir, options, report, true);
            CraftItem saved = craftItemRepository.save(c);
            return new ItemUpsertResult(Action.CREATE, saved, imageNote);
        }

        if (mode == ImportOptionsDto.ConflictMode.SKIP) {
            return new ItemUpsertResult(Action.SKIP, existing, null);
        }

        boolean changed = false;
        changed |= setIfChanged(existing.getNameUz(), dto.getNameUz(), existing::setNameUz, mode);
        changed |= setIfChanged(existing.getNameEn(), dto.getNameEn(), existing::setNameEn, mode);
        changed |= setIfChanged(existing.getNameUzCyr(), dto.getNameUzCyr(), existing::setNameUzCyr, mode);
        changed |= setIfChanged(existing.getDescription(), dto.getDescription(), existing::setDescription, mode);
        changed |= setIfChanged(existing.getDescriptionUz(), dto.getDescriptionUz(), existing::setDescriptionUz, mode);
        changed |= setIfChanged(existing.getDescriptionEn(), dto.getDescriptionEn(), existing::setDescriptionEn, mode);
        changed |= setIfChanged(existing.getDescriptionUzCyr(), dto.getDescriptionUzCyr(), existing::setDescriptionUzCyr, mode);

        if (!Objects.equals(existing.getCategory().getCode(), category.getCode())) {
            existing.setCategory(category);
            changed = true;
        }

        // Arxivda kod bo'lmasa (eski format) — REPLACE'da ham o'chirmaymiz: kod yo'qligi
        // "o'chir" degani emas, shunchaki eski arxiv.
        if (gameCode != null && !gameCode.equals(existing.getGameCode())) {
            Optional<CraftItem> holder = craftItemRepository
                    .findByGameCodeAndGameVersionId(gameCode, existing.getGameVersion().getId());
            if (holder.isPresent() && !holder.get().getId().equals(existing.getId())) {
                report.getWarnings().add("game code taken: " + gameCode + " (item " + dto.getName()
                        + ") — '" + holder.get().getName() + "' da qoldi");
            } else if (existing.getGameCode() == null || mode == ImportOptionsDto.ConflictMode.REPLACE) {
                existing.setGameCode(gameCode);
                changed = true;
            }
        }

        if (mode == ImportOptionsDto.ConflictMode.REPLACE) {
            // Eski arxivda belgi yo'q (null) — mavjud qiymatga tegmaymiz.
            if (dto.getInGame() != null && dto.getInGame() != existing.isInGame()) {
                existing.setInGame(dto.getInGame());
                changed = true;
            }
            if (!Objects.equals(existing.getCraftTimeSeconds(), dto.getCraftTimeSeconds())) {
                existing.setCraftTimeSeconds(dto.getCraftTimeSeconds());
                changed = true;
            }
        } else if (existing.getCraftTimeSeconds() == null && dto.getCraftTimeSeconds() != null) {
            existing.setCraftTimeSeconds(dto.getCraftTimeSeconds());
            changed = true;
        }

        if (mode == ImportOptionsDto.ConflictMode.REPLACE) {
            existing.setTags(tagSet);
            changed = true;
        } else {
            Set<Tag> merged = existing.getTags() == null ? new HashSet<>() : new HashSet<>(existing.getTags());
            if (merged.addAll(tagSet)) {
                existing.setTags(merged);
                changed = true;
            }
        }

        String imageNote = handleImage(existing, dto, archiveImages, uploadsDir, options, report, false);
        if (imageNote != null && !imageNote.isBlank()) changed = true;

        if (changed) {
            existing.setUpdatedAt(LocalDateTime.now());
            CraftItem saved = craftItemRepository.save(existing);
            return new ItemUpsertResult(
                    mode == ImportOptionsDto.ConflictMode.REPLACE ? Action.REPLACE : Action.UPDATE,
                    saved, imageNote);
        }
        return new ItemUpsertResult(Action.UNCHANGED, existing, null);
    }

    private String handleImage(CraftItem entity,
                               ExportItemDto dto,
                               Map<String, byte[]> archiveImages,
                               Path uploadsDir,
                               ImportOptionsDto options,
                               ImportReportDto report,
                               boolean isCreate) {
        String filename = dto.getImageFilename();
        if (filename == null || filename.isBlank()) {
            return null;
        }
        if (!options.isImportImages()) {
            applyToSummary(report.getImages(), Action.SKIP);
            report.getImageRows().add(row(filename, Action.SKIP, "import disabled"));
            return null;
        }

        Path target = uploadsDir.resolve(filename).normalize();
        if (!target.startsWith(uploadsDir)) {
            applyToSummary(report.getImages(), Action.FAIL);
            report.getImageRows().add(row(filename, Action.FAIL, "path traversal"));
            return null;
        }
        byte[] payload = archiveImages.get(filename);
        boolean diskExists = Files.isRegularFile(target);

        Action action;
        String detail = null;
        if (payload == null) {
            if (diskExists) {
                action = Action.UNCHANGED;
                detail = "kept existing file";
            } else {
                action = Action.FAIL;
                detail = "missing in archive and on disk";
                report.getWarnings().add(detail + ": " + filename);
            }
        } else {
            if (diskExists && !options.isOverwriteImages()) {
                action = Action.UNCHANGED;
                detail = "kept existing file (no overwrite)";
            } else {
                if (!options.isDryRun()) {
                    try {
                        Files.createDirectories(target.getParent());
                        Path tmp = target.resolveSibling(filename + ".part");
                        Files.write(tmp, payload);
                        Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING,
                                StandardCopyOption.ATOMIC_MOVE);
                    } catch (IOException ex) {
                        applyToSummary(report.getImages(), Action.FAIL);
                        report.getImageRows().add(row(filename, Action.FAIL, ex.getMessage()));
                        return null;
                    }
                }
                action = diskExists ? Action.REPLACE : Action.CREATE;
            }
        }
        applyToSummary(report.getImages(), action);
        report.getImageRows().add(row(filename, action, detail));

        String url = PortageImagePaths.urlOf(filename);
        if (!Objects.equals(entity.getImageUrl(), url)
                && (isCreate || options.getConflictMode() != ImportOptionsDto.ConflictMode.SKIP)) {
            entity.setImageUrl(url);
            return "image:" + filename;
        }
        return null;
    }

    private int upsertRecipe(CraftItem owner,
                             List<ExportItemDto.Recipe> rows,
                             Map<String, CraftItem> resolved,
                             ImportOptionsDto.ConflictMode mode,
                             ImportReportDto report) {
        final List<ExportItemDto.Recipe> rowsList = (rows == null) ? List.of() : rows;

        // Import always targets the current game version. (Multi-version import is a future feature.)
        GameVersion currentVersion = gameVersionService.getCurrent();

        // Find or create the Recipe row for (owner, currentVersion).
        Recipe recipe = recipeRepository
                .findByResultItemIdAndGameVersionId(owner.getId(), currentVersion.getId())
                .orElseGet(() -> {
                    if (rowsList.isEmpty()) return null;
                    Recipe newRecipe = Recipe.builder()
                            .resultItem(owner)
                            .gameVersion(currentVersion)
                            .craftTimeSeconds(owner.getCraftTimeSeconds() != null ? owner.getCraftTimeSeconds() : 0)
                            .build();
                    return recipeRepository.save(newRecipe);
                });

        Map<Long, BigDecimal> existingByIngredientId = new LinkedHashMap<>();
        if (recipe != null) {
            for (RecipeIngredient ri : recipeIngredientRepository.findByRecipeId(recipe.getId())) {
                if (ri.getIngredientItem() != null && ri.getIngredientItem().getId() != null) {
                    existingByIngredientId.put(ri.getIngredientItem().getId(), ri.getQuantity());
                }
            }
        }

        if (mode == ImportOptionsDto.ConflictMode.SKIP && !existingByIngredientId.isEmpty()) {
            applyToSummary(report.getRecipes(), Action.SKIP);
            return 0;
        }

        if (mode == ImportOptionsDto.ConflictMode.REPLACE && recipe != null) {
            recipeIngredientRepository.deleteAllByRecipeId(recipe.getId());
            existingByIngredientId.clear();
        }

        if (rowsList.isEmpty() || recipe == null) {
            return 0;
        }

        int writes = 0;
        Set<Long> seenInPackage = new HashSet<>();

        for (ExportItemDto.Recipe r : rowsList) {
            CraftItem ing = resolved.get(r.getIngredientName());
            if (ing == null || ing.getId() == null) {
                report.getWarnings().add("recipe of " + owner.getName()
                        + ": ingredient missing → " + r.getIngredientName());
                applyToSummary(report.getRecipes(), Action.FAIL);
                continue;
            }
            if (!seenInPackage.add(ing.getId())) {
                report.getWarnings().add("recipe of " + owner.getName()
                        + ": duplicate ingredient in package → " + r.getIngredientName());
                continue;
            }

            BigDecimal qty = r.getQuantity() == null ? BigDecimal.ZERO : r.getQuantity();
            BigDecimal currentQty = existingByIngredientId.get(ing.getId());

            if (currentQty == null) {
                recipeIngredientRepository.upsert(recipe.getId(), ing.getId(), qty);
                applyToSummary(report.getRecipes(), Action.CREATE);
                writes++;
            } else if (currentQty.compareTo(qty) != 0) {
                recipeIngredientRepository.upsert(recipe.getId(), ing.getId(), qty);
                applyToSummary(report.getRecipes(), Action.UPDATE);
                writes++;
            } else {
                applyToSummary(report.getRecipes(), Action.UNCHANGED);
            }
        }
        return writes;
    }


    private static <T> boolean setIfChanged(T current, T incoming, java.util.function.Consumer<T> setter,
                                            ImportOptionsDto.ConflictMode mode) {
        if (incoming == null && mode != ImportOptionsDto.ConflictMode.REPLACE) return false;
        if (Objects.equals(current, incoming)) return false;
        if (mode == ImportOptionsDto.ConflictMode.UPDATE && incoming == null) return false;
        setter.accept(incoming);
        return true;
    }

    /** Arxivdagi o'yin kodi; bo'sh yoki yaroqsiz bo'lsa {@code null} (yaroqsizi — ogohlantirish bilan). */
    private static String importedGameCode(ExportItemDto dto, ImportReportDto report) {
        try {
            return GameCodes.normalize(dto.getGameCode());
        } catch (IllegalArgumentException ex) {
            report.getWarnings().add("invalid game code: " + dto.getGameCode() + " (item " + dto.getName() + ")");
            return null;
        }
    }

    private static String orFallback(String v, String fallback) {
        return (v == null || v.isBlank()) ? fallback : v;
    }

    private static RowDto row(String identifier, Action action, String detail) {
        return RowDto.builder().identifier(identifier).action(action).detail(detail).build();
    }

    private static void applyToSummary(SectionSummaryDto s, Action action) {
        s.setTotal(s.getTotal() + 1);
        switch (action) {
            case CREATE -> s.setCreated(s.getCreated() + 1);
            case UPDATE, REPLACE -> s.setUpdated(s.getUpdated() + 1);
            case UNCHANGED -> s.setUnchanged(s.getUnchanged() + 1);
            case SKIP -> s.setSkipped(s.getSkipped() + 1);
            case FAIL -> s.setFailed(s.getFailed() + 1);
        }
    }

    private static ImportReportDto.ImportManifestSummaryDto summary(ExportManifestDto m, int imagesInArchive) {
        if (m == null) return null;
        return ImportReportDto.ImportManifestSummaryDto.builder()
                .formatVersion(m.getFormatVersion())
                .generator(m.getGenerator())
                .exportedAt(m.getExportedAt() == null ? null : m.getExportedAt().toString())
                .selection(m.getSelection())
                .categoriesCount(m.getCategoriesCount())
                .tagsCount(m.getTagsCount())
                .itemsCount(m.getItemsCount())
                .recipeRowsCount(m.getRecipeRowsCount())
                .imagesCount(imagesInArchive)
                .build();
    }
}
