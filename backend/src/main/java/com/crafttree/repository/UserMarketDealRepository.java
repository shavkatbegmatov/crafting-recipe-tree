package com.crafttree.repository;

import com.crafttree.entity.UserMarketDeal;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

public interface UserMarketDealRepository extends JpaRepository<UserMarketDeal, Long> {

    List<UserMarketDeal> findByUserIdOrderByDealtAtDescIdDesc(Long userId, Pageable pageable);

    List<UserMarketDeal> findByUserIdAndDealtAtGreaterThanEqualOrderByDealtAtDescIdDesc(
            Long userId, LocalDateTime since, Pageable pageable);

    Optional<UserMarketDeal> findByIdAndUserId(Long id, Long userId);
}
