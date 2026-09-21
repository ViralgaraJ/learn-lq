'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import { AlertOctagon, Award, ChevronRight, Clock, GraduationCap, RefreshCw, TrendingUp, Users } from 'lucide-react';

import { Badge, Button, Card, PageHeader, Select, StatCard } from '@/components/ui';
import { analyticsApi } from '@/lib/services';
import type { AnalyticsBundle } from '@/data/analytics';
import { AURORA, GRID_STROKE, SEMANTIC, tick } from './theme';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';

/** Minimal roster projection used only to build the company/department filter options. */
export interface FilterEmployee {
  companyId?: string;
  companyName?: string;
  department: string;
}

interface AnalyticsClientProps {
  /** Unfiltered analytics, fetched on the server for the first paint. */
  initial: AnalyticsBundle;
  /** Roster used to build filter options (analytics themselves come from the backend). */
  roster: FilterEmployee[];
  /** Admin spans companies and gets a company filter; HR is fixed to their own company. */
  showCompanyFilter?: boolean;
  /** Base path for employee drill-down links; omit to render non-clickable rows (e.g. Admin). */
  employeeBasePath?: string;
}

export function AnalyticsClient({ initial, roster, showCompanyFilter = false, employeeBasePath }: AnalyticsClientProps) {
  const [dept, setDept] = useState<string>('all');
  const [company, setCompany] = useState<string>('all');

  const companies = useMemo(() => {
    const map = new Map<string, string>();
    roster.forEach((e) => {
      if (e.companyId) map.set(e.companyId, e.companyName ?? e.companyId);
    });
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [roster]);

  // Departments offered follow the selected company.
  const departments = useMemo(
    () => Array.from(new Set(
      roster
        .filter((e) => company === 'all' || e.companyId === company)
        .map((e) => e.department)
        .filter(Boolean),
    )).sort(),
    [roster, company],
  );

  const changeCompany = (id: string) => {
    setCompany(id);
    setDept('all'); // a department from another company no longer applies
  };

  // All figures come from the backend for the selected scope. `initial` seeds
  // the first paint; every filter change refetches. A request counter drops
  // stale responses when filters change quickly.
  const [data, setData] = useState<AnalyticsBundle>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const firstRun = useRef(true);

  const load = useCallback(() => {
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    analyticsApi
      .bundle({
        companyId: company === 'all' ? undefined : company,
        department: dept === 'all' ? undefined : dept,
      })
      .then((d) => { if (id === reqId.current) setData(d); })
      .catch((e: unknown) => {
        if (id === reqId.current) setError(e instanceof Error ? e.message : 'Failed to load analytics');
      })
      .finally(() => { if (id === reqId.current) setLoading(false); });
  }, [company, dept]);

  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    load();
  }, [load]);

  const kpis = data.org;
  const completion = data.byCourse;
  const funnel = data.funnel;
  const status = data.status;
  const depts = data.byDepartment;
  const buckets = data.distribution;
  const overdue = data.overdue;
  const velo = data.velocity;
  const quiz = data.quizStats;
  const atRisk = data.atRisk;

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        title="Analytics"
        subtitle="Organization learning health — completion, risk, and team performance."
        actions={
          <div className="flex gap-2">
            {showCompanyFilter && companies.length > 1 && (
              <Select value={company} onChange={(e) => changeCompany(e.target.value)} className="w-44" aria-label="Filter by company">
                <option value="all">All companies</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
            <Select value={dept} onChange={(e) => setDept(e.target.value)} className="w-48" aria-label="Filter by department">
              <option value="all">All departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          </div>
        }
      />

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-cin border border-rose/30 bg-rose/[0.06] px-4 py-3 text-[13px] font-semibold text-rose">
          <span>Couldn&apos;t refresh analytics: {error}</span>
          <Button size="sm" variant="ghost" onClick={load}><RefreshCw size={14} /> Retry</Button>
        </div>
      )}

      <div className={loading ? 'pointer-events-none space-y-6 opacity-60 transition-opacity' : 'space-y-6 transition-opacity'} aria-busy={loading}>
      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard icon={Users} value={kpis.totalEmployees} label="Employees" tone="cyan" />
        <StatCard icon={TrendingUp} value={`${kpis.avgProgress}%`} label="Avg progress" tone="violet" />
        <StatCard icon={GraduationCap} value={kpis.onPace} label="On pace" tone="teal" />
        <StatCard icon={AlertOctagon} value={kpis.atRisk} label="At risk" tone="rose" />
        <StatCard icon={Award} value={kpis.completedAll} label="Completed all" tone="amber" />
        <StatCard icon={Clock} value={kpis.overdueSections} label="Overdue sections" tone="rose" />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1 — Avg completion by course (horizontal) */}
        <ChartCard title="Average completion by course" subtitle="Mean % complete across employees" empty={completion.length === 0}>
          <BarChart data={completion} layout="vertical" margin={{ left: 8, right: 16 }}>
            <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
            <XAxis type="number" domain={[0, 100]} tick={tick} axisLine={false} tickLine={false} unit="%" />
            <YAxis type="category" dataKey="title" width={150} tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: 'rgba(56,182,255,0.06)' }} content={<ChartTooltip suffix="%" />} />
            <Bar dataKey="avg" name="Avg complete" fill={AURORA.cyan} radius={[0, 6, 6, 0]} barSize={16} />
          </BarChart>
        </ChartCard>

        {/* 2 — Enrollment funnel (stacked) */}
        <ChartCard title="Enrollment status by course" subtitle="Employees per course by stage" empty={funnel.length === 0}>
          <BarChart data={funnel} margin={{ left: -10, right: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="shortLabel" tick={tick} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: 'rgba(56,182,255,0.06)' }} content={<ChartTooltip />} />
            <Legend wrapperStyle={{ fontSize: 11, color: 'rgba(170,200,230,0.66)' }} />
            <Bar dataKey="completed" stackId="a" name="Completed" fill={SEMANTIC.completed} radius={[0, 0, 0, 0]} />
            <Bar dataKey="inProgress" stackId="a" name="In progress" fill={SEMANTIC.inProgress} />
            <Bar dataKey="notStarted" stackId="a" name="Not started" fill={SEMANTIC.notStarted} radius={[6, 6, 0, 0]} />
          </BarChart>
        </ChartCard>

        {/* 3 — Status donut */}
        <ChartCard title="Workforce status" subtitle="On pace vs at risk vs completed" empty={status.every((x) => x.value === 0)}>
          <PieChart>
            <Pie data={status} dataKey="value" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={3} stroke="none">
              {status.map((s) => <Cell key={s.key} fill={SEMANTIC[s.key]} />)}
            </Pie>
            <Tooltip content={<ChartTooltip />} />
            <Legend wrapperStyle={{ fontSize: 11, color: 'rgba(170,200,230,0.66)' }} />
          </PieChart>
        </ChartCard>

        {/* 4 — Department performance */}
        <ChartCard title="Department performance" subtitle="Avg progress & at-risk count by team" empty={depts.length === 0}>
          <BarChart data={depts} margin={{ left: -10, right: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="department" tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
            <YAxis tick={tick} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: 'rgba(56,182,255,0.06)' }} content={<ChartTooltip />} />
            <Legend wrapperStyle={{ fontSize: 11, color: 'rgba(170,200,230,0.66)' }} />
            <Bar dataKey="avg" name="Avg %" fill={AURORA.cyan} radius={[6, 6, 0, 0]} barSize={18} />
            <Bar dataKey="atRisk" name="At risk" fill={AURORA.rose} radius={[6, 6, 0, 0]} barSize={18} />
          </BarChart>
        </ChartCard>

        {/* 5 — Progress distribution */}
        <ChartCard title="Progress distribution" subtitle="Employees by overall completion band" empty={buckets.every((b) => b.count === 0)}>
          <BarChart data={buckets} margin={{ left: -10, right: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="bucket" tick={tick} axisLine={false} tickLine={false} unit="%" />
            <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: 'rgba(155,108,255,0.08)' }} content={<ChartTooltip />} />
            <Bar dataKey="count" name="Employees" fill={AURORA.violet} radius={[6, 6, 0, 0]} barSize={34} />
          </BarChart>
        </ChartCard>

        {/* 6 — Overdue by course */}
        <ChartCard title="Overdue sections by course" subtitle="Where teams are falling behind" empty={overdue.length === 0}>
          <BarChart data={overdue} margin={{ left: -10, right: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="shortLabel" tick={tick} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
            <Tooltip cursor={{ fill: 'rgba(255,71,120,0.08)' }} content={<ChartTooltip />} />
            <Bar dataKey="overdue" name="Overdue" fill={AURORA.rose} radius={[6, 6, 0, 0]} barSize={22} />
          </BarChart>
        </ChartCard>

        {/* 7 — Completion velocity (real, filter-reactive) */}
        <ChartCard title="Completion velocity" subtitle="Lessons completed per 7-day period (last 8 weeks)" empty={velo.every((v) => v.lessons === 0)}>
          <LineChart data={velo} margin={{ left: -10, right: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="week" tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
            <Tooltip content={<ChartTooltip />} />
            <Line type="monotone" dataKey="lessons" name="Lessons" stroke={AURORA.cyan} strokeWidth={2.5}
              dot={{ r: 3, fill: AURORA.cyan }} activeDot={{ r: 5 }} />
          </LineChart>
        </ChartCard>

        {/* 8 — Quiz pass rates (real, filter-reactive) */}
        <ChartCard title="Quiz pass rates" subtitle="First-time pass rate per quiz" empty={quiz.length === 0}>
          <BarChart data={quiz} margin={{ left: -10, right: 8 }}>
            <CartesianGrid vertical={false} stroke={GRID_STROKE} />
            <XAxis dataKey="quiz" tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
            <YAxis domain={[0, 100]} tick={tick} axisLine={false} tickLine={false} unit="%" />
            <Tooltip cursor={{ fill: 'rgba(0,220,160,0.08)' }} content={<ChartTooltip suffix="%" />} />
            <Bar dataKey="passRate" name="Pass rate" fill={AURORA.teal} radius={[6, 6, 0, 0]} barSize={40} />
          </BarChart>
        </ChartCard>
      </div>

      {/* Top at-risk */}
      <Card padding="none">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h3 className="font-display text-[15px] font-extrabold text-text">Top at-risk employees</h3>
          {employeeBasePath && (
            <Link href={employeeBasePath} className="text-[12px] font-extrabold text-cyan hover:underline">View all</Link>
          )}
        </div>
        {atRisk.length === 0 ? (
          <p className="px-5 py-6 text-center text-[13px] font-semibold text-text2">No one is at risk in this view. 🎉</p>
        ) : (
          <ul>
            {atRisk.map((r, i) => {
              const inner = (
                <>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-bold text-text">{r.name}</div>
                    <div className="text-[11.5px] font-semibold text-text3">{r.department} · {r.percent}% overall</div>
                  </div>
                  <Badge tone="rose">{r.overdue} overdue</Badge>
                  {employeeBasePath && <ChevronRight size={15} className="text-text3" />}
                </>
              );
              return (
                <li key={r.id} className={i < atRisk.length - 1 ? 'border-b border-border' : ''}>
                  {employeeBasePath ? (
                    <Link href={`${employeeBasePath}/${r.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-cyan-dimmer">
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 px-5 py-3">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      </div>
    </div>
  );
}
