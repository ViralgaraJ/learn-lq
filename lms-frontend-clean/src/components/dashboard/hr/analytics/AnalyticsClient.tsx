'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  AlertOctagon, AlertTriangle, Award, Building2, CheckCircle2, ChevronRight, Clock, Download, GraduationCap,
  Lightbulb, RefreshCw, TrendingDown, TrendingUp, Users,
} from 'lucide-react';

import { Badge, Button, Card, PageHeader, ProgressBar, Select, StatCard } from '@/components/ui';
import { analyticsApi, type CompanyRow } from '@/lib/services';
import type { AnalyticsBundle } from '@/data/analytics';
import { cn, csvCell, localDateString } from '@/lib/utils';
import { AURORA, GRID_STROKE, SEMANTIC, tick } from './theme';
import { BarList } from './BarList';
import { ChartCard } from './ChartCard';
import { ChartTooltip } from './ChartTooltip';
import { useCompactCharts } from './useCompactCharts';

/** One company + department that has employees: the company/department filter options. */
export interface FilterEmployee {
  companyId?: string;
  companyName?: string;
  department: string | null;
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
  /** Base path for course drill-down links (e.g. `/dashboard/hr/courses`); omit to render non-clickable rows. */
  courseBasePath?: string;
  /** Admin only: per-company headline numbers for benchmarking. */
  companyRows?: CompanyRow[];
  /** Department `initial` was fetched for (a dashboard link); the filter starts on it. */
  initialDepartment?: string;
  /** Scroll to this section on arrival (a dashboard link). */
  focus?: 'at-risk';
}

const WEEK_OPTIONS = [4, 8, 12, 26];
const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const tone = (p: number) => (p >= 70 ? 'text-teal' : p >= 40 ? 'text-amber' : 'text-rose');

interface Insight { tone: 'good' | 'warn' | 'bad'; text: string }

/** Plain-language takeaways derived from the numbers on the page. */
function buildInsights(d: AnalyticsBundle): Insight[] {
  const out: Insight[] = [];
  const total = d.org.totalEmployees;
  if (total === 0) return out;

  const healthy = d.org.onPace + d.org.completedAll;
  const riskPct = pct(d.org.atRisk, total);
  out.push({
    tone: riskPct >= 25 ? 'bad' : riskPct >= 10 ? 'warn' : 'good',
    text: `${pct(healthy, total)}% of employees are on pace or finished; ${plural(d.org.atRisk, 'employee')} (${riskPct}%) ${d.org.atRisk === 1 ? 'is' : 'are'} at risk.`,
  });

  if (d.byCourse.length > 1) {
    const sorted = [...d.byCourse].sort((a, b) => b.avg - a.avg);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];
    out.push({ tone: 'good', text: `${best.title} leads with ${best.avg}% average completion.` });
    if (worst.avg < 50) out.push({ tone: 'warn', text: `${worst.title} is the weakest series at ${worst.avg}% average completion.` });
  }

  const worstOverdue = [...d.overdue].sort((a, b) => b.overdue - a.overdue)[0];
  if (worstOverdue && worstOverdue.overdue > 0) {
    out.push({ tone: 'bad', text: `${worstOverdue.title} has the most overdue lessons (${worstOverdue.overdue}), which is where teams are falling behind.` });
  }

  const depts = d.byDepartment.filter((x) => x.headcount > 0);
  if (depts.length > 1) {
    const sorted = [...depts].sort((a, b) => b.avg - a.avg);
    const top = sorted[0];
    const low = sorted[sorted.length - 1];
    out.push({ tone: 'good', text: `${top.department} is the strongest team at ${top.avg}% average progress.` });
    if (low.atRisk > 0) out.push({ tone: 'warn', text: `${low.department} trails at ${low.avg}% with ${plural(low.atRisk, 'employee')} at risk.` });
  }

  const lowQuiz = [...d.quizStats].sort((a, b) => a.passRate - b.passRate)[0];
  if (lowQuiz && lowQuiz.passRate < 70) {
    out.push({ tone: 'warn', text: `“${lowQuiz.quiz}” is passed first time by only ${lowQuiz.passRate}% of employees. Review its questions or lesson video.` });
  }

  const v = d.velocity;
  if (v.length >= 4) {
    const half = Math.floor(v.length / 2);
    const recent = v.slice(-half).reduce((n, x) => n + x.lessons, 0);
    const earlier = v.slice(-half * 2, -half).reduce((n, x) => n + x.lessons, 0);
    if (earlier > 0) {
      const change = Math.round(((recent - earlier) / earlier) * 100);
      if (Math.abs(change) >= 10) {
        out.push({
          tone: change > 0 ? 'good' : 'warn',
          text: `Lesson completions are ${change > 0 ? 'up' : 'down'} ${Math.abs(change)}% over the last ${half} weeks compared with the ${half} before.`,
        });
      }
    }
  }
  return out;
}

