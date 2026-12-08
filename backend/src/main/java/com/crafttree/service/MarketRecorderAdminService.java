package com.crafttree.service;

import com.crafttree.dto.MarketRecorderDto;
import com.crafttree.entity.Role;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Array;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

/**
 * Admin uchun "Recorder'lar" ro'yxati: kim market ma'lumotini yuboradi, qachon va qaysi hablardan.
 * Noto'g'ri ma'lumot kelsa, admin manbani shu yerdan topadi va ruxsatni oladi.
 */
@Service
@RequiredArgsConstructor
public class MarketRecorderAdminService {

    static final int MAX_DAYS = 90;

    private final JdbcTemplate jdbc;

    /**
     * Ruxsati bor, tokeni bor yoki oxirgi {@code days} kunda snapshot yuborgan foydalanuvchilar —
     * eng so'nggi yuborgani birinchi.
     */
    @Transactional(readOnly = true)
    public List<MarketRecorderDto> list(int days) {
        int d = Math.max(1, Math.min(days, MAX_DAYS));
        Timestamp since = Timestamp.from(Instant.now().minus(Duration.ofDays(d)));
        return jdbc.query("""
                        WITH snaps AS (
                            SELECT s.uploaded_by AS user_id, count(s.id) AS n, max(s.captured_at) AS last_at,
                                   array_agg(DISTINCT coalesce(b.name, b.id)) AS hubs
                            FROM market_snapshots s
                            JOIN market_bases b ON b.id = s.base_id
                            WHERE s.captured_at >= ? AND s.uploaded_by IS NOT NULL
                            GROUP BY s.uploaded_by
                        ), toks AS (
                            SELECT user_id, count(id) FILTER (WHERE revoked_at IS NULL) AS active,
                                   max(last_used_at) AS last_used
                            FROM market_api_tokens
                            GROUP BY user_id
                        )
                        SELECT u.id, u.username, u.display_name, u.role, u.enabled, u.market_recorder,
                               coalesce(t.active, 0) AS active, t.last_used,
                               coalesce(s.n, 0) AS n, s.last_at, s.hubs
                        FROM users u
                        LEFT JOIN toks t ON t.user_id = u.id
                        LEFT JOIN snaps s ON s.user_id = u.id
                        WHERE u.market_recorder OR t.user_id IS NOT NULL OR s.user_id IS NOT NULL
                        ORDER BY s.last_at DESC NULLS LAST, t.last_used DESC NULLS LAST, u.username""",
                (rs, i) -> {
                    String role = rs.getString("role");
                    boolean enabled = rs.getBoolean("enabled");
                    boolean flag = rs.getBoolean("market_recorder");
                    boolean admin = Role.ADMIN.equals(role) || Role.SUPER_ADMIN.equals(role);
                    return new MarketRecorderDto(
                            rs.getLong("id"),
                            rs.getString("username"),
                            rs.getString("display_name"),
                            role,
                            enabled,
                            flag,
                            enabled && (flag || admin),
                            rs.getInt("active"),
                            instant(rs.getTimestamp("last_used")),
                            rs.getLong("n"),
                            instant(rs.getTimestamp("last_at")),
                            hubs(rs.getArray("hubs")));
                },
                since);
    }

    private static Instant instant(Timestamp ts) {
        return ts == null ? null : ts.toInstant();
    }

    private static List<String> hubs(Array array) throws SQLException {
        if (array == null) {
            return List.of();
        }
        return Arrays.stream((Object[]) array.getArray()).map(String::valueOf).sorted().toList();
    }
}
