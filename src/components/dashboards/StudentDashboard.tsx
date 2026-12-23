import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  CalendarDays,
  CreditCard,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  User,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../PortalShell.tsx';
import {
  AttendanceBar,
  FeedbackBanner,
  MetricStrip,
  PageHeader,
  SkeletonRows,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiFetch, formatCurrencyINR, formatDateShort } from '../../lib/api.ts';
import type { AnnouncementItem, AuthUser, HolidayItem, JobNotification } from '../../types.ts';

interface StudentDashboardData {
  profile: {
    student_id: number;
    roll_number: string;
    year_of_study: number;
    semester: number;
    section: string;
    admission_year: number;
    cgpa: number;
    guardian_name: string;
    guardian_phone: string;
    address: string;
    full_name: string;
    email: string;
    phone: string;
    avatar_url: string | null;
    department_code: string;
    department_name: string;
  };
  overallAttendance: {
    totalClasses: number;
    attendedClasses: number;
    absentClasses: number;
    percentage: number;
  };
  subjectAttendance: Array<{
    subject_id: number;
    code: string;
    title: string;
    credits: number;
    faculty_name: string;
    total_classes: number;
    present_count: number;
    excused_count: number;
    absent_count: number;
    attended_count: number;
    percentage: number;
  }>;
  fees: Array<{
    id: number;
    academic_term: string;
    tuition_fee: number;
    exam_fee: number;
    lab_fee: number;
    total_fee: number;
    amount_paid: number;
    balance_due: number;
    due_date: string;
    status: 'Paid' | 'Partial' | 'Pending';
    last_payment_date: string | null;
    receipt_no: string | null;
  }>;
  announcements: AnnouncementItem[];
  holidays: HolidayItem[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'attendance', label: 'My Attendance', icon: GraduationCap },
  { id: 'fees', label: 'Fee Details', icon: CreditCard },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'holidays', label: 'Holidays', icon: CalendarDays },
  { id: 'placements', label: 'Placement Drives', icon: Briefcase },
  { id: 'profile', label: 'My Profile', icon: User },
];

