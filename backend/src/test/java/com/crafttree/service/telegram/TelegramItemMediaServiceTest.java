package com.crafttree.service.telegram;

import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.NotificationType;
import com.crafttree.repository.CraftItemRepository;
import com.crafttree.service.GameVersionService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/** {@link TelegramItemMediaService}: kod ajratish, path traversal himoyasi va HUD PNG chizish. */
@ExtendWith(MockitoExtension.class)
class TelegramItemMediaServiceTest {

    @TempDir
    Path tempDir;

    @Mock
    CraftItemRepository items;
    @Mock
    GameVersionService versions;

    private void stubCatalog(CraftItem... catalog) {
        GameVersion v = GameVersion.builder().id(10L).version("5.23.0").isCurrent(true).build();
        when(versions.getCurrent()).thenReturn(v);
        when(items.findAllByVersion(10L)).thenReturn(List.of(catalog));
    }

    private void writePng(String name, Color c) throws Exception {
        BufferedImage img = new BufferedImage(32, 32, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = img.createGraphics();
        g.setColor(c);
        g.fillOval(4, 4, 24, 24);
        g.dispose();
        ImageIO.write(img, "png", tempDir.resolve(name).toFile());
    }

    @Test
    @DisplayName("extractCodes — barcha materialli turlar, dedup va ko'pi bilan 4 ta kod")
    void extractsCodesFromAllNotificationTypes() {
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.PRICE_ALERT, "{\"code\":\"Borate\"}"))
                .containsExactly("Borate");
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.ORDER_FILLED,
                "{\"fills\":[{\"code\":\"Water\"},{\"code\":\"water\"},{\"code\":\"Salt\"},{\"code\":\"Quartz\"},{\"code\":\"Beryl\"},{\"code\":\"Zircon\"}]}"))
                .containsExactly("Water", "Salt", "Quartz", "Beryl");
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.ORDER_UNDERCUT,
                "{\"orders\":[{\"code\":\"Coltan\"}]}"))
                .containsExactly("Coltan");
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.ROUTE_ALERT,
                "{\"routes\":[{\"code\":\"Bismuth\"}]}"))
                .containsExactly("Bismuth");
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.WALLET_INCOME,
                "{\"matches\":[{\"code\":\"Alumite\"}]}"))
                .containsExactly("Alumite");
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.MAP_DEPOSIT_ALERT,
                "{\"rockKey\":\"cryoIce\"}"))
                .containsExactly("CarbonDioxide", "Ammonia", "Methane", "NobleGases");
        // o'yin qoidalarida bular uchun ruda yo'q — xabar rasmsiz
        for (String rock : List.of("reactiveSulfide", "pressurizedIce", "protofluid")) {
            assertThat(TelegramItemMediaService.extractCodes(NotificationType.MAP_DEPOSIT_ALERT,
                    "{\"rockKey\":\"" + rock + "\"}")).as(rock).isEmpty();
        }
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.CONTRACT_DEADLINE,
                "{\"codes\":[\"SteelPlate\",\"Battery\"]}"))
                .containsExactly("SteelPlate", "Battery");
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.CHAT_MENTION, "{\"text\":\"salom\"}"))
                .isEmpty();
        assertThat(TelegramItemMediaService.extractCodes(NotificationType.PRICE_ALERT, "not-json"))
                .isEmpty();
    }

    @Test
    @DisplayName("renderPhotoStrip / renderPreviewSquare — haqiqiy PNG, o'lchamlar va xavfsiz yo'l tekshiruvi")
    void rendersHudImagesAndRejectsTraversal() throws Exception {
        writePng("game_Borate.png", new Color(0xc8, 0xa0, 0x50));
        writePng("game_Water.png", new Color(0x6a, 0x8a, 0xbc));
        writePng("game_Salt.png", Color.WHITE);
        writePng("game_Quartz.png", new Color(0x4a, 0x9a, 0x5a));
        Files.writeString(tempDir.getParent().resolve("secret.png"), "no");

        stubCatalog(
                CraftItem.builder().gameCode("Borate").imageUrl("/uploads/game_Borate.png").build(),
                CraftItem.builder().gameCode("Water").imageUrl("/uploads/game_Water.png").build(),
                CraftItem.builder().gameCode("Salt").imageUrl("/uploads/game_Salt.png").build(),
                CraftItem.builder().gameCode("Quartz").imageUrl("/uploads/game_Quartz.png").build(),
                CraftItem.builder().gameCode("Bad").imageUrl("/uploads/../secret.png").build()
        );

        TelegramItemMediaService svc = new TelegramItemMediaService(items, versions, tempDir.toString());

        assertThat(svc.sampleTestCode()).containsExactly("Borate");
        assertThat(svc.previewPath(List.of("borate", "Bad", "missing")))
                .isEqualTo("/api/telegram/media/Borate.png");
        assertThat(svc.previewPath(List.of("Bad"))).isNull();
        assertThat(svc.renderPreviewSquare(List.of("Bad"))).isNull();

        byte[] oneStrip = svc.renderPhotoStrip(List.of("Borate"));
        BufferedImage oneImg = ImageIO.read(new ByteArrayInputStream(oneStrip));
        assertThat(oneImg.getWidth()).isEqualTo(320);
        assertThat(oneImg.getHeight()).isEqualTo(156);

        byte[] fourStrip = svc.renderPhotoStrip(List.of("Borate", "Water", "Salt", "Quartz"));
        BufferedImage fourImg = ImageIO.read(new ByteArrayInputStream(fourStrip));
        assertThat(fourImg.getWidth()).isEqualTo(480);
        assertThat(fourImg.getHeight()).isEqualTo(136);

        byte[] sq = svc.renderPreviewSquare(List.of("Borate", "Water", "Salt", "Quartz"));
        BufferedImage sqImg = ImageIO.read(new ByteArrayInputStream(sq));
        assertThat(sqImg.getWidth()).isEqualTo(256);
        assertThat(sqImg.getHeight()).isEqualTo(256);

        assertThat(TelegramItemMediaService.plainTextLength("<b>Borate</b> &amp; <i>Water</i>"))
                .isEqualTo("Borate & Water".length());
    }
}
