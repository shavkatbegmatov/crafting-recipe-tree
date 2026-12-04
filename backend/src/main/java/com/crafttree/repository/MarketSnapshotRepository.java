package com.crafttree.repository;

import com.crafttree.entity.MarketSnapshot;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Optional;

public interface MarketSnapshotRepository extends JpaRepository<MarketSnapshot, Long> {

    /** Recorder bir snapshotni qayta yuborganini aniqlash (uq_market_snapshot). */
    Optional<MarketSnapshot> findByBaseIdAndCapturedAtAndSource(String baseId, Instant capturedAt, String source);

    /** Habning eng oxirgi snapshoti. */
    Optional<MarketSnapshot> findFirstByBaseIdOrderByCapturedAtDescIdDesc(String baseId);

    long countByBaseId(String baseId);
}
