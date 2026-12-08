package com.intellect.dealstudio;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/** Deal Studio API. Modules: config, iam, knowledge, pursuit, bid, commercial, sandbox, engagement, audit, jobs. */
@SpringBootApplication
public class DealStudioApplication {

    static {
        // Times are stored and served in UTC, whatever the host's zone. A bid due at 17:00 GMT stays 17:00 GMT.
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"));
    }

    public static void main(String[] args) {
        SpringApplication.run(DealStudioApplication.class, args);
    }
}
