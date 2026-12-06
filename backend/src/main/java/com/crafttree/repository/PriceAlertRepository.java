package com.crafttree.repository;

import com.crafttree.entity.PriceAlert;
import com.crafttree.entity.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PriceAlertRepository extends JpaRepository<PriceAlert, Long> {

    /** Foydalanuvchining shartlari, so'nggidan eskisiga. */
    List<PriceAlert> findByUserOrderByCreatedAtDesc(User user);

    Optional<PriceAlert> findByIdAndUser(Long id, User user);

    long countByUser(User user);

    /** Snapshotdagi itemlar bo'yicha shartlar — egasi bilan birga (bildirishnoma yuborish uchun). */
    @EntityGraph(attributePaths = {"user"})
    List<PriceAlert> findByItemKeyIn(Collection<String> itemKeys);
}
