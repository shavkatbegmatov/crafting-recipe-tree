package com.crafttree.controller;

import com.crafttree.dto.MapBlocksDto;
import com.crafttree.dto.MapBotsDto;
import com.crafttree.dto.MapBotsIngestRequest;
import com.crafttree.dto.MapBotsLiveRequest;
import com.crafttree.dto.MapChunkDto;
import com.crafttree.dto.MapChunksIngestRequest;
import com.crafttree.dto.MapHistoryDto;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.dto.MapOverviewDto;
import com.crafttree.dto.MiningProfileDto;
import com.crafttree.dto.MiningProfileRequest;
import com.crafttree.entity.User;
import com.crafttree.service.GameBotLiveService;
import com.crafttree.service.GameBotTrackService;
import com.crafttree.service.GameMapService;
import com.crafttree.service.GameMiningProfileService;
import com.crafttree.service.MapBlockService;
import com.crafttree.service.MarketTokenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;

/**
 * O'yin xaritasi. {@code POST /chunks} va {@code POST /bots} — recorder ({@code X-Market-Token}, market
 * bilan bir xil token); GET'lar — saytga kirgan foydalanuvchilar uchun (SecurityConfig: {@code /api/market/**}).
 */
@RestController
@RequestMapping("/api/market/map")
@RequiredArgsConstructor
@Tag(name = "Game map", description = "O'yin xaritasi: recorder yig'gan chunk'lar")
public class GameMapController {

    private final GameMapService mapService;
    private final GameBotTrackService botService;
    private final GameBotLiveService liveService;
    private final GameMiningProfileService miningService;
    private final MapBlockService blockService;
    private final MarketTokenService tokenService;

    @PostMapping("/chunks")
    @Operation(summary = "Recorder'dan xarita chunk'larini qabul qilish (X-Market-Token)")
    public MapIngestResultDto ingest(
            @RequestHeader(value = MarketController.TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MapChunksIngestRequest request) {
        User uploader = tokenService.authenticate(token);
        return mapService.ingest(uploader, request);
    }

    @GetMapping("/overview")
    @Operation(summary = "Barcha chunk'lar: koordinata, asosiy tog' jinsi, ochilgan ulush")
    public MapOverviewDto overview() {
        return mapService.overview();
    }

    @GetMapping("/chunks")
    @Operation(summary = "Hududdagi chunk'larning hujayralari (ko'pi bilan 400 chunk); `at` (unix ms) — "
            + "o'sha paytdagi holat")
    public List<MapChunkDto> chunks(@RequestParam int x0, @RequestParam int y0,
                                    @RequestParam int x1, @RequestParam int y1,
                                    @RequestParam(required = false) Long at) {
        return at == null
                ? mapService.chunks(x0, y0, x1, y1)
                : mapService.chunksAt(x0, y0, x1, y1, Instant.ofEpochMilli(at));
    }

    @GetMapping("/blocks")
    @Operation(summary = "Butun ruda bloklari: `rock` — jins kodi, `shape` — 2x2, 3x2, 4x3; `x`, `y` hujayrasiga "
            + "eng yaqin 400 tasi; `x0..y1` — hudud (chunk'larda), berilmasa butun xarita")
    public MapBlocksDto blocks(@RequestParam int rock, @RequestParam String shape,
                               @RequestParam int x, @RequestParam int y,
                               @RequestParam(required = false) Integer x0, @RequestParam(required = false) Integer y0,
                               @RequestParam(required = false) Integer x1, @RequestParam(required = false) Integer y1) {
        MapBlockService.Area area = x0 == null || y0 == null || x1 == null || y1 == null
                ? null : new MapBlockService.Area(x0, y0, x1, y1);
        return blockService.find(rock, shape, x, y, area);
    }

    @GetMapping("/history")
    @Operation(summary = "Xarita tarixi: so'nggi `hours` soatdagi o'zgarishlar va davr boshidagi holat (1..720)")
    public MapHistoryDto history(@RequestParam(defaultValue = "24") int hours) {
        return mapService.history(hours);
    }

    @PostMapping("/bots")
    @Operation(summary = "Recorder'dan botlar yo'lini qabul qilish (X-Market-Token)")
    public MapIngestResultDto ingestBots(
            @RequestHeader(value = MarketController.TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MapBotsIngestRequest request) {
        User uploader = tokenService.authenticate(token);
        return botService.ingest(uploader, request);
    }

    @PostMapping("/bots/live")
    @Operation(summary = "Recorder'dan botlarning hozirgi joyi (har necha soniyada; X-Market-Token) — "
            + "bot egasiga WebSocket orqali darhol boradi")
    public MapIngestResultDto liveBots(
            @RequestHeader(value = MarketController.TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MapBotsLiveRequest request) {
        User uploader = tokenService.authenticate(token);
        return liveService.ingest(uploader, request);
    }

    @GetMapping("/bots")
    @Operation(summary = "Mening botlarim: oxirgi joyi va so'nggi `hours` soatdagi yo'li (1..720)")
    public MapBotsDto bots(@AuthenticationPrincipal User user, @RequestParam(defaultValue = "24") int hours) {
        return botService.list(user, hours);
    }

    @PostMapping("/mining")
    @Operation(summary = "Recorder'dan qazish ko'paytmalarini qabul qilish: ko'nikmalar va bot modullari (X-Market-Token)")
    public MapIngestResultDto ingestMining(
            @RequestHeader(value = MarketController.TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MiningProfileRequest request) {
        User uploader = tokenService.authenticate(token);
        return miningService.ingest(uploader, request);
    }

    @GetMapping("/mining")
    @Operation(summary = "Mening qazish ko'paytmalarim: ko'nikmalar va botlarim modullari ta'siri")
    public MiningProfileDto mining(@AuthenticationPrincipal User user) {
        return miningService.get(user);
    }
}
