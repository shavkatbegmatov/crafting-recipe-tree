package com.crafttree.controller;

import com.crafttree.dto.*;
import com.crafttree.entity.User;
import com.crafttree.service.GameStorageService;
import com.crafttree.service.MarketDealService;
import com.crafttree.service.MarketService;
import com.crafttree.service.MarketTokenService;
import com.crafttree.service.RecorderHealthService;
import com.crafttree.service.WalletAlertService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * ERZ o'yini market narxlari.
 * <ul>
 *   <li>{@code POST /snapshots} — recorder (tools/erz-market-recorder) narx yuboradi; JWT emas,
 *       {@code X-Market-Token} sarlavhasidagi admin tokeni bilan (SecurityConfig'da permitAll,
 *       token shu yerda tekshiriladi).</li>
 *   <li>{@code POST /storage} — recorder o'yindagi baza omborining holatini yuboradi (xuddi shu token).</li>
 *   <li>{@code POST /bases/names} — recorder bilgan hab nomlari (xuddi shu token).</li>
 *   <li>{@code POST /bases/seen} — recorder: market ochiq, narxlar o'zgarmagan (xuddi shu token).</li>
 *   <li>{@code POST /wallet} — recorder: o'yinchining joriy ₣ balansi (xuddi shu token).</li>
 *   <li>{@code POST /deals} — recorder: o'yinchining aniq market bitimlari (xuddi shu token).</li>
 *   <li>{@code POST /recorder/heartbeat} — recorder holati har daqiqada (xuddi shu token).</li>
 *   <li>Qolgan GET'lar — saytga kirgan foydalanuvchilar uchun.</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/market")
@RequiredArgsConstructor
@Tag(name = "Market", description = "O'yin marketidagi narxlar tarixi")
public class MarketController {

    public static final String TOKEN_HEADER = "X-Market-Token";

    private final MarketService marketService;
    private final MarketTokenService tokenService;
    private final GameStorageService gameStorageService;
    private final WalletAlertService walletAlertService;
    private final MarketDealService marketDealService;
    private final RecorderHealthService recorderHealthService;

