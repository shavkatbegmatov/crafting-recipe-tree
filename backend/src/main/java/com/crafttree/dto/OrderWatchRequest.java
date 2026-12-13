package com.crafttree.dto;

/** O'yindagi nikni saqlash; {@code alerts} berilmasa — yoqilgan. */
public record OrderWatchRequest(String nick, Boolean alerts) {
}
