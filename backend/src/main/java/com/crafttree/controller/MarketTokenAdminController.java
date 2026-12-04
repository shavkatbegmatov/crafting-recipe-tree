package com.crafttree.controller;

import com.crafttree.dto.CreateMarketTokenRequest;
import com.crafttree.dto.MarketTokenCreatedDto;
import com.crafttree.dto.MarketTokenDto;
import com.crafttree.entity.User;
import com.crafttree.service.MarketTokenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Admin o'zining market recorder tokenlarini boshqaradi ({@code /api/admin/** → ADMIN}).
 */
@RestController
@RequestMapping("/api/admin/market/tokens")
@RequiredArgsConstructor
@Tag(name = "Market (admin)", description = "Market recorder API tokenlari")
public class MarketTokenAdminController {

    private final MarketTokenService tokenService;

    @GetMapping
    @Operation(summary = "Mening tokenlarim")
    public List<MarketTokenDto> list(@AuthenticationPrincipal User user) {
        return tokenService.list(user);
    }

    @PostMapping
    @Operation(summary = "Yangi token — qiymati faqat shu javobda bir marta qaytadi")
    public ResponseEntity<MarketTokenCreatedDto> create(@AuthenticationPrincipal User user,
                                                        @Valid @RequestBody CreateMarketTokenRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(tokenService.create(user, request.name()));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Tokenni bekor qilish")
    public ResponseEntity<Void> revoke(@AuthenticationPrincipal User user, @PathVariable Long id) {
        tokenService.revoke(user, id);
        return ResponseEntity.noContent().build();
    }
}
