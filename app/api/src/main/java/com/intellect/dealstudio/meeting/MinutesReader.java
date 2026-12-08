package com.intellect.dealstudio.meeting;

import java.time.LocalDate;
import java.util.List;

/**
 * Turns minutes into a draft: a summary, decisions and actions, each tied to its source line (decision D6).
 * The reader never guesses: an owner or a date it cannot place stays blank, and confirm is refused until a person
 * fills it in. The rules-based reader is the first implementation; the AI reader replaces it behind this interface.
 */
public interface MinutesReader {

    /** Short code kept on the minutes row, so we know which reader drafted it. */
    String code();

    Draft read(MinutesText text, Context context);

    /** A deal team member the reader may match a name to. */
    record Member(long userId, String login, String name) {
    }

    /** What the reader knows: the people it may name and the meeting date, for dates written without a year. */
    record Context(List<Member> team, LocalDate meetingDate) {
    }

    /** {@code attendees} are the names the minutes list as present, each matched to the team or left unmatched. */
    record Draft(String summary, List<DraftDecision> decisions, List<DraftAction> actions, List<DraftAttendee> attendees) {

        public Draft(String summary, List<DraftDecision> decisions, List<DraftAction> actions) {
            this(summary, decisions, actions, List.of());
        }
    }

    /** {@code userId} is null when the name matches nobody on the deal team; the name is kept as written. */
    record DraftAttendee(String name, Long userId, Integer sourceLine) {
    }

    /** {@code decidedById} is null when no team member was named. */
    record DraftDecision(String text, Long decidedById, String decidedByRaw, String reason, Integer sourceLine) {
    }

    /**
     * {@code ownerId} and {@code dueDate} are null when the reader could not place them; the raw text is kept.
     * {@code text} is the action itself: an owner or due-date phrase the reader took out of the line ("Tom Hale to",
     * "by 12 Dec 2026") is removed from it, and stays in the source line.
     */
    record DraftAction(String text, Long ownerId, String ownerRaw, LocalDate dueDate, String dueRaw, Integer sourceLine) {
    }
}
