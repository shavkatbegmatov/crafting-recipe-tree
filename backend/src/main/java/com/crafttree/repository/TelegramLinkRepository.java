package com.crafttree.repository;

import com.crafttree.entity.TelegramLink;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

public interface TelegramLinkRepository extends JpaRepository<TelegramLink, Long> {

    Optional<TelegramLink> findByChatId(Long chatId);

    /**
     * Bot bloklangan bo'lsa bog'lanishni o'chirish — faqat chat hali o'sha bo'lsa (shu orada
     * foydalanuvchi boshqa chatni ulagan bo'lishi mumkin).
     */
    @Modifying
    @Transactional
    @Query("DELETE FROM TelegramLink l WHERE l.userId = :userId AND l.chatId = :chatId")
    int deleteByUserIdAndChatId(@Param("userId") Long userId, @Param("chatId") Long chatId);
}
