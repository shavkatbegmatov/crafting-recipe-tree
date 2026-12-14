package com.crafttree.repository;

import com.crafttree.entity.BotWatchHit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface BotWatchHitRepository extends JpaRepository<BotWatchHit, Long> {

    List<BotWatchHit> findByUserId(Long userId);

    @Modifying
    @Query("delete from BotWatchHit h where h.userId = :userId")
    void deleteByUserId(@Param("userId") Long userId);
}
