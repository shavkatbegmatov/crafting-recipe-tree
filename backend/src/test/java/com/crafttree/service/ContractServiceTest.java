package com.crafttree.service;

import com.crafttree.dto.ContractDto;
import com.crafttree.dto.SaveContractRequest;
import com.crafttree.dto.SaveContractRequest.RequirementInput;
import com.crafttree.entity.Contract;
import com.crafttree.entity.ContractRequirement;
import com.crafttree.entity.CraftItem;
import com.crafttree.entity.GameVersion;
import com.crafttree.entity.User;
import com.crafttree.repository.ContractRepository;
import com.crafttree.repository.CraftItemRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * {@link ContractService} biznes-mantiqi uchun unit testlar (Mockito).
 * <p>
 * Misol sifatida o'yindagi haqiqiy kontrakt ishlatiladi:
 * MAREX — "Tormoznaya sektsiya": Voda 27.08, Blok 5, Iridiy 11.28; mukofot 5000 F.
 */
@ExtendWith(MockitoExtension.class)
class ContractServiceTest {

    @Mock
    ContractRepository contractRepository;
    @Mock
    CraftItemRepository craftItemRepository;
    @Mock
    GameVersionService gameVersionService;
    @InjectMocks
    ContractService service;

    private final User owner = User.builder().id(1L).username("owner").role("USER").build();
    private final GameVersion gv = GameVersion.builder().id(3L).version("1.0.0").build();
    private final GameVersion otherGv = GameVersion.builder().id(9L).version("0.9.0").build();

    private final CraftItem water = item(10L, gv);
    private final CraftItem block = item(11L, gv);
    private final CraftItem iridium = item(12L, gv);

    private static CraftItem item(long id, GameVersion version) {
        return CraftItem.builder().id(id).gameVersion(version).build();
    }

    private static RequirementInput req(long itemId, String required, String delivered) {
        return new RequirementInput(itemId, new BigDecimal(required), delivered == null ? null : new BigDecimal(delivered));
    }

    private static SaveContractRequest marex(RequirementInput... requirements) {
        return new SaveContractRequest(
                "  MAREX  ", "Tormoznaya sektsiya", "Gruzovaya katapulta", "18207/23",
                new BigDecimal("5000"), Instant.parse("2026-12-06T08:00:00Z"), "sverkhplanovaya rabota",
                Arrays.asList(requirements));
    }

    private void stubCreate(CraftItem... items) {
        when(gameVersionService.resolveOrCurrent(null)).thenReturn(gv);
        when(contractRepository.countByUserAndGameVersionId(owner, 3L)).thenReturn(0L);
        when(craftItemRepository.findAllById(anyCollection())).thenReturn(List.of(items));
        when(contractRepository.save(any(Contract.class))).thenAnswer(inv -> inv.getArgument(0));
    }

    /** Saqlangan kontrakt (mavjud talablari bilan), egasi — {@link #owner}. */
    private Contract existingContract() {
        Contract c = Contract.builder()
                .id(50L).user(owner).gameVersion(gv).title("Old")
                .createdAt(LocalDateTime.now()).updatedAt(LocalDateTime.now())
                .requirements(new ArrayList<>())
                .build();
        c.getRequirements().add(ContractRequirement.builder().id(100L).contract(c).item(water)
                .requiredQuantity(new BigDecimal("27.0800")).deliveredQuantity(new BigDecimal("0.0000"))
                .sortOrder(0).build());
        c.getRequirements().add(ContractRequirement.builder().id(101L).contract(c).item(block)
                .requiredQuantity(new BigDecimal("5.0000")).deliveredQuantity(new BigDecimal("0.0000"))
                .sortOrder(1).build());
        return c;
    }

    @Nested
    @DisplayName("create")
    class Create {

        @Test
        @DisplayName("MAREX kontrakti — maydonlar va kasr miqdorlar to'g'ri saqlanadi")
        void createsMarexContract() {
            stubCreate(water, block, iridium);

            ContractDto dto = service.create(owner, marex(
                    req(10L, "27.08", null),
                    req(11L, "5", "2"),
                    req(12L, "11.28", "0")), null);

            ArgumentCaptor<Contract> captor = ArgumentCaptor.forClass(Contract.class);
            verify(contractRepository).save(captor.capture());
            Contract saved = captor.getValue();

            assertThat(saved.getUser()).isEqualTo(owner);
            assertThat(saved.getGameVersion()).isEqualTo(gv);
            assertThat(saved.getCorporation()).isEqualTo("MAREX"); // bo'shliqlar olib tashlanadi
            assertThat(saved.getTitle()).isEqualTo("Tormoznaya sektsiya");
            assertThat(saved.getReward()).isEqualByComparingTo("5000.00");
            assertThat(saved.getDeadline()).isEqualTo(Instant.parse("2026-12-06T08:00:00Z"));
            assertThat(saved.getRequirements()).hasSize(3);

            assertThat(dto.requirements()).extracting(ContractDto.ContractRequirementDto::itemId)
                    .containsExactly(10L, 11L, 12L); // kiritilgan tartib saqlanadi
            assertThat(dto.requirements().get(0).requiredQuantity()).isEqualByComparingTo("27.08");
            assertThat(dto.requirements().get(0).deliveredQuantity()).isEqualByComparingTo("0"); // null → 0
            assertThat(dto.requirements().get(1).deliveredQuantity()).isEqualByComparingTo("2");
            assertThat(dto.completed()).isFalse();
        }

