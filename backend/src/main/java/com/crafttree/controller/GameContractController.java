package com.crafttree.controller;

import com.crafttree.dto.GameContractsDto;
import com.crafttree.dto.GameContractsRequest;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.entity.User;
import com.crafttree.service.GameContractService;
import com.crafttree.service.MarketTokenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * O'yindagi kontraktlar: recorder market token bilan yuboradi, egasi o'qiydi. Qo'lda kiritilganlari —
 * {@link ContractController}.
 */
@RestController
@RequiredArgsConstructor
@Tag(name = "Contracts", description = "Foydalanuvchining o'yin kontraktlari (talablar, progress, mukofot, muddat)")
public class GameContractController {

    private final GameContractService service;
    private final MarketTokenService tokenService;

    @PostMapping("/api/market/contracts")
    @Operation(summary = "Recorder'dan kontraktlar holatini qabul qilish (X-Market-Token)")
    public MapIngestResultDto ingest(
            @RequestHeader(value = MarketController.TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody GameContractsRequest request) {
        User uploader = tokenService.authenticate(token);
        return service.ingest(uploader, request);
    }

    @GetMapping("/api/contracts/game")
    @Operation(summary = "O'yindagi kontraktlarim: olingani, takliflar, kompaniyalar ta'siri, mavsum va bonus")
    public GameContractsDto game(@AuthenticationPrincipal User user) {
        return service.get(user);
    }
}
