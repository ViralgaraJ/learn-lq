package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.AuditEvent;
import com.viralgaraj.lms.domain.enums.Role;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface AuditEventRepository extends JpaRepository<AuditEvent, UUID>, JpaSpecificationExecutor<AuditEvent> {

    long countByActorRoleAndOccurredAtAfter(Role role, Instant since);

    @Query("select e.category, count(e) from AuditEvent e where e.actorRole = :role and e.occurredAt >= :since group by e.category")
    List<Object[]> countByCategorySince(@Param("role") Role role, @Param("since") Instant since);

    /** The most active people since a moment: id, name, company, count. */
    @Query("""
            select e.actorId, e.actorName, e.companyName, count(e), max(e.occurredAt) from AuditEvent e
            where e.actorRole = :role and e.occurredAt >= :since
            group by e.actorId, e.actorName, e.companyName order by count(e) desc""")
    List<Object[]> topActorsSince(@Param("role") Role role, @Param("since") Instant since);

    /** Everyone who has an entry, for the "person" filter. */
    @Query("""
            select e.actorId, e.actorName, e.companyName from AuditEvent e
            where e.actorRole = :role and e.actorId is not null
            group by e.actorId, e.actorName, e.companyName order by e.actorName""")
    List<Object[]> actors(@Param("role") Role role);
}
