package com.crafttree.service;

import com.crafttree.dto.GameContractsDto.Name;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Map;

/**
 * O'yindagi kontrakt nomlari 4 tilda ({@code resources/contracts/names.json}): loyihalar, bosqichlar va
 * tanishuv kontraktlarining tushuntirishi. Ruscha va inglizchasi — o'yindagi matn.
 */
public final class ContractNames {

    private record Names(Map<String, Name> projects, Map<String, Name> templates, Map<String, Name> hints) {
    }

    private static final Names NAMES = load();

    private ContractNames() {
    }

    private static Names load() {
        try (InputStream in = ContractNames.class.getResourceAsStream("/contracts/names.json")) {
            return new ObjectMapper().readValue(in, Names.class);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public static Name project(String code) {
        return NAMES.projects().getOrDefault(code, raw(code));
    }

    public static Name template(String code) {
        return NAMES.templates().getOrDefault(code, raw(code));
    }

    /** Tushuntirish: shablonniki, bo'lmasa — "tanishuv" loyihasida kompaniya va darajaniki. */
    public static Name hint(String project, String template, String company, int stageNumber) {
        Name byTemplate = NAMES.hints().get(template);
        if (byTemplate != null || !"Introduction".equals(project)) {
            return byTemplate;
        }
        Name byStage = NAMES.hints().get(company + ":" + stageNumber);
        return byStage != null ? byStage : NAMES.hints().get(company);
    }

    /** O'yinga yangi qo'shilgan kod — nomi hali yo'q. */
    private static Name raw(String code) {
        return new Name(code, code, code, code);
    }

    public static String in(Name name, String lang) {
        if (name == null) {
            return null;
        }
        return switch (lang == null ? "" : lang) {
            case "uz" -> name.nameUz();
            case "uz-cyr" -> name.nameUzCyr();
            case "en" -> name.nameEn();
            default -> name.name();
        };
    }
}
