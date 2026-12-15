package com.crafttree.service;

import com.crafttree.entity.Contract;
import com.crafttree.entity.ContractRequirement;
import com.crafttree.entity.NotificationType;
import com.crafttree.repository.ContractRepository;
import com.crafttree.repository.NotificationRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Tugallanmagan kontraktlarning muddati yaqinlashganda (≤24 soat va ≤3 soat) sayt va
 * Telegram'ga eslatma yuboradi. Takror yuborilmasligi uchun {@code notifications.params}
 * ichidagi {@code key} ({@code <contractId>|<stage>|<deadlineEpoch>}) bo'yicha tekshiriladi —
 * muddat o'zgartirilsa eslatma qaytadan ishlaydi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ContractDeadlineService {

    static final Duration WARN_24H = Duration.ofHours(24);
    static final Duration WARN_3H = Duration.ofHours(3);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final ContractRepository contractRepository;
    private final NotificationRepository notificationRepository;
    private final NotificationService notificationService;

    @Scheduled(
            fixedDelayString = "${app.contracts.deadline-check-ms:300000}",
            initialDelayString = "${app.contracts.deadline-initial-delay-ms:60000}"
    )
    public void poll() {
        try {
            int sent = checkDeadlines(Instant.now());
            if (sent > 0) {
                log.info("Contract deadline alerts sent: {}", sent);
            }
        } catch (RuntimeException e) {
            log.warn("Contract deadline check failed: {}", e.toString());
        }
    }

    @Transactional
    public int checkDeadlines(Instant now) {
        List<Contract> upcoming = contractRepository.findWithUpcomingDeadline(now, now.plus(WARN_24H));
        int sent = 0;
        for (Contract c : upcoming) {
            if (c.getRequirements() == null || c.getRequirements().isEmpty() || c.getDeadline() == null) {
                continue;
            }
            Duration left = Duration.between(now, c.getDeadline());
            if (left.isZero() || left.isNegative()) {
                continue;
            }
            double sum = 0.0;
            int remainingItems = 0;
            Set<String> codes = new LinkedHashSet<>();
            for (ContractRequirement r : c.getRequirements()) {
                BigDecimal req = r.getRequiredQuantity();
                BigDecimal del = r.getDeliveredQuantity();
                if (req == null || req.signum() <= 0) {
                    sum += 1.0;
                    continue;
                }
                if (del == null || del.compareTo(req) < 0) {
                    remainingItems++;
                    if (r.getItem() != null && r.getItem().getGameCode() != null && !r.getItem().getGameCode().isBlank()
                            && codes.size() < 4) {
                        codes.add(r.getItem().getGameCode().strip());
                    }
                }
                if (del != null && del.signum() > 0) {
                    sum += Math.min(1.0, del.doubleValue() / req.doubleValue());
                }
            }
            if (remainingItems == 0) {
                continue;
            }

            String stage = left.compareTo(WARN_3H) <= 0 ? "3h" : "24h";
            String key = c.getId() + "|" + stage + "|" + c.getDeadline().getEpochSecond();
            String pattern = "%\"key\":\"" + key + "\"%";
            if (notificationRepository.existsByRecipientAndTypeAndParamsLike(
                    c.getUser().getId(), NotificationType.CONTRACT_DEADLINE, pattern)) {
                continue;
            }

            long progressPct = Math.round((sum / c.getRequirements().size()) * 100.0);
            long minutesLeft = Math.max(1L, left.toMinutes());
            String paramsJson = buildParams(key, c, stage, minutesLeft, progressPct, remainingItems, new ArrayList<>(codes));
            notificationService.notifyUser(c.getUser(), NotificationType.CONTRACT_DEADLINE, null,
                    "/contracts", paramsJson);
            sent++;
        }
        return sent;
    }

    private static String buildParams(String key, Contract c, String stage, long minutesLeft,
                                      long progressPct, int remainingItems, List<String> codes) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        m.put("contractId", c.getId());
        if (c.getCorporation() != null && !c.getCorporation().isBlank()) {
            m.put("corporation", c.getCorporation());
        }
        m.put("title", c.getTitle());
        m.put("stage", stage);
        m.put("minutesLeft", minutesLeft);
        m.put("progressPct", progressPct);
        m.put("remainingItems", remainingItems);
        if (codes != null && !codes.isEmpty()) {
            m.put("codes", codes);
        }
        try {
            return JSON.writeValueAsString(m);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
