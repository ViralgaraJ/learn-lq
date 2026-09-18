'use client';

import Link from 'next/link';
import { Users, BookOpen, TrendingUp, AlertOctagon, ShieldCheck, Settings } from 'lucide-react';

import { Card, PageHeader, StatCard, type StatTone } from '@/components/ui';

const STATS: { label: string; value: string; hint: string; icon: typeof Users; tone: StatTone }[] = [
  { label: 'Total Employees', value: '142', hint: '+12 this month', icon: Users, tone: 'cyan' },
  { label: 'Active Courses', value: '8', hint: '3 published', icon: BookOpen, tone: 'teal' },
  { label: 'Completion Rate', value: '74%', hint: '+5% growth', icon: TrendingUp, tone: 'amber' },
  { label: 'At-Risk', value: '11', hint: 'Behind schedule', icon: AlertOctagon, tone: 'rose' },
];

const LINKS = [
  { href: '/dashboard/admin/courses', label: 'Courses', icon: BookOpen, tone: 'text-cyan border-cyan/30 bg-cyan/5 hover:bg-cyan/10' },
  { href: '/dashboard/admin/presenters', label: 'Presenters', icon: ShieldCheck, tone: 'text-violet border-violet/30 bg-violet/5 hover:bg-violet/10' },
  { href: '/dashboard/admin/settings', label: 'Settings', icon: Settings, tone: 'text-teal border-teal/30 bg-teal/5 hover:bg-teal/10' },
];

export function AdminOverviewClient() {
  return (
    <div className="space-y-6 py-1">
      <PageHeader title="Admin Dashboard" subtitle="Organization overview and key metrics" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((s) => (
          <StatCard key={s.label} icon={s.icon} value={s.value} label={s.label} hint={s.hint} tone={s.tone} />
        ))}
      </div>

      <Card padding="lg">
        <h2 className="mb-4 font-display text-lg font-extrabold text-text">Quick Links</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {LINKS.map(({ href, label, icon: Icon, tone }) => (
            <Link key={href} href={href} className={`flex items-center gap-3 rounded-cin-lg border p-4 font-bold transition-colors ${tone}`}>
              <Icon size={18} />
              {label}
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}
