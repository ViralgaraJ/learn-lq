'use client';

import { useEffect, useRef, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, AtSign, CheckCircle2, Globe, ImagePlus, Linkedin, Plus, Save, Trash2, Twitter, Undo2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Avatar, Button, Card, Field, IconButton, Input, PageHeader, Select, Textarea } from '@/components/ui';
import type { Presenter, PresenterSocial } from '@/data/presenters';
import { ApiError, presenterApi } from '@/lib/services';
import { MAX_PHOTO_SOURCE_BYTES, PHOTO_TYPES, toSquare } from '@/lib/squareImage';
import { cn, slugify } from '@/lib/utils';

const SOCIAL_KINDS = ['linkedin', 'twitter', 'website', 'email'] as const;
const LINK_PATTERN = /^(https?:\/\/|mailto:)/i;

const socialSchema = z.object({
  kind: z.enum(SOCIAL_KINDS),
  label: z.string().min(2, 'Required').max(120),
  href: z.string().min(4).regex(LINK_PATTERN, 'Must start with https://, http:// or mailto:'),
});

const schema = z.object({
  id: z.string().min(2, 'At least 2 characters').max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, numbers and dashes only'),
  name: z.string().min(2, 'At least 2 characters').max(100),
  title: z.string().min(2).max(150),
  bio: z.string().min(20, 'At least 20 characters').max(2000),
  socials: z.array(socialSchema),
});

export type PresenterFormValues = z.infer<typeof schema>;

/** Uploads are cropped square and scaled to this, sharp on the 96px profile avatar at 2×. */
const PHOTO_PX = 384;

const SOCIAL_ICON: Record<PresenterSocial['kind'], LucideIcon> = {
  linkedin: Linkedin,
  twitter: Twitter,
  website: Globe,
  email: AtSign,
};

interface PresenterFormClientProps {
  mode: 'create' | 'edit';
  initial?: Presenter;
}

