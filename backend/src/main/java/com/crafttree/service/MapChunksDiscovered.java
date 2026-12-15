package com.crafttree.service;

import com.crafttree.entity.User;

import java.util.List;

/**
 * Xaritaga yangi (avval bazada bo'lmagan) chunk'lar saqlanganda commit'dan keyin tinglanadi —
 * boy yoki noyob kon aniqlansa {@link MapDepositAlertService} foydalanuvchiga xabar yuboradi.
 */
public record MapChunksDiscovered(User uploader, List<MapDepositAlertService.ChunkSummary> chunks) {
}
