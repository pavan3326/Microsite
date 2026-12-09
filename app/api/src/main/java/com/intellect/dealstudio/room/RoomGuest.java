package com.intellect.dealstudio.room;

/**
 * The guest behind a request: one seat (one role in one room), resolved from the session token by GuestResolver.
 * {@code role} is the buying-team persona code (PBE, PSP, PIT, PPR).
 */
public record RoomGuest(long guestId, long roomId, String roomRef, String name, String email, String role, String tokenHash) {

    /** How the audit trail names a guest. */
    public String actor() {
        return "guest:" + guestId;
    }
}
