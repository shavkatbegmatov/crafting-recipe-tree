package com.crafttree.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * O'yindagi kontraktlarim — nomlari 4 tilda, itemlari katalogdagi id bilan. Recorder hali yubormagan
 * bo'lsa {@code capturedAt} — {@code null}, ro'yxatlar bo'sh.
 */
public record GameContractsDto(
        Instant capturedAt,
        List<Offer> offers,
        List<Active> active,
        List<Company> companies,
        /** Shu vaqtdan keyin kontraktlar kompaniyalar ta'siriga qo'shilmaydi. */
        Instant seasonBoundary,
        Instant seasonEnd,
        ShiftBonus bonus) {

    /** Nom to'rt tilda (frontend {@code getField} bilan o'qiydi). */
    public record Name(String name, String nameUz, String nameEn, String nameUzCyr) {
    }

    /** Kontrakt bosqichi: {@code hint} — nima qilish kerakligi (tanishuv kontraktlarida, aks holda null). */
    public record Stage(String company, String project, Name projectName, String template, Name templateName,
                        Name hint, int number) {
    }

    /** Talab: {@code itemId} — katalogda bo'lmasa null, {@code pieces} — dona (aks holda kg). */
    public record Requirement(String code, Long itemId, boolean pieces, double required, double delivered) {
    }

    /** Topshirish zonasi — xaritadagi hujayra. */
    public record Zone(int x, int y) {
    }

    /** {@code progress/cap} — butun loyiha bosqichining (hamma o'yinchilar bilan) bajarilishi. */
    public record Offer(Stage stage, List<Requirement> requirements, double reward, int progressDelta, int progress,
                        int cap, Zone zone, boolean fromBaseStorage, Long durationSeconds, int objectiveTarget) {
    }

    public record Check(String kind, String item, double fed, boolean done, int count, int progress) {
    }

    /** {@code progressPct} — joriy topshirish (yoki topshiriqlar) bajarilishi, 0..100. */
    public record Active(Stage stage, UUID instanceId, List<Requirement> requirements, double reward,
                         int progressDelta, int progress, int cap, Zone zone, Instant acceptedAt, Instant expiresAt,
                         int deliveredCount, double deliveredFed, int bonusCoef, boolean fromBaseStorage,
                         String cancelRefund, int objectiveProgress, int objectiveTarget, List<Check> checklist,
                         boolean claimable, int progressPct) {
    }

    /** Kompaniya ta'siri: mavsumda kiritilgan jami pul va shundan meniki. */
    public record Company(String code, double total, double mine) {
    }

    /** Smena bonusi: birinchi topshirish mukofotini {@code coef} ga ko'paytiradi. */
    public record ShiftBonus(boolean available, Instant readyAt, int coef) {
    }
}
