'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Film, Loader2, ShieldCheck, Upload } from 'lucide-react';

import { Badge, Button, Card, ProgressBar } from '@/components/ui';
import { videoApi, type AssetStatus } from '@/lib/services/videos';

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
    <div id="course-videos" className="mt-10 space-y-4 scroll-mt-4">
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

  const onUpload = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) { setError('Choose a video file first'); return; }
    setError(null);
    setUploading(true);
    try {
      const s = await videoApi.uploadAsset(courseSlug, section.id, file);
      setStatus(s);
      onStatusChange(section.id, s.status === 'READY');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-3 px-5 py-3.5 lg:flex-row lg:flex-wrap lg:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-display text-[11px] font-extrabold text-text3">{section.id}</span>
          <span className="truncate text-[13px] font-bold text-text2">{section.title}</span>
        </div>
        <StatusBadge status={status} />
      </div>
      <div className="flex items-center gap-2">
        {status?.status === 'READY' && <Badge tone="teal">Replace to update</Badge>}
        <input
          ref={fileRef}
          type="file"
          accept="video/mp4,video/*"
          className="max-w-[230px] text-[12px] text-text3 file:mr-2 file:cursor-pointer file:rounded-cin file:border file:border-border file:bg-cyan-dimmer file:px-3 file:py-1.5 file:text-[12px] file:font-bold file:text-cyan"
        />
        <Button size="sm" onClick={onUpload} loading={uploading} disabled={uploading}>
          <Upload size={14} /> Upload
        </Button>
      </div>
      {error && <p className="text-[12px] font-bold text-rose lg:ml-2">{error}</p>}
    </div>
  );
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
