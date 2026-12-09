package com.intellect.dealstudio.room;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;

import org.springframework.stereotype.Component;

import com.intellect.dealstudio.common.BusinessDate;

/**
 * The room's clock. Days (does a link still work? is a step late?) are judged on the business date, never the real
 * clock. A moment the room records (a question asked, a step ticked) is the business date at the real time of day, so
 * with the demo date fixed a new question still sorts after the seeded ones, as the guest expects.
 */
@Component
public class RoomClock {

    private final Clock clock;
    private final BusinessDate businessDate;

    public RoomClock(Clock clock, BusinessDate businessDate) {
        this.clock = clock;
        this.businessDate = businessDate;
    }

    public LocalDate today() {
        return businessDate.today();
    }

    /** Now, on the business date. Milliseconds, as a browser writes a time. */
    public Instant now() {
        Instant real = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        if (!businessDate.isFixed()) {
            return real;
        }
        LocalTime time = LocalTime.ofInstant(real, ZoneOffset.UTC);
        return LocalDateTime.of(businessDate.today(), time).toInstant(ZoneOffset.UTC);
    }

    /** The real clock, for what must not move with a demo date: how long a sign-in lasts. */
    public Instant realNow() {
        return clock.instant();
    }
}
