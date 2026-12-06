package com.crafttree.controller;

import com.crafttree.dto.PriceAlertDto;
import com.crafttree.dto.PriceAlertRequest;
import com.crafttree.entity.User;
import com.crafttree.service.PriceAlertService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Narx bildirishnomalari shartlari. Barcha endpointlar autentifikatsiya talab qiladi
 * (SecurityConfig: {@code /api/price-alerts/** → authenticated}).
 */
@RestController
@RequestMapping("/api/price-alerts")
@RequiredArgsConstructor
@Tag(name = "Price alerts", description = "Narx shartlari: bajarilsa bildirishnoma keladi")
public class PriceAlertController {

    private final PriceAlertService service;

    @GetMapping
    @Operation(summary = "Mening narx shartlarim (so'nggidan eskisiga)")
    public List<PriceAlertDto> list(@AuthenticationPrincipal User user) {
        return service.list(user);
    }

    @PostMapping
    @Operation(summary = "Yangi narx sharti")
    public PriceAlertDto create(@AuthenticationPrincipal User user, @RequestBody PriceAlertRequest request) {
        return service.create(user, request);
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Narx shartini o'chirish")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal User user, @PathVariable Long id) {
        service.delete(user, id);
        return ResponseEntity.noContent().build();
    }
}
