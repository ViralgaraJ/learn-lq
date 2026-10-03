'use client';

import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { FastForward, Film, Loader2, Lock, ShieldCheck } from 'lucide-react';

import { Card } from '@/components/ui';
import { ApiError } from '@/lib/services';
import { videoApi, type PlaybackGrant } from '@/lib/services/videos';
import { onFlushWatchProgress } from '@/lib/watchProgress';

import { resumePoint } from './lessonFlow';

interface SecureVideoPlayerProps {
  courseSlug: string;
  sectionId: number;
  title: string;
  /** Fired when the lesson video is complete (server-derived from watch progress). */
  onCompleted: () => void;
  /** Fired when playback reaches the end, after that final position is saved. */
  onEnded?: () => void;
  /** Start playing as soon as the stream is ready (auto-advance from the previous lesson). */
  autoPlay?: boolean;
}

type Mode = 'loading' | 'hls' | 'none' | 'locked';

const HEARTBEAT_MS = 8000;
/** How far past furthest-watched a seek may land before it's snapped back (seconds). */
const SEEK_SLACK_SEC = 0.5;
/** Most real time one timeupdate may credit; they normally fire every ~0.25s while playing. */
const MAX_TICK_SEC = 1.5;

export function SecureVideoPlayer({ courseSlug, sectionId, title, onCompleted, onEnded, autoPlay }: SecureVideoPlayerProps) {
  const [mode, setMode] = useState<Mode>('loading');
  const [grant, setGrant] = useState<PlaybackGrant | null>(null);

  // Ask the gated playback endpoint for this lesson's uploaded HLS asset.
  useEffect(() => {
    let active = true;
    setMode('loading');
    videoApi
      .playback(courseSlug, sectionId)
      .then((g) => {
        if (!active) return;
        setGrant(g);
        setMode('hls');
      })
      .catch((e) => {
        if (!active) return;
        // 403 = lesson gated (previous not finished / not yet released); 404 = no upload.
        setMode(e instanceof ApiError && e.status === 403 ? 'locked' : 'none');
      });
    return () => { active = false; };
  }, [courseSlug, sectionId]);

  if (mode === 'loading') {
    return (
      <div className="flex aspect-video items-center justify-center rounded-cin-lg border border-border2 bg-[#02050B] text-text3">
        <Loader2 size={22} className="animate-spin" />
      </div>
    );
  }

  if (mode === 'hls' && grant) {
    return (
      <HlsPlayer
        src={videoApi.manifestSrc(grant)}
        title={title}
        initialFurthest={grant.furthestPositionSeconds || 0}
        resumeAt={resumePoint(grant)}
        courseSlug={courseSlug}
        sectionId={sectionId}
        completed={grant.completed}
        onCompleted={onCompleted}
        onEnded={onEnded}
        autoPlay={autoPlay}
      />
    );
  }

  if (mode === 'locked') {
    return (
      <Card padding="lg" className="flex flex-col items-center gap-4 p-10 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3">
          <Lock size={28} />
        </div>
        <div className="space-y-1">
          <p className="font-display text-xl font-extrabold tracking-tight text-text">Finish the previous lesson first</p>
          <p className="max-w-md text-sm font-medium leading-relaxed text-text2">
            Complete the earlier lesson&apos;s video (and its quiz) to unlock this one.
          </p>
        </div>
      </Card>
    );
  }

  // No video uploaded for this lesson yet.
  return (
    <Card padding="lg" className="flex flex-col items-center gap-4 p-10 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3">
        <Film size={28} />
      </div>
      <div className="space-y-1">
        <p className="font-display text-xl font-extrabold tracking-tight text-text">No video for this lesson yet</p>
        <p className="max-w-md text-sm font-medium leading-relaxed text-text2">
          An administrator hasn&apos;t uploaded the video for this lesson. Please check back soon.
        </p>
      </div>
    </Card>
  );
}

