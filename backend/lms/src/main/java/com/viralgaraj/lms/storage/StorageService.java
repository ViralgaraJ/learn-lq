package com.viralgaraj.lms.storage;

import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.ResponseInputStream;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3ClientBuilder;
import software.amazon.awssdk.services.s3.model.CreateBucketRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.HeadBucketRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

import java.net.URI;
import java.nio.file.Path;

/**
 * Thin wrapper over an S3-compatible bucket (MinIO locally; AWS S3 / R2 / B2 in
 * prod). The delivery bucket stays private — objects are only ever read back out
 * through the gated streaming proxy in VideoController, never via a public URL.
 */
@Slf4j
@Service
@EnableConfigurationProperties(StorageProperties.class)
public class StorageService {

    private final StorageProperties props;
    private final S3Client s3;

    public StorageService(StorageProperties props) {
        this.props = props;
        if (!props.isConfigured()) {
            this.s3 = null;
            log.warn("Object storage is not configured (app.storage.access-key blank and "
                    + "use-default-credentials off) — video features disabled");
            return;
        }
        AwsCredentialsProvider credentials = props.isUseDefaultCredentials()
                ? DefaultCredentialsProvider.create()
                : StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(props.getAccessKey(), props.getSecretKey()));
        S3ClientBuilder b = S3Client.builder()
                .httpClient(UrlConnectionHttpClient.create())
                .region(Region.of(props.getRegion()))
                .credentialsProvider(credentials);
        if (props.getEndpoint() != null && !props.getEndpoint().isBlank()) {
            b = b.endpointOverride(URI.create(props.getEndpoint())).forcePathStyle(props.isPathStyle());
        }
        this.s3 = b.build();
    }

    public boolean isEnabled() {
        return s3 != null;
    }

    public String bucket() {
        return props.getBucket();
    }

    @PostConstruct
    void ensureBucket() {
        if (s3 == null) {
            return;
        }
        try {
            s3.headBucket(HeadBucketRequest.builder().bucket(props.getBucket()).build());
        } catch (S3Exception notFound) {
            try {
                s3.createBucket(CreateBucketRequest.builder().bucket(props.getBucket()).build());
                log.info("Created storage bucket '{}'", props.getBucket());
            } catch (S3Exception createEx) {
                log.warn("Could not ensure storage bucket '{}': {}", props.getBucket(), createEx.getMessage());
            }
        }
    }

    public void putFile(String key, Path file, String contentType) {
        s3.putObject(PutObjectRequest.builder().bucket(props.getBucket()).key(key).contentType(contentType).build(),
                RequestBody.fromFile(file));
    }

    public void putBytes(String key, byte[] data, String contentType) {
        s3.putObject(PutObjectRequest.builder().bucket(props.getBucket()).key(key).contentType(contentType).build(),
                RequestBody.fromBytes(data));
    }

    public boolean exists(String key) {
        try {
            s3.headObject(HeadObjectRequest.builder().bucket(props.getBucket()).key(key).build());
            return true;
        } catch (S3Exception e) {
            return false;
        }
    }

    public HeadObjectResponse head(String key) {
        return s3.headObject(HeadObjectRequest.builder().bucket(props.getBucket()).key(key).build());
    }

    /**
     * Stream an object (optionally a byte range). The caller is responsible for
     * closing the returned stream. {@code range} is a raw HTTP Range header value
     * (e.g. "bytes=0-1023") or null for the whole object.
     */
    public ResponseInputStream<GetObjectResponse> get(String key, String range) {
        GetObjectRequest.Builder rb = GetObjectRequest.builder().bucket(props.getBucket()).key(key);
        if (range != null && !range.isBlank()) {
            rb.range(range);
        }
        return s3.getObject(rb.build());
    }
}
