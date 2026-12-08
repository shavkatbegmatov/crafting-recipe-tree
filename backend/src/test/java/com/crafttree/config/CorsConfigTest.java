package com.crafttree.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.filter.CorsFilter;

import static org.assertj.core.api.Assertions.assertThat;

/** {@link CorsConfig}: boshqa domendagi frontend ishlatadigan metodlar preflight'dan o'tadi. */
class CorsConfigTest {

    private static MockHttpServletResponse preflight(String method) throws Exception {
        CorsConfig config = new CorsConfig();
        ReflectionTestUtils.setField(config, "allowedOrigins", "https://erz-online.uz");
        CorsFilter filter = config.corsFilter();

        MockHttpServletRequest req = new MockHttpServletRequest("OPTIONS", "/api/admin/users/1/status");
        req.addHeader("Origin", "https://erz-online.uz");
        req.addHeader("Access-Control-Request-Method", method);
        req.addHeader("Access-Control-Request-Headers", "content-type,authorization");
        MockHttpServletResponse res = new MockHttpServletResponse();
        filter.doFilter(req, res, new MockFilterChain());
        return res;
    }

    @Test
    @DisplayName("PATCH preflight ruxsat etiladi (admin: rol, bloklash, recorder huquqi)")
    void patchAllowed() throws Exception {
        MockHttpServletResponse res = preflight("PATCH");
        assertThat(res.getStatus()).isEqualTo(200);
        assertThat(res.getHeader("Access-Control-Allow-Methods")).contains("PATCH");
        assertThat(res.getHeader("Access-Control-Allow-Origin")).isEqualTo("https://erz-online.uz");
    }

    @Test
    @DisplayName("ro'yxatda yo'q metod rad etiladi")
    void unknownMethodRejected() throws Exception {
        assertThat(preflight("TRACE").getStatus()).isEqualTo(403);
    }
}
