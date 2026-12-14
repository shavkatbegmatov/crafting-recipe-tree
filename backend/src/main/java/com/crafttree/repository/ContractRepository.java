package com.crafttree.repository;

import com.crafttree.entity.Contract;
import com.crafttree.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface ContractRepository extends JpaRepository<Contract, Long> {

    /**
     * Foydalanuvchining shu versiyadagi kontraktlari, talablari bilan birga (N+1 yo'q).
     * Tartib servisda beriladi — fetch join bilan SQL tartibiga tayanmaymiz.
     */
    @Query("SELECT DISTINCT c FROM Contract c LEFT JOIN FETCH c.requirements "
            + "WHERE c.user = :user AND c.gameVersion.id = :versionId")
    List<Contract> findAllWithRequirements(@Param("user") User user, @Param("versionId") Long versionId);

    /** Faqat egasining kontrakti — boshqa foydalanuvchiniki topilmaydi (404). */
    Optional<Contract> findByIdAndUser(Long id, User user);

    long countByUserAndGameVersionId(User user, Long gameVersionId);

    /** Muddati yaqinlashayotgan kontraktlar (egasi va talablari bilan). */
    @Query("SELECT DISTINCT c FROM Contract c JOIN FETCH c.user LEFT JOIN FETCH c.requirements "
            + "WHERE c.deadline IS NOT NULL AND c.deadline > :from AND c.deadline <= :to")
    List<Contract> findWithUpcomingDeadline(@Param("from") Instant from, @Param("to") Instant to);
}
