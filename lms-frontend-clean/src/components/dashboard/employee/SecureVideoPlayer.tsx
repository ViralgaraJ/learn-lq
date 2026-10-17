'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { CheckCircle2, FastForward, Film, Loader2, Lock, RotateCcw, ShieldCheck } from 'lucide-react';

import { Card } from '@/components/ui';
import { ApiError } from '@/lib/services';
import { videoApi, type PlaybackGrant, type ProgressHeartbeat, type ProgressState } from '@/lib/services/videos';
import { beforeSignOut } from '@/lib/beforeSignOut';
import { rewatchNote, RewatchPrompt } from '@/components/dashboard/shared/RewatchPrompt';

import { resumeAt } from './lessonFlow';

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
  /** The learner has finished this lesson (video watched, quiz passed). */
  finished?: boolean;
}

type Mode = 'loading' | 'hls' | 'none' | 'locked' | 'rewatch';

const HEARTBEAT_MS = 8000;
/** How far past furthest-watched a seek may land before it's snapped back (seconds). */
const SEEK_SLACK_SEC = 0.5;
/** Most real time one timeupdate may credit; they normally fire every ~0.25s while playing. */
const MAX_TICK_SEC = 1.5;

export function SecureVideoPlayer({ courseSlug, sectionId, title, onCompleted, onEnded, autoPlay, finished }: SecureVideoPlayerProps) {
  const [mode, setMode] = useState<Mode>('loading');
  const [grant, setGrant] = useState<PlaybackGrant | null>(null);
  /** Why playback was refused (the server's words), e.g. every rewatch is used up. */
  const [refusal, setRefusal] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  /** The learner pressed "Watch again": play straight away. */
  const [rewatchStarted, setRewatchStarted] = useState(false);
  const report = useCallback(
    (beat: ProgressHeartbeat, opts?: { keepalive?: boolean }) => videoApi.heartbeat(courseSlug, sectionId, beat, opts),
    [courseSlug, sectionId],
  );

  // Ask the gated playback endpoint for this lesson's uploaded HLS asset.
  useEffect(() => {
    let active = true;
    setMode('loading');
    setRefusal(null);
    setStartError(null);
    setRewatchStarted(false);
    videoApi
      .playback(courseSlug, sectionId)
      .then((g) => {
        if (!active) return;
        setGrant(g);
        // Finished, with a rewatch limit: ask first, since watching again uses one up.
        setMode(g.rewatchConfirmRequired ? 'rewatch' : 'hls');
      })
      .catch((e) => {
        if (!active) return;
        // 403 = lesson gated (previous not finished / not yet released, or finished with
        // no rewatches left); 404 = no upload.
        if (e instanceof ApiError && e.status === 403) {
          setRefusal(e.message);
          setMode('locked');
        } else {
          setMode('none');
        }
      });
    return () => { active = false; };
  }, [courseSlug, sectionId]);

  const startRewatch = async () => {
    setStarting(true);
    setStartError(null);
    try {
      const g = await videoApi.startRewatch(courseSlug, sectionId);
      setGrant(g);
      setRewatchStarted(true);
      setMode('hls');
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        // Used up meanwhile (another tab, or the admin lowered the limit).
        setRefusal(e.message);
        setMode('locked');
      } else {
        setStartError(e instanceof Error ? e.message : 'Could not start the video. Please try again.');
      }
    } finally {
      setStarting(false);
    }
  };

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
        startAt={resumeAt(grant)}
        report={report}
        completed={grant.completed}
        onCompleted={onCompleted}
        onEnded={onEnded}
        autoPlay={autoPlay || rewatchStarted}
        note={rewatchNote(grant.rewatchLimit, grant.rewatchesUsed)}
      />
    );
  }

  if (mode === 'rewatch' && grant && grant.rewatchLimit != null) {
    return (
      <RewatchPrompt limit={grant.rewatchLimit} used={grant.rewatchesUsed} starting={starting}
        error={startError} onStart={startRewatch} />
    );
  }

  // A finished lesson is never sequence-locked, so a refusal means it has no rewatches left.
  // Decided here, not when the refusal arrives: the course progress may load after it.
  if (mode === 'locked' && finished) {
    return (
      <Card padding="lg" className="flex flex-col items-center gap-4 p-10 text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-cin border border-teal/30 bg-teal/10 text-teal">
          <CheckCircle2 size={28} />
        </div>
        <div className="space-y-1">
          <p className="font-display text-xl font-extrabold tracking-tight text-text">You&apos;ve finished this lesson</p>
          <p className="max-w-md text-sm font-medium leading-relaxed text-text2">
            {refusal ?? 'Watching finished lessons again is turned off.'}
          </p>
        </div>
      </Card>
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

export interface HlsPlayerProps {
  /** Same-origin manifest URL (videoApi.manifestSrc). */
  src: string;
  title: string;
  /** Furthest point already watched; the no-forward-seek guard starts from here. */
  initialFurthest?: number;
  /** Admin review: skip the no-forward-seek guard. */
  allowSeek?: boolean;
  /**
   * Sends a watch-progress heartbeat: the lesson's (employee) or the review's (HR). Leave
   * it out (admin review) and nothing is recorded.
   */
  report?: (beat: ProgressHeartbeat, opts?: { keepalive?: boolean }) => Promise<ProgressState>;
  completed?: boolean;
  onCompleted?: () => void;
  /** Employee lessons: fired at the end of playback, once the final heartbeat is saved. */
  onEnded?: () => void;
  /** Start playing once the stream is ready. Browsers may still block it; then it just waits. */
  autoPlay?: boolean;
  /** Seconds to open the video at (where the learner stopped last time); within initialFurthest. */
  startAt?: number;
  /** Short note in the header, e.g. "Rewatch 2 of 3". */
  note?: string;
}

/** 75 -> "1:15", 3725 -> "1:02:05". */
function clock(sec: number): string {
  const s = Math.floor(sec % 60).toString().padStart(2, '0');
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  return h ? `${h}:${m.toString().padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function HlsPlayer({
  src, title, initialFurthest = 0, allowSeek = false, report, completed = false, onCompleted,
  onEnded, autoPlay = false, startAt = 0, note,
}: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Only where the stream opens; later prop changes mustn't reload it.
  const startAtRef = useRef(startAt);
  const [resumedAt, setResumedAt] = useState(startAt > 0 ? startAt : 0);
  const furthestRef = useRef<number>(initialFurthest);
  const completedRef = useRef<boolean>(completed);
  // Latest callback without re-binding the heartbeat listeners on every parent render.
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const onCompletedRef = useRef(onCompleted);
  onCompletedRef.current = onCompleted;

  // Attach hls.js (or native HLS on Safari).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: Hls | null = null;
    // Blocked autoplay (no prior user gesture, iOS low-power, ...) rejects; the learner
    // just presses play.
    const start = () => { if (autoPlay) video.play().catch(() => {}); };
    const resume = startAtRef.current > 0 ? startAtRef.current : -1;
    const startNative = () => {
      if (resume > 0) video.currentTime = resume;
      start();
    };

    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false, startPosition: resume });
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
  }, [src, autoPlay]);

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

  // Heartbeat → server stores monotonic furthest + derives completion (employee lessons, HR review).
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !report) return;

    // Nothing to save until the learner has played it: a beat before that would record the
    // opening position (0 while the stream loads) over where they had stopped.
    let played = false;
    const onPlaying = () => { played = true; };

    const beat = async (keepalive = false) => {
      if (!played) return;
      try {
        const state = await report({
          positionSec: Math.floor(video.currentTime),
          furthestPositionSec: Math.floor(furthestRef.current),
          watchedSec: Math.floor(furthestRef.current),
        }, { keepalive });
        if (state.completed && !completedRef.current) {
          completedRef.current = true;
          onCompletedRef.current?.();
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

    const onPause = () => { beat(); };
    // Closing the tab/browser or switching away: save where they are, so the next visit
    // resumes there. keepalive lets the request outlive the page.
    const onLeave = () => { beat(true); };
    const onHidden = () => { if (document.visibilityState === 'hidden') beat(true); };

    const id = window.setInterval(() => {
      if (!video.paused && !video.ended) beat();
    }, HEARTBEAT_MS);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', end);
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', onHidden);
    // Signing out revokes the token, so save before it happens.
    const unregister = beforeSignOut(() => beat(true));
    return () => {
      // Leaving for another page in the app unmounts the player without a pagehide: save
      // where they are, or the next visit resumes at the last heartbeat instead.
      beat(true);
      window.clearInterval(id);
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', end);
      window.removeEventListener('pagehide', onLeave);
      document.removeEventListener('visibilitychange', onHidden);
      unregister();
    };
  }, [report]);

  return (
    <div className="overflow-hidden rounded-cin-lg border border-border2 shadow-glow-vc" style={{ background: '#02050B' }}>
      <div className="flex items-center gap-3 border-b border-border bg-cyan/[0.05] px-4 py-3">
        <span className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-md bg-teal/15 px-2.5 py-1 text-[10.5px] font-extrabold text-teal">
          <ShieldCheck size={12} /> Secure stream
        </span>
        <span className="truncate text-[12.5px] font-semibold text-text2">{title}</span>
        {note && (
          <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-md bg-cyan/10 px-2 py-0.5 text-[10.5px] font-extrabold text-cyan">
            <RotateCcw size={11} /> {note}
          </span>
        )}
        {resumedAt > 0 && (
          <span role="status" className="inline-flex flex-shrink-0 items-center gap-2 text-[11px] font-bold text-text3">
            <span>Resumed at {clock(resumedAt)}</span>
            <button
              type="button"
              onClick={() => {
                const video = videoRef.current;
                if (video) video.currentTime = 0;
                setResumedAt(0);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-cyan transition-colors hover:bg-cyan-dimmer"
            >
              <RotateCcw size={11} /> Start over
            </button>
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
