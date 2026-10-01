'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Film, Loader2, ShieldCheck, Upload } from 'lucide-react';

import { Button, Card, ProgressBar } from '@/components/ui';
import { videoApi, type AssetStatus } from '@/lib/services/videos';
import { WatchLessonButton } from '@/components/dashboard/shared/LessonVideoReview';

interface SectionRef {
  id: number;
  title: string;
}

export function CourseVideosClient({ courseSlug, sections }: { courseSlug: string; sections: SectionRef[] }) {
  // Tracks which lessons have a ready video, reported up by each row as its status resolves —
  // gives a real "N of M lessons ready" summary instead of guessing from stale server props.
  const [ready, setReady] = useState<Record<number, boolean>>({});
  const onStatusChange = useCallback((id: number, isReady: boolean) => {
    setReady((prev) => (prev[id] === isReady ? prev : { ...prev, [id]: isReady }));
  }, []);
  const readyCount = Object.values(ready).filter(Boolean).length;
  const known = Object.keys(ready).length === sections.length;

  return (
    <div id="course-videos" className="mt-10 space-y-4 scroll-mt-16">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-text">
            <ShieldCheck size={18} className="text-teal" /> Lessons & videos
          </h2>
          <p className="mt-0.5 max-w-2xl text-[13px] font-medium text-text2">
            Upload an MP4 per lesson. It&apos;s transcoded to HLS, stored privately, and streamed securely —
            no download, no fast-forward. Lessons without an uploaded video show an empty state to employees.
          </p>
        </div>
        {known && (
          <div className="flex items-center gap-2.5 rounded-cin border border-border bg-cyan-dimmer px-3.5 py-2">
            <ProgressBar value={sections.length ? Math.round((readyCount / sections.length) * 100) : 0} className="w-24" />
            <span className={readyCount === sections.length ? 'text-[12px] font-extrabold text-teal' : 'text-[12px] font-extrabold text-amber'}>
              {readyCount}/{sections.length} ready
            </span>
          </div>
        )}
      </div>
      <Card padding="none">
        <ul>
          {sections.map((s, i) => (
            <li key={s.id} className={i < sections.length - 1 ? 'border-b border-border' : ''}>
              <SectionVideoRow courseSlug={courseSlug} section={s} onStatusChange={onStatusChange} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function SectionVideoRow({ courseSlug, section, onStatusChange }: {
  courseSlug: string;
  section: SectionRef;
  onStatusChange: (id: number, ready: boolean) => void;
}) {
  const [status, setStatus] = useState<AssetStatus | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    videoApi.assetStatus(courseSlug, section.id)
      .then((s) => { if (active) { setStatus(s); onStatusChange(section.id, s.status === 'READY'); } })
      .catch(() => { if (active) onStatusChange(section.id, false); });
    return () => {
      active = false;
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseSlug, section.id]);

  // Poll while the upload is transcoding.
  useEffect(() => {
    const processing = status?.status === 'PROCESSING' || status?.status === 'UPLOADING';
    if (processing && !pollRef.current) {
      pollRef.current = window.setInterval(async () => {
        const s = await videoApi.assetStatus(courseSlug, section.id).catch(() => null);
        if (s) { setStatus(s); onStatusChange(section.id, s.status === 'READY'); }
        if (s && s.status !== 'PROCESSING' && s.status !== 'UPLOADING' && pollRef.current) {
          window.clearInterval(pollRef.current);
          pollRef.current = null;
        }
      }, 3000);
    } else if (!processing && pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.status, courseSlug, section.id]);

  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const pick = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    const looksLikeVideo = f.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|mkv)$/i.test(f.name);
    if (!looksLikeVideo) { setError('Choose a video file (MP4 works best).'); return; }
    if (f.size > MAX_BYTES) { setError(`That file is ${formatBytes(f.size)}; the limit is ${formatBytes(MAX_BYTES)}.`); return; }
    setFile(f);
  };

  const onUpload = async () => {
    if (!file) { setError('Choose a video file first'); return; }
    setError(null);
    setUploading(true);
    setProgress(0);
    try {
      const s = await videoApi.uploadAsset(courseSlug, section.id, file, setProgress);
      setStatus(s);
      onStatusChange(section.id, s.status === 'READY');
      setFile(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
      setProgress(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const hasVideo = !!status && status.status !== 'NONE';

  return (
    <div className="flex flex-col gap-3 px-5 py-3.5 lg:flex-row lg:flex-wrap lg:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-display text-[11px] font-extrabold text-text3">{section.id}</span>
          <span className="truncate text-[13px] font-bold text-text2">{section.title}</span>
        </div>
        <StatusBadge status={status} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          className="sr-only"
          onChange={(e) => pick(e.target.files?.[0])}
          aria-label={`Video for lesson ${section.id}`}
        />
        {uploading && progress !== null ? (
          <div className="flex w-64 items-center gap-2.5">
            <ProgressBar value={progress} className="flex-1" />
            <span className="w-24 text-right text-[11.5px] font-bold tabular-nums text-text2">
              {progress < 100 ? `Uploading ${progress}%` : 'Processing…'}
            </span>
          </div>
        ) : file ? (
          <>
            <span className="max-w-[220px] truncate text-[12px] font-semibold text-text2" title={file.name}>
              {file.name} · {formatBytes(file.size)}
            </span>
            <Button size="sm" variant="ghost" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ''; }}>
              Cancel
            </Button>
            <Button size="sm" onClick={onUpload}>
              <Upload size={14} /> {hasVideo ? 'Replace video' : 'Upload'}
            </Button>
          </>
        ) : (
          <>
            {status?.status === 'READY' && (
              <WatchLessonButton courseSlug={courseSlug} lesson={section} label="Preview" />
            )}
            <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>
              <Film size={14} /> {hasVideo ? 'Replace video' : 'Choose video'}
            </Button>
          </>
        )}
      </div>
      {error && <p role="alert" className="w-full text-[12px] font-bold text-rose">{error}</p>}
    </div>
  );
}

const MAX_BYTES = 1024 * 1024 * 1024; // the server's upload limit (1 GB)

function formatBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

function StatusBadge({ status }: { status: AssetStatus | null }) {
  if (!status || status.status === 'NONE') {
    return (
      <span className="mt-1 inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-text3">
        <Film size={11} /> No video uploaded yet
      </span>
    );
  }
  if (status.status === 'READY') {
    return (
      <span className="mt-1 inline-flex items-center gap-1.5 text-[11.5px] font-bold text-teal">
        <CheckCircle2 size={11} /> Secure video ready{status.durationSeconds ? ` · ${Math.round(status.durationSeconds)}s` : ''}
      </span>
    );
  }
  if (status.status === 'FAILED') {
    return (
      <span className="mt-1 inline-flex items-center gap-1.5 text-[11.5px] font-bold text-rose">
        <AlertCircle size={11} /> Transcode failed — try again
      </span>
    );
  }
  return (
    <span className="mt-1 inline-flex items-center gap-1.5 text-[11.5px] font-bold text-amber">
      <Loader2 size={11} className="animate-spin" /> Processing…
    </span>
  );
}
