'use client';

import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import { AtSign, CheckCircle2, Globe, Linkedin, Plus, Save, Trash2, Twitter } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Avatar, Button, Card, Field, IconButton, Input, PageHeader, Select, Textarea } from '@/components/ui';
import type { Presenter, PresenterSocial } from '@/data/presenters';
import { presenterApi } from '@/lib/services';

const SOCIAL_KINDS = ['linkedin', 'twitter', 'website', 'email'] as const;

const socialSchema = z.object({
  kind: z.enum(SOCIAL_KINDS),
  label: z.string().min(2),
  href: z.string().min(4),
});

const schema = z.object({
  id: z.string().min(2).regex(/^[a-z0-9-]+$/, 'lowercase, hyphenated'),
  name: z.string().min(2),
  title: z.string().min(2),
  photoUrl: z.string().url().optional().or(z.literal('')),
  bio: z.string().min(20),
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

  const defaults: PresenterFormValues = initial
    ? { ...initial, photoUrl: initial.photoUrl ?? '' }
    : { id: '', name: '', title: '', photoUrl: '', bio: '', socials: [{ kind: 'linkedin', label: '', href: '' }] };

  const { register, control, handleSubmit, watch, formState: { errors } } =
    useForm<PresenterFormValues>({ resolver: zodResolver(schema), defaultValues: defaults });

  const socialArray = useFieldArray({ control, name: 'socials' });
  const name = watch('name') || 'New Presenter';

  const onSubmit = async (data: PresenterFormValues) => {
    setStatus('saving');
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
    } catch {
      setStatus('idle');
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 py-1">
      <PageHeader
        title={mode === 'create' ? 'New Presenter' : 'Edit Presenter'}
        subtitle={mode === 'create' ? 'Add a lecturer who can be assigned to courses.' : 'Update presenter profile and social links.'}
        actions={
          <>
            {status === 'saved' && (
              <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-teal">
                <CheckCircle2 size={14} /> Saved
              </span>
            )}
            <Button variant="ghost" type="button" onClick={() => router.push('/dashboard/admin/presenters')}>Cancel</Button>
            <Button type="submit" loading={status === 'saving'} disabled={status === 'saving'}>
              {status !== 'saving' && <Save size={14} />}
              {mode === 'create' ? 'Create presenter' : 'Save changes'}
            </Button>
          </>
        }
      />

      <Card padding="lg" className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        <Avatar name={name} size="lg" tone="amber" className="h-20 w-20 text-xl" />
        <div className="grid w-full flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Display name" error={errors.name?.message}>
            <Input placeholder="Dr. Jane Doe" invalid={!!errors.name} {...register('name')} />
          </Field>
          <Field label="ID" hint="URL slug" error={errors.id?.message}>
            <Input placeholder="jane-doe" invalid={!!errors.id} {...register('id')} />
          </Field>
          <Field label="Title" error={errors.title?.message}>
            <Input placeholder="Leadership Faculty" invalid={!!errors.title} {...register('title')} />
          </Field>
          <Field label="Photo URL (optional)" error={errors.photoUrl?.message}>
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
                  <Field label="URL / mailto" error={errors.socials?.[idx]?.href?.message}>
                    <Input icon={Icon} placeholder="https://… or mailto:…" {...register(`socials.${idx}.href` as const)} />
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
