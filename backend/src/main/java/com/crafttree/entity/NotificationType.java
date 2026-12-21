package com.crafttree.entity;

/**
 * Bildirishnoma turlari. DB'da {@code notifications.type} ustunida matn sifatida saqlanadi.
 * <p>
 * Matn (sarlavha/tana) backend'da emas, frontend i18n'da shu tur bo'yicha render qilinadi —
 * shunda til almashtirilganda eski bildirishnomalar ham joriy tilda ko'rinadi.
 */
public final class NotificationType {

    /** Super-adminga: yangi "admin huquqi" arizasi keldi. */
    public static final String ACCESS_REQUEST_SUBMITTED = "ACCESS_REQUEST_SUBMITTED";

    /** Foydalanuvchiga: arizasi tasdiqlandi (admin bo'ldi). */
    public static final String ACCESS_REQUEST_APPROVED = "ACCESS_REQUEST_APPROVED";

    /** Foydalanuvchiga: arizasi rad etildi. */
    public static final String ACCESS_REQUEST_REJECTED = "ACCESS_REQUEST_REJECTED";

    /** Foydalanuvchiga: chat xabarida @username bilan eslatildi. */
    public static final String CHAT_MENTION = "CHAT_MENTION";

    /** Foydalanuvchiga: narx sharti bajarildi (parametrlar — {@code params} JSON'da). */
    public static final String PRICE_ALERT = "PRICE_ALERT";

    /** Foydalanuvchiga: narxi yangi hablar orasida belgilangan foydadan katta yo'l chiqdi (params — JSON). */
    public static final String ROUTE_ALERT = "ROUTE_ALERT";

    /** Foydalanuvchiga: o'yindagi orderidan yaxshiroq narx qo'yildi (params — JSON). */
    public static final String ORDER_UNDERCUT = "ORDER_UNDERCUT";

    /** Foydalanuvchiga: o'yindagi orderi qisman yoki to'liq bajarildi / sotildi (params — JSON). */
    public static final String ORDER_FILLED = "ORDER_FILLED";

    /** Foydalanuvchiga: o'yindagi balansi (Fed) ko'paydi (params — JSON). */
    public static final String WALLET_INCOME = "WALLET_INCOME";

    /** Foydalanuvchiga: bot to'xtab qoldi, trumi to'ldi yoki energiyasi tugadi (params — JSON). */
    public static final String BOT_ALERT = "BOT_ALERT";

    /** Foydalanuvchiga: xaritada noyob/boy kon topildi yoki bot shunday kon yonida (params — JSON). */
    public static final String MAP_DEPOSIT_ALERT = "MAP_DEPOSIT_ALERT";

    /** Foydalanuvchiga: tugallanmagan kontrakt muddati yaqinlashdi (params — JSON). */
    public static final String CONTRACT_DEADLINE = "CONTRACT_DEADLINE";

    /**
     * Recorder egasiga: o'yin ochiq, lekin recorder trafikni ko'rmayapti; keyin — yana ishlayapti
     * (params — JSON, {@code kind}: {@code no_traffic} / {@code resumed}).
     */
    public static final String RECORDER_ALERT = "RECORDER_ALERT";

    private NotificationType() {
        // utility klass — instansiya yaratilmaydi
    }
}
