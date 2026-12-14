package com.crafttree.repository;

import com.crafttree.entity.TelegramMutedType;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface TelegramMutedTypeRepository extends JpaRepository<TelegramMutedType, Long> {

    List<TelegramMutedType> findByUserId(Long userId);

    boolean existsByUserIdAndType(Long userId, String type);
}
