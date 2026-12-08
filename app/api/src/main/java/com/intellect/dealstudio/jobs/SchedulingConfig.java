package com.intellect.dealstudio.jobs;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Turns on scheduled jobs unless dealstudio.jobs.enabled is false. */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "dealstudio.jobs.enabled", havingValue = "true", matchIfMissing = true)
public class SchedulingConfig {
}
