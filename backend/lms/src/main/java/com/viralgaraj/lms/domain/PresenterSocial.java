package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

@Entity
@Table(name = "presenter_socials")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PresenterSocial {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "presenter_id", nullable = false)
    private Presenter presenter;

    /** 'linkedin' | 'twitter' | 'website' | 'email'. */
    @Column(nullable = false, length = 20)
    private String kind;

    @Column(nullable = false)
    private String label;

    @Column(nullable = false)
    private String href;

    @Column(nullable = false)
    @Builder.Default
    private int position = 0;
}
