package com.crafttree.repository;

import com.crafttree.entity.Notification;
import com.crafttree.entity.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.Optional;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

    Page<Notification> findByRecipientOrderByCreatedAtDesc(User recipient, Pageable pageable);

    Page<Notification> findByRecipientAndReadFalseOrderByCreatedAtDesc(User recipient, Pageable pageable);

    Page<Notification> findByRecipientAndTypeInOrderByCreatedAtDesc(
            User recipient, Collection<String> types, Pageable pageable);

    Page<Notification> findByRecipientAndReadFalseAndTypeInOrderByCreatedAtDesc(
            User recipient, Collection<String> types, Pageable pageable);

    long countByRecipientAndReadFalse(User recipient);

    Optional<Notification> findByIdAndRecipient(Long id, User recipient);

    /** Foydalanuvchining barcha o'qilmaganlarini o'qilgan deb belgilaydi; ta'sirlangan qatorlar soni. */
    @Modifying
    @Query("UPDATE Notification n SET n.read = true WHERE n.recipient = :recipient AND n.read = false")
    int markAllRead(@Param("recipient") User recipient);

    /** Shu foydalanuvchiga berilgan tur va params ichidagi kalit bilan xabar yuborilganmi. */
    @Query("SELECT count(n) > 0 FROM Notification n WHERE n.recipient.id = :userId "
            + "AND n.type = :type AND n.params LIKE :pattern")
    boolean existsByRecipientAndTypeAndParamsLike(@Param("userId") Long userId,
                                                  @Param("type") String type,
                                                  @Param("pattern") String pattern);
}
