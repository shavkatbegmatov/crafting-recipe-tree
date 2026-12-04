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
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Foydalanuvchi kontraktlari biznes-mantiqi: yaratish, to'liq yangilash (shu jumladan
 * topshirish progressi), o'chirish va ro'yxat.
 * <p>
 * Kontrakt shaxsiy: boshqa foydalanuvchining kontraktiga murojaat 404 beradi (mavjudligi
 * ham oshkor qilinmaydi). Talab qilingan itemlar kontrakt versiyasiga tegishli bo'lishi shart.
 */
@Service
@RequiredArgsConstructor
public class ContractService {

    /** Bitta foydalanuvchining bitta versiyadagi kontraktlari chegarasi (suiiste'moldan himoya). */
    static final int MAX_CONTRACTS_PER_VERSION = 200;
    static final int MAX_REQUIREMENTS = 50;
    /** Miqdor va mukofot uchun yuqori chegara — NUMERIC ustunlari sig'imidan ancha past. */
    static final BigDecimal MAX_AMOUNT = new BigDecimal("1000000000");

    private static final int QUANTITY_SCALE = 4;
    private static final int REWARD_SCALE = 2;

    /** Yaqin muddat avval; muddatsizlar oxirida; teng bo'lsa — yangisi avval. */
    static final Comparator<Contract> DISPLAY_ORDER = Comparator
            .comparing(Contract::getDeadline, Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(Contract::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder()))
            .thenComparing(Contract::getId, Comparator.nullsLast(Comparator.reverseOrder()));

    private final ContractRepository contractRepository;
    private final CraftItemRepository craftItemRepository;
    private final GameVersionService gameVersionService;

    @Transactional(readOnly = true)
    public List<ContractDto> list(User user, String version) {
        GameVersion gv = gameVersionService.resolveOrCurrent(version);
        return contractRepository.findAllWithRequirements(user, gv.getId()).stream()
                .sorted(DISPLAY_ORDER)
                .map(ContractDto::from)
                .toList();
    }

    @Transactional
    public ContractDto create(User user, SaveContractRequest request, String version) {
        GameVersion gv = gameVersionService.resolveOrCurrent(version);
        if (contractRepository.countByUserAndGameVersionId(user, gv.getId()) >= MAX_CONTRACTS_PER_VERSION) {
            throw new IllegalStateException(
                    "Contract limit reached (" + MAX_CONTRACTS_PER_VERSION + "). Delete old contracts first.");
        }
        LocalDateTime now = LocalDateTime.now();
        Contract contract = Contract.builder()
                .user(user)
                .gameVersion(gv)
                .createdAt(now)
                .updatedAt(now)
                .build();
        apply(contract, request);
        return ContractDto.from(contractRepository.save(contract));
    }

    /**
     * Kontraktni to'liq yangilaydi. Talablar item bo'yicha birlashtiriladi: mavjud qatorlar
     * yangilanadi, yangilari qo'shiladi, ro'yxatda yo'qlari o'chiriladi.
     */
    @Transactional
    public ContractDto update(User user, Long id, SaveContractRequest request) {
        Contract contract = findOwned(user, id);
        apply(contract, request);
        contract.setUpdatedAt(LocalDateTime.now());
        return ContractDto.from(contractRepository.save(contract));
    }

    @Transactional
    public void delete(User user, Long id) {
        contractRepository.delete(findOwned(user, id));
    }

    private Contract findOwned(User user, Long id) {
        return contractRepository.findByIdAndUser(id, user)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Contract not found: " + id));
    }

    // ------------------------------------------------------------------ validatsiya

    private void apply(Contract contract, SaveContractRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("Request body is required");
        }
        // Avval HAMMA maydon tekshiriladi, keyin o'zgartiriladi — xato bo'lsa entity
        // yarim yangilangan holatda qolmaydi.
        String title = requiredText(request.title(), "Title", 200);
        String corporation = optionalText(request.corporation(), "Corporation", 100);
        String project = optionalText(request.project(), "Project", 200);
        String referenceCode = optionalText(request.referenceCode(), "Reference code", 50);
        String notes = optionalText(request.notes(), "Notes", 500);
        BigDecimal reward = normalizeReward(request.reward());
        Map<Long, ValidRequirement> requirements =
                validateRequirements(request.requirements(), contract.getGameVersion().getId());

