package com.crafttree.controller;

import com.crafttree.dto.TelegramImageModeRequest;
import com.crafttree.dto.TelegramLangRequest;
import com.crafttree.dto.TelegramLinkDto;
import com.crafttree.dto.TelegramMutedRequest;
import com.crafttree.dto.TelegramStatusDto;
import com.crafttree.entity.User;
import com.crafttree.service.telegram.TelegramCommandService;
import com.crafttree.service.telegram.TelegramItemMediaService;
import com.crafttree.service.telegram.TelegramService;
import com.fasterxml.jackson.databind.JsonNode;
import io.swagger.v3.oas.annotations.Hidden;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Pattern;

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

    private static final Pattern MEDIA_CODES = Pattern.compile("[A-Za-z0-9_,-]{1,160}");

    private final TelegramService service;
    private final TelegramCommandService commands;
    private final TelegramItemMediaService media;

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

    @PutMapping("/image-mode")
    @Operation(summary = "Bot xabarlarida material rasmlarini ko'rsatish rejimi (preview, photo, off)")
    public TelegramStatusDto imageMode(@AuthenticationPrincipal User user, @RequestBody TelegramImageModeRequest body) {
        return service.setImageMode(user, body == null ? null : body.mode());
    }

    /** Telegram link_preview uchun 256×256 kvadrat HUD kartochka PNG (autentifikatsiyasiz). */
    @Hidden
    @GetMapping(value = "/media/{codes}.png", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> mediaPreview(@PathVariable String codes) {
        if (codes == null || !MEDIA_CODES.matcher(codes).matches()) {
            return ResponseEntity.notFound().build();
        }
        List<String> list = Arrays.asList(codes.split(","));
        byte[] png = media.renderPreviewSquare(list);
        if (png == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePublic())
                .contentType(MediaType.IMAGE_PNG)
                .body(png);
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
