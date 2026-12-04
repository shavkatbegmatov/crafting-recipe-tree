package com.crafttree.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateMarketTokenRequest(@NotBlank @Size(max = 64) String name) {
}
