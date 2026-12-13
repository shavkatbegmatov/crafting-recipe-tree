package com.crafttree.repository;

import com.crafttree.entity.RouteAlert;
import com.crafttree.entity.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface RouteAlertRepository extends JpaRepository<RouteAlert, Long> {

    Optional<RouteAlert> findByUser(User user);

    /** Barcha sozlamalar — egasi bilan birga (bildirishnoma yuborish uchun). */
    @EntityGraph(attributePaths = {"user"})
    @Query("select a from RouteAlert a")
    List<RouteAlert> findAllWithUser();
}
