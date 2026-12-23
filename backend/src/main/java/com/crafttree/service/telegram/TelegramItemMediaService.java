package com.crafttree.service.telegram;

import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.service.GameVersionService;
import com.crafttree.service.MarketService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RadialGradientPaint;
import java.awt.RenderingHints;
import java.awt.geom.Point2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Telegram bildirishnomalari va buyruqlari uchun o'yin itemlari rasmlarini tayyorlaydi:
 * shaffof PNG ikonkalarini ERZ Online'ning qorong'u obsidian va oltin rangdagi HUD kartochkasiga
 * joylab, {@code sendPhoto} lentasi yoki {@code link_preview_options} uchun kvadrat PNG beradi.
 * <p>
 * Hech qanday shrift (Font) ishlatilmaydi — faqat sof grafika va ikonka rasmlari chiziladi,
 * shuning uchun headless JRE konteynerida muammosiz ishlaydi.
 */
@Slf4j
@Service
public class TelegramItemMediaService {

    public static final int MAX_ITEMS = 4;
    private static final int CACHE_MAX = 64;
    private static final int SQUARE_SIZE = 256;
    private static final String UPLOADS_PREFIX = "/uploads/";

    private static final Color BG_OUTER = new Color(0x0d, 0x0b, 0x08);
    private static final Color BG_CARD = new Color(0x1a, 0x16, 0x10);
    private static final Color BG_SLOT = new Color(0x14, 0x12, 0x10);
    private static final Color BORDER_CARD = new Color(0x3a, 0x32, 0x28);
    private static final Color GOLD = new Color(0xc8, 0xa0, 0x50);
    private static final Color GOLD_SOFT = new Color(0xc8, 0xa0, 0x50, 0x99);
    private static final Color GOLD_GLOW = new Color(0xc8, 0xa0, 0x50, 0x36);
    private static final Color TRANSPARENT = new Color(0, 0, 0, 0);

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern TAG = Pattern.compile("<[^>]+>");
    private static final Pattern ENTITY = Pattern.compile("&(?:amp|lt|gt|quot|#39);");

    private final CraftItemRepository craftItemRepository;
    private final GameVersionService gameVersionService;
    private final String uploadsPath;