function formatClock(sec: number): string {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface HlsPlayerProps {
  /** Same-origin manifest URL (videoApi.manifestSrc). */
  src: string;
  title: string;
  /** Furthest point already watched; the no-forward-seek guard starts from here. */
  initialFurthest?: number;
  /** Start playback here (seconds): where the learner stopped last time. */
  resumeAt?: number;
  /** Admin review: skip the no-forward-seek guard. */
  allowSeek?: boolean;
  /**
   * Employee lessons: send watch-progress heartbeats for this lesson. Leave these out
   * (Admin/HR review) and nothing is recorded.
   */
  courseSlug?: string;
  sectionId?: number;
  completed?: boolean;
  onCompleted?: () => void;
  /** Employee lessons: fired at the end of playback, once the final heartbeat is saved. */
  onEnded?: () => void;
  /** Start playing once the stream is ready. Browsers may still block it; then it just waits. */
  autoPlay?: boolean;
}

export function HlsPlayer({
  src, title, initialFurthest = 0, resumeAt = 0, allowSeek = false, courseSlug, sectionId, completed = false, onCompleted,
  onEnded, autoPlay = false,
}: HlsPlayerProps) {
  const [resumedFrom, setResumedFrom] = useState<number | null>(resumeAt > 0 ? resumeAt : null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const furthestRef = useRef<number>(initialFurthest);
  const completedRef = useRef<boolean>(completed);
  // Latest callback without re-binding the heartbeat listeners on every parent render.
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const tracksProgress = !!courseSlug && sectionId != null && !!onCompleted;

  // Attach hls.js (or native HLS on Safari).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: Hls | null = null;
    // Blocked autoplay (no prior user gesture, iOS low-power, ...) rejects; the learner
    // just presses play.
    const start = () => { if (autoPlay) video.play().catch(() => {}); };
    // Native HLS (Safari) has no start-position option; seek once the length is known.
    const startNative = () => {
      if (resumeAt > 0) video.currentTime = resumeAt;
      start();
    };

    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, startPosition: resumeAt > 0 ? resumeAt : -1 });
      hls.on(Hls.Events.MANIFEST_PARSED, start);
      hls.loadSource(src);
      hls.attachMedia(video);
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.addEventListener('loadedmetadata', startNative, { once: true });
      video.src = src;
    }
    return () => {
      video.removeEventListener('loadedmetadata', startNative);
      hls?.destroy();
    };
    // resumeAt only matters for the first load of this source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, autoPlay]);

  // The "Resumed from" note goes away a little after playback starts.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || resumedFrom == null) return;
    let timer: number | undefined;
    const onPlay = () => { timer = window.setTimeout(() => setResumedFrom(null), 10_000); };
    video.addEventListener('play', onPlay, { once: true });
    return () => {
      video.removeEventListener('play', onPlay);
      window.clearTimeout(timer);
    };
  }, [resumedFrom]);

  const startOver = () => {
    const video = videoRef.current;
    if (video) video.currentTime = 0;
    setResumedFrom(null);
  };

  // No-forward-seek: furthest grows only as fast as real playback time; anything ahead of
  // it snaps back. Checked on every timeupdate as well as on seeking, because mobile native
  // controls (double-tap +10s, iOS fullscreen scrubbing) don't always go through 'seeking'
  // the way desktop does. Rewinding and rewatching up to furthest stays allowed.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || allowSeek) return;

    let lastWall = performance.now();
    const snapBack = () => { video.currentTime = furthestRef.current; };

    const onTimeUpdate = () => {
      const now = performance.now();
      // Rate is held at 1x, so playback can't advance more than the real time that passed
      // (capped: a stalled/background tab doesn't bank extra time).
      const realSec = video.paused ? 0 : Math.min((now - lastWall) / 1000, MAX_TICK_SEC);
      lastWall = now;
      const t = video.currentTime;
      if (t > furthestRef.current + realSec + SEEK_SLACK_SEC) {
        snapBack();
        return;
      }
      if (t > furthestRef.current) furthestRef.current = t;
    };
    const onSeeking = () => {
      if (video.currentTime > furthestRef.current + SEEK_SLACK_SEC) snapBack();
    };
    const onPlay = () => { lastWall = performance.now(); };
    // controlsList="noplaybackrate" only hides the menu; some players still offer a speed.
    const onRateChange = () => { if (video.playbackRate > 1) video.playbackRate = 1; };

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('seeking', onSeeking);
    video.addEventListener('seeked', onSeeking);
    video.addEventListener('play', onPlay);
    video.addEventListener('ratechange', onRateChange);
    return () => {
      video.removeEventListener('timeupdate', onTimeUpdate);
      video.removeEventListener('seeking', onSeeking);
      video.removeEventListener('seeked', onSeeking);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('ratechange', onRateChange);
    };
  }, [allowSeek]);

  // Heartbeat → server stores monotonic furthest + derives completion (employee lessons only).
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !tracksProgress) return;

    // Only a learner who has pressed play since this lesson opened has a new stopping
    // point to save; otherwise a close/leave beat could overwrite the saved one with 0.
    let played = false;
    const onPlay = () => { played = true; };
    // Last playback position, kept as it changes: on unmount hls.js may already have
    // detached the media, which resets currentTime to 0 before the final save runs.
    let position = video.currentTime;
    const trackPosition = () => { position = video.currentTime; };

    const beat = async (opts?: { keepalive?: boolean }) => {
      try {
        const state = await videoApi.heartbeat(courseSlug!, sectionId!, {
          positionSec: Math.floor(position),
          furthestPositionSec: Math.floor(furthestRef.current),
          watchedSec: Math.floor(furthestRef.current),
        }, opts);
        if (state.completed && !completedRef.current) {
          completedRef.current = true;
          onCompleted!();
        }
      } catch {
        /* transient — next beat retries */
      }
    };

    // Save the final position first, so the server already counts the lesson as watched
    // when the page moves on to the quiz / next lesson.
    const end = async () => {
      await beat();
      onEndedRef.current?.();
    };

    // Leaving: tab or browser closed or hidden, another page, signing out. `keepalive`
    // lets the request outlive the page.
    const saveOnLeave = () => { if (played) beat({ keepalive: true }); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') saveOnLeave(); };
    const onPause = () => { beat(); };
    const unregisterFlush = onFlushWatchProgress(async () => { if (played) await beat(); });

    const id = window.setInterval(() => {
      if (!video.paused && !video.ended) beat();
    }, HEARTBEAT_MS);
    video.addEventListener('play', onPlay);
    video.addEventListener('timeupdate', trackPosition);
    video.addEventListener('seeked', trackPosition);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', end);
    window.addEventListener('pagehide', saveOnLeave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      video.removeEventListener('play', onPlay);
      video.removeEventListener('timeupdate', trackPosition);
      video.removeEventListener('seeked', trackPosition);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', end);
      window.removeEventListener('pagehide', saveOnLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      unregisterFlush();
      // Unmounting (another lesson or page): save where they stopped.
      saveOnLeave();
    };
  }, [tracksProgress, courseSlug, sectionId, onCompleted]);

  return (
    <div className="overflow-hidden rounded-cin-lg border border-border2 shadow-glow-vc" style={{ background: '#02050B' }}>
      <div className="flex items-center gap-3 border-b border-border bg-cyan/[0.05] px-4 py-3">
        <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-md bg-teal/15 px-2.5 py-1 text-[10.5px] font-extrabold text-teal">
          <ShieldCheck size={12} /> Secure stream
        </span>
        <span className="truncate text-[12.5px] font-semibold text-text2">{title}</span>
        {resumedFrom != null && (
          <span role="status" className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-md bg-cyan/10 px-2 py-1 text-[10.5px] font-bold text-cyan">
            Resumed from {formatClock(resumedFrom)}
            <button type="button" onClick={startOver} className="underline underline-offset-2 hover:text-text">Start over</button>
          </span>
        )}
        <span className="ml-auto hidden items-center gap-1 text-[10.5px] font-bold text-text3 sm:inline-flex">
          {allowSeek ? <><FastForward size={11} /> Fast-forward allowed</> : <><Lock size={11} /> No fast-forward</>}
        </span>
      </div>
      <video
        ref={videoRef}
        controls
        controlsList={allowSeek ? 'nodownload' : 'nodownload noplaybackrate'}
        disablePictureInPicture
        onContextMenu={(e) => e.preventDefault()}
        playsInline
        className="aspect-video w-full bg-black"
      />
    </div>
  );
}
