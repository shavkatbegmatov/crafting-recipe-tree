package com.crafttree.service;

import com.crafttree.dto.MarketHubStatsDto;
import com.crafttree.dto.MarketItemStatsDto;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/**
 * Habning snapshotlar ketma-ketligidan har item uchun odatiy narx va savdo faolligi (sof hisob,
 * bazasiz — {@link MarketService#stats} ma'lumotni o'qib shu yerga beradi).
 * <p>
 * Recorder snapshotni narx yoki hajm o'zgarganda yozadi, shuning uchun snapshotlar soni vaqtga
 * mutanosib emas: tez o'zgargan bir soatda yuzlab, narx turib qolgan kunda bitta snapshot
 * bo'lishi mumkin. Shu sababli har snapshotdagi narx keyingi snapshotgacha amal qilgan deb
 * hisoblanadi va statistikada shu vaqt bilan og'irlanadi.
 */
final class MarketStatsCalculator {

    /** Snapshotdagi bitta item: eng yaxshi narxlar va umumiy hajmlar. */
    record Row(String code, Double ask, Double bid, Double askVolume, Double bidVolume) {
    }

    /** Snapshot va undagi itemlar (bo'sh bo'lishi mumkin — bozor bo'sh bo'lgan payt). */
    record Snap(long id, Instant at, List<Row> rows) {
    }

    static final double TYPICAL = 0.5;
    static final double LOW = 0.1;
    static final double HIGH = 0.9;

    private MarketStatsCalculator() {
    }

    /**
     * @param snaps vaqt bo'yicha o'sib boruvchi snapshotlar; birinchisi davrdan oldin bo'lishi
     *              mumkin — u davr boshidagi holat, vaqti {@code from} ga qisqartiriladi
     * @param from  davr boshi
     * @param end   oxirgi narxlar qachongacha amal qilgani (bozor oxirgi marta kuzatilgan vaqt)
     */
    static MarketHubStatsDto hub(String baseId, List<Snap> snaps, Instant from, Instant end) {
        Map<String, Acc> accs = new TreeMap<>();
        Map<String, Row> prev = Map.of();
        double totalSeconds = 0;
        int inWindow = 0;
        for (int i = 0; i < snaps.size(); i++) {
            Snap s = snaps.get(i);
            if (!s.at().isBefore(from)) {
                inWindow++;
            }
            Instant start = later(s.at(), from);
            Instant stop = i + 1 < snaps.size() ? snaps.get(i + 1).at() : end;
            double seconds = Math.max(0, Duration.between(start, later(stop, start)).toMillis() / 1000.0);
            totalSeconds += seconds;

            Map<String, Row> current = new HashMap<>();
            for (Row r : s.rows()) {
                current.put(r.code(), r);
                Acc acc = accs.computeIfAbsent(r.code(), k -> new Acc());
                acc.seconds += seconds;
                acc.snapshots++;
                if (acc.firstAt == null) {
                    acc.firstAt = s.at();
                }
                acc.lastAt = s.at();
                if (r.ask() != null) {
                    acc.asks.add(new double[]{r.ask(), seconds});
                }
                if (r.bid() != null) {
                    acc.bids.add(new double[]{r.bid(), seconds});
                }
                Row p = prev.get(r.code());
                if (p != null) {
                    if (!Objects.equals(p.ask(), r.ask()) || !Objects.equals(p.askVolume(), r.askVolume())) {
                        acc.askMoves++;
                    }
                    if (!Objects.equals(p.bid(), r.bid()) || !Objects.equals(p.bidVolume(), r.bidVolume())) {
                        acc.bidMoves++;
                    }
                }
            }
            prev = current;
        }

        List<MarketItemStatsDto> items = new ArrayList<>(accs.size());
        accs.forEach((code, a) -> items.add(new MarketItemStatsDto(code, hours(a.seconds), a.snapshots,
                quantile(a.asks, TYPICAL), quantile(a.asks, LOW), quantile(a.asks, HIGH),
                quantile(a.bids, TYPICAL), quantile(a.bids, LOW), quantile(a.bids, HIGH),
                a.askMoves, a.bidMoves,
                seen(a.asks, false), seen(a.asks, true), seen(a.bids, false), seen(a.bids, true),
                hours(Duration.between(a.firstAt, a.lastAt).toMillis() / 1000.0))));
        return new MarketHubStatsDto(baseId, from, hours(totalSeconds), inWindow, items);
    }

    /**
     * Og'irlikli kvantil: qiymatlar o'sish tartibida, og'irliklar yig'indisi {@code q} ulushga
     * yetgan birinchi qiymat. Og'irliklar yig'indisi nol bo'lsa (yagona snapshot) — har biri teng.
     */
    static Double quantile(List<double[]> samples, double q) {
        if (samples.isEmpty()) {
            return null;
        }
        List<double[]> sorted = new ArrayList<>(samples);
        sorted.sort(Comparator.comparingDouble(x -> x[0]));
        double total = 0;
        for (double[] s : sorted) {
            total += s[1];
        }
        boolean equal = total <= 0;
        if (equal) {
            total = sorted.size();
        }
        double target = q * total;
        double cum = 0;
        for (double[] s : sorted) {
            cum += equal ? 1 : s[1];
            if (cum >= target - 1e-9) {
                return s[0];
            }
        }
        return sorted.get(sorted.size() - 1)[0];
    }

    /** Og'irliksiz eng kichik ({@code max = false}) yoki eng katta qiymat; namuna bo'lmasa — null. */
    static Double seen(List<double[]> samples, boolean max) {
        Double out = null;
        for (double[] s : samples) {
            if (out == null || (max ? s[0] > out : s[0] < out)) {
                out = s[0];
            }
        }
        return out;
    }

    private static Instant later(Instant a, Instant b) {
        return a.isAfter(b) ? a : b;
    }

    private static double hours(double seconds) {
        return Math.round(seconds / 36.0) / 100.0;
    }

    private static final class Acc {
        double seconds;
        int snapshots;
        int askMoves;
        int bidMoves;
        Instant firstAt;
        Instant lastAt;
        final List<double[]> asks = new ArrayList<>();
        final List<double[]> bids = new ArrayList<>();
    }
}
