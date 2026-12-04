package com.crafttree.repository;

import com.crafttree.entity.MarketApiToken;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface MarketApiTokenRepository extends JpaRepository<MarketApiToken, Long> {

    /** Token egasi bilan birga — ingest'da rol va faollik tekshiriladi. */
    @EntityGraph(attributePaths = "user")
    Optional<MarketApiToken> findByTokenHash(String tokenHash);

    List<MarketApiToken> findByUserIdOrderByCreatedAtDesc(Long userId);

    long countByUserIdAndRevokedAtIsNull(Long userId);
}
