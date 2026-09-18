package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Entity
@Table(name = "presenters")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Presenter extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    /** URL-safe slug used as the public id (e.g. 'nayomal-balasuriya'). */
    @Column(nullable = false, unique = true)
    private String slug;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false)
    private String title;

    @Column(name = "photo_url")
    private String photoUrl;

    @Column(nullable = false, columnDefinition = "text")
    private String bio;

    @OneToMany(mappedBy = "presenter", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("position ASC")
    @Builder.Default
    private List<PresenterSocial> socials = new ArrayList<>();

    public void addSocial(PresenterSocial social) {
        social.setPresenter(this);
        this.socials.add(social);
    }
}
