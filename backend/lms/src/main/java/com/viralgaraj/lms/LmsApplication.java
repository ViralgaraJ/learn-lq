package com.viralgaraj.lms;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.time.ZoneId;
import java.util.TimeZone;

@SpringBootApplication
@EnableScheduling
@EnableAsync
public class LmsApplication {

	/** Same setting (and default) the deadline emails use: app.notifications.timezone. */
	static final String DEFAULT_ZONE = "Asia/Colombo";

	public static void main(String[] args) {
		// "Today" — lesson unlocks, deadlines, overdue, join dates — follows the business's
		// timezone, not the server's (containers run in UTC, which moved the day at 05:30
		// in Sri Lanka). Timestamps are still stored in UTC (hibernate.jdbc.time_zone).
		TimeZone.setDefault(TimeZone.getTimeZone(businessZone(System.getenv("APP_TIMEZONE"))));
		SpringApplication.run(LmsApplication.class, args);
	}

	/** The configured zone, or Asia/Colombo; an invalid id fails startup instead of silently using GMT. */
	static ZoneId businessZone(String configured) {
		return ZoneId.of(configured == null || configured.isBlank() ? DEFAULT_ZONE : configured.trim());
	}

}
