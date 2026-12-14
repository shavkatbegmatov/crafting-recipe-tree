package com.crafttree.controller;

import com.crafttree.dto.BotWatchDto;
import com.crafttree.dto.BotWatchRequest;
import com.crafttree.entity.User;
import com.crafttree.service.BotWatchService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * Botlar holatini kuzatish sozlamasi. Barcha endpointlar autentifikatsiya talab qiladi
 * (SecurityConfig: {@code /api/bot-watch/** → authenticated}).
 */
@RestController
@RequestMapping("/api/bot-watch")
@RequiredArgsConstructor
@Tag(name = "Bot watch", description = "Bot to'xtab qolsa, trumi to'lsa yoki energiyasi tugasa — bildirishnoma")
public class BotWatchController {

    private final BotWatchService service;

    @GetMapping
    @Operation(summary = "Mening sozlamam (sozlanmagan bo'lsa enabled=false)")
    public BotWatchDto get(@AuthenticationPrincipal User user) {
        return service.get(user);
    }

    @PutMapping
    @Operation(summary = "Bot bildirishnomasi shartlarini saqlash")
    public BotWatchDto save(@AuthenticationPrincipal User user, @RequestBody BotWatchRequest request) {
        return service.save(user, request);
    }

    @DeleteMapping
    @Operation(summary = "O'chirish")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal User user) {
        service.delete(user);
        return ResponseEntity.noContent().build();
    }
}