        @Test
        @DisplayName("hamma talab topshirilgan bo'lsa — completed=true")
        void completedWhenAllDelivered() {
            stubCreate(water);

            ContractDto dto = service.create(owner, marex(req(10L, "27.08", "27.08")), null);

            assertThat(dto.completed()).isTrue();
        }

        @Test
        @DisplayName("ixtiyoriy matn maydonlari bo'sh bo'lsa null bo'ladi")
        void blankOptionalFieldsBecomeNull() {
            stubCreate(water);
            SaveContractRequest request = new SaveContractRequest(
                    "   ", "Topshiriq", "", null, null, null, " ", List.of(req(10L, "1", null)));

            ContractDto dto = service.create(owner, request, null);

            assertThat(dto.corporation()).isNull();
            assertThat(dto.project()).isNull();
            assertThat(dto.notes()).isNull();
            assertThat(dto.reward()).isNull();
            assertThat(dto.deadline()).isNull();
        }

        @Test
        @DisplayName("limitga yetgan bo'lsa — 409 (IllegalStateException)")
        void rejectsWhenLimitReached() {
            when(gameVersionService.resolveOrCurrent(null)).thenReturn(gv);
            when(contractRepository.countByUserAndGameVersionId(owner, 3L))
                    .thenReturn((long) ContractService.MAX_CONTRACTS_PER_VERSION);

            assertThatThrownBy(() -> service.create(owner, marex(req(10L, "1", null)), null))
                    .isInstanceOf(IllegalStateException.class);
            verify(contractRepository, never()).save(any());
        }
    }

    @Nested
    @DisplayName("validatsiya")
    class Validation {

        private void stubVersionOnly() {
            when(gameVersionService.resolveOrCurrent(null)).thenReturn(gv);
            when(contractRepository.countByUserAndGameVersionId(owner, 3L)).thenReturn(0L);
        }

        @Test
        @DisplayName("sarlavha bo'sh — rad etiladi")
        void rejectsBlankTitle() {
            stubVersionOnly();
            SaveContractRequest request = new SaveContractRequest(
                    "MAREX", "  ", null, null, null, null, null, List.of(req(10L, "1", null)));

            assertThatThrownBy(() -> service.create(owner, request, null))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("Title");
        }

        @Test
        @DisplayName("talablar yo'q — rad etiladi")
        void rejectsEmptyRequirements() {
            stubVersionOnly();

            assertThatThrownBy(() -> service.create(owner, marex(), null))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("at least one requirement");
        }

        @Test
        @DisplayName("topshirilgan > kerakli — rad etiladi")
        void rejectsDeliveredAboveRequired() {
            stubVersionOnly();

            assertThatThrownBy(() -> service.create(owner, marex(req(10L, "27.08", "27.09")), null))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("cannot exceed");
        }

        @Test
        @DisplayName("kerakli miqdor 0 yoki manfiy — rad etiladi")
        void rejectsNonPositiveRequired() {
            stubVersionOnly();

            assertThatThrownBy(() -> service.create(owner, marex(req(10L, "0", null)), null))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThatThrownBy(() -> service.create(owner, marex(req(10L, "-1", null)), null))
                    .isInstanceOf(IllegalArgumentException.class);
        }

        @Test
        @DisplayName("bir item ikki marta — rad etiladi")
        void rejectsDuplicateItems() {
            stubVersionOnly();

            assertThatThrownBy(() -> service.create(owner, marex(req(10L, "1", null), req(10L, "2", null)), null))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("Duplicate");
        }

        @Test
        @DisplayName("boshqa versiyaning itemi — rad etiladi")
        void rejectsItemFromAnotherVersion() {
            stubVersionOnly();
            when(craftItemRepository.findAllById(anyCollection())).thenReturn(List.of(item(10L, otherGv)));

            assertThatThrownBy(() -> service.create(owner, marex(req(10L, "1", null)), null))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("does not exist in this game version");
            verify(contractRepository, never()).save(any());
        }

        @Test
        @DisplayName("mavjud bo'lmagan item — rad etiladi")
        void rejectsMissingItem() {
            stubVersionOnly();
            when(craftItemRepository.findAllById(anyCollection())).thenReturn(List.of());

            assertThatThrownBy(() -> service.create(owner, marex(req(99L, "1", null)), null))
                    .isInstanceOf(IllegalArgumentException.class);
        }

        @Test
        @DisplayName("manfiy mukofot — rad etiladi")
        void rejectsNegativeReward() {
            stubVersionOnly();
            SaveContractRequest request = new SaveContractRequest(
                    "MAREX", "T", null, null, new BigDecimal("-1"), null, null, List.of(req(10L, "1", null)));

            assertThatThrownBy(() -> service.create(owner, request, null))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("Reward");
        }

