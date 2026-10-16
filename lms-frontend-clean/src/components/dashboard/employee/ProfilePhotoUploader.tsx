'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';

import { Avatar, Button, Card } from '@/components/ui';
import { ApiError, profilePhotoApi } from '@/lib/services';
import { MAX_PHOTO_SOURCE_BYTES, PHOTO_TYPES, toSquare } from '@/lib/squareImage';
import { cn } from '@/lib/utils';

interface ProfilePhotoUploaderProps {
  name: string;
  initialPhotoUrl?: string | null;
}

type Status = 'idle' | 'saving' | 'saved' | 'error';

export function ProfilePhotoUploader({ name, initialPhotoUrl }: ProfilePhotoUploaderProps) {
  const router = useRouter();
  const { update } = useSession();
  const inputRef = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<string | null>(initialPhotoUrl ?? null);
  const [preview, setPreview] = useState<string | null>(initialPhotoUrl ?? null);
  const [pending, setPending] = useState<Blob | null>(null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFile = async (file: File | undefined) => {
    setError(null);
    setStatus('idle');
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > MAX_PHOTO_SOURCE_BYTES) {
      setError('Image must be 10MB or smaller.');
      return;
    }
    try {
      const { blob, preview: url } = await toSquare(file);
      setPending(blob);
      setPreview(url);
      setDirty(true);
    } catch {
      setError('Could not read this image. Please try another one.');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    if (!dirty) return;
    setStatus('saving');
    setError(null);
    try {
      let url: string | null = null;
      if (pending) url = await profilePhotoApi.upload(pending);
      else await profilePhotoApi.remove();
      // Put the new photo in the session, then re-render the server layout (top bar, sidebar).
      await update({ image: url });
      router.refresh();
      setSaved(url);
      setPreview(url);
      setPending(null);
      setDirty(false);
      setStatus('saved');
    } catch (e) {
      setStatus('error');
      setError(e instanceof ApiError ? e.message : 'Could not save your photo. Please try again.');
    }
  };

  const handleRemove = () => {
    setPreview(null);
    setPending(null);
    setDirty(saved !== null);
    setStatus('idle');
    setError(null);
  };

  const handleUndo = () => {
    setPreview(saved);
    setPending(null);
    setDirty(false);
    setError(null);
  };

  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex items-center gap-4">
        <h2 className="font-display text-lg font-extrabold text-text">Profile Photo</h2>
        {status === 'saved' && <span className="text-[12px] font-bold text-teal">Saved</span>}
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files?.[0]); }}
        className={cn(
          'flex flex-col items-center gap-6 rounded-cin-lg border bg-cyan-dimmer p-6 transition-all sm:flex-row',
          dragOver ? 'border-border2 shadow-glow' : 'border-border',
        )}
      >
        <Avatar name={name} src={preview} size="lg" className="h-28 w-28 rounded-full text-2xl" />

        <div className="flex-1 text-center sm:text-left">
          <p className="text-[14px] font-bold text-text">
            {dirty ? 'Save to use this photo.' : preview ? 'Looking good.' : 'Add a profile photo'}
          </p>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text2">
            Drag &amp; drop, or use the buttons below. PNG, JPEG or WebP; it&apos;s cropped to a square.
          </p>

          <div className="mt-4 flex flex-wrap justify-center gap-2.5 sm:justify-start">
            <Button onClick={() => inputRef.current?.click()} disabled={status === 'saving'}>
              <ImagePlus size={14} />
              {preview ? 'Replace' : 'Upload Photo'}
            </Button>
            {preview && (
              <Button variant="ghost" onClick={handleRemove} disabled={status === 'saving'}>
                <Trash2 size={14} />
                Remove
              </Button>
            )}
            {dirty && (
              <Button variant="ghost" onClick={handleUndo} disabled={status === 'saving'}>
                Undo
              </Button>
            )}
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={PHOTO_TYPES.join(',')}
          className="sr-only"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>

      {error && <p className="text-[12.5px] font-bold text-rose">{error}</p>}

      <div className="flex flex-col items-start justify-between gap-3 pt-1 sm:flex-row sm:items-center">
        <p className="flex items-center gap-1.5 text-[12px] font-medium text-text3">
          <Camera size={12} />
          Your photo is shown in the top bar and the side menu.
        </p>
        <Button onClick={handleSave} loading={status === 'saving'} disabled={!dirty || status === 'saving'}>
          {status === 'saving' ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </Card>
  );
}
