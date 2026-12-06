package com.crafttree.service;

import com.crafttree.dto.PriceAlertDto;
import com.crafttree.dto.PriceAlertRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.PriceAlert;
import com.crafttree.entity.User;
import com.crafttree.repository.PriceAlertRepository;
import com.crafttree.util.GameCodes;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.server.ResponseStatusException;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.*;

/**
 * Narx bildirishnomalari: foydalanuvchi shart qo'yadi, recorder yangi snapshot yuborganda
 * ({@link MarketSnapshotIngested}) shartlar tekshiriladi va bajarilganlari uchun bildirishnoma
 * yuboriladi.
 * <p>
 * Takroriy xabar bo'lmasligi uchun shart bajarilgach "ishlagan" ({@code triggered}) holatga
 * o'tadi va narx chegaradan qaytgandagina qayta qurollanadi. "Istalgan hab" sharti faqat o'zi
 * ishlagan habda narx qaytganda qurollanadi — aks holda hablar navbatma-navbat kelganda har
 * safar xabar kelaverardi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PriceAlertService {

    /** Bitta foydalanuvchining shartlari soni chegarasi. */
    static final int MAX_PER_USER = 50;
    static final double MAX_THRESHOLD = 1e9;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final PriceAlertRepository repository;
    private final NotificationService notificationService;
    private final MarketService marketService;

    /**
     * Kodni solishtirish kaliti — market katalogidagi bilan bir xil: kichik harf, faqat harf va
     * raqam ("Carbon Mass" ≡ "CarbonMass").
     */
    public static String key(String code) {
        return code == null ? "" : MarketService.normalize(code);
    }

    // ------------------------------------------------------------------ CRUD

    @Transactional(readOnly = true)
    public List<PriceAlertDto> list(User user) {
        return repository.findByUserOrderByCreatedAtDesc(user).stream().map(PriceAlertDto::from).toList();
    }

    @Transactional
    public PriceAlertDto create(User user, PriceAlertRequest req) {
        String code = GameCodes.normalize(req.itemCode());
        if (code == null) {
            throw new IllegalArgumentException("itemCode is required");
        }
        String side = req.side();
        if (!PriceAlert.SIDE_BID.equals(side) && !PriceAlert.SIDE_ASK.equals(side)) {
            throw new IllegalArgumentException("side must be 'bid' or 'ask'");
        }
        String direction = req.direction();
        if (!PriceAlert.ABOVE.equals(direction) && !PriceAlert.BELOW.equals(direction)) {
            throw new IllegalArgumentException("direction must be 'above' or 'below'");
        }
        Double threshold = req.threshold();
        if (threshold == null || !Double.isFinite(threshold) || threshold <= 0 || threshold > MAX_THRESHOLD) {
            throw new IllegalArgumentException("threshold must be a positive number");
        }
        String baseId = req.baseId() == null || req.baseId().isBlank() ? null : req.baseId().trim();
        if (baseId != null && baseId.length() > 64) {
            throw new IllegalArgumentException("baseId is too long");
        }
        if (repository.countByUser(user) >= MAX_PER_USER) {
            throw new IllegalStateException("Too many price alerts (max " + MAX_PER_USER + ")");
        }
        PriceAlert saved = repository.save(PriceAlert.builder()
                .user(user)
                .itemCode(code)
                .itemKey(key(code))
                .side(side)
                .direction(direction)
                .threshold(threshold)
                .baseId(baseId)
                .build());
        return PriceAlertDto.from(saved);
    }

    @Transactional
    public void delete(User user, Long id) {
        PriceAlert alert = repository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Price alert not found"));
        repository.delete(alert);
    }

    // ------------------------------------------------------------------ tekshirish

    /**
     * Snapshot saqlangach (commit'dan keyin, alohida tranzaksiyada). Xato snapshotni buzmasligi
     * uchun shu yerda ushlanadi.
     */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void onSnapshot(MarketSnapshotIngested event) {
        try {
            int sent = check(event);
            if (sent > 0) {
                log.info("Price alerts: base={}, {} bildirishnoma", event.baseId(), sent);
            }
        } catch (RuntimeException e) {
            log.warn("Price alerts check failed for base {}: {}", event.baseId(), e.toString());
        }
    }

    /** Shartlarni tekshiradi; yuborilgan bildirishnomalar soni. */
    int check(MarketSnapshotIngested event) {
        Map<String, MarketSnapshotIngested.Quote> byKey = new HashMap<>();
        for (MarketSnapshotIngested.Quote q : event.quotes()) {
            byKey.putIfAbsent(key(q.code()), q);
        }
        if (byKey.isEmpty()) {
            return 0;
        }
        int sent = 0;
        Map<String, CraftItem> catalog = null; // item nomlari — faqat xabar yuborilganda yuklanadi
        for (PriceAlert a : repository.findByItemKeyIn(byKey.keySet())) {
            if (a.getBaseId() != null && !a.getBaseId().equals(event.baseId())) {
                continue;
            }
            MarketSnapshotIngested.Quote q = byKey.get(a.getItemKey());
            Double price = PriceAlert.SIDE_BID.equals(a.getSide()) ? q.bestBid() : q.bestAsk();
            boolean met = price != null && (PriceAlert.ABOVE.equals(a.getDirection())
                    ? price >= a.getThreshold()
                    : price <= a.getThreshold());
            if (met && !a.isTriggered()) {
                a.setTriggered(true);
                a.setTriggeredBaseId(event.baseId());
                a.setLastTriggeredAt(LocalDateTime.now());
                a.setLastPrice(price);
                if (catalog == null) {
                    catalog = marketService.catalogByCode();
                }
                notificationService.notifyUser(a.getUser(), NotificationType.PRICE_ALERT, null,
                        link(event.baseId(), q.code()), params(a, price, event, catalog.get(a.getItemKey())));
                sent++;
            } else if (!met && a.isTriggered() && event.baseId().equals(a.getTriggeredBaseId())) {
                // Narx qaytdi — keyingi safar yana xabar beriladi
                a.setTriggered(false);
                a.setTriggeredBaseId(null);
            }
        }
        return sent;
    }

    static String link(String baseId, String code) {
        return "/market?base=" + URLEncoder.encode(baseId, StandardCharsets.UTF_8)
                + "&item=" + URLEncoder.encode(code, StandardCharsets.UTF_8);
    }

    /** Bildirishnoma matni uchun: item (saytdagi nomlari bilan, topilsa), shart, narx va hab. */
    private static String params(PriceAlert a, double price, MarketSnapshotIngested event, CraftItem item) {
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("code", a.getItemCode());
        if (item != null) {
            p.put("itemId", item.getId());
            p.put("name", item.getName());
            p.put("nameUz", item.getNameUz());
            p.put("nameEn", item.getNameEn());
            p.put("nameUzCyr", item.getNameUzCyr());
        }
        p.put("side", a.getSide());
        p.put("direction", a.getDirection());
        p.put("threshold", a.getThreshold());
        p.put("price", price);
        p.put("baseId", event.baseId());
        p.put("hub", event.baseName());
        try {
            return JSON.writeValueAsString(p);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
