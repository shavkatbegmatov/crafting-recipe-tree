package com.crafttree.repository;

import com.crafttree.entity.OrderWatch;
import com.crafttree.entity.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface OrderWatchRepository extends JpaRepository<OrderWatch, Long> {

    Optional<OrderWatch> findByUser(User user);

    /** Bildirishnoma yoqilgan sozlamalar — egasi bilan birga. */
    @EntityGraph(attributePaths = {"user"})
    @Query("select w from OrderWatch w where w.notify = true")
    List<OrderWatch> findAllNotifying();
}
