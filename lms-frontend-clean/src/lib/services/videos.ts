import { API_BASE } from './client';
import { ApiError, http } from './http';

/** How many times a finished lesson may be watched again, and how many of those are used. */
export interface RewatchAllowance {
  /** Rewatches allowed for this finished lesson; null/absent = no limit (or the lesson isn't finished). */
  rewatchLimit?: number | null;
  rewatchesUsed: number;
  /**
   * The lesson is finished and has a limit: no stream yet (manifestUrl is null) until the
   * learner chooses to watch it again, which uses one rewatch up.
   */
  rewatchConfirmRequired: boolean;
}

/** Returned by the gated playback endpoint. */
export interface PlaybackGrant extends RewatchAllowance {
  /**
   * Backend-relative manifest path, e.g. /videos/stream/{token}/master.m3u8. The token only
   * works for this user, for a while. Null while rewatchConfirmRequired.
   */
  manifestUrl?: string | null;
  durationSeconds: number | null;
  furthestPositionSeconds: number;
  /** Where the learner last stopped (never past furthest). */
  lastPositionSeconds: number;
  completed: boolean;
}

/** Admin/HR review of a lesson video: no gating, never counts as training. Admins may fast-forward. */
export interface ReviewGrant extends RewatchAllowance {
  /** Absent while rewatchConfirmRequired (HR). */
  manifestUrl?: string | null;
  durationSeconds: number | null;
  canSeek: boolean;
  /** HR: send review heartbeats, so a finished review can be closed when rewatching is off. */
  tracksProgress: boolean;
  /** HR: furthest point already watched in review; the no-forward-seek guard starts here. */
  furthestPositionSeconds: number;
}

export interface ProgressHeartbeat {
  positionSec: number;
  furthestPositionSec: number;
  watchedSec: number;
}

export interface ProgressState {
  furthestPositionSeconds: number;
  watchPercentage: number;
  completed: boolean;
}

/** A lesson's uploaded-video status (admin UI). status: NONE|PENDING|UPLOADING|PROCESSING|READY|FAILED */
export interface AssetStatus {
  status: string;
  durationSeconds: number | null;
  hasVideo: boolean;
}

export interface VideoApi {
  /**
   * Authorize playback for a lesson. Throws ApiError(404) when the lesson has no uploaded
   * video asset, ApiError(403) when it's locked or its rewatches are used up.
   */
  playback(courseSlug: string, sectionId: number): Promise<PlaybackGrant>;
  /** Watch a finished lesson again: uses one rewatch up when there's a limit. */
  startRewatch(courseSlug: string, sectionId: number): Promise<PlaybackGrant>;
  /** `keepalive`: still delivered if the page is closing (pagehide). */
  heartbeat(courseSlug: string, sectionId: number, beat: ProgressHeartbeat, opts?: { keepalive?: boolean }): Promise<ProgressState>;
  /**
   * Admin/HR: watch a lesson for review. HR gets 404 for lessons outside their company's
   * curriculum, and 403 for a lesson they've already reviewed when rewatching is off.
   */
  review(courseSlug: string, sectionId: number): Promise<ReviewGrant>;
  /** HR: watch a reviewed lesson again: uses one HR rewatch up when there's a limit. */
  startReviewRewatch(courseSlug: string, sectionId: number): Promise<ReviewGrant>;
  /** HR: how far they've watched a lesson in review. */
  reviewHeartbeat(courseSlug: string, sectionId: number, beat: ProgressHeartbeat, opts?: { keepalive?: boolean }): Promise<ProgressState>;
  /** Absolute (same-origin proxy) URL the <video>/hls.js loads. */
  manifestSrc(grant: { manifestUrl?: string | null }): string;
  /** Admin: read/upload a lesson's video asset. */
  assetStatus(courseSlug: string, sectionId: number): Promise<AssetStatus>;
  /** `onProgress` gets 0–100 while the file is being sent. */
  uploadAsset(courseSlug: string, sectionId: number, file: File, onProgress?: (pct: number) => void): Promise<AssetStatus>;
}

export const videoApi: VideoApi = {
  playback: (courseSlug, sectionId) =>
    http<PlaybackGrant>(`/videos/${sectionId}/playback?courseSlug=${encodeURIComponent(courseSlug)}`),
  startRewatch: (courseSlug, sectionId) =>
    http<PlaybackGrant>(`/videos/${sectionId}/rewatch?courseSlug=${encodeURIComponent(courseSlug)}`, { method: 'POST' }),
  heartbeat: (courseSlug, sectionId, beat, opts) =>
    http<ProgressState>(`/videos/${sectionId}/progress?courseSlug=${encodeURIComponent(courseSlug)}`, {
      method: 'POST',
      body: JSON.stringify(beat),
      keepalive: opts?.keepalive,
    }),
  review: (courseSlug, sectionId) =>
    http<ReviewGrant>(`/videos/${sectionId}/review?courseSlug=${encodeURIComponent(courseSlug)}`),
  startReviewRewatch: (courseSlug, sectionId) =>
    http<ReviewGrant>(`/videos/${sectionId}/review/rewatch?courseSlug=${encodeURIComponent(courseSlug)}`, { method: 'POST' }),
  reviewHeartbeat: (courseSlug, sectionId, beat, opts) =>
    http<ProgressState>(`/videos/${sectionId}/review/progress?courseSlug=${encodeURIComponent(courseSlug)}`, {
      method: 'POST',
      body: JSON.stringify(beat),
      keepalive: opts?.keepalive,
    }),
  // The backend returns a backend-relative path; the browser reaches it through the BFF proxy.
  manifestSrc: (grant) => `${API_BASE}${grant.manifestUrl ?? ''}`,
  assetStatus: (courseSlug, sectionId) =>
    http<AssetStatus>(`/videos/${sectionId}/asset?courseSlug=${encodeURIComponent(courseSlug)}`),
  uploadAsset(courseSlug, sectionId, file, onProgress) {
    const form = new FormData();
    form.append('courseSlug', courseSlug);
    form.append('sectionId', String(sectionId));
    form.append('file', file);
    // XHR rather than fetch: only XHR reports upload progress. Multipart — the browser
    // sets the boundary; the proxy streams it to the backend.
    return new Promise<AssetStatus>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/videos/upload`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        let body: unknown = null;
        try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON */ }
        if (xhr.status >= 200 && xhr.status < 300) resolve(body as AssetStatus);
        else reject(new ApiError(xhr.status, (body as { message?: string } | null)?.message ?? `Upload failed (${xhr.status})`));
      };
      xhr.onerror = () => reject(new ApiError(0, 'The upload was interrupted. Check your connection and try again.'));
      xhr.send(form);
    });
  },
};
