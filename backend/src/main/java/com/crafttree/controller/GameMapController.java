package com.crafttree.controller;

import com.crafttree.dto.MapChunkDto;
import com.crafttree.dto.MapChunksIngestRequest;
import com.crafttree.dto.MapIngestResultDto;
import com.crafttree.dto.MapOverviewDto;
import com.crafttree.entity.User;
import com.crafttree.service.GameMapService;
import com.crafttree.service.MarketTokenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * O'yin xaritasi. {@code POST /chunks} — recorder ({@code X-Market-Token}, market bilan bir xil token);
 * GET'lar — saytga kirgan foydalanuvchilar uchun (SecurityConfig: {@code /api/market/**}).
 */
@RestController
@RequestMapping("/api/market/map")
@RequiredArgsConstructor
@Tag(name = "Game map", description = "O'yin xaritasi: recorder yig'gan chunk'lar")
public class GameMapController {

    private final GameMapService mapService;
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
    @Operation(summary = "Hududdagi chunk'larning hujayralari (ko'pi bilan 400 chunk)")
    public List<MapChunkDto> chunks(@RequestParam int x0, @RequestParam int y0,
                                    @RequestParam int x1, @RequestParam int y1) {
        return mapService.chunks(x0, y0, x1, y1);
    }
}