    @PostMapping("/snapshots")
    @Operation(summary = "Recorder'dan market snapshoti qabul qilish (X-Market-Token)")
    public ResponseEntity<MarketIngestResultDto> ingest(
            @RequestHeader(value = TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MarketIngestRequest request) {
        User uploader = tokenService.authenticate(token);
        MarketIngestResultDto result = marketService.ingest(uploader, request);
        return ResponseEntity.status("created".equals(result.status()) ? HttpStatus.CREATED : HttpStatus.OK)
                .body(result);
    }

    @PostMapping("/storage")
    @Operation(summary = "Recorder'dan o'yindagi baza ombori holatini qabul qilish (X-Market-Token)")
    public GameStorageIngestResultDto storage(
            @RequestHeader(value = TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody GameStorageRequest request) {
        User owner = tokenService.authenticate(token);
        return gameStorageService.ingest(owner, request);
    }

    @PostMapping("/bases/names")
    @Operation(summary = "Recorder bilgan hab nomlari (X-Market-Token)")
    public MarketBaseNamesResultDto baseNames(
            @RequestHeader(value = TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MarketBaseNamesRequest request) {
        User uploader = tokenService.authenticate(token);
        return marketService.renameBases(uploader, request);
    }

    @PostMapping("/bases/seen")
    @Operation(summary = "Recorder: market ochiq, narxlar o'zgarmagan — yangilik vaqtini tasdiqlash (X-Market-Token)")
    public MarketSeenResultDto seen(
            @RequestHeader(value = TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MarketSeenRequest request) {
        User uploader = tokenService.authenticate(token);
        return marketService.confirmSeen(uploader, request);
    }

    @PostMapping("/wallet")
    @Operation(summary = "Recorder: o'yinchining joriy ₣ balansi (X-Market-Token) — oshganda sayt va Telegram xabari")
    public WalletUpdateResultDto wallet(
            @RequestHeader(value = TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody WalletUpdateRequest request) {
        User owner = tokenService.authenticate(token);
        return walletAlertService.ingest(owner, request);
    }

    @PostMapping("/deals")
    @Operation(summary = "Recorder: o'yinchining aniq market bitimlari (NotificationMarketDeals, X-Market-Token)")
    public MarketDealsResultDto deals(
            @RequestHeader(value = TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody MarketDealsRequest request) {
        User owner = tokenService.authenticate(token);
        return marketDealService.ingest(owner, request);
    }

    @PostMapping("/recorder/heartbeat")
    @Operation(summary = "Recorder holati har daqiqada (X-Market-Token): o'yin ulangan, lekin trafik "
            + "ko'rinmasa egasiga sayt va Telegram xabari")
    public Map<String, Object> heartbeat(
            @RequestHeader(value = TOKEN_HEADER, required = false) String token,
            @Valid @RequestBody RecorderHeartbeatRequest request) {
        MarketTokenService.RecorderAuth auth = tokenService.authenticateRecorder(token);
        recorderHealthService.heartbeat(auth, request, Instant.now());
        return Map.of("ok", true);
    }

    @GetMapping("/deals")
    @Operation(summary = "Foydalanuvchining bozor oldi-sotdi tarixi va umumiy hisobi")
    public MarketDealHistoryDto dealHistory(
            @AuthenticationPrincipal User user,
            @RequestParam(required = false) Integer days,
            @RequestParam(required = false) String side,
            @RequestParam(required = false) String baseId) {
        return marketDealService.history(user, days, side, baseId);
    }

    @PostMapping("/deals/manual")
    @Operation(summary = "Oldi-sotdi hisobiga qo'lda bitim qo'shish")
    public MarketDealHistoryDto.DealRow createManualDeal(
            @AuthenticationPrincipal User user,
            @Valid @RequestBody ManualMarketDealRequest request) {
        return marketDealService.createManual(user, request);
    }

    @DeleteMapping("/deals/{id}")
    @Operation(summary = "Oldi-sotdi hisobidan bitimni o'chirish")
    public Map<String, Object> deleteDeal(
            @AuthenticationPrincipal User user,
            @PathVariable Long id) {
        marketDealService.delete(user, id);
        return Map.of("ok", true);
    }

    @GetMapping("/bases")
    @Operation(summary = "Narxlari yozilgan hablar")
    public List<MarketBaseDto> bases() {
        return marketService.bases();
    }

    @GetMapping("/latest")
    @Operation(summary = "Habning eng oxirgi narxlari va order kitobi")
    public MarketLatestDto latest(@RequestParam String base) {
        return marketService.latest(base);
    }

    @GetMapping("/snapshots")
    @Operation(summary = "Habning so'nggi `days` kundagi snapshotlari va har birida o'zgargan itemlar soni (vaqt shkalasi)")
    public MarketTimelineDto snapshots(@RequestParam String base,
                                       @RequestParam(defaultValue = "7") int days) {
        return marketService.timeline(base, days);
    }

    @GetMapping("/snapshots/{id}")
    @Operation(summary = "O'tgan snapshot: o'sha paytdagi narxlar va order kitobi")
    public MarketLatestDto snapshot(@PathVariable long id) {
        return marketService.snapshot(id);
    }

    @GetMapping("/history")
    @Operation(summary = "Item narx tarixi (eng yaxshi ask/bid)")
    public List<MarketPricePointDto> history(@RequestParam String base,
                                             @RequestParam String item,
                                             @RequestParam(defaultValue = "30") int days) {
        return marketService.history(base, item, days);
    }

    @GetMapping("/stats")
    @Operation(summary = "Barcha hablar: so'nggi `days` kundagi odatiy narxlar (vaqt bo'yicha og'irlikli) va savdo faolligi")
    public List<MarketHubStatsDto> stats(@RequestParam(defaultValue = "7") int days) {
        return marketService.stats(days);
    }
}
