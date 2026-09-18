package com.viralgaraj.lms.storage;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * S3-compatible object storage settings (app.storage.*). A blank {@code endpoint}
 * targets real AWS S3; set it (plus path-style) for MinIO, Cloudflare R2, or
 * Backblaze B2 — the same client code works against all of them.
 */
@Getter
@Setter
@ConfigurationProperties(prefix = "app.storage")
public class StorageProperties {

    private String endpoint;
    private String region = "us-east-1";
    private String accessKey;
    private String secretKey;
    private String bucket = "lms-videos";
    private boolean pathStyle = true;

    public boolean isConfigured() {
        return accessKey != null && !accessKey.isBlank()
                && secretKey != null && !secretKey.isBlank();
    }
}
