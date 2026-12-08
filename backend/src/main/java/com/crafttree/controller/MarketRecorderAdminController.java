package com.crafttree.controller;

import com.crafttree.dto.MarketRecorderDto;
import com.crafttree.service.MarketRecorderAdminService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Admin: market ma'lumotini kim yuborayotgani ({@code /api/admin/** → ADMIN}). Ruxsat berish va
 * olish — {@code PATCH /api/admin/users/{id}/market-recorder}.
 */
@RestController
@RequestMapping("/api/admin/market/recorders")
@RequiredArgsConstructor
@Tag(name = "Market (admin)", description = "Market recorder'lari")
public class MarketRecorderAdminController {

    private final MarketRecorderAdminService service;

    @GetMapping
    @Operation(summary = "Recorder'lar: ruxsat, tokenlar va oxirgi `days` kundagi snapshotlar (1..90)")
    public List<MarketRecorderDto> list(@RequestParam(defaultValue = "7") int days) {
        return service.list(days);
    }
}
