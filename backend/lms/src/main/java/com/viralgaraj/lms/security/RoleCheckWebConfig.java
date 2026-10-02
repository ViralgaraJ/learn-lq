package com.viralgaraj.lms.security;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Registers {@link RoleCheckBeforeBindingInterceptor} for every controller. */
@Configuration
public class RoleCheckWebConfig implements WebMvcConfigurer {

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new RoleCheckBeforeBindingInterceptor());
    }
}
