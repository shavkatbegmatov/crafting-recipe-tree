package com.crafttree.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Market yangiliklarini ({@link MarketLiveUpdate}) commit'dan keyin {@code /topic/market} ga yuboradi.
 * Yuborishdagi xato (masalan broker yopilayotgan bo'lsa) recorder so'roviga ta'sir qilmaydi.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class MarketLiveBroadcaster {

    public static final String TOPIC = "/topic/market";

    private final SimpMessagingTemplate messaging;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onUpdate(MarketLiveUpdate update) {
        try {
            messaging.convertAndSend(TOPIC, update);
        } catch (RuntimeException e) {
            log.warn("Market live update yuborilmadi (base={}): {}", update.baseId(), e.getMessage());
        }
    }
}
