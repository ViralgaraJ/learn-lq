package com.viralgaraj.lms.domain;

import jakarta.persistence.*;
import lombok.*;

import java.util.UUID;

/** A package of extra employee seats that admins offer (e.g. "+50 employees"). */
@Entity
@Table(name = "seat_packages")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SeatPackage extends Auditable {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, length = 80)
    private String name;

    @Column(nullable = false)
    private int seats;

    /** Shown as is (e.g. "LKR 25,000 / year"); payment happens outside the app. */
    @Column(name = "price_label", length = 60)
    private String priceLabel;

    @Column(length = 300)
    private String description;

    @Column(nullable = false)
    @Builder.Default
    private boolean active = true;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;
}
