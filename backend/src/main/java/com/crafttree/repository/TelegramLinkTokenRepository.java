package com.crafttree.repository;

import com.crafttree.entity.TelegramLinkToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;

public interface TelegramLinkTokenRepository extends JpaRepository<TelegramLinkToken, String> {

    /** Yangi havola berilganda: foydalanuvchining eski havolalari va barcha muddati o'tganlar. */
    @Modifying
    @Query("DELETE FROM TelegramLinkToken t WHERE t.userId = :userId OR t.expiresAt < :now")
    int deleteByUserIdOrExpired(@Param("userId") Long userId, @Param("now") LocalDateTime now);
}
