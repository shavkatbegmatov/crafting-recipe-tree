package com.crafttree.service;

import com.crafttree.dto.GameContractsDto;
import com.crafttree.entity.Contract;
import com.crafttree.entity.ContractRequirement;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.crafttree.repository.ContractRepository;
import com.crafttree.repository.NotificationRepository;
import com.crafttree.repository.UserRepository;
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
 * <p>
 * Qo'lda kiritilgan kontraktlar ham, recorder yuborgan o'yindagisi ({@link GameContractService},
 * kaliti {@code g:<instanceId>|...}) ham tekshiriladi.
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
    private final GameContractService gameContractService;
    private final UserRepository userRepository;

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

            Map<String, Object> about = new LinkedHashMap<>();
            about.put("contractId", c.getId());
            if (c.getCorporation() != null && !c.getCorporation().isBlank()) {
                about.put("corporation", c.getCorporation());
            }
            about.put("title", c.getTitle());
            long progressPct = Math.round((sum / c.getRequirements().size()) * 100.0);
            if (remind(c.getUser(), String.valueOf(c.getId()), about, c.getDeadline(), now, progressPct,
                    remainingItems, codes)) {
                sent++;
            }
        }
        return sent + checkGameContracts(now);
    }

    /** O'yindan kelgan kontrakt: nomi foydalanuvchi tilida chiqishi uchun 4 tilda yoziladi. */
    private int checkGameContracts(Instant now) {
        int sent = 0;
        for (GameContractService.Upcoming u : gameContractService.upcoming(now, now.plus(WARN_24H))) {
            GameContractsDto.Active c = u.contract();
            int remaining = GameContractService.remaining(c);
            User user = remaining == 0 ? null : userRepository.findById(u.userId()).orElse(null);
            if (user == null) {
                continue;
            }
            GameContractsDto.Name title = c.stage().templateName();
            Map<String, Object> about = new LinkedHashMap<>();
            about.put("corporation", c.stage().company());
            about.put("title", title.name());
            about.put("titleUz", title.nameUz());
            about.put("titleEn", title.nameEn());
            about.put("titleUzCyr", title.nameUzCyr());
            Set<String> codes = new LinkedHashSet<>();
            c.requirements().stream().filter(q -> q.delivered() < q.required()).limit(4)
                    .forEach(q -> codes.add(q.code()));
            if (remind(user, "g:" + c.instanceId(), about, c.expiresAt(), now, c.progressPct(), remaining, codes)) {
                sent++;
            }
        }
        return sent;
    }

    /** Bosqich (24 yoki 3 soat) bo'yicha bir marta yuboradi. Qaytaradi: yuborildimi. */
    private boolean remind(User user, String id, Map<String, Object> about, Instant deadline, Instant now,
                           long progressPct, int remainingItems, Set<String> codes) {
        Duration left = Duration.between(now, deadline);
        String stage = left.compareTo(WARN_3H) <= 0 ? "3h" : "24h";
        String key = id + "|" + stage + "|" + deadline.getEpochSecond();
        if (notificationRepository.existsByRecipientAndTypeAndParamsLike(
                user.getId(), NotificationType.CONTRACT_DEADLINE, "%\"key\":\"" + key + "\"%")) {
            return false;
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("key", key);
        m.putAll(about);
        m.put("stage", stage);
        m.put("minutesLeft", Math.max(1L, left.toMinutes()));
        m.put("progressPct", progressPct);
        m.put("remainingItems", remainingItems);
        if (!codes.isEmpty()) {
            m.put("codes", new ArrayList<>(codes));
        }
        try {
            notificationService.notifyUser(user, NotificationType.CONTRACT_DEADLINE, null, "/contracts",
                    JSON.writeValueAsString(m));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        return true;
    }
}
