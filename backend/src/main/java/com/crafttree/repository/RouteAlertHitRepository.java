package com.crafttree.repository;

import com.crafttree.entity.RouteAlertHit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface RouteAlertHitRepository extends JpaRepository<RouteAlertHit, Long> {

    /** Foydalanuvchiga xabar berilgan, shu habdan chiqadigan yoki unga keladigan yo'llar. */
    @Query("select h from RouteAlertHit h where h.userId = :userId and (h.fromBase = :base or h.toBase = :base)")
    List<RouteAlertHit> findTouching(@Param("userId") Long userId, @Param("base") String base);

    @Modifying
    @Query("delete from RouteAlertHit h where h.userId = :userId")
    void deleteByUserId(@Param("userId") Long userId);
}
