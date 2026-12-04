package com.crafttree.controller;

import com.crafttree.dto.ContractDto;
import com.crafttree.dto.SaveContractRequest;
import com.crafttree.entity.User;
import com.crafttree.service.ContractService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * Foydalanuvchining o'yin kontraktlari. Autentifikatsiya talab qilinadi
 * (SecurityConfig: {@code /api/contracts/** → authenticated}).
 */
@RestController
@RequestMapping("/api/contracts")
@RequiredArgsConstructor
@Tag(name = "Contracts", description = "Foydalanuvchining o'yin kontraktlari (talablar, progress, mukofot, muddat)")
public class ContractController {

    private final ContractService contractService;

    @GetMapping
    @Operation(summary = "Mening kontraktlarim (yaqin muddat avval)")
    public List<ContractDto> list(@AuthenticationPrincipal User user,
                                  @RequestParam(required = false) String version) {
        return contractService.list(user, version);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Yangi kontrakt")
    public ContractDto create(@AuthenticationPrincipal User user,
                              @RequestBody SaveContractRequest request,
                              @RequestParam(required = false) String version) {
        return contractService.create(user, request, version);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Kontraktni to'liq yangilash (topshirish progressi ham shu yerda)")
    public ContractDto update(@AuthenticationPrincipal User user,
                              @PathVariable Long id,
                              @RequestBody SaveContractRequest request) {
        return contractService.update(user, id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Kontraktni o'chirish")
    public void delete(@AuthenticationPrincipal User user, @PathVariable Long id) {
        contractService.delete(user, id);
    }
}
