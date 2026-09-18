import type { Metadata } from 'next';
import { CompaniesClient } from '@/components/dashboard/admin/CompaniesClient';

export const metadata: Metadata = { title: 'Companies' };

export default function CompaniesPage() {
  return <CompaniesClient />;
}