        @Test
        @DisplayName("juda katta miqdor — rad etiladi")
        void rejectsHugeQuantity() {
            stubVersionOnly();

            assertThatThrownBy(() -> service.create(owner, marex(req(10L, "1000000000.01", null)), null))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("too large");
        }
    }

    @Nested
    @DisplayName("update")
    class Update {

        @Test
        @DisplayName("progress yangilanadi, mavjud qator saqlanadi, yangisi qo'shiladi, olib tashlangani o'chadi")
        void mergesRequirementsByItem() {
            Contract existing = existingContract();
            when(contractRepository.findByIdAndUser(50L, owner)).thenReturn(Optional.of(existing));
            when(craftItemRepository.findAllById(anyCollection())).thenReturn(List.of(water, iridium));
            when(contractRepository.save(any(Contract.class))).thenAnswer(inv -> inv.getArgument(0));

            // Voda: 10 topshirildi; Blok olib tashlandi; Iridiy qo'shildi.
            ContractDto dto = service.update(owner, 50L, marex(
                    req(10L, "27.08", "10"),
                    req(12L, "11.28", null)));

            assertThat(existing.getRequirements()).hasSize(2);
            ContractRequirement waterRow = existing.getRequirements().stream()
                    .filter(r -> r.getItem().getId().equals(10L)).findFirst().orElseThrow();
            assertThat(waterRow.getId()).isEqualTo(100L); // o'sha qator yangilandi, qayta yaratilmadi
            assertThat(waterRow.getDeliveredQuantity()).isEqualByComparingTo("10");
            assertThat(existing.getRequirements()).noneMatch(r -> r.getItem().getId().equals(11L));
            assertThat(dto.title()).isEqualTo("Tormoznaya sektsiya");
            assertThat(dto.requirements()).extracting(ContractDto.ContractRequirementDto::itemId)
                    .containsExactly(10L, 12L);
        }

        @Test
        @DisplayName("boshqa foydalanuvchining kontrakti — 404")
        void foreignContractIsNotFound() {
            User stranger = User.builder().id(2L).username("stranger").role("USER").build();
            when(contractRepository.findByIdAndUser(50L, stranger)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> service.update(stranger, 50L, marex(req(10L, "1", null))))
                    .isInstanceOf(ResponseStatusException.class)
                    .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                            .isEqualTo(HttpStatus.NOT_FOUND));
            verify(contractRepository, never()).save(any());
        }

        @Test
        @DisplayName("yaroqsiz so'rov entity'ni o'zgartirmaydi")
        void invalidRequestLeavesEntityUntouched() {
            Contract existing = existingContract();
            when(contractRepository.findByIdAndUser(50L, owner)).thenReturn(Optional.of(existing));

            SaveContractRequest bad = new SaveContractRequest(
                    "MAREX", "New title", null, null, null, null, null, List.of());

            assertThatThrownBy(() -> service.update(owner, 50L, bad))
                    .isInstanceOf(IllegalArgumentException.class);
            assertThat(existing.getTitle()).isEqualTo("Old");
            assertThat(existing.getRequirements()).hasSize(2);
        }
    }

    @Nested
    @DisplayName("delete va list")
    class DeleteAndList {

        @Test
        @DisplayName("egasi o'chira oladi")
        void ownerDeletes() {
            Contract existing = existingContract();
            when(contractRepository.findByIdAndUser(50L, owner)).thenReturn(Optional.of(existing));

            service.delete(owner, 50L);

            verify(contractRepository).delete(existing);
        }

        @Test
        @DisplayName("begona kontraktni o'chirish — 404")
        void strangerCannotDelete() {
            User stranger = User.builder().id(2L).username("stranger").role("USER").build();
            when(contractRepository.findByIdAndUser(50L, stranger)).thenReturn(Optional.empty());

            assertThatThrownBy(() -> service.delete(stranger, 50L))
                    .isInstanceOf(ResponseStatusException.class);
            verify(contractRepository, never()).delete(any(Contract.class));
        }

        @Test
        @DisplayName("list — yaqin muddat avval, muddatsizlar oxirida")
        void listSortsByDeadline() {
            when(gameVersionService.resolveOrCurrent(null)).thenReturn(gv);
            LocalDateTime now = LocalDateTime.now();
            Contract noDeadline = Contract.builder().id(1L).title("A").createdAt(now).build();
            Contract later = Contract.builder().id(2L).title("B").createdAt(now)
                    .deadline(Instant.parse("2026-12-10T00:00:00Z")).build();
            Contract sooner = Contract.builder().id(3L).title("C").createdAt(now)
                    .deadline(Instant.parse("2026-12-05T00:00:00Z")).build();
            when(contractRepository.findAllWithRequirements(owner, 3L))
                    .thenReturn(List.of(noDeadline, later, sooner));

            List<ContractDto> result = service.list(owner, null);

            assertThat(result).extracting(ContractDto::title).containsExactly("C", "B", "A");
        }
    }
}