        contract.setTitle(title);
        contract.setCorporation(corporation);
        contract.setProject(project);
        contract.setReferenceCode(referenceCode);
        contract.setNotes(notes);
        contract.setReward(reward);
        contract.setDeadline(request.deadline());
        mergeRequirements(contract, requirements);
    }

    private record ValidRequirement(CraftItem item, BigDecimal required, BigDecimal delivered) {}

    private Map<Long, ValidRequirement> validateRequirements(List<RequirementInput> inputs, Long versionId) {
        if (inputs == null || inputs.isEmpty()) {
            throw new IllegalArgumentException("Contract must have at least one requirement");
        }
        if (inputs.size() > MAX_REQUIREMENTS) {
            throw new IllegalArgumentException("Too many requirements (max " + MAX_REQUIREMENTS + ")");
        }

        Map<Long, BigDecimal[]> amounts = new LinkedHashMap<>();
        for (RequirementInput in : inputs) {
            if (in == null || in.itemId() == null) {
                throw new IllegalArgumentException("Requirement item is required");
            }
            if (amounts.containsKey(in.itemId())) {
                throw new IllegalArgumentException("Duplicate item in requirements: " + in.itemId());
            }
            BigDecimal required = normalizeQuantity(in.requiredQuantity(), "Required quantity");
            if (required.signum() <= 0) {
                throw new IllegalArgumentException("Required quantity must be greater than 0");
            }
            BigDecimal delivered = in.deliveredQuantity() == null
                    ? BigDecimal.ZERO.setScale(QUANTITY_SCALE)
                    : normalizeQuantity(in.deliveredQuantity(), "Delivered quantity");
            if (delivered.compareTo(required) > 0) {
                throw new IllegalArgumentException("Delivered quantity cannot exceed required quantity");
            }
            amounts.put(in.itemId(), new BigDecimal[]{required, delivered});
        }

        Map<Long, CraftItem> items = craftItemRepository.findAllById(amounts.keySet()).stream()
                .collect(Collectors.toMap(CraftItem::getId, Function.identity()));

        Map<Long, ValidRequirement> result = new LinkedHashMap<>();
        for (Map.Entry<Long, BigDecimal[]> e : amounts.entrySet()) {
            CraftItem item = items.get(e.getKey());
            if (item == null || item.getGameVersion() == null
                    || !item.getGameVersion().getId().equals(versionId)) {
                throw new IllegalArgumentException(
                        "Item " + e.getKey() + " does not exist in this game version");
            }
            result.put(e.getKey(), new ValidRequirement(item, e.getValue()[0], e.getValue()[1]));
        }
        return result;
    }

    private void mergeRequirements(Contract contract, Map<Long, ValidRequirement> wanted) {
        Map<Long, ContractRequirement> existing = new HashMap<>();
        for (ContractRequirement r : contract.getRequirements()) {
            existing.put(r.getItem().getId(), r);
        }
        // Ro'yxatdan chiqarilgan itemlar — orphanRemoval ularni o'chiradi.
        contract.getRequirements().removeIf(r -> !wanted.containsKey(r.getItem().getId()));

        int order = 0;
        for (Map.Entry<Long, ValidRequirement> e : wanted.entrySet()) {
            ValidRequirement v = e.getValue();
            ContractRequirement r = existing.get(e.getKey());
            if (r == null) {
                r = ContractRequirement.builder().contract(contract).item(v.item()).build();
                contract.getRequirements().add(r);
            }
            r.setRequiredQuantity(v.required());
            r.setDeliveredQuantity(v.delivered());
            r.setSortOrder(order++);
        }
    }

    private static String requiredText(String value, String field, int maxLength) {
        String s = optionalText(value, field, maxLength);
        if (s == null) {
            throw new IllegalArgumentException(field + " is required");
        }
        return s;
    }

    private static String optionalText(String value, String field, int maxLength) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String s = value.strip();
        if (s.length() > maxLength) {
            throw new IllegalArgumentException(field + " is too long (max " + maxLength + " characters)");
        }
        return s;
    }

    private static BigDecimal normalizeQuantity(BigDecimal value, String field) {
        if (value == null) {
            throw new IllegalArgumentException(field + " is required");
        }
        BigDecimal v = value.setScale(QUANTITY_SCALE, RoundingMode.HALF_UP);
        if (v.signum() < 0) {
            throw new IllegalArgumentException(field + " cannot be negative");
        }
        if (v.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException(field + " is too large");
        }
        return v;
    }

    private static BigDecimal normalizeReward(BigDecimal value) {
        if (value == null) {
            return null;
        }
        BigDecimal v = value.setScale(REWARD_SCALE, RoundingMode.HALF_UP);
        if (v.signum() < 0) {
            throw new IllegalArgumentException("Reward cannot be negative");
        }
        if (v.compareTo(MAX_AMOUNT) > 0) {
            throw new IllegalArgumentException("Reward is too large");
        }
        return v;
    }
}
