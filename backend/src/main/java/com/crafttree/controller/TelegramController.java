package com.crafttree.controller;

import com.crafttree.dto.TelegramLangRequest;
import com.crafttree.dto.TelegramLinkDto;
import com.crafttree.dto.TelegramMutedRequest;
import com.crafttree.dto.TelegramStatusDto;
import com.crafttree.entity.User;
import com.crafttree.service.telegram.TelegramCommandService;
import com.crafttree.service.telegram.TelegramService;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.Hidden;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * Telegram bildirishnomalari. Webhook'dan tashqari barcha endpointlar autentifikatsiya talab
 * qiladi (SecurityConfig). Webhook'ni Telegram chaqiradi — JWT o'rniga maxfiy sarlavha bilan.
 */
@Slf4j
@RestController
@RequestMapping("/api/telegram")
@RequiredArgsConstructor
@Tag(name = "Telegram", description = "Bildirishnomalarni Telegram botga ulash")
public class TelegramController {

    private final TelegramService service;
    private final TelegramCommandService commands;

    @GetMapping
    @Operation(summary = "Telegram holati: bot sozlanganmi, akkauntga ulanganmi")
    public TelegramStatusDto status(@AuthenticationPrincipal User user) {
        return service.status(user);
    }

    @PostMapping("/link")
    @Operation(summary = "Bir martalik ulash havolasi (t.me/<bot>?start=..., 15 daqiqa)")
    public TelegramLinkDto link(@AuthenticationPrincipal User user, @RequestBody(required = false) TelegramLangRequest body) {
        return service.createLink(user, body == null ? null : body.lang());
    }

    @PutMapping("/lang")
    @Operation(summary = "Bot xabarlari tili")
    public TelegramStatusDto lang(@AuthenticationPrincipal User user, @RequestBody TelegramLangRequest body) {
        return service.setLang(user, body.lang());
    }

    @PutMapping("/muted")
    @Operation(summary = "Telegram'ga yuborilmaydigan bildirishnoma turlari (to'liq ro'yxat; sayt o'zgarmaydi)")
    public TelegramStatusDto muted(@AuthenticationPrincipal User user, @RequestBody TelegramMutedRequest body) {
        return service.setMuted(user, body.types());
    }

    @DeleteMapping
    @Operation(summary = "Telegram'ni akkauntdan uzish")
    public ResponseEntity<Void> unlink(@AuthenticationPrincipal User user) {
        service.unlink(user);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/test")
    @Operation(summary = "Ulangan chatga sinov xabari")
    public ResponseEntity<Void> test(@AuthenticationPrincipal User user) {
        service.sendTest(user);
        return ResponseEntity.noContent().build();
    }

    /**
     * Telegram yangilanishlari. Har doim 200 qaytariladi (xato bo'lsa ham) — aks holda Telegram
     * o'sha yangilanishni qayta-qayta yuboraveradi.
     */
    @Hidden
    @PostMapping("/webhook")
    public ResponseEntity<Void> webhook(@RequestHeader(value = "X-Telegram-Bot-Api-Secret-Token", required = false) String secret,
                                        @RequestBody JsonNode update) {
        if (!service.isValidWebhookSecret(secret)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }
        try {
            commands.handleUpdate(update);
        } catch (RuntimeException e) {
            log.warn("Telegram webhook yangilanishi qayta ishlanmadi: {}", e.toString());
        }
        return ResponseEntity.ok().build();
    }
}
