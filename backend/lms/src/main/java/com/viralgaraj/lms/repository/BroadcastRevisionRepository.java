package com.viralgaraj.lms.repository;

import com.viralgaraj.lms.domain.BroadcastRevision;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface BroadcastRevisionRepository extends JpaRepository<BroadcastRevision, UUID> {

    /** Earlier versions of an announcement, the most recently replaced first. */
    List<BroadcastRevision> findByBroadcast_IdOrderByReplacedAtDesc(UUID broadcastId);

    /** (broadcastId, number of earlier versions) for these announcements. */
    @Query("SELECT r.broadcast.id, COUNT(r) FROM BroadcastRevision r WHERE r.broadcast.id IN :ids GROUP BY r.broadcast.id")
    List<Object[]> countByBroadcast(@Param("ids") Collection<UUID> ids);
}
