'use client';

import { useEffect, useState } from 'react';
import { Film, Loader2, PlayCircle } from 'lucide-react';

import { HlsPlayer } from '@/components/dashboard/employee/SecureVideoPlayer';
import { Button, Modal } from '@/components/ui';
import { ApiError } from '@/lib/services';
import { videoApi, type ReviewGrant } from '@/lib/services/videos';

export interface LessonRef {
  id: number;
  title: string;
}

/**
 * Admin/HR lesson video review. Nothing is recorded, so it never counts as anyone's
 * training. The server decides fast-forward: admins may skip ahead, HR may not.
 */
export function LessonVideoReviewModal({ courseSlug, lesson, onClose }: {
  courseSlug: string;
  lesson: LessonRef;
  onClose: () => void;
}) {
  const [grant, setGrant] = useState<ReviewGrant | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    videoApi.review(courseSlug, lesson.id)
      .then((g) => { if (active) setGrant(g); })
      .catch((e) => {
        if (!active) return;
        setError(e instanceof ApiError && e.status === 404
          ? 'There is no video for this lesson yet.'
          : 'The video could not be loaded. Please try again.');
      });
    return () => { active = false; };
  }, [courseSlug, lesson.id]);

  return (
    <Modal
      title={`Lesson ${lesson.id}: ${lesson.title}`}
      subtitle={grant && !grant.canSeek
        ? 'Review only. Your viewing isn’t recorded. Fast-forward is off.'
        : 'Review only. Your viewing isn’t recorded.'}
      onClose={onClose}
      className="max-w-[880px]"
    >
      <div className="p-4">
        {grant ? (
          <HlsPlayer src={videoApi.manifestSrc(grant)} title={lesson.title} allowSeek={grant.canSeek} />
        ) : error ? (
          <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-cin-lg border border-border2 bg-[#02050B] text-center">
            <Film size={26} className="text-text3" />
            <p role="alert" className="text-sm font-semibold text-text2">{error}</p>
          </div>
        ) : (
          <div className="flex aspect-video items-center justify-center rounded-cin-lg border border-border2 bg-[#02050B] text-text3">
            <Loader2 size={22} className="animate-spin" />
          </div>
        )}
      </div>
    </Modal>
  );
}

/** "Watch" button that opens the review player for one lesson. */
export function WatchLessonButton({ courseSlug, lesson, label = 'Watch' }: {
  courseSlug: string;
  lesson: LessonRef;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <PlayCircle size={14} /> {label}
      </Button>
      {open && <LessonVideoReviewModal courseSlug={courseSlug} lesson={lesson} onClose={() => setOpen(false)} />}
    </>
  );
}
