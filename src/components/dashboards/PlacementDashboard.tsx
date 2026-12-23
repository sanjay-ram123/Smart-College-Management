import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Building,
  LayoutDashboard,
  Megaphone,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../PortalShell.tsx';
import {
  EmptyState,
  FeedbackBanner,
  MetricStrip,
  ModalDialog,
  PageHeader,
  SkeletonRows,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiFetch, formatDateShort } from '../../lib/api.ts';
import type { AnnouncementItem, AuthUser, JobNotification } from '../../types.ts';

interface PlacementOverview {
  metrics: {
    totalDrives: number;
    openDrives: number;
    companiesCount: number;
    totalStudents: number;
  };
  jobs: JobNotification[];
  announcements: AnnouncementItem[];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'jobs', label: 'Job Notifications', icon: Briefcase },
  { id: 'companies', label: 'Companies', icon: Building },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
];

export function PlacementDashboard({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState<PlacementOverview | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Open' | 'Closed'>('ALL');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [newJob, setNewJob] = useState({
    companyName: '',
    companySector: 'Enterprise Software',
    jobRole: '',
    packageLpa: '',
    location: 'Bengaluru · Hybrid',
    description: '',
    eligibilityCriteria: '',
    minCgpa: '7.0',
    eligibleDepartments: 'CSE, ECE',
    deadline: '2027-02-15',
  });

  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [newAnn, setNewAnn] = useState({ title: '', body: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<PlacementOverview>('/api/placement/overview');
      setData(res);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Unable to load placement data.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handlePublishJob(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/placement/jobs', {
        method: 'POST',
        body: JSON.stringify({
          ...newJob,
          minCgpa: Number(newJob.minCgpa) || 6.0,
        }),
      });
      setJobModalOpen(false);
      setNewJob({
        companyName: '',
        companySector: 'Enterprise Software',
        jobRole: '',
        packageLpa: '',
        location: 'Bengaluru · Hybrid',
        description: '',
        eligibilityCriteria: '',
        minCgpa: '7.0',
        eligibleDepartments: 'CSE, ECE',
        deadline: '2027-02-15',
      });
      setFeedback({ type: 'success', message: 'Job notification published to student portals.' });
      loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not publish job.' });
    }
  }

  async function toggleJobStatus(job: JobNotification) {
    const nextStatus = job.status === 'Open' ? 'Closed' : 'Open';
    try {
      await apiFetch(`/api/placement/jobs/${job.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback({ type: 'success', message: `${job.company_name} marked as ${nextStatus}.` });
      loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Update failed.' });
    }
  }

  async function deleteJob(job: JobNotification) {
    try {
      await apiFetch(`/api/placement/jobs/${job.id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', message: `Removed ${job.company_name} drive.` });
      loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Delete failed.' });
    }
  }

  async function handlePublishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/placement/announcements', {
        method: 'POST',
        body: JSON.stringify(newAnn),
      });
      setAnnModalOpen(false);
      setNewAnn({ title: '', body: '' });
      setFeedback({ type: 'success', message: 'Placement announcement published.' });
      loadData();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not publish announcement.' });
    }
  }

  const filteredJobs = (data?.jobs ?? []).filter((job) => {
    if (statusFilter !== 'ALL' && job.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      job.company_name.toLowerCase().includes(q) ||
      job.job_role.toLowerCase().includes(q) ||
      job.eligible_departments.toLowerCase().includes(q)
    );
  });

  return (
    <PortalShell
      user={user}
      navItems={NAV_ITEMS}
      activeTab={tab}
      onTabChange={setTab}
      onLogout={onLogout}
    >
      <div className="space-y-6">
        {feedback && (
          <FeedbackBanner
            type={feedback.type}
            message={feedback.message}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {loading && !data ? <SkeletonRows rows={5} /> : null}

        {data && tab === 'overview' && (
          <>
            <PageHeader
              title="Placement Office Overview"
              description="Manage campus recruitment drives, eligibility criteria, deadlines, and student notices."
              actions={
                <button
                  type="button"
                  onClick={() => setJobModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Publish Job Notification
                </button>
              }
            />

            <MetricStrip
              items={[
                { label: 'Active Drives', value: data.metrics.openDrives, detail: 'Currently accepting applications', tone: 'positive' },
                { label: 'Total Drives Listed', value: data.metrics.totalDrives, detail: 'Season 2026–27' },
                { label: 'Partner Companies', value: data.metrics.companiesCount, detail: 'Across software & hardware' },
                { label: 'Total Student Pool', value: data.metrics.totalStudents, detail: 'Eligible cohorts tracked' },
              ]}
            />

            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Active &amp; Recent Drives</h2>
                <button
                  type="button"
                  onClick={() => setTab('jobs')}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  Manage all drives
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Company</th>
                      <th className="px-5 py-3">Role</th>
                      <th className="px-5 py-3">Package</th>
                      <th className="px-5 py-3">Eligible Depts</th>
                      <th className="px-5 py-3 text-right">Eligible Count</th>
                      <th className="px-5 py-3">Deadline</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.jobs.map((job) => (
                      <tr key={job.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-medium text-slate-900">{job.company_name}</td>
                        <td className="px-5 py-3.5 text-slate-700">{job.job_role}</td>
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">{job.package_lpa}</td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{job.eligible_departments} (≥{job.min_cgpa})</td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-800">{job.eligible_count ?? 0}</td>
                        <td className="px-5 py-3.5 font-mono text-xs text-slate-600 whitespace-nowrap">{formatDateShort(job.deadline)}</td>
                        <td className="px-5 py-3.5">
                          <StatusText label={job.status} tone={job.status === 'Open' ? 'positive' : 'muted'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {data && (tab === 'jobs' || tab === 'companies') && (
          <>
            <PageHeader
              title={tab === 'companies' ? 'Recruiting Companies' : 'Job Notifications'}
              description="Publish new drives, update application statuses, and review full eligibility requirements."
              actions={
                <button
                  type="button"
                  onClick={() => setJobModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  New Drive
                </button>
              }
            />

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="inline-flex p-1 bg-slate-200/70 rounded-lg gap-1 self-start">
                {(['ALL', 'Open', 'Closed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'All Drives' : st}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search company, role, or dept..."
                  className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {filteredJobs.length === 0 ? (
              <EmptyState
                title="No matching job drives"
                description="Adjust your search filter or publish a new job notification."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredJobs.map((job) => (
                  <article key={job.id} className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-medium text-blue-700">{job.company_sector}</span>
                        <StatusText label={job.status} tone={job.status === 'Open' ? 'positive' : 'muted'} />
                      </div>
                      <h3 className="mt-1.5 font-display text-lg font-semibold text-slate-900">
                        {job.company_name}
                      </h3>
                      <p className="text-sm font-medium text-slate-700">
                        {job.job_role} · <span className="font-mono text-slate-900">{job.package_lpa}</span> · {job.location}
                      </p>
                      <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{job.description}</p>
                      <p className="mt-2.5 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">Eligibility:</span> {job.eligibility_criteria}
                      </p>
                    </div>
                    <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-slate-500 space-x-2">
                        <span>Depts: <span className="font-mono text-slate-800">{job.eligible_departments}</span></span>
                        <span aria-hidden="true">·</span>
                        <span>Deadline: <span className="font-mono text-slate-800">{formatDateShort(job.deadline)}</span></span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleJobStatus(job)}
                          className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                        >
                          {job.status === 'Open' ? 'Close Drive' : 'Reopen'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteJob(job)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                          aria-label={`Delete ${job.company_name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {data && tab === 'announcements' && (
          <>
            <PageHeader
              title="Placement Announcements"
              description="Share briefing schedules, shortlist updates, and interview instructions with students."
              actions={
                <button
                  type="button"
                  onClick={() => setAnnModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Post Announcement
                </button>
              }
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
                  <h3 className="mt-1.5 text-base font-semibold text-slate-900">{ann.title}</h3>
                  <p className="mt-1 text-sm text-slate-600 max-w-3xl leading-relaxed">{ann.body}</p>
                </article>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Publish Job Modal */}
      <ModalDialog
        open={jobModalOpen}
        title="Publish Job Notification"
        subtitle="Visible immediately on eligible student dashboards."
        onClose={() => setJobModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handlePublishJob} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Company Name</label>
              <input required type="text" value={newJob.companyName} onChange={(e) => setNewJob({ ...newJob, companyName: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sector</label>
              <input type="text" value={newJob.companySector} onChange={(e) => setNewJob({ ...newJob, companySector: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Job Role</label>
              <input required type="text" value={newJob.jobRole} onChange={(e) => setNewJob({ ...newJob, jobRole: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Package (CTC)</label>
              <input required type="text" placeholder="e.g. 8.5 LPA" value={newJob.packageLpa} onChange={(e) => setNewJob({ ...newJob, packageLpa: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
              <input type="text" value={newJob.location} onChange={(e) => setNewJob({ ...newJob, location: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Min CGPA</label>
              <input required type="number" step="0.1" min="0" max="10" value={newJob.minCgpa} onChange={(e) => setNewJob({ ...newJob, minCgpa: e.target.value })} className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Deadline</label>
              <input required type="date" value={newJob.deadline} onChange={(e) => setNewJob({ ...newJob, deadline: e.target.value })} className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Eligible Departments (comma-separated)</label>
            <input required type="text" placeholder="CSE, ECE, MECH" value={newJob.eligibleDepartments} onChange={(e) => setNewJob({ ...newJob, eligibleDepartments: e.target.value })} className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Job Description</label>
            <textarea required rows={3} value={newJob.description} onChange={(e) => setNewJob({ ...newJob, description: e.target.value })} className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Eligibility Criteria</label>
            <textarea required rows={2} value={newJob.eligibilityCriteria} onChange={(e) => setNewJob({ ...newJob, eligibilityCriteria: e.target.value })} className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setJobModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Publish Drive</button>
          </div>
        </form>
      </ModalDialog>

      {/* Publish Announcement Modal */}
      <ModalDialog
        open={annModalOpen}
        title="Post Placement Announcement"
        onClose={() => setAnnModalOpen(false)}
      >
        <form onSubmit={handlePublishAnnouncement} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
            <input required type="text" value={newAnn.title} onChange={(e) => setNewAnn({ ...newAnn, title: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
            <textarea required rows={3} value={newAnn.body} onChange={(e) => setNewAnn({ ...newAnn, body: e.target.value })} className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAnnModalOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Publish</button>
          </div>
        </form>
      </ModalDialog>
    </PortalShell>
  );
}
