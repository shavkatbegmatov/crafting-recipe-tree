package com.crafttree.controller;

import com.crafttree.dto.RecipeBookEntryDto;
import com.crafttree.service.RecipeService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Retseptlar kitobi: versiyadagi barcha retseptlar bitta javobda. Item sahifasidagi retsept
 * ommaviy bo'lgani kabi bu ham ommaviy (SecurityConfig'dagi umumiy GET qoidasi).
 */
@RestController
@RequestMapping("/api/recipes")
@RequiredArgsConstructor
@Tag(name = "Recipes", description = "Versioned recipe CRUD")
public class RecipeBookController {

    private final RecipeService recipeService;

    @GetMapping
    @Operation(summary = "Versiyadagi barcha retseptlar ixcham ko'rinishda (default: joriy versiya)")
    public List<RecipeBookEntryDto> list(@RequestParam(value = "version", required = false) String version) {
        return recipeService.listForVersion(version);
    }
}