    private final Map<String, byte[]> renderCache = Collections.synchronizedMap(
            new LinkedHashMap<>(CACHE_MAX, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
                    return size() > CACHE_MAX;
                }
            });

    public TelegramItemMediaService(
            CraftItemRepository craftItemRepository,
            GameVersionService gameVersionService,
            @Value("${app.uploads.path:uploads}") String uploadsPath) {
        this.craftItemRepository = craftItemRepository;
        this.gameVersionService = gameVersionService;
        this.uploadsPath = uploadsPath;
    }

    private record ResolvedIcon(String code, Path file, String cacheKey) {
    }

    /** Bildirishnoma turi va JSON parametrlaridan ko'pi bilan 4 ta noyob item kodini ajratadi. */
    public static List<String> extractCodes(String type, String paramsJson) {
        if (type == null || paramsJson == null || paramsJson.isBlank()) {
            return List.of();
        }
        JsonNode p;
        try {
            p = JSON.readTree(paramsJson);
        } catch (Exception e) {
            return List.of();
        }
        if (p == null || p.isMissingNode() || p.isNull()) {
            return List.of();
        }
        return switch (type) {
            case NotificationType.PRICE_ALERT -> dedup(List.of(p.path("code").asText("")));
            case NotificationType.ORDER_FILLED -> extractArrayField(p.path("fills"), "code");
            case NotificationType.ORDER_UNDERCUT -> extractArrayField(p.path("orders"), "code");
            case NotificationType.ROUTE_ALERT -> extractArrayField(p.path("routes"), "code");
            case NotificationType.WALLET_INCOME -> extractArrayField(p.path("matches"), "code");
            case NotificationType.MAP_DEPOSIT_ALERT -> codesForDepositRock(p.path("rockKey").asText(null));
            case NotificationType.CONTRACT_DEADLINE -> extractTextArray(p.path("codes"));
            default -> List.of();
        };
    }

    /** Sinov xabari uchun namuna material kodi (avval {@code Borate}, aks holda birinchi rasmli item). */
    public List<String> sampleTestCode() {
        Map<String, CraftItem> catalog = catalogByNormalizedCode();
        if (catalog.isEmpty()) {
            return List.of();
        }
        Path uploadsDir = uploadsDir();
        CraftItem borate = catalog.get("borate");
        if (borate != null && resolveUploadFile(borate.getImageUrl(), uploadsDir) != null) {
            return List.of(canonicalCode(borate, "Borate"));
        }
        for (CraftItem item : catalog.values()) {
            if (resolveUploadFile(item.getImageUrl(), uploadsDir) != null) {
                return List.of(canonicalCode(item, null));
            }
        }
        return List.of();
    }

    /** Rasm mavjud bo'lgan item kodlari asosida prevyu PNG yo'lini qaytaradi, yoki {@code null}. */
    public String previewPath(List<String> rawCodes) {
        List<ResolvedIcon> icons = resolveIcons(rawCodes);
        if (icons.isEmpty()) {
            return null;
        }
        List<String> canonical = icons.stream().map(ResolvedIcon::code).toList();
        return "/api/telegram/media/" + String.join(",", canonical) + ".png";
    }

    /** {@code sendPhoto} uchun gorizontal qorong'u-oltin HUD banner PNG (yoki rasm topilmasa {@code null}). */
    public byte[] renderPhotoStrip(List<String> rawCodes) {
        List<ResolvedIcon> icons = resolveIcons(rawCodes);
        if (icons.isEmpty()) {
            return null;
        }
        String key = "strip:" + cacheKey(icons);
        byte[] cached = renderCache.get(key);
        if (cached != null) {
            return cached;
        }
        try {
            byte[] rendered = buildPhotoStrip(icons);
            if (rendered != null) {
                renderCache.put(key, rendered);
            }
            return rendered;
        } catch (Throwable e) {
            log.warn("Telegram photo strip tayyorlanmadi: {}", e.toString());
            return null;
        }
    }

    /** {@code link_preview_options} uchun 256×256 kvadrat HUD kartochka PNG (yoki rasm topilmasa {@code null}). */
    public byte[] renderPreviewSquare(List<String> rawCodes) {
        List<ResolvedIcon> icons = resolveIcons(rawCodes);
        if (icons.isEmpty()) {
            return null;
        }
        String key = "square:" + cacheKey(icons);
        byte[] cached = renderCache.get(key);
        if (cached != null) {
            return cached;
        }
        try {
            byte[] rendered = buildPreviewSquare(icons);
            if (rendered != null) {
                renderCache.put(key, rendered);
            }
            return rendered;
        } catch (Throwable e) {
            log.warn("Telegram preview PNG tayyorlanmadi: {}", e.toString());
            return null;
        }
    }

    /** Telegram {@code sendPhoto} caption chegarasini (1024 belgi) tekshirish uchun HTML teglarsiz uzunlik. */
    public static int plainTextLength(String html) {
        if (html == null || html.isEmpty()) {
            return 0;
        }
        String stripped = TAG.matcher(html).replaceAll("");
        return ENTITY.matcher(stripped).replaceAll(" ").length();
    }

    private List<ResolvedIcon> resolveIcons(List<String> rawCodes) {
        if (rawCodes == null || rawCodes.isEmpty()) {
            return List.of();
        }
        Map<String, CraftItem> catalog = catalogByNormalizedCode();
        if (catalog.isEmpty()) {
            return List.of();
        }
        Path uploadsDir = uploadsDir();
        List<ResolvedIcon> out = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (String raw : rawCodes) {
            if (raw == null || raw.isBlank()) {
                continue;
            }
            String norm = MarketService.normalize(raw);
            if (norm.isEmpty() || !seen.add(norm)) {
                continue;
            }
            CraftItem item = catalog.get(norm);
            if (item == null) {
                continue;
            }
            Path file = resolveUploadFile(item.getImageUrl(), uploadsDir);
            if (file == null) {
                continue;
            }
            String code = canonicalCode(item, raw);
            if (code == null) {
                continue;
            }
            out.add(new ResolvedIcon(code, file, code + "@" + file.getFileName()));
            if (out.size() >= MAX_ITEMS) {
                break;
            }
        }
        return out;
    }

    private Map<String, CraftItem> catalogByNormalizedCode() {
        Long versionId;
        try {
            versionId = gameVersionService.getCurrent().getId();
        } catch (IllegalStateException e) {
            return Map.of();
        }
        List<CraftItem> items = craftItemRepository.findAllByVersion(versionId);
        Map<String, CraftItem> map = new HashMap<>();
        for (CraftItem item : items) {
            String key = MarketService.normalize(item.getGameCode());
            if (!key.isEmpty()) {
                map.putIfAbsent(key, item);
            }
        }
        return map;
    }

    private Path uploadsDir() {
        return Paths.get(uploadsPath).toAbsolutePath().normalize();
    }

    private static Path resolveUploadFile(String imageUrl, Path uploadsDir) {
        if (imageUrl == null || !imageUrl.startsWith(UPLOADS_PREFIX)) {
            return null;
        }
        String rel = imageUrl.substring(UPLOADS_PREFIX.length()).strip();
        if (rel.isEmpty()) {
            return null;
        }
        Path file = uploadsDir.resolve(rel).normalize();
        if (!file.startsWith(uploadsDir) || !Files.isRegularFile(file)) {
            return null;
        }
        return file;
    }

    private static String canonicalCode(CraftItem item, String fallback) {
        String raw = item.getGameCode() != null && !item.getGameCode().isBlank() ? item.getGameCode() : fallback;
        if (raw == null) {
            return null;
        }
        String clean = raw.replaceAll("[^A-Za-z0-9_-]", "");
        return clean.isEmpty() ? null : clean;
    }

    private static byte[] buildPhotoStrip(List<ResolvedIcon> icons) throws IOException {
        List<BufferedImage> images = loadImages(icons);
        if (images.isEmpty()) {
            return null;
        }
        int n = images.size();
        int width;
        int height;
        int iconSize;
        switch (n) {
            case 1 -> { width = 320; height = 156; iconSize = 116; }
            case 2 -> { width = 360; height = 148; iconSize = 104; }
            case 3 -> { width = 420; height = 144; iconSize = 96; }
            default -> { width = 480; height = 136; iconSize = 88; }
        }

        BufferedImage canvas = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = beginCanvas(canvas, width, height);
        try {
            int gap = n == 1 ? 0 : 14;
            int totalW = n * iconSize + (n - 1) * gap;
            int startX = (width - totalW) / 2;
            int y = (height - iconSize) / 2;
            for (int i = 0; i < n; i++) {
                int x = startX + i * (iconSize + gap);
                drawIconSlot(g, images.get(i), x, y, iconSize);
            }
        } finally {
            g.dispose();
        }
        return toPng(canvas);
    }

    private static byte[] buildPreviewSquare(List<ResolvedIcon> icons) throws IOException {
        List<BufferedImage> images = loadImages(icons);
        if (images.isEmpty()) {
            return null;
        }
        BufferedImage canvas = new BufferedImage(SQUARE_SIZE, SQUARE_SIZE, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = beginCanvas(canvas, SQUARE_SIZE, SQUARE_SIZE);
        try {
            int n = images.size();
            if (n == 1) {
                int s = 196;
                int offset = (SQUARE_SIZE - s) / 2;
                drawIconSlot(g, images.get(0), offset, offset, s);
            } else if (n == 2) {
                int s = 104;
                int gap = 12;
                int startX = (SQUARE_SIZE - (2 * s + gap)) / 2;
                int y = (SQUARE_SIZE - s) / 2;
                drawIconSlot(g, images.get(0), startX, y, s);
                drawIconSlot(g, images.get(1), startX + s + gap, y, s);
            } else {
                int s = 100;
                int gap = 12;
                int startX = (SQUARE_SIZE - (2 * s + gap)) / 2;
                int startY = (SQUARE_SIZE - (2 * s + gap)) / 2;
                drawIconSlot(g, images.get(0), startX, startY, s);
                drawIconSlot(g, images.get(1), startX + s + gap, startY, s);
                if (n == 3) {
                    int x3 = (SQUARE_SIZE - s) / 2;
                    drawIconSlot(g, images.get(2), x3, startY + s + gap, s);
                } else {
                    drawIconSlot(g, images.get(2), startX, startY + s + gap, s);
                    drawIconSlot(g, images.get(3), startX + s + gap, startY + s + gap, s);
                }
            }
        } finally {
            g.dispose();
        }
        return toPng(canvas);
    }

    private static List<BufferedImage> loadImages(List<ResolvedIcon> icons) {
        List<BufferedImage> out = new ArrayList<>(icons.size());
        for (ResolvedIcon icon : icons) {
            try {
                BufferedImage img = ImageIO.read(icon.file().toFile());
                if (img != null) {
                    out.add(img);
                }
            } catch (IOException | RuntimeException ignored) {
                // Buzilgan bitta fayl qolgan ikonkalar chizilishiga xalaqit bermasin
            }
        }
        return out;
    }

    private static Graphics2D beginCanvas(BufferedImage canvas, int width, int height) {
        Graphics2D g = canvas.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);

        g.setColor(BG_OUTER);
        g.fillRect(0, 0, width, height);

        int pad = 6;
        RoundRectangle2D.Float card = new RoundRectangle2D.Float(pad, pad, width - 2f * pad, height - 2f * pad, 18f, 18f);
        g.setColor(BG_CARD);
        g.fill(card);
        g.setColor(BORDER_CARD);
        g.setStroke(new BasicStroke(1.5f));
        g.draw(card);

        // Yuqori va pastki nozik oltin chiziq (ERZ Online HUD uslubi)
        float midX = width / 2f;
        g.setPaint(new GradientPaint(pad + 20, 0, TRANSPARENT, midX, 0, GOLD_SOFT, true));
        g.fillRect(pad + 18, pad + 1, width - 2 * (pad + 18), 2);
        return g;
    }

    private static void drawIconSlot(Graphics2D g, BufferedImage icon, int x, int y, int size) {
        RoundRectangle2D.Float slot = new RoundRectangle2D.Float(x, y, size, size, 14f, 14f);
        g.setColor(BG_SLOT);
        g.fill(slot);

        float cx = x + size / 2f;
        float cy = y + size / 2f;
        g.setPaint(new RadialGradientPaint(
                new Point2D.Float(cx, cy),
                size * 0.48f,
                new float[]{0f, 1f},
                new Color[]{GOLD_GLOW, TRANSPARENT}));
        g.fill(slot);

        g.setColor(new Color(0x3a, 0x32, 0x28, 0xb0));
        g.setStroke(new BasicStroke(1f));
        g.draw(slot);

        int innerPad = Math.max(6, size / 10);
        int maxW = size - 2 * innerPad;
        int maxH = size - 2 * innerPad;
        int iw = icon.getWidth();
        int ih = icon.getHeight();
        if (iw > 0 && ih > 0) {
            double scale = Math.min((double) maxW / iw, (double) maxH / ih);
            int dw = Math.max(1, (int) Math.round(iw * scale));
            int dh = Math.max(1, (int) Math.round(ih * scale));
            int dx = x + (size - dw) / 2;
            int dy = y + (size - dh) / 2;
            g.drawImage(icon, dx, dy, dw, dh, null);
        }

        // Oltin kichik burchak urg'usi
        g.setColor(GOLD);
        g.setStroke(new BasicStroke(1.2f));
        int corner = Math.max(6, size / 12);
        g.drawLine(x + 6, y + 6 + corner, x + 6, y + 6);
        g.drawLine(x + 6, y + 6, x + 6 + corner, y + 6);
    }

    private static byte[] toPng(BufferedImage canvas) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(8192);
        ImageIO.write(canvas, "png", out);
        return out.toByteArray();
    }

    private static String cacheKey(List<ResolvedIcon> icons) {
        return icons.stream().map(ResolvedIcon::cacheKey).reduce((a, b) -> a + "|" + b).orElse("");
    }

    /**
     * Jinsdan chiqadigan rudalar — o'yin qoidalaridagi {@code lootByShape} bo'yicha. Reaktiv sulfid va
     * siqilgan muz na unda, na {@code cellToMainOre} da bor — ular uchun xabar rasmsiz ketadi.
     */
    private static List<String> codesForDepositRock(String rockKey) {
        if (rockKey == null) {
            return List.of();
        }
        return switch (rockKey) {
            case "protofluid" -> List.of("NobleGases");
            case "denseOre" -> List.of("MagneticMass", "Coltan", "Wolframite", "Uraninite");
            case "silicateRock" -> List.of("Alumite", "Quartz", "Beryl", "Zircon");
            case "cryoIce" -> List.of("CarbonDioxide", "Ammonia", "Methane", "NobleGases");
            default -> List.of();
        };
    }

    private static List<String> extractArrayField(JsonNode arr, String field) {
        if (!arr.isArray()) {
            return List.of();
        }
        List<String> raw = new ArrayList<>();
        for (JsonNode n : arr) {
            String v = n.path(field).asText("");
            if (!v.isBlank()) {
                raw.add(v);
            }
        }
        return dedup(raw);
    }

    private static List<String> extractTextArray(JsonNode arr) {
        if (!arr.isArray()) {
            return List.of();
        }
        List<String> raw = new ArrayList<>();
        for (JsonNode n : arr) {
            if (n.isTextual() && !n.asText().isBlank()) {
                raw.add(n.asText());
            }
        }
        return dedup(raw);
    }

    private static List<String> dedup(List<String> raw) {
        List<String> out = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (String c : raw) {
            if (c == null || c.isBlank()) {
                continue;
            }
            String trimmed = c.strip();
            String norm = trimmed.toLowerCase(Locale.ROOT);
            if (seen.add(norm)) {
                out.add(trimmed);
                if (out.size() >= MAX_ITEMS) {
                    break;
                }
            }
        }
        return out;
    }
}
