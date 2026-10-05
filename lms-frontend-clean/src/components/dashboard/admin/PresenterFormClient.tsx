'use client';

import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, AtSign, CheckCircle2, Globe, Linkedin, Plus, Save, Trash2, Twitter } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Avatar, Button, Card, Field, IconButton, Input, PageHeader, Select, Textarea } from '@/components/ui';
import type { Presenter, PresenterSocial } from '@/data/presenters';
import { ApiError, presenterApi } from '@/lib/services';
import { slugify } from '@/lib/utils';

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
  photoUrl: z.string().max(500).regex(/^(https?:\/\/|\/)/i, 'Must be an http(s) URL').optional().or(z.literal('')),
  bio: z.string().min(20, 'At least 20 characters').max(2000),
  socials: z.array(socialSchema),
});

export type PresenterFormValues = z.infer<typeof schema>;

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

  const defaults: PresenterFormValues = initial
    ? { ...initial, photoUrl: initial.photoUrl ?? '' }
    : { id: '', name: '', title: '', photoUrl: '', bio: '', socials: [{ kind: 'linkedin', label: '', href: '' }] };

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

  const cancel = () => {
    if (isDirty && !window.confirm('Discard your unsaved changes?')) return;
    router.push('/dashboard/admin/presenters');
  };

  const onSubmit = async (data: PresenterFormValues) => {
    setStatus('saving');
    setError(null);
    const input = {
      id: data.id,
      name: data.name,
      title: data.title,
      photoUrl: data.photoUrl || undefined,
      bio: data.bio,
      socials: data.socials,
    };
    try {
      if (mode === 'edit' && initial) await presenterApi.update(initial.id, input);
      else await presenterApi.create(input);
      setStatus('saved');
      router.push('/dashboard/admin/presenters');
    } catch (e) {
      setStatus('idle');
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not save the presenter. Please try again.');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="max-w-4xl space-y-5 py-1">
      <Link href="/dashboard/admin/presenters" className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-text3 transition-colors hover:text-cyan">
        <ArrowLeft size={14} /> Back to presenters
      </Link>

      <PageHeader
        title={mode === 'create' ? 'New presenter' : initial?.name ?? 'Edit presenter'}
        subtitle={mode === 'create' ? 'Add a lecturer who can be assigned to courses.' : 'Update presenter profile and social links.'}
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
        {watch('photoUrl') ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={watch('photoUrl')}
            alt=""
            className="h-20 w-20 shrink-0 rounded-full border border-border2 object-cover"
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
        ) : (
          <Avatar name={name || 'New Presenter'} size="lg" tone="amber" className="h-20 w-20 text-xl" />
        )}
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
          <Field label="Photo URL (optional)" hint="Falls back to initials if left blank" error={errors.photoUrl?.message}>
            <Input placeholder="https://…" invalid={!!errors.photoUrl} {...register('photoUrl')} />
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
