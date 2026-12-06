package com.crafttree.dto;

import lombok.*;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UpdateItemRequest {
    private Long categoryId;
    private String name;
    private String nameUz;
    private String nameEn;
    private String nameUzCyr;
    private String description;
    private String descriptionUz;
    private String descriptionEn;
    private String descriptionUzCyr;
    /** O'yin kodi: {@code null} — o'zgarmaydi, bo'sh satr — olib tashlanadi. */
    private String gameCode;
    /** O'yinda bormi: {@code null} — o'zgarmaydi. */
    private Boolean inGame;
}