export function PresenterFormClient({ mode, initial }: PresenterFormClientProps) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [idTouched, setIdTouched] = useState(mode === 'edit');
  // Set once a create succeeds, so a retry (e.g. after a failed photo upload) updates instead.
  const [createdId, setCreatedId] = useState<string | null>(null);

  // Photo: what's saved, and what the admin picked (a new image, or none) but hasn't saved yet.
  const photoInput = useRef<HTMLInputElement>(null);
  const [savedPhoto, setSavedPhoto] = useState<string | null>(initial?.photoUrl ?? null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(initial?.photoUrl ?? null);
  const [pendingPhoto, setPendingPhoto] = useState<Blob | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const photoDirty = pendingPhoto !== null || photoPreview !== savedPhoto;

  const defaults: PresenterFormValues = initial
    ? { id: initial.id, name: initial.name, title: initial.title, bio: initial.bio, socials: initial.socials }
    : { id: '', name: '', title: '', bio: '', socials: [{ kind: 'linkedin', label: '', href: '' }] };

  const { register, control, handleSubmit, watch, setValue, formState: { errors, isDirty } } =
    useForm<PresenterFormValues>({ resolver: zodResolver(schema), defaultValues: defaults });

  const socialArray = useFieldArray({ control, name: 'socials' });
  const name = watch('name');

  // Keep the id in sync with the display name while the admin hasn't typed one themselves.
  useEffect(() => {
    if (mode === 'create' && !idTouched) {
      setValue('id', slugify(name || ''), { shouldValidate: false });
    }
  }, [name, idTouched, mode, setValue]);

  const pickPhoto = async (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setPhotoError('Please choose a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_PHOTO_SOURCE_BYTES) {
      setPhotoError('Image must be 10 MB or smaller.');
      return;
    }
    try {
      const { blob, preview } = await toSquare(file, PHOTO_PX);
      setPendingPhoto(blob);
      setPhotoPreview(preview);
    } catch {
      setPhotoError('Could not read this image. Please try another one.');
    } finally {
      if (photoInput.current) photoInput.current.value = '';
    }
  };

  const removePhoto = () => { setPendingPhoto(null); setPhotoPreview(null); setPhotoError(null); };
  const undoPhoto = () => { setPendingPhoto(null); setPhotoPreview(savedPhoto); setPhotoError(null); };

  const cancel = () => {
    if ((isDirty || photoDirty) && !window.confirm('Discard your unsaved changes?')) return;
    router.push('/dashboard/admin/presenters');
  };

  const onSubmit = async (data: PresenterFormValues) => {
    setStatus('saving');
    setError(null);
    const input = {
      id: data.id,
      name: data.name,
      title: data.title,
      // Keeps the saved photo; leaving it out removes it (the backend deletes an uploaded one).
      photoUrl: photoPreview !== null && savedPhoto ? savedPhoto : undefined,
      bio: data.bio,
      socials: data.socials,
    };
    const existingId = mode === 'edit' && initial ? initial.id : createdId;
    try {
      if (existingId) await presenterApi.update(existingId, input);
      else {
        await presenterApi.create(input);
        setCreatedId(data.id);
      }
    } catch (e) {
      setStatus('idle');
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not save the presenter. Please try again.');
      return;
    }
    try {
      if (pendingPhoto) {
        const url = await presenterApi.uploadPhoto(existingId ?? data.id, pendingPhoto);
        setSavedPhoto(url);
        setPhotoPreview(url);
        setPendingPhoto(null);
      }
      setStatus('saved');
      router.push('/dashboard/admin/presenters');
    } catch (e) {
      setStatus('idle');
      setError(`The presenter was saved, but the photo wasn't: ${
        e instanceof ApiError || e instanceof Error ? e.message : 'please try again.'}`);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-4xl space-y-5 py-1">
      <Link href="/dashboard/admin/presenters" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-text3 transition-colors hover:text-cyan">
        <ArrowLeft size={14} /> Back to presenters
      </Link>

      <PageHeader
        title={mode === 'create' ? 'New presenter' : initial?.name ?? 'Edit presenter'}
        subtitle={mode === 'create' ? 'Add a lecturer who can be assigned to series.' : 'Update presenter profile and social links.'}
        actions={
          <>
            {status === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-teal">
                <CheckCircle2 size={14} /> Saved
              </span>
            )}
            <Button variant="ghost" type="button" onClick={cancel}>Cancel</Button>
            <Button type="submit" loading={status === 'saving'} disabled={status === 'saving'}>
              {status !== 'saving' && <Save size={14} />}
              {mode === 'create' ? 'Create presenter' : 'Save changes'}
            </Button>
          </>
        }
      />

      {error && (
        <div role="alert" className="flex gap-2.5 rounded-cin border border-rose/30 bg-rose/10 px-4 py-3 text-[13px] font-semibold text-rose">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />{error}
        </div>
      )}

      <Card padding="lg" className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); pickPhoto(e.dataTransfer.files?.[0]); }}
          className={cn(
            'flex w-full shrink-0 flex-col items-center gap-3 rounded-cin-lg border border-dashed p-4 transition-all sm:w-[168px]',
            dragOver ? 'border-border2 bg-cyan-dimmer shadow-glow' : 'border-border',
          )}
        >
          <Avatar name={name || 'New Presenter'} src={photoPreview} size="lg" tone="amber" className="h-24 w-24 rounded-full text-2xl" />
          <div className="flex flex-wrap justify-center gap-1.5">
            <Button type="button" size="sm" variant="secondary" onClick={() => photoInput.current?.click()} disabled={status === 'saving'}>
              <ImagePlus size={13} />
              {photoPreview ? 'Replace' : 'Upload photo'}
            </Button>
            {photoPreview && (
              <IconButton type="button" aria-label="Remove photo" onClick={removePhoto} disabled={status === 'saving'}
                className="text-rose/70 hover:text-rose"><Trash2 size={14} /></IconButton>
            )}
            {photoDirty && savedPhoto !== null && (
              <IconButton type="button" aria-label="Undo photo change" onClick={undoPhoto} disabled={status === 'saving'}>
                <Undo2 size={14} />
              </IconButton>
            )}
          </div>
          <p className="text-center text-[11px] font-medium leading-snug text-text3">
            {photoDirty ? 'Saved with the presenter.' : 'PNG, JPEG or WebP. Cropped to a square.'}
          </p>
          {photoError && <p role="alert" className="text-center text-[11.5px] font-bold text-rose">{photoError}</p>}
          <input
            ref={photoInput}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            className="sr-only"
            aria-label="Presenter photo"
            onChange={(e) => pickPhoto(e.target.files?.[0])}
          />
        </div>
        <div className="grid w-full flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Display name" error={errors.name?.message}>
            <Input placeholder="Dr. Jane Doe" invalid={!!errors.name} {...register('name')} />
          </Field>
          <Field
            label="ID"
            hint={mode === 'edit' ? 'The web address can’t be changed after a presenter is created.' : 'URL slug — lowercase, numbers and dashes'}
            error={errors.id?.message}
          >
            <Input
              placeholder="jane-doe"
              invalid={!!errors.id}
              disabled={mode === 'edit'}
              {...register('id', { onChange: () => setIdTouched(true) })}
            />
          </Field>
          <Field label="Title" error={errors.title?.message}>
            <Input placeholder="Leadership Faculty" invalid={!!errors.title} {...register('title')} />
          </Field>
        </div>
      </Card>

      <Card padding="lg" className="space-y-4">
        <h2 className="font-display text-base font-extrabold text-text">Bio</h2>
        <Field label="Short description" error={errors.bio?.message}>
          <Textarea rows={5} placeholder="A few sentences shown on the presenter profile page." invalid={!!errors.bio} {...register('bio')} />
        </Field>
      </Card>

      <Card padding="lg" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-extrabold text-text">Social links</h2>
          <Button size="sm" variant="secondary" type="button"
            onClick={() => socialArray.append({ kind: 'linkedin', label: '', href: '' })}>
            <Plus size={13} />
            Add link
          </Button>
        </div>

        {socialArray.fields.length === 0 && (
          <p className="text-[12.5px] font-medium text-text3">No links yet. Add one so employees can find this presenter online.</p>
        )}

        <ul className="space-y-3">
          {socialArray.fields.map((field, idx) => {
            const currentKind = watch(`socials.${idx}.kind` as const);
            const Icon = SOCIAL_ICON[currentKind];
            return (
              <li key={field.id} className="rounded-cin border border-border bg-cyan-dimmer p-4">
                <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[120px_1fr_2fr_auto]">
                  <Field label="Kind" error={errors.socials?.[idx]?.kind?.message}>
                    <Select {...register(`socials.${idx}.kind` as const)}>
                      {SOCIAL_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
                    </Select>
                  </Field>
                  <Field label="Label" error={errors.socials?.[idx]?.label?.message}>
                    <Input placeholder="@handle or domain" {...register(`socials.${idx}.label` as const)} />
                  </Field>
                  <Field label="URL / mailto" hint={currentKind === 'email' ? 'e.g. mailto:jane@example.com' : undefined} error={errors.socials?.[idx]?.href?.message}>
                    <Input icon={Icon} placeholder="https://… or mailto:…" invalid={!!errors.socials?.[idx]?.href} {...register(`socials.${idx}.href` as const)} />
                  </Field>
                  <IconButton type="button" aria-label="Remove link" onClick={() => socialArray.remove(idx)}
                    className="text-rose/70 hover:text-rose"><Trash2 size={14} /></IconButton>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </form>
  );
}
