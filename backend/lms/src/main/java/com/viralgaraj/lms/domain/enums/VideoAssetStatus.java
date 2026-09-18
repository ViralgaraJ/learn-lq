package com.viralgaraj.lms.domain.enums;

/** Lifecycle of a section's uploaded video: upload → transcode → ready. */
public enum VideoAssetStatus {
    PENDING,
    UPLOADING,
    PROCESSING,
    READY,
    FAILED
}
