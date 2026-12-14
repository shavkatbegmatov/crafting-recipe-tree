package com.crafttree.repository;

import com.crafttree.entity.BotWatch;
import com.crafttree.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface BotWatchRepository extends JpaRepository<BotWatch, Long> {

    Optional<BotWatch> findByUser(User user);

    Optional<BotWatch> findByUserId(Long userId);
}
