package com.crafttree.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** {@link GameCodes}: o'yin kodi qoidalari (DB ustuni VARCHAR(32), registr saqlanadi). */
class GameCodesTest {

    @Test
    @DisplayName("bo'sh qiymat — kod yo'q (null)")
    void blankIsNull() {
        assertThat(GameCodes.normalize(null)).isNull();
        assertThat(GameCodes.normalize("")).isNull();
        assertThat(GameCodes.normalize("   ")).isNull();
    }

    @Test
    @DisplayName("o'yin kodlari o'zgarishsiz qabul qilinadi, faqat chetdagi bo'shliq olinadi")
    void validCodesKeptAsIs() {
        assertThat(GameCodes.normalize("MeteoricIron")).isEqualTo("MeteoricIron");
        assertThat(GameCodes.normalize(" Drill2 ")).isEqualTo("Drill2");
        assertThat(GameCodes.normalize("Some_Code")).isEqualTo("Some_Code");
        assertThat(GameCodes.normalize("A".repeat(32))).hasSize(32);
    }

    @Test
    @DisplayName("qoidaga mos kelmagan kod rad etiladi")
    void invalidCodesRejected() {
        for (String bad : new String[]{"Meteoric Iron", "2Drill", "Кремний", "Fed-1", "A".repeat(33)}) {
            assertThatThrownBy(() -> GameCodes.normalize(bad))
                    .as(bad)
                    .isInstanceOf(IllegalArgumentException.class);
            assertThat(GameCodes.isValid(bad)).as(bad).isFalse();
        }
        assertThat(GameCodes.isValid("Jet")).isTrue();
    }
}
