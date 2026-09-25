import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { PresenterFormClient } from '@/components/dashboard/admin/PresenterFormClient';
import type { Presenter } from '@/data/presenters';
import { serverGetOrNull } from '@/lib/server/api';
import { BreadcrumbLabel } from '@/components/layout/BreadcrumbLabel';

interface PageProps {
  params: { id: string };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const presenter = await serverGetOrNull<Presenter>(`/presenters/${params.id}`);
  return { title: presenter ? `Edit · ${presenter.name}` : 'Edit presenter' };
}

export default async function AdminEditPresenterPage({ params }: PageProps) {
  const presenter = await serverGetOrNull<Presenter>(`/presenters/${params.id}`);
  if (!presenter) notFound();
  return (
    <>
      <BreadcrumbLabel text={presenter.name} />
      <PresenterFormClient mode="edit" initial={presenter} />
    </>
  );
}
