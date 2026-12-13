package com.crafttree.controller;

import com.crafttree.dto.RouteAlertDto;
import com.crafttree.dto.RouteAlertRequest;
import com.crafttree.entity.User;
import com.crafttree.service.RouteAlertService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * Foydali yo'llar haqida bildirishnoma sozlamasi. Barcha endpointlar autentifikatsiya talab qiladi
 * (SecurityConfig: {@code /api/route-alerts/** → authenticated}).
 */
@RestController
@RequestMapping("/api/route-alerts")
@RequiredArgsConstructor
@Tag(name = "Route alerts", description = "Narxi yangi hablar orasida foydali yo'l chiqsa — bildirishnoma")
public class RouteAlertController {

    private final RouteAlertService service;

    @GetMapping
    @Operation(summary = "Mening sozlamam (o'chiq bo'lsa enabled=false)")
    public RouteAlertDto get(@AuthenticationPrincipal User user) {
        return service.get(user);
    }

    @PutMapping
    @Operation(summary = "Yoqish yoki minimal foydani o'zgartirish")
    public RouteAlertDto save(@AuthenticationPrincipal User user, @RequestBody RouteAlertRequest request) {
        return service.save(user, request);
    }

    @DeleteMapping
    @Operation(summary = "O'chirish")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal User user) {
        service.delete(user);
        return ResponseEntity.noContent().build();
    }
}
