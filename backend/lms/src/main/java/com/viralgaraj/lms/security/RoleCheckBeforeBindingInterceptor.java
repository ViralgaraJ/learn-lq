package com.viralgaraj.lms.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.expression.EvaluationContext;
import org.springframework.expression.Expression;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.access.expression.ExpressionUtils;
import org.springframework.security.access.expression.method.DefaultMethodSecurityExpressionHandler;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.util.SimpleMethodInvocation;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Checks a controller method's {@code @PreAuthorize} before Spring MVC reads and
 * validates the request body. Method security alone runs only after binding, so a
 * caller without the role got a 400 for an invalid body (telling them what the
 * endpoint expects) instead of a 403. The annotation stays on the method and is
 * still enforced there too.
 * <p>
 * Our {@code @PreAuthorize} expressions only look at roles (hasRole / hasAnyRole), so
 * they can be evaluated without the method's arguments.
 */
public class RoleCheckBeforeBindingInterceptor implements HandlerInterceptor {

    private final DefaultMethodSecurityExpressionHandler handler = new DefaultMethodSecurityExpressionHandler();
    private final Map<String, Expression> parsed = new ConcurrentHashMap<>();

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handlerObject) {
        if (!(handlerObject instanceof HandlerMethod hm)) {
            return true;
        }
        PreAuthorize rule = AnnotatedElementUtils.findMergedAnnotation(hm.getMethod(), PreAuthorize.class);
        if (rule == null) {
            rule = AnnotatedElementUtils.findMergedAnnotation(hm.getBeanType(), PreAuthorize.class);
        }
        if (rule == null) {
            return true;
        }
        Expression expression = parsed.computeIfAbsent(rule.value(), handler.getExpressionParser()::parseExpression);
        EvaluationContext context = handler.createEvaluationContext(
                () -> SecurityContextHolder.getContext().getAuthentication(),
                new SimpleMethodInvocation(hm.getBean(), hm.getMethod()));
        if (!ExpressionUtils.evaluateAsBoolean(expression, context)) {
            throw new AccessDeniedException("Access Denied");
        }
        return true;
    }
}
