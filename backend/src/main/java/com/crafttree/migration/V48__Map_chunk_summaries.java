package com.crafttree.migration;

import com.crafttree.service.GameMapService;
import lombok.extern.slf4j.Slf4j;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.stereotype.Component;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;

/**
 * Xarita chunk'larining hujayralardan hisoblangan ustunlarini ({@code dominant, explored, rocks}) qayta
 * hisoblaydi: ular jins kodlari bittaga surilgan holda yozilgan edi. Hujayralarning o'zi o'zgarmaydi.
 * <p>
 * SQL emas, Java — ~80 ming chunk × 1024 hujayra; hisob {@link GameMapService#summary} bilan bir xil.
 */
@Slf4j
@Component
public class V48__Map_chunk_summaries extends BaseJavaMigration {

    private static final int BATCH = 500;

    @Override
    public void migrate(Context context) throws SQLException {
        Connection db = context.getConnection();
        try (Statement st = db.createStatement()) {
            for (String table : new String[]{"game_map_chunks", "game_map_chunk_versions"}) {
                st.execute("COMMENT ON COLUMN " + table + ".visible IS "
                        + "'old qatlam: 1 = bo''sh (tunnel, g''or), 7 = qorong''i (ko''rilmagan), 15..31 = jins'");
                st.execute("COMMENT ON COLUMN " + table + ".explored IS 'bo''sh hujayralar ulushi (fazodan tashqari), %'");
                st.execute("COMMENT ON COLUMN " + table + ".rocks IS 'turgan jinslar: bit (kod - 15), kodlar 15..45'");
            }
        }
        int chunks = recompute(db, "game_map_chunks", false);
        int versions = recompute(db, "game_map_chunk_versions", true);
        log.info("Xarita qayta hisoblandi: {} chunk, {} versiya", chunks, versions);
    }

    private static int recompute(Connection db, String table, boolean versioned) throws SQLException {
        String key = versioned ? "cx, cy, captured_at" : "cx, cy";
        int n = 0;
        try (Statement read = db.createStatement();
             PreparedStatement write = db.prepareStatement("UPDATE " + table
                     + " SET dominant = ?, explored = ?, rocks = ? WHERE cx = ? AND cy = ?"
                     + (versioned ? " AND captured_at = ?" : ""))) {
            read.setFetchSize(BATCH);
            try (ResultSet rs = read.executeQuery("SELECT terrain, visible, " + key + " FROM " + table)) {
                while (rs.next()) {
                    int[] sum = GameMapService.summary(rs.getBytes(1), rs.getBytes(2));
                    write.setInt(1, sum[0]);
                    write.setInt(2, sum[1]);
                    write.setInt(3, sum[2]);
                    write.setInt(4, rs.getInt(3));
                    write.setInt(5, rs.getInt(4));
                    if (versioned) {
                        write.setTimestamp(6, rs.getTimestamp(5));
                    }
                    write.addBatch();
                    if (++n % BATCH == 0) {
                        write.executeBatch();
                    }
                }
            }
            write.executeBatch();
        }
        return n;
    }
}
