package com.intellect.dealstudio.common;

import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The business date: the day the deal desk is working on. Everything that asks "is this late?" asks here, never the
 * real clock directly. By default it is today (UTC, the service's zone). For a demo or a test it can be fixed with
 * {@code dealstudio.business-date=2027-01-11}, so the same actions read as overdue every time the demo is shown.
 */
@Component
public class BusinessDate {

    private final Clock clock;
    private final LocalDate fixed;

    public BusinessDate(Clock clock, @Value("${dealstudio.business-date:}") String fixed) {
        this.clock = clock;
        this.fixed = parse(fixed);
    }

    /** Today's business date. */
    public LocalDate today() {
        return fixed != null ? fixed : LocalDate.now(clock);
    }

    /** True when the date is fixed by configuration rather than taken from the clock. */
    public boolean isFixed() {
        return fixed != null;
    }

    private static LocalDate parse(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(raw.strip());
        } catch (DateTimeParseException e) {
            throw new IllegalStateException("dealstudio.business-date must be a date such as 2027-01-11, not " + raw.strip(), e);
        }
    }
}
