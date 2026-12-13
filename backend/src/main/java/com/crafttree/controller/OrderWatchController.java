package com.crafttree.controller;

import com.crafttree.dto.OrderWatchDto;
import com.crafttree.dto.OrderWatchRequest;
import com.crafttree.entity.User;
import com.crafttree.service.OrderWatchService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/**
 * O'yindagi orderlarimni kuzatish sozlamasi. Barcha endpointlar autentifikatsiya talab qiladi
 * (SecurityConfig: {@code /api/order-watch/** → authenticated}).
 */
@RestController
@RequestMapping("/api/order-watch")
@RequiredArgsConstructor
@Tag(name = "Order watch", description = "O'yindagi orderlarimdan yaxshiroq narx qo'yilsa — bildirishnoma")
public class OrderWatchController {

    private final OrderWatchService service;

    @GetMapping
    @Operation(summary = "Mening sozlamam (nik kiritilmagan bo'lsa enabled=false)")
    public OrderWatchDto get(@AuthenticationPrincipal User user) {
        return service.get(user);
    }

    @PutMapping
    @Operation(summary = "O'yindagi nikni va bildirishnomani saqlash")
    public OrderWatchDto save(@AuthenticationPrincipal User user, @RequestBody OrderWatchRequest request) {
        return service.save(user, request);
    }

    @DeleteMapping
    @Operation(summary = "O'chirish")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal User user) {
        service.delete(user);
        return ResponseEntity.noContent().build();
    }
}
