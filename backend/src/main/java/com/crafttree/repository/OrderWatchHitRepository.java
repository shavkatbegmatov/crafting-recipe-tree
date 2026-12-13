package com.crafttree.repository;

import com.crafttree.entity.OrderWatchHit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface OrderWatchHitRepository extends JpaRepository<OrderWatchHit, Long> {

    List<OrderWatchHit> findByUserIdAndBaseId(Long userId, String baseId);

    @Modifying
    @Query("delete from OrderWatchHit h where h.userId = :userId")
    void deleteByUserId(@Param("userId") Long userId);
}
