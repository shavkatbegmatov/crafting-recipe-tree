package com.crafttree.repository;

import com.crafttree.entity.GameStorage;
import com.crafttree.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface GameStorageRepository extends JpaRepository<GameStorage, Long> {

    Optional<GameStorage> findByUserAndBaseId(User user, String baseId);

    /** Uy bazasi birinchi, keyin eng yangi yangilangan. */
    List<GameStorage> findByUserOrderByHomeDescCapturedAtDesc(User user);

    /** Uy bazasi o'zgarsa — eskisidan belgini olib tashlash (uy bazasi bitta). */
    @Modifying
    @Query("UPDATE GameStorage s SET s.home = false WHERE s.user = :user AND s.baseId <> :baseId AND s.home = true")
    int clearOtherHomes(@Param("user") User user, @Param("baseId") String baseId);
}