function exportCsv(d: AnalyticsBundle, label: string) {
  const esc = csvCell;
  const lines: string[] = [];
  const section = (title: string, head: string[], rows: (string | number)[][]) => {
    lines.push(esc(title));
    lines.push(head.map(esc).join(','));
    rows.forEach((r) => lines.push(r.map(esc).join(',')));
    lines.push('');
  };
  section('Summary', ['Scope', 'Employees', 'Avg progress %', 'On pace', 'At risk', 'Completed all', 'Overdue lessons'],
    [[label, d.org.totalEmployees, d.org.avgProgress, d.org.onPace, d.org.atRisk, d.org.completedAll, d.org.overdueSections]]);
  section('Series', ['Series', 'Avg completion %', 'Completed', 'In progress', 'Not started', 'Overdue lessons'],
    d.byCourse.map((c) => {
      const f = d.funnel.find((x) => x.slug === c.slug);
      return [c.title, c.avg, f?.completed ?? 0, f?.inProgress ?? 0, f?.notStarted ?? 0, d.overdue.find((x) => x.slug === c.slug)?.overdue ?? 0];
    }));
  section('Departments', ['Department', 'Headcount', 'Avg progress %', 'At risk'],
    d.byDepartment.map((x) => [x.department, x.headcount, x.avg, x.atRisk]));
  section('Quizzes', ['Quiz', 'First-time pass rate %', 'Avg attempts'], d.quizStats.map((q) => [q.quiz, q.passRate, q.avgAttempts]));
  section('At-risk employees', ['Name', 'Department', 'Overdue lessons', 'Overall %'],
    d.atRisk.map((r) => [r.name, r.department, r.overdue, r.percent]));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `analytics-${localDateString()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const INSIGHT_STYLE = {
  good: { Icon: CheckCircle2, cls: 'text-teal' },
  warn: { Icon: AlertTriangle, cls: 'text-amber' },
  bad: { Icon: TrendingDown, cls: 'text-rose' },
} as const;

function TableCard({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h3 className="font-display text-[15px] font-extrabold text-text">{title}</h3>
          {subtitle && <p className="mt-0.5 text-[12px] font-medium text-text3">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </Card>
  );
}

const TH = 'px-5 py-3 text-left text-[11px] font-extrabold uppercase tracking-wider text-text3';

export function AnalyticsClient({
  initial, roster, showCompanyFilter = false, employeeBasePath, courseBasePath, companyRows, initialDepartment, focus,
}: AnalyticsClientProps) {
  const router = useRouter();
  const small = useCompactCharts();
  const [dept, setDept] = useState<string>(initialDepartment ?? 'all');
  const [company, setCompany] = useState<string>('all');
  const [weeks, setWeeks] = useState<number>(8);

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
        .filter((d): d is string => !!d),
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
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const reqId = useRef(0);
  const firstRun = useRef(true);

  useEffect(() => { setUpdatedAt(new Date()); }, []);

  const atRiskRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus === 'at-risk') atRiskRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focus]);

  const load = useCallback(() => {
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    analyticsApi
      .bundle({
        companyId: company === 'all' ? undefined : company,
        department: dept === 'all' ? undefined : dept,
        weeks,
      })
      .then((d) => { if (id === reqId.current) { setData(d); setUpdatedAt(new Date()); } })
      .catch((e: unknown) => {
        if (id === reqId.current) setError(e instanceof Error ? e.message : 'Failed to load analytics');
      })
      .finally(() => { if (id === reqId.current) setLoading(false); });
  }, [company, dept, weeks]);

  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; }
    load();
  }, [load]);

  const { org: kpis, byCourse: completion, funnel, status, byDepartment: depts, distribution: buckets,
    overdue, velocity: velo, quizStats: quiz, atRisk } = data;

  const insights = useMemo(() => buildInsights(data), [data]);
  const scopeLabel = company === 'all'
    ? (showCompanyFilter ? 'All companies' : companies[0]?.name ?? 'your company')
    : companies.find((c) => c.id === company)?.name ?? '';
  const total = kpis.totalEmployees;
  const empty = total === 0;

  return (
    <div className="space-y-6 py-1">
      <PageHeader
        // Phones: the filters fill the width in two columns instead of ragged rows.
        className="[&>div:last-child]:max-sm:w-full"
        title="Analytics"
        subtitle={`Learning health for ${scopeLabel}${dept !== 'all' ? ` · ${dept}` : ''}: completion, risk and team performance.`}
        actions={
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
            {showCompanyFilter && companies.length > 1 && (
              <Select value={company} onChange={(e) => changeCompany(e.target.value)} className="w-full sm:w-44" aria-label="Filter by company">
                <option value="all">All companies</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
            <Select value={dept} onChange={(e) => setDept(e.target.value)} className="w-full sm:w-48" aria-label="Filter by department">
              <option value="all">All departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
            <Select value={String(weeks)} onChange={(e) => setWeeks(Number(e.target.value))} className="col-span-2 w-full sm:w-40" aria-label="Trend window">
              {WEEK_OPTIONS.map((w) => <option key={w} value={w}>Last {w} weeks</option>)}
            </Select>
            <Button variant="secondary" onClick={load} disabled={loading} title="Refresh from the database">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh
            </Button>
            <Button variant="secondary" onClick={() => exportCsv(data, `${scopeLabel}${dept !== 'all' ? ` / ${dept}` : ''}`)} disabled={empty}>
              <Download size={15} /> Export
            </Button>
          </div>
        }
      />

      {updatedAt && (
        <p className="-mt-3 text-[11.5px] font-semibold text-text3">
          Live from the database · updated {updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </p>
      )}

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-cin border border-rose/30 bg-rose/[0.06] px-4 py-3 text-[13px] font-semibold text-rose">
          <span>Couldn&apos;t refresh analytics: {error}</span>
          <Button size="sm" variant="ghost" onClick={load}><RefreshCw size={14} /> Retry</Button>
        </div>
      )}

      <div className={loading ? 'pointer-events-none space-y-6 opacity-60 transition-opacity' : 'space-y-6 transition-opacity'} aria-busy={loading}>
        {/* KPI strip */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
          <StatCard icon={Users} value={total} label="Employees" tone="cyan"
            hint={kpis.notActive ? `${kpis.notActive} invited or inactive` : dept === 'all' ? scopeLabel : dept} />
          <StatCard icon={TrendingUp} value={`${kpis.avgProgress}%`} label="Avg progress" tone="violet" hint={`Across ${completion.length} series`} />
          <StatCard icon={GraduationCap} value={kpis.onPace} label="On pace" tone="teal" hint={`${pct(kpis.onPace, total)}% of employees`} />
          <StatCard icon={AlertOctagon} value={kpis.atRisk} label="At risk" tone="rose" hint={`${pct(kpis.atRisk, total)}% of employees`} />
          <StatCard icon={Award} value={kpis.completedAll} label="Completed all" tone="amber" hint={`${pct(kpis.completedAll, total)}% of employees`} />
          <StatCard icon={Clock} value={kpis.overdueSections} label="Overdue lessons" tone="rose"
            hint={total ? `${(kpis.overdueSections / total).toFixed(1)} per employee` : undefined} />
        </div>

        {empty ? (
          <Card padding="lg" className="py-14 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-cin border border-border bg-cyan-dimmer text-text3"><Users size={22} /></span>
            <p className="font-display text-[15px] font-extrabold text-text">No employees in this selection</p>
            <p className="mt-1 text-[12.5px] font-medium text-text3">Pick a different company or department, or add employees first.</p>
          </Card>
        ) : (
          <>
            {/* Insights */}
            {insights.length > 0 && (
              <Card padding="lg">
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-cin bg-amber/10 text-amber"><Lightbulb size={16} /></span>
                  <h3 className="font-display text-[15px] font-extrabold text-text">Key insights</h3>
                </div>
                <ul className="grid grid-cols-1 gap-x-8 gap-y-2.5 lg:grid-cols-2">
                  {insights.map((i, idx) => {
                    const { Icon, cls } = INSIGHT_STYLE[i.tone];
                    return (
                      <li key={idx} className="flex gap-2.5 text-[13px] font-medium leading-relaxed text-text2">
                        <Icon size={15} className={cn('mt-0.5 shrink-0', cls)} />
                        <span>{i.text}</span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}

            {/* Company benchmarking (admin, all companies) */}
            {companyRows && companyRows.length > 0 && company === 'all' && dept === 'all' && (
              <TableCard title="Company benchmarking" subtitle="Compare companies side by side. Select one to drill in.">
                <table className="w-full min-w-[760px] border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-cyan/[0.02]">
                      {['Company', 'Employees', 'Avg progress', 'On pace', 'At risk', 'Completed all', 'Overdue', ''].map((h, i) => (
                        <th key={i} className={cn(TH, i >= 1 && i !== 2 && i !== 7 && 'text-right')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...companyRows].sort((a, b) => b.avgProgress - a.avgProgress).map((c) => (
                      <tr key={c.id} onClick={() => changeCompany(c.id)}
                        className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 items-center justify-center rounded-cin bg-cyan/10 text-cyan"><Building2 size={15} /></span>
                            <div>
                              <div className="text-[13.5px] font-bold text-text">{c.name}</div>
                              {!c.active && <Badge tone="neutral">Inactive</Badge>}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{c.employees}</td>
                        <td className="px-5 py-3.5">
                          {c.employees === 0 ? <span className="text-[12px] font-semibold text-text3">—</span> : (
                            <div className="flex w-40 items-center gap-2.5">
                              <ProgressBar value={c.avgProgress} className="flex-1" />
                              <span className={cn('w-9 text-right text-[12px] font-bold tabular-nums', tone(c.avgProgress))}>{c.avgProgress}%</span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{c.onPace}</td>
                        <td className="px-5 py-3.5 text-right">{c.atRisk > 0 ? <Badge tone="rose">{c.atRisk}</Badge> : <span className="text-[12px] font-semibold text-text3">0</span>}</td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{c.completedAll}</td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{c.overdueSections}</td>
                        <td className="px-5 py-3.5 text-right text-text3"><ChevronRight size={16} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableCard>
            )}

            {/* Charts */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <ChartCard title="Completion velocity" subtitle={`Lessons completed per week (last ${weeks} weeks)`} empty={velo.every((v) => v.lessons === 0)}>
                <LineChart data={velo} margin={{ left: -10, right: 8 }}>
                  <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                  <XAxis dataKey="week" tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={small ? 14 : 5} />
                  <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Line type="monotone" dataKey="lessons" name="Lessons" stroke={AURORA.cyan} strokeWidth={2.5}
                    dot={{ r: 3, fill: AURORA.cyan }} activeDot={{ r: 5 }} />
                </LineChart>
              </ChartCard>

              <ChartCard title="Workforce status" subtitle="On pace vs at risk vs completed" empty={status.every((x) => x.value === 0)}>
                <PieChart>
                  <Pie data={status} dataKey="value" nameKey="name" innerRadius={small ? 50 : 60} outerRadius={small ? 80 : 95} paddingAngle={3} stroke="none">
                    {status.map((s) => <Cell key={s.key} fill={SEMANTIC[s.key]} />)}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11, color: 'rgba(170,200,230,0.66)' }} />
                </PieChart>
              </ChartCard>

              <ChartCard title="Average completion by series" subtitle="Mean % complete across employees" empty={completion.length === 0}
                compact={<BarList label="Average completion by series" color={AURORA.cyan}
                  rows={completion.map((c) => ({ key: c.slug, label: c.title, value: c.avg }))} />}>
                <BarChart data={completion} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
                  <XAxis type="number" domain={[0, 100]} tick={tick} axisLine={false} tickLine={false} unit="%" />
                  <YAxis type="category" dataKey="title" width={150} tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(56,182,255,0.06)' }} content={<ChartTooltip suffix="%" />} />
                  <Bar dataKey="avg" name="Avg complete" fill={AURORA.cyan} radius={[0, 6, 6, 0]} barSize={16} />
                </BarChart>
              </ChartCard>

              <ChartCard title="Enrollment status by series" subtitle="Employees per series by stage, in phase order" empty={funnel.length === 0}>
                <BarChart data={funnel} margin={{ left: -10, right: 8 }}>
                  <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                  {/* Phones: "P1".."P7" so every phase fits; the tooltip names the series. */}
                  <XAxis dataKey="shortLabel" tick={tick} axisLine={false} tickLine={false} interval={small ? 0 : 'preserveEnd'}
                    tickFormatter={(v: string) => (small ? v : `Phase ${v.replace(/^P/, '')}`)} />
                  <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(56,182,255,0.06)' }}
                    content={<ChartTooltip labelFormatter={(l) => funnel.find((f) => f.shortLabel === l)?.title ?? l} />} />
                  <Legend wrapperStyle={{ fontSize: 11, color: 'rgba(170,200,230,0.66)' }} />
                  <Bar dataKey="completed" stackId="a" name="Completed" fill={SEMANTIC.completed} />
                  <Bar dataKey="inProgress" stackId="a" name="In progress" fill={SEMANTIC.inProgress} />
                  <Bar dataKey="notStarted" stackId="a" name="Not started" fill={SEMANTIC.notStarted} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ChartCard>

              <ChartCard title="Progress distribution" subtitle="Employees by overall completion band" empty={buckets.every((b) => b.count === 0)}>
                <BarChart data={buckets} margin={{ left: -10, right: 8 }}>
                  <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                  <XAxis dataKey="bucket" tick={tick} axisLine={false} tickLine={false} unit="%" />
                  <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'rgba(155,108,255,0.08)' }} content={<ChartTooltip />} />
                  <Bar dataKey="count" name="Employees" fill={AURORA.violet} radius={[6, 6, 0, 0]} barSize={34} />
                </BarChart>
              </ChartCard>

              <ChartCard title="Quiz first-attempt pass rates" subtitle="Share of employees who passed on their first try, per quiz" empty={quiz.length === 0}
                compact={<BarList label="Quiz first-attempt pass rates" color={AURORA.teal}
                  rows={quiz.map((q, i) => ({ key: `${i}-${q.quiz}`, label: q.quiz, value: q.passRate }))} />}>
                <BarChart data={quiz} layout="vertical" margin={{ left: 4, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
                  <XAxis type="number" domain={[0, 100]} tick={tick} axisLine={false} tickLine={false} unit="%" />
                  <YAxis type="category" dataKey="quiz" width={150} tick={{ ...tick, fontSize: 10 }} axisLine={false} tickLine={false} interval={0} />
                  <Tooltip cursor={{ fill: 'rgba(0,220,160,0.08)' }} content={<ChartTooltip suffix="%" />} />
                  <Bar dataKey="passRate" name="First-attempt pass rate" fill={AURORA.teal} radius={[0, 6, 6, 0]} barSize={14} />
                </BarChart>
              </ChartCard>
            </div>

            {/* Course scorecard */}
            <TableCard title="Series scorecard" subtitle="How every series is performing in this view">
              <table className="w-full min-w-[820px] border-collapse">
                <thead>
                  <tr className="border-b border-border bg-cyan/[0.02]">
                    {['Series', 'Avg completion', 'Completed', 'In progress', 'Not started', 'Overdue lessons', ''].map((h, i) => (
                      <th key={h} className={cn(TH, i >= 2 && i !== 6 && 'text-right')}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {completion.length === 0 ? (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-sm font-semibold text-text3">No series data for this selection.</td></tr>
                  ) : completion.map((c) => {
                    const f = funnel.find((x) => x.slug === c.slug);
                    const od = overdue.find((x) => x.slug === c.slug)?.overdue ?? 0;
                    const row = (
                      <>
                        <td className="px-5 py-3.5"><div className="text-[13.5px] font-bold text-text">{c.title}</div><div className="text-[11px] font-extrabold uppercase tracking-wider text-text3">{c.shortLabel}</div></td>
                        <td className="px-5 py-3.5">
                          <div className="flex w-44 items-center gap-2.5">
                            <ProgressBar value={c.avg} className="flex-1" />
                            <span className={cn('w-9 text-right text-[12px] font-bold tabular-nums', tone(c.avg))}>{c.avg}%</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-teal">{f?.completed ?? 0}</td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{f?.inProgress ?? 0}</td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text3">{f?.notStarted ?? 0}</td>
                        <td className="px-5 py-3.5 text-right">{od > 0 ? <Badge tone="rose">{od}</Badge> : <span className="text-[12px] font-semibold text-text3">0</span>}</td>
                        <td className="px-5 py-3.5 text-right text-text3">{courseBasePath && <ChevronRight size={16} />}</td>
                      </>
                    );
                    return courseBasePath ? (
                      <tr
                        key={c.slug}
                        tabIndex={0}
                        onClick={() => router.push(`${courseBasePath}/${c.slug}`)}
                        onKeyDown={(e) => { if (e.key === 'Enter') router.push(`${courseBasePath}/${c.slug}`); }}
                        className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none"
                      >
                        {row}
                      </tr>
                    ) : (
                      <tr key={c.slug} className="border-b border-border last:border-0">{row}</tr>
                    );
                  })}
                </tbody>
              </table>
            </TableCard>

            {/* Department scorecard */}
            {depts.length > 0 && (
              <TableCard title="Department scorecard" subtitle="Team-level progress and risk">
                <table className="w-full min-w-[680px] border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-cyan/[0.02]">
                      {['Department', 'Employees', 'Avg progress', 'At risk', 'At-risk share'].map((h, i) => (
                        <th key={h} className={cn(TH, (i === 1 || i === 3 || i === 4) && 'text-right')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...depts].sort((a, b) => b.avg - a.avg).map((x) => (
                      <tr key={x.department} className="border-b border-border last:border-0">
                        <td className="px-5 py-3.5 text-[13.5px] font-bold text-text">{x.department}</td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text">{x.headcount}</td>
                        <td className="px-5 py-3.5">
                          <div className="flex w-44 items-center gap-2.5">
                            <ProgressBar value={x.avg} className="flex-1" />
                            <span className={cn('w-9 text-right text-[12px] font-bold tabular-nums', tone(x.avg))}>{x.avg}%</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right">{x.atRisk > 0 ? <Badge tone="rose">{x.atRisk}</Badge> : <span className="text-[12px] font-semibold text-text3">0</span>}</td>
                        <td className="px-5 py-3.5 text-right text-[13px] font-bold tabular-nums text-text2">{pct(x.atRisk, x.headcount)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableCard>
            )}

            {/* Top at-risk */}
            <div ref={atRiskRef} id="at-risk" className="scroll-mt-24">
            <TableCard
              title="Employees at risk"
              subtitle="Ranked by overdue lessons"
              action={employeeBasePath ? <Link href={employeeBasePath} className="text-[12px] font-extrabold text-cyan hover:underline">View all</Link> : undefined}
            >
              {atRisk.length === 0 ? (
                <p className="px-5 py-8 text-center text-[13px] font-semibold text-text2">No one is at risk in this view. 🎉</p>
              ) : (
                <table className="w-full min-w-[640px] border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-cyan/[0.02]">
                      {['Employee', 'Department', 'Overall progress', 'Overdue lessons', ''].map((h, i) => (
                        <th key={i} className={cn(TH, i === 3 && 'text-right')}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {atRisk.map((r) => {
                      const row = (
                        <>
                          <td className="px-5 py-3.5 text-[13.5px] font-bold text-text">{r.name}</td>
                          <td className="px-5 py-3.5 text-[13px] font-semibold text-text2">{r.department}</td>
                          <td className="px-5 py-3.5">
                            <div className="flex w-40 items-center gap-2.5">
                              <ProgressBar value={r.percent} className="flex-1" />
                              <span className="w-9 text-right text-[12px] font-bold tabular-nums text-text2">{r.percent}%</span>
                            </div>
                          </td>
                          <td className="px-5 py-3.5 text-right"><Badge tone="rose">{r.overdue} overdue</Badge></td>
                          <td className="px-5 py-3.5 text-right text-text3">{employeeBasePath && <ChevronRight size={16} />}</td>
                        </>
                      );
                      return employeeBasePath ? (
                        <tr
                          key={r.id}
                          tabIndex={0}
                          onClick={() => router.push(`${employeeBasePath}/${r.id}`)}
                          onKeyDown={(e) => { if (e.key === 'Enter') router.push(`${employeeBasePath}/${r.id}`); }}
                          className="cursor-pointer border-b border-border transition-colors last:border-0 hover:bg-cyan-dimmer focus-visible:bg-cyan-dimmer focus-visible:outline-none"
                        >
                          {row}
                        </tr>
                      ) : (
                        <tr key={r.id} className="border-b border-border last:border-0">{row}</tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </TableCard>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
