package com.crafttree.service;

import com.crafttree.dto.MarketBaseDto;
import com.crafttree.dto.OrderWatchDto;
import com.crafttree.dto.OrderWatchRequest;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.OrderWatch;
import com.crafttree.entity.OrderWatchHit;
import com.crafttree.entity.User;
import com.crafttree.repository.OrderWatchHitRepository;
import com.crafttree.repository.OrderWatchRepository;
import com.crafttree.util.GameUnits;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.*;

/**
 * O'yindagi orderlarim raqobati: foydalanuvchi o'yindagi nikini kiritadi, recorder yangi snapshot
 * yuborganda ({@link MarketSnapshotIngested}) shu habdagi uning orderlari tekshiriladi
 * ({@link OrderStanding}). Kimdir arzonroq sotsa yoki qimmatroq sotib olsa — bitta bildirishnomada.
 * <p>
 * Bir order (hab, item, tomon) haqida bir marta xabar beriladi ({@link OrderWatchHit}). Order yana
 * eng yaxshi bo'lsa yoki yo'qolsa — qator o'chadi. Foydalanuvchi narxini o'zgartirgach yana o'zib
 * ketilsa — yana xabar beriladi.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderWatchService {

    static final int MAX_NICK = 64;
    /** Bildirishnomada shuncha order sanab o'tiladi; qolgani — soni bilan. */
    static final int MAX_LISTED = 5;
    static final String LINK = "/trade?mode=orders";
    private static final double EPS = 1e-9;
    private static final ObjectMapper JSON = new ObjectMapper();

    private final OrderWatchRepository repository;
    private final OrderWatchHitRepository hitRepository;
    private final NotificationService notificationService;
    private final MarketService marketService;

    // ------------------------------------------------------------------ sozlama

    @Transactional(readOnly = true)
    public OrderWatchDto get(User user) {
        return repository.findByUser(user).map(OrderWatchService::dto).orElse(OrderWatchDto.OFF);
    }

    @Transactional
    public OrderWatchDto save(User user, OrderWatchRequest req) {
        String nick = req.nick() == null ? "" : req.nick().strip();
        if (nick.isEmpty() || nick.length() > MAX_NICK || nick.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("nick must be 1-" + MAX_NICK + " printable characters");
        }
        boolean notify = req.alerts() == null || req.alerts();
        OrderWatch watch = repository.findByUser(user).orElseGet(() -> OrderWatch.builder().user(user).build());
        if (watch.getId() != null && (!nick.equals(watch.getNick()) || !Objects.equals(notify, watch.getNotify()))) {
            // Nik yoki bildirishnoma o'zgardi — avvalgi xabarlar unutiladi
            hitRepository.deleteByUserId(user.getId());
        }
        watch.setNick(nick);
        watch.setNotify(notify);
        return dto(repository.save(watch));
    }

    @Transactional
    public void delete(User user) {
        repository.findByUser(user).ifPresent(repository::delete);
        hitRepository.deleteByUserId(user.getId());
    }

    private static OrderWatchDto dto(OrderWatch w) {
        return new OrderWatchDto(true, w.getNick(), Boolean.TRUE.equals(w.getNotify()));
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
            int sent = check(event, Instant.now());
            if (sent > 0) {
                log.info("Order watch: base={}, {} bildirishnoma", event.baseId(), sent);
            }
        } catch (RuntimeException e) {
            log.warn("Order watch check failed for base {}: {}", event.baseId(), e.toString());
        }
    }

    /** Shu habdagi orderlarni tekshiradi; yuborilgan bildirishnomalar soni. */
    int check(MarketSnapshotIngested event, Instant now) {
        List<OrderWatch> watches = repository.findAllNotifying();
        if (watches.isEmpty()) {
            return 0;
        }
        String base = event.baseId();
        Map<String, OrderStanding.Book> book = marketService.latestOwnedBook(base);
        Map<String, OrderStanding.Book> prevBook = marketService.previousOwnedBook(base);
        LocalDateTime nowLocal = LocalDateTime.ofInstant(now, ZoneId.systemDefault());
        Map<String, CraftItem> catalog = null; // item nomlari — faqat xabar yuborilganda yuklanadi
        String hub = event.baseName();
        int sent = 0;
        for (OrderWatch watch : watches) {
            Long userId = watch.getUser().getId();
            Map<String, OrderWatchHit> hits = new HashMap<>();
            for (OrderWatchHit h : hitRepository.findByUserIdAndBaseId(userId, base)) {
                hits.put(h.getItemKey() + '|' + h.getSide(), h);
            }
            List<OrderStanding.Standing> found = new ArrayList<>();
            for (OrderStanding.Standing s : OrderStanding.standings(book, watch.getNick())) {
                if (!s.undercut()) {
                    continue;
                }
                OrderWatchHit h = hits.remove(s.key() + '|' + s.side());
                if (h == null) {
                    h = OrderWatchHit.builder().userId(userId).baseId(base).itemKey(s.key()).side(s.side()).build();
                    found.add(s);
                } else if (Math.abs(h.getMyPrice() - s.myPrice()) > EPS) {
                    // Narxini o'zgartirgan, yana o'zib ketishdi
                    found.add(s);
                } else {
                    // Xabar berilgan — raqib narxi yangilanadi, takror xabar yo'q
                    h.setRivalPrice(s.rivalPrice());
                    hitRepository.save(h);
                    continue;
                }
                h.setMyPrice(s.myPrice());
                h.setRivalPrice(s.rivalPrice());
                h.setNotifiedAt(nowLocal);
                hitRepository.save(h);
            }
            // Yana eng yaxshi bo'lgan yoki yo'qolgan orderlar — keyingi safar yana xabar beriladi
            hitRepository.deleteAll(hits.values());
            if (!found.isEmpty()) {
                if (catalog == null) {
                    catalog = marketService.catalogByCode();
                    if (hub == null) {
                        hub = marketService.bases().stream().filter(b -> base.equals(b.id()))
                                .map(MarketBaseDto::name).filter(Objects::nonNull).findFirst().orElse(null);
                    }
                }
                notificationService.notifyUser(watch.getUser(), NotificationType.ORDER_UNDERCUT, null,
                        LINK, params(found, base, hub, catalog));
                sent++;
            }
            if (prevBook != null && !prevBook.isEmpty()) {
                List<OrderFillDetector.Fill> fills = OrderFillDetector.detect(prevBook, book, watch.getNick());
                if (!fills.isEmpty()) {
                    if (catalog == null) {
                        catalog = marketService.catalogByCode();
                        if (hub == null) {
                            hub = marketService.bases().stream().filter(b -> base.equals(b.id()))
                                    .map(MarketBaseDto::name).filter(Objects::nonNull).findFirst().orElse(null);
                        }
                    }
                    notificationService.notifyUser(watch.getUser(), NotificationType.ORDER_FILLED, null,
                            LINK, fillParams(fills, base, hub, catalog));
                    sent++;
                }
            }
        }
        return sent;
    }

    /** Bildirishnoma matni uchun: hab, o'zib ketilgan orderlar soni va ularning narxlari. */
    private static String params(List<OrderStanding.Standing> found, String baseId, String hub,
                                 Map<String, CraftItem> catalog) {
        List<Map<String, Object>> listed = new ArrayList<>();
        for (OrderStanding.Standing s : found.subList(0, Math.min(MAX_LISTED, found.size()))) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", s.code());
            CraftItem item = catalog.get(s.key());
            if (item != null) {
                m.put("itemId", item.getId());
                m.put("name", item.getName());
                m.put("nameUz", item.getNameUz());
                m.put("nameEn", item.getNameEn());
                m.put("nameUzCyr", item.getNameUzCyr());
            }
            m.put("side", s.side());
            m.put("myPrice", s.myPrice());
            m.put("rivalPrice", s.rivalPrice());
            listed.add(m);
        }
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("baseId", baseId);
        p.put("hub", hub);
        p.put("count", found.size());
        p.put("orders", listed);
        try {
            return JSON.writeValueAsString(p);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Bajarilgan orderlar bildirishnomasi matni uchun parametrlar. */
    private static String fillParams(List<OrderFillDetector.Fill> fills, String baseId, String hub,
                                     Map<String, CraftItem> catalog) {
        List<Map<String, Object>> listed = new ArrayList<>();
        for (OrderFillDetector.Fill f : fills.subList(0, Math.min(MAX_LISTED, fills.size()))) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("code", f.code());
            CraftItem item = catalog.get(f.key());
            if (item != null) {
                m.put("itemId", item.getId());
                m.put("name", item.getName());
                m.put("nameUz", item.getNameUz());
                m.put("nameEn", item.getNameEn());
                m.put("nameUzCyr", item.getNameUzCyr());
            }
            m.put("side", f.side());
            m.put("filledQty", f.filledQty());
            m.put("remainingQty", f.remainingQty());
            m.put("price", f.price());
            m.put("total", f.estimatedTotal());
            m.put("pieces", GameUnits.isPieces(f.code()));
            m.put("complete", f.complete());
            listed.add(m);
        }
        Map<String, Object> p = new LinkedHashMap<>();
        p.put("baseId", baseId);
        p.put("hub", hub);
        p.put("count", fills.size());
        p.put("fills", listed);
        try {
            return JSON.writeValueAsString(p);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
