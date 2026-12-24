package com.crafttree.service;

import com.crafttree.dto.GameContractsDto;
import com.crafttree.entity.Contract;
import com.crafttree.entity.ContractRequirement;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.NotificationType;
import com.crafttree.entity.User;
import com.crafttree.repository.ContractRepository;
import com.crafttree.repository.NotificationRepository;
import com.crafttree.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

/** {@link ContractDeadlineService}: kontrakt muddati eslatmalari (24h/3h bosqichlari va dublikatdan himoya). */
@ExtendWith(MockitoExtension.class)
class ContractDeadlineServiceTest {

    @Mock
    ContractRepository contractRepository;
    @Mock
    NotificationRepository notificationRepository;
    @Mock
    NotificationService notificationService;
    @Mock
    GameContractService gameContractService;
    @Mock
    UserRepository userRepository;
    @InjectMocks
    ContractDeadlineService service;

    private static final Instant NOW = Instant.parse("2026-12-14T15:00:00Z");
    private final User user = User.builder().id(1L).username("pilot").build();

    private Contract contract(long id, Instant deadline, BigDecimal req, BigDecimal del) {
        return Contract.builder()
                .id(id)
                .user(user)
                .corporation("MAREX")
                .title("Тормозная секция")
                .deadline(deadline)
                .requirements(List.of(ContractRequirement.builder()
                        .id(10L)
                        .item(CraftItem.builder().id(5L).name("Вода").build())
                        .requiredQuantity(req)
                        .deliveredQuantity(del)
                        .sortOrder(0)
                        .build()))
                .build();
    }

    @Test
    @DisplayName("18 soat qolganda 24h eslatma yuboradi; ikkinchi marta dublikat qilmaydi")
    void sends24hAlertAndDeduplicates() {
        Instant dl = NOW.plusSeconds(18 * 3600);
        Contract c = contract(7L, dl, new BigDecimal("100"), new BigDecimal("25"));
        when(contractRepository.findWithUpcomingDeadline(NOW, NOW.plus(ContractDeadlineService.WARN_24H)))
                .thenReturn(List.of(c));
        String expectedKey = "7|24h|" + dl.getEpochSecond();
        when(notificationRepository.existsByRecipientAndTypeAndParamsLike(
                eq(1L), eq(NotificationType.CONTRACT_DEADLINE), contains(expectedKey)))
                .thenReturn(false, true);

        assertThat(service.checkDeadlines(NOW)).isEqualTo(1);
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.CONTRACT_DEADLINE),
                isNull(), eq("/contracts"), params.capture());
        assertThat(params.getValue())
                .contains("\"key\":\"" + expectedKey + "\"")
                .contains("\"stage\":\"24h\"")
                .contains("\"progressPct\":25")
                .contains("\"remainingItems\":1");

        // Ikkinchi tekshiruvda xuddi shu bosqich takrorlanmaydi
        assertThat(service.checkDeadlines(NOW)).isZero();
        verifyNoMoreInteractions(notificationService);
    }

    @Test
    @DisplayName("≤3 soat qolganda alohida 3h eslatma yuboradi; bajarilgan va o'tib ketganlar o'tkazib yuboriladi")
    void sends3hAlertAndSkipsDoneOrPast() {
        Instant soon = NOW.plusSeconds(2 * 3600);
        Contract urgent = contract(8L, soon, new BigDecimal("10"), new BigDecimal("5"));
        Contract done = contract(9L, soon, new BigDecimal("10"), new BigDecimal("10"));
        Contract past = contract(10L, NOW.minusSeconds(60), new BigDecimal("10"), new BigDecimal("0"));
        when(contractRepository.findWithUpcomingDeadline(NOW, NOW.plus(ContractDeadlineService.WARN_24H)))
                .thenReturn(List.of(urgent, done, past));
        String key3h = "8|3h|" + soon.getEpochSecond();
        when(notificationRepository.existsByRecipientAndTypeAndParamsLike(
                eq(1L), eq(NotificationType.CONTRACT_DEADLINE), contains(key3h)))
                .thenReturn(false);

        assertThat(service.checkDeadlines(NOW)).isEqualTo(1);
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.CONTRACT_DEADLINE),
                isNull(), eq("/contracts"), params.capture());
        assertThat(params.getValue()).contains("\"stage\":\"3h\"").contains("\"key\":\"" + key3h + "\"");
    }

    private GameContractsDto.Active gameContract(UUID id, Instant expires, double delivered) {
        var stage = new GameContractsDto.Stage("Marex", "CargoCatapult", ContractNames.project("CargoCatapult"),
                "PourFoundation", ContractNames.template("PourFoundation"), null, 2);
        return new GameContractsDto.Active(stage, id,
                List.of(new GameContractsDto.Requirement("Quartz", null, false, 50, delivered)), 2500, 1, 4, 10, null,
                NOW.minusSeconds(3600), expires, 1, 2500, 3, true, "Base", 0, 0, List.of(), false,
                (int) (delivered * 2));
    }

    @Test
    @DisplayName("o'yindagi kontrakt uchun ham eslatma: nomi 4 tilda; topshirib bo'lingani o'tkazib yuboriladi")
    void remindsAboutGameContract() {
        UUID id = UUID.randomUUID();
        Instant dl = NOW.plusSeconds(2 * 3600);
        when(contractRepository.findWithUpcomingDeadline(any(), any())).thenReturn(List.of());
        when(gameContractService.upcoming(NOW, NOW.plus(ContractDeadlineService.WARN_24H))).thenReturn(List.of(
                new GameContractService.Upcoming(1L, gameContract(id, dl, 10)),
                new GameContractService.Upcoming(1L, gameContract(UUID.randomUUID(), dl, 50))));
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(notificationRepository.existsByRecipientAndTypeAndParamsLike(anyLong(), anyString(), anyString()))
                .thenReturn(false);

        assertThat(service.checkDeadlines(NOW)).isEqualTo(1);
        ArgumentCaptor<String> params = ArgumentCaptor.forClass(String.class);
        verify(notificationService).notifyUser(eq(user), eq(NotificationType.CONTRACT_DEADLINE),
                isNull(), eq("/contracts"), params.capture());
        assertThat(params.getValue())
                .contains("\"key\":\"g:" + id + "|3h|" + dl.getEpochSecond() + "\"")
                .contains("\"corporation\":\"Marex\"")
                .contains("\"title\":\"Заливка фундамента\"")
                .contains("\"titleUz\":\"Poydevor quyish\"")
                .contains("\"titleEn\":\"Pour Foundation\"")
                .contains("\"progressPct\":20")
                .contains("\"codes\":[\"Quartz\"]")
                .doesNotContain("contractId");
    }
}
