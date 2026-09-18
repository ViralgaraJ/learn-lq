'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Megaphone, Send, Users } from 'lucide-react';

import { Badge, Button, Card, Field, Input, PageHeader, Select, Textarea } from '@/components/ui';
import {
  AUDIENCE_LABEL, relativeFromDate, type Audience, type Broadcast,
} from '@/data/notifications';
import { notificationApi } from '@/lib/services';

const AUDIENCES: Audience[] = ['all', 'employees', 'hr', 'admins'];

const AUDIENCE_TONE: Record<Audience, 'cyan' | 'teal' | 'violet' | 'amber'> = {
  all: 'cyan',
  employees: 'teal',
  hr: 'violet',
  admins: 'amber',
};

export function AdminNotificationsClient() {
  const [broadcasts, setBroadcasts] = useState<Broadcast[] | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState<Audience>('all');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');

  const load = () => notificationApi.listBroadcasts().then(setBroadcasts);
  useEffect(() => { load(); }, []);

  const canSend = title.trim().length > 0 && message.trim().length > 0 && status !== 'sending';

  const handleSend = async () => {
    if (!canSend) return;
    setStatus('sending');
    await notificationApi.createBroadcast({ title: title.trim(), message: message.trim(), audience });
    setTitle('');
    setMessage('');
    setAudience('all');
    await load();
    setStatus('sent');
    setTimeout(() => setStatus('idle'), 2200);
  };

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Notifications"
        subtitle="Compose and audit organization-wide messages."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        {/* Compose */}
        <Card padding="lg" className="space-y-4 self-start">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><Megaphone size={17} /></span>
            <h2 className="font-display text-base font-extrabold text-text">New broadcast</h2>
          </div>

          <Field label="Title">
            <Input
              placeholder="e.g. New course available"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
            />
          </Field>

          <Field label="Message">
            <Textarea
              placeholder="What do you want to tell the organization?"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
            />
          </Field>

          <Field label="Audience" hint="Who receives this message">
            <Select value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
              {AUDIENCES.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
            </Select>
          </Field>

          <div className="flex items-center justify-between">
            {status === 'sent' ? (
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-extrabold text-teal">
                <CheckCircle2 size={14} /> Broadcast sent
              </span>
            ) : <span />}
            <Button onClick={handleSend} loading={status === 'sending'} disabled={!canSend}>
              {status !== 'sending' && <Send size={14} />} Send broadcast
            </Button>
          </div>
        </Card>

        {/* History */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[15px] font-extrabold text-text">Sent broadcasts</h2>
            {broadcasts && <Badge tone="neutral">{broadcasts.length}</Badge>}
          </div>

          {broadcasts === null ? (
            <Card padding="lg" className="text-center text-sm font-semibold text-text2">Loading…</Card>
          ) : broadcasts.length === 0 ? (
            <Card padding="lg" className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-cin border border-border2 bg-cyan/10 text-cyan"><Megaphone size={24} /></div>
              <p className="font-display text-lg font-extrabold text-text">No broadcasts yet</p>
              <p className="text-[13px] font-medium text-text2">Compose one on the left to get started.</p>
            </Card>
          ) : (
            <ul className="space-y-3">
              {broadcasts.map((b) => <BroadcastCard key={b.id} b={b} />)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function BroadcastCard({ b }: { b: Broadcast }) {
  return (
    <li>
      <Card padding="md" className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 flex-1 truncate font-display text-[15px] font-extrabold text-text">{b.title}</h3>
          <Badge tone={AUDIENCE_TONE[b.audience]}>
            <Users size={11} /> {AUDIENCE_LABEL[b.audience]}
          </Badge>
        </div>
        <p className="text-[12.5px] font-medium leading-relaxed text-text2">{b.message}</p>
        <div className="text-[11.5px] font-semibold text-text3">Sent {relativeFromDate(b.sentAt)}</div>
      </Card>
    </li>
  );
}