export function StudentDashboard({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [jobs, setJobs] = useState<JobNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [dash, jobsRes] = await Promise.all([
          apiFetch<StudentDashboardData>('/api/student/dashboard'),
          apiFetch<{ jobs: JobNotification[] }>('/api/common/jobs'),
        ]);
        if (!cancelled) {
          setData(dash);
          setJobs(jobsRes.jobs.filter((j) => j.status === 'Open'));
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load your student dashboard.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const primaryFee = data?.fees[0] ?? null;

  return (
    <PortalShell
      user={user}
      navItems={NAV_ITEMS}
      activeTab={tab}
      onTabChange={setTab}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        {error && <FeedbackBanner type="error" message={error} />}
        {loading && !data ? <SkeletonRows rows={6} /> : null}

        {data && tab === 'overview' && (
          <>
            <PageHeader
              title={`Welcome back, ${data.profile.full_name.split(' ')[0]}`}
              description={`Roll No. ${data.profile.roll_number} · ${data.profile.department_name} · Year ${data.profile.year_of_study}, Semester ${data.profile.semester}`}
            />

            <MetricStrip
              items={[
                {
                  label: 'Overall Attendance',
                  value: `${data.overallAttendance.percentage}%`,
                  detail: `${data.overallAttendance.attendedClasses} of ${data.overallAttendance.totalClasses} classes`,
                  tone:
                    data.overallAttendance.percentage >= 75
                      ? 'positive'
                      : 'danger',
                },
                {
                  label: 'Cumulative GPA',
                  value: data.profile.cgpa.toFixed(2),
                  detail: `Section ${data.profile.section} · Batch ${data.profile.admission_year}`,
                },
                {
                  label: 'Fee Balance Due',
                  value: formatCurrencyINR(primaryFee?.balance_due ?? 0),
                  detail: primaryFee ? `Status: ${primaryFee.status}` : 'No fee invoice',
                  tone:
                    (primaryFee?.balance_due ?? 0) === 0
                      ? 'positive'
                      : primaryFee?.status === 'Partial'
                        ? 'warning'
                        : 'danger',
                },
                {
                  label: 'Open Placement Drives',
                  value: jobs.length,
                  detail: 'Active campus recruiters',
                },
              ]}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Subject Attendance Summary */}
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Your Subject-wise Attendance</h2>
                  <button
                    type="button"
                    onClick={() => setTab('attendance')}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Detailed view
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.subjectAttendance.map((sub) => (
                    <div key={sub.subject_id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-700">{sub.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{sub.faculty_name}</span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 truncate mt-0.5">{sub.title}</div>
                      </div>
                      <div className="w-full sm:w-48 flex items-center gap-3 shrink-0">
                        <AttendanceBar percentage={sub.percentage} />
                        <span className="text-xs font-mono font-semibold tabular-nums w-12 text-right">
                          {sub.percentage}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Column: Latest Announcements & Fee Snapshot */}
              <div className="space-y-6">
                {primaryFee && (
                  <div className="bg-white border border-slate-200 rounded-lg p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900">Current Fee Status</h2>
                      <StatusText
                        label={primaryFee.status}
                        tone={
                          primaryFee.status === 'Paid'
                            ? 'positive'
                            : primaryFee.status === 'Partial'
                              ? 'warning'
                              : 'danger'
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{primaryFee.academic_term}</p>
                    <dl className="mt-4 space-y-2 text-xs">
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Total Fee</dt>
                        <dd className="font-mono text-slate-900 tabular-nums">{formatCurrencyINR(primaryFee.total_fee)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-500">Paid</dt>
                        <dd className="font-mono text-emerald-700 tabular-nums">{formatCurrencyINR(primaryFee.amount_paid)}</dd>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-slate-100 font-semibold">
                        <dt className="text-slate-900">Balance Due</dt>
                        <dd className="font-mono text-slate-900 tabular-nums">{formatCurrencyINR(primaryFee.balance_due)}</dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      onClick={() => setTab('fees')}
                      className="mt-4 w-full py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                    >
                      View Fee Breakdown
                    </button>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">Next Holidays</h2>
                    <button
                      type="button"
                      onClick={() => setTab('holidays')}
                      className="text-xs font-medium text-blue-700 hover:underline"
                    >
                      All
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {data.holidays.slice(0, 3).map((h) => (
                      <div key={h.id} className="px-5 py-3">
                        <div className="text-xs font-mono text-blue-700">{formatDateShort(h.holiday_date)}</div>
                        <div className="text-sm font-medium text-slate-900 mt-0.5">{h.title}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {data && tab === 'attendance' && (
          <>
            <PageHeader
              title="My Subject-wise Attendance"
              description={`Personal attendance ledger for ${data.profile.full_name} (${data.profile.roll_number}). Minimum 75% required per subject.`}
            />

            <MetricStrip
              items={[
                {
                  label: 'Overall Attendance',
                  value: `${data.overallAttendance.percentage}%`,
                  tone: data.overallAttendance.percentage >= 75 ? 'positive' : 'danger',
                },
                { label: 'Total Classes Held', value: data.overallAttendance.totalClasses },
                { label: 'Attended (incl. Excused)', value: data.overallAttendance.attendedClasses, tone: 'positive' },
                { label: 'Classes Missed', value: data.overallAttendance.absentClasses, tone: data.overallAttendance.absentClasses > 0 ? 'warning' : 'default' },
              ]}
            />

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Code</th>
                    <th className="px-5 py-3">Subject</th>
                    <th className="px-5 py-3">Faculty</th>
                    <th className="px-5 py-3 text-right">Present</th>
                    <th className="px-5 py-3 text-right">Excused</th>
                    <th className="px-5 py-3 text-right">Absent</th>
                    <th className="px-5 py-3 w-48">Percentage</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.subjectAttendance.map((s) => (
                    <tr key={s.subject_id}>
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-blue-700">{s.code}</td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{s.title}</td>
                      <td className="px-5 py-3.5 text-slate-600">{s.faculty_name}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-emerald-700">{s.present_count}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-amber-700">{s.excused_count}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-red-700">{s.absent_count}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <AttendanceBar percentage={s.percentage} />
                          <span className="text-xs font-mono font-semibold tabular-nums w-11 text-right">
                            {s.percentage}%
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusText
                          label={s.percentage >= 75 ? 'On Track' : 'Below 75%'}
                          tone={s.percentage >= 75 ? 'positive' : 'danger'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {data && tab === 'fees' && (
          <>
            <PageHeader
              title="My Fee Details"
              description={`Private fee statement for ${data.profile.full_name} (${data.profile.roll_number}). Only your own account records are visible.`}
            />

            <div className="space-y-5">
              {data.fees.map((fee) => (
                <div key={fee.id} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">{fee.academic_term}</h2>
                      <p className="text-xs text-slate-500">Due Date: {formatDateShort(fee.due_date)}</p>
                    </div>
                    <StatusText
                      label={`Payment Status: ${fee.status}`}
                      tone={fee.status === 'Paid' ? 'positive' : fee.status === 'Partial' ? 'warning' : 'danger'}
                    />
                  </div>
                  <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <dl className="space-y-2.5 text-sm">
                      <div className="flex justify-between">
                        <dt className="text-slate-600">Tuition Fee</dt>
                        <dd className="font-mono tabular-nums text-slate-900">{formatCurrencyINR(fee.tuition_fee)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-600">Laboratory Fee</dt>
                        <dd className="font-mono tabular-nums text-slate-900">{formatCurrencyINR(fee.lab_fee)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-600">Examination Fee</dt>
                        <dd className="font-mono tabular-nums text-slate-900">{formatCurrencyINR(fee.exam_fee)}</dd>
                      </div>
                      <div className="flex justify-between pt-2.5 border-t border-slate-200 font-semibold">
                        <dt className="text-slate-900">Total Billed</dt>
                        <dd className="font-mono tabular-nums text-slate-900">{formatCurrencyINR(fee.total_fee)}</dd>
                      </div>
                    </dl>

                    <dl className="space-y-2.5 text-sm md:border-l md:border-slate-100 md:pl-6">
                      <div className="flex justify-between">
                        <dt className="text-slate-600">Amount Paid</dt>
                        <dd className="font-mono tabular-nums font-semibold text-emerald-700">
                          {formatCurrencyINR(fee.amount_paid)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-600">Pending Balance</dt>
                        <dd className={`font-mono tabular-nums font-semibold ${fee.balance_due > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                          {formatCurrencyINR(fee.balance_due)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-600">Last Receipt No.</dt>
                        <dd className="font-mono text-xs text-slate-800">{fee.receipt_no ?? 'Pending payment'}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-slate-600">Last Payment Date</dt>
                        <dd className="font-mono text-xs text-slate-800">{formatDateShort(fee.last_payment_date)}</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {data && tab === 'announcements' && (
          <>
            <PageHeader
              title="College Announcements"
              description="Official circulars from your department, Administrative Office, and Placement Cell."
            />
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {data.announcements.map((ann) => (
                <article key={ann.id} className="p-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-blue-700">{ann.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateShort(ann.created_at)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ann.author_name}</span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                    {ann.is_pinned ? '[Pinned] ' : ''}{ann.title}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600 leading-relaxed max-w-3xl">{ann.body}</p>
                </article>
              ))}
            </div>
          </>
        )}

        {data && tab === 'holidays' && (
          <>
            <PageHeader
              title="Holiday Notifications"
              description="Declared academic breaks, national holidays, and exam preparation days."
            />
            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Holiday</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.holidays.map((h) => (
                    <tr key={h.id}>
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                        {formatDateShort(h.holiday_date)}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{h.title}</td>
                      <td className="px-5 py-3.5 text-slate-600">{h.holiday_type}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">{h.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {data && tab === 'placements' && (
          <>
            <PageHeader
              title="Placement Drives"
              description="Active campus recruitment notices with eligibility checked against your department and CGPA."
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {jobs.map((job) => {
                const depts = job.eligible_departments.split(',').map((d) => d.trim().toUpperCase());
                const isEligible =
                  depts.includes(data.profile.department_code) && data.profile.cgpa >= job.min_cgpa;
                return (
                  <article key={job.id} className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-medium text-blue-700">{job.company_sector}</span>
                        <StatusText
                          label={isEligible ? 'Eligible' : 'Not Eligible'}
                          tone={isEligible ? 'positive' : 'muted'}
                        />
                      </div>
                      <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900">
                        {job.company_name}
                      </h3>
                      <p className="text-sm font-medium text-slate-700">
                        {job.job_role} · <span className="font-mono text-slate-900">{job.package_lpa}</span>
                      </p>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">{job.description}</p>
                    </div>
                    <div className="pt-3.5 border-t border-slate-100 space-y-1 text-xs text-slate-600">
                      <div><strong className="font-medium text-slate-800">Eligibility:</strong> {job.eligibility_criteria}</div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
                        <span>Min CGPA: <span className="font-mono text-slate-900">{job.min_cgpa}</span></span>
                        <span>Depts: <span className="font-mono text-slate-900">{job.eligible_departments}</span></span>
                        <span>Deadline: <span className="font-mono text-slate-900">{formatDateShort(job.deadline)}</span></span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {data && tab === 'profile' && (
          <>
            <PageHeader
              title="Personal Profile"
              description="Your verified student record on file with the institute."
            />
            <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-3xl">
              <div className="flex items-center gap-4 pb-6 border-b border-slate-100">
                {data.profile.avatar_url ? (
                  <img
                    src={data.profile.avatar_url}
                    alt={data.profile.full_name}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-full object-cover border border-slate-200"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center font-semibold text-lg">
                    {data.profile.full_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">{data.profile.full_name}</h2>
                  <p className="text-sm text-slate-600 font-mono">{data.profile.roll_number}</p>
                </div>
              </div>

              <dl className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Department</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{data.profile.department_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Year &amp; Semester</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">Year {data.profile.year_of_study} · Semester {data.profile.semester} (Section {data.profile.section})</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">College Email</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{data.profile.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Contact Phone</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">{data.profile.phone}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Guardian Name</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{data.profile.guardian_name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Guardian Contact</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">{data.profile.guardian_phone}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Residential Address</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">{data.profile.address}</dd>
                </div>
              </dl>
            </div>
          </>
        )}
      </div>
    </PortalShell>
  );
}
