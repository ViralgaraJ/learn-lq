import { API_BASE } from './client';
import { ApiError, http } from './http';

/** Returned by the gated playback endpoint. */
export interface PlaybackGrant {
  /** Backend-relative manifest path, e.g. /videos/stream/{id}/master.m3u8 */
  manifestUrl: string;
  durationSeconds: number | null;
  furthestPositionSeconds: number;
  completed: boolean;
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
  /** Authorize playback for a lesson. Throws ApiError(404) when the lesson has no uploaded video asset. */
  playback(courseSlug: string, sectionId: number): Promise<PlaybackGrant>;
  heartbeat(courseSlug: string, sectionId: number, beat: ProgressHeartbeat): Promise<ProgressState>;
  /** Absolute (same-origin proxy) URL the <video>/hls.js loads. */
  manifestSrc(grant: PlaybackGrant): string;
  /** Admin: read/upload a lesson's video asset. */
  assetStatus(courseSlug: string, sectionId: number): Promise<AssetStatus>;
  uploadAsset(courseSlug: string, sectionId: number, file: File): Promise<AssetStatus>;
}

export const videoApi: VideoApi = {
  playback: (courseSlug, sectionId) =>
    http<PlaybackGrant>(`/videos/${sectionId}/playback?courseSlug=${encodeURIComponent(courseSlug)}`),
  heartbeat: (courseSlug, sectionId, beat) =>
    http<ProgressState>(`/videos/${sectionId}/progress?courseSlug=${encodeURIComponent(courseSlug)}`, {
      method: 'POST',
      body: JSON.stringify(beat),
    }),
  // The backend returns a backend-relative path; the browser reaches it through the BFF proxy.
  manifestSrc: (grant) => `${API_BASE}${grant.manifestUrl}`,
  assetStatus: (courseSlug, sectionId) =>
    http<AssetStatus>(`/videos/${sectionId}/asset?courseSlug=${encodeURIComponent(courseSlug)}`),
  async uploadAsset(courseSlug, sectionId, file) {
    const form = new FormData();
    form.append('courseSlug', courseSlug);
    form.append('sectionId', String(sectionId));
    form.append('file', file);
    // Multipart — let the browser set the boundary; the proxy streams it to the backend.
    const res = await fetch(`${API_BASE}/videos/upload`, { method: 'POST', body: form });
    if (!res.ok) {
      let message = `Upload failed (${res.status})`;
      try { message = (await res.json())?.message ?? message; } catch { /* non-JSON */ }
      throw new ApiError(res.status, message);
    }
    return res.json();
  },
};
