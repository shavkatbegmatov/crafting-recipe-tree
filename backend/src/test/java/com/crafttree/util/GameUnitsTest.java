package com.crafttree.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link GameUnits}: kg va dona itemlar, eski recorder miqdorlarini tuzatish. */
class GameUnitsTest {

    @Test
    @DisplayName("dona itemlar: Block..Jet; xomashyo va materiallar — kg")
    void pieces() {
        assertThat(GameUnits.isPieces("Block")).isTrue();
        assertThat(GameUnits.isPieces("Filter")).isTrue();
        assertThat(GameUnits.isPieces("Jet")).isTrue();
        assertThat(GameUnits.isPieces("MeteoricIron")).isFalse();
        assertThat(GameUnits.isPieces("Plastic")).isFalse();
        assertThat(GameUnits.isPieces(null)).isFalse();
    }

    @Test
    @DisplayName("eski recorder (units null/1): dona item ×100 butun songa, yangi recorder va kg item o'zgarmaydi")
    void normalize() {
        assertThat(GameUnits.normalize("Filter", 0.07, null)).isEqualTo(7.0);
        assertThat(GameUnits.normalize("Block", 12.8, 1)).isEqualTo(1280.0);
        assertThat(GameUnits.normalize("Filter", 7.0, 2)).isEqualTo(7.0);
        assertThat(GameUnits.normalize("MeteoricIron", 114.47, null)).isEqualTo(114.47);
        assertThat(GameUnits.normalize("Filter", null, null)).isNull();
    }
}
