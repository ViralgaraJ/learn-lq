'use client';

import { useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';

import { Avatar, Button, Card } from '@/components/ui';
import { cn } from '@/lib/utils';

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

interface ProfilePhotoUploaderProps {
  name: string;
  initialPhotoUrl?: string | null;
}

type Status = 'idle' | 'saving' | 'saved' | 'error';

export function ProfilePhotoUploader({ name, initialPhotoUrl }: ProfilePhotoUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(initialPhotoUrl ?? null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFile = (file: File | undefined) => {
    setError(null);
    setStatus('idle');
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('Image must be 4MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPreview(reader.result);
        setDirty(true);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!preview || !dirty) return;
    setStatus('saving');
    setError(null);
    try {
      await new Promise((r) => setTimeout(r, 800));
      setStatus('saved');
      setDirty(false);
    } catch {
      setStatus('error');
      setError('Could not save your photo. Please try again.');
    }
  };

  const handleRemove = () => {
    setPreview(null);
    setDirty(true);
    setStatus('idle');
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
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
        {preview ? (
          <div className="h-28 w-28 flex-shrink-0 overflow-hidden rounded-full border border-border2 shadow-glow">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Profile preview" className="h-full w-full object-cover" />
          </div>
        ) : (
          <Avatar name={name} size="lg" className="h-28 w-28 rounded-full text-2xl" />
        )}

        <div className="flex-1 text-center sm:text-left">
          <p className="text-[14px] font-bold text-text">
            {preview ? 'Looking good.' : 'Add a profile photo'}
          </p>
          <p className="mt-1 text-[12.5px] font-medium leading-relaxed text-text2">
            Drag &amp; drop, or use the buttons below. PNG, JPEG or WebP up to 4&nbsp;MB.
          </p>

          <div className="mt-4 flex flex-wrap justify-center gap-2.5 sm:justify-start">
            <Button onClick={() => inputRef.current?.click()}>
              <ImagePlus size={14} />
              {preview ? 'Replace' : 'Upload Photo'}
            </Button>
            {preview && (
              <Button variant="ghost" onClick={handleRemove}>
                <Trash2 size={14} />
                Remove
              </Button>
            )}
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept={ALLOWED_TYPES.join(',')}
          className="sr-only"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>

      {error && <p className="text-[12.5px] font-bold text-rose">{error}</p>}

      <div className="flex flex-col items-start justify-between gap-3 pt-1 sm:flex-row sm:items-center">
        <p className="flex items-center gap-1.5 text-[12px] font-medium text-text3">
          <Camera size={12} />
          Your photo is shown in the top bar and on course pages.
        </p>
        <Button onClick={handleSave} loading={status === 'saving'} disabled={!dirty || status === 'saving'}>
          {status === 'saving' ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </Card>
  );
}
