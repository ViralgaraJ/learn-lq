import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';

import { Avatar, Card, PageHeader } from '@/components/ui';
import type { Course } from '@/data/courses';
import type { Presenter } from '@/data/presenters';
import { serverGet } from '@/lib/server/api';

export const metadata: Metadata = { title: 'Presenters' };

export default async function AdminPresentersPage() {
  const [courses, presenters] = await Promise.all([
    serverGet<Course[]>('/courses'),
    serverGet<Presenter[]>('/presenters'),
  ]);
  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Presenters"
        subtitle="Add and edit lecturer profiles that can be attached to any course."
        actions={
          <Link href="/dashboard/admin/presenters/new"
            className="inline-flex h-11 items-center gap-2 rounded-cin-lg bg-gradient-to-r from-cyan to-violet px-6 font-display font-bold text-white shadow-glow transition-all hover:from-cyan/90 hover:to-violet/90 hover:shadow-glow-lg">
            <Plus size={18} />
            New presenter
          </Link>
        }
      />

      <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {presenters.map((presenter) => {
          const taught = courses.filter((c) => c.presenterIds.includes(presenter.id));
          return (
            <li key={presenter.id}>
              <Link href={`/dashboard/admin/presenters/${presenter.id}`} className="block">
                <Card interactive padding="md" className="flex items-center gap-4">
                  <Avatar name={presenter.name} size="lg" tone="amber" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-base font-extrabold text-text">{presenter.name}</div>
                    <div className="truncate text-[12px] font-semibold text-text3">{presenter.title}</div>
                    <div className="mt-1 text-[11px] font-bold text-text3">
                      {taught.length} {taught.length === 1 ? 'course' : 'courses'} · {presenter.socials.length} link{presenter.socials.length !== 1 ? 's' : ''}
                    </div>
                  </div>
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
