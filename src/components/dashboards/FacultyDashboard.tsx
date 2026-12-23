import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  UserCheck,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../PortalShell.tsx';
import {
  AttendanceBar,
  FeedbackBanner,
  MetricStrip,
  ModalDialog,
  PageHeader,
  SkeletonRows,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiFetch, downloadCsv, formatDateShort } from '../../lib/api.ts';
import type { AuthUser } from '../../types.ts';

interface FacultyProfile {
  id: number;
  employee_code: string;
  designation: string;
  qualification: string;
  specialization: string;
  joining_date: string;
  office_room: string;
  status: string;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string | null;
  department_code: string;
  department_name: string;
}

interface AssignedSubject {
  id: number;
  code: string;
  title: string;
  semester: number;
  credits: number;
  department_code: string;
  total_units: number;
  completed_units: number;
  enrolled_students: number;
}

interface SyllabusUnit {
  id: number;
  subject_id: number;
  unit_number: number;
  unit_title: string;
  topics: string;
  planned_hours: number;
  status: 'Completed' | 'In Progress' | 'Scheduled';
  updated_at: string;
}

interface RosterStudent {
  student_id: number;
  roll_number: string;
  section: string;
  semester: number;
  full_name: string;
  status: 'Present' | 'Absent' | 'Excused';
  is_marked: number;
}

interface ReportRow {
  student_id: number;
  roll_number: string;
  section: string;
  full_name: string;
  total_classes: number;
  present_count: number;
  excused_count: number;
  absent_count: number;
  percentage: number;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'profile', label: 'Faculty Profile', icon: UserCheck },
  { id: 'syllabus', label: 'Subject Syllabus', icon: BookOpen },
  { id: 'attendance', label: 'Mark Attendance', icon: ClipboardCheck },
  { id: 'reports', label: 'Attendance Reports', icon: FileSpreadsheet },
];

export function FacultyDashboard({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [tab, setTab] = useState('profile');
  const [profile, setProfile] = useState<FacultyProfile | null>(null);
  const [subjects, setSubjects] = useState<AssignedSubject[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);
  const [syllabusUnits, setSyllabusUnits] = useState<SyllabusUnit[]>([]);
  const [attDate, setAttDate] = useState('2026-12-22');
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [reportRows, setReportRows] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Edit Syllabus Modal
  const [editingUnit, setEditingUnit] = useState<SyllabusUnit | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ profile: FacultyProfile; subjects: AssignedSubject[] }>('/api/faculty/profile');
      setProfile(res.profile);
      setSubjects(res.subjects);
      setSelectedSubjectId((prev) => prev ?? (res.subjects[0]?.id ?? null));
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load profile.' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSyllabus = useCallback(async (subjId: number) => {
    try {
      const res = await apiFetch<{ units: SyllabusUnit[] }>(`/api/faculty/subjects/${subjId}/syllabus`);
      setSyllabusUnits(res.units);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load syllabus.' });
    }
  }, []);

  const loadRoster = useCallback(async (subjId: number, dateVal: string) => {
    try {
      const res = await apiFetch<{ students: RosterStudent[] }>(
        `/api/faculty/subjects/${subjId}/attendance?date=${dateVal}`
      );
      setRoster(res.students);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load attendance sheet.' });
    }
  }, []);

  const loadReport = useCallback(async (subjId: number) => {
    try {
      const res = await apiFetch<{ report: ReportRow[] }>(`/api/faculty/subjects/${subjId}/report`);
      setReportRows(res.report);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load attendance report.' });
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (!selectedSubjectId) return;
    if (tab === 'syllabus') loadSyllabus(selectedSubjectId);
    if (tab === 'attendance') loadRoster(selectedSubjectId, attDate);
    if (tab === 'reports') loadReport(selectedSubjectId);
  }, [tab, selectedSubjectId, attDate, loadSyllabus, loadRoster, loadReport]);

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId) ?? null;

  async function handleSaveAttendance() {
    if (!selectedSubjectId) return;
    setSaving(true);
    try {
      await apiFetch('/api/faculty/attendance', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: selectedSubjectId,
          date: attDate,
          entries: roster.map((r) => ({ studentId: r.student_id, status: r.status })),
        }),
      });
      setFeedback({
        type: 'success',
        message: `Attendance saved for ${activeSubject?.code ?? 'subject'} on ${formatDateShort(attDate)}.`,
      });
      loadRoster(selectedSubjectId, attDate);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not save attendance.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingUnit || !selectedSubjectId) return;
    try {
      await apiFetch(`/api/faculty/syllabus/${editingUnit.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          unitTitle: editingUnit.unit_title,
          topics: editingUnit.topics,
          plannedHours: editingUnit.planned_hours,
          status: editingUnit.status,
        }),
      });
      setEditingUnit(null);
      setFeedback({ type: 'success', message: `Unit ${editingUnit.unit_number} updated.` });
      loadSyllabus(selectedSubjectId);
      loadProfile();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not update syllabus.' });
    }
  }

  function exportReportCsv() {
    if (!activeSubject) return;
    const rows: Array<Array<string | number>> = [
      ['Roll Number', 'Student Name', 'Section', 'Present', 'Excused', 'Absent', 'Total Classes', 'Percentage (%)'],
      ...reportRows.map((r) => [
        r.roll_number,
        r.full_name,
        r.section,
        r.present_count,
        r.excused_count,
        r.absent_count,
        r.total_classes,
        r.percentage,
      ]),
    ];
    downloadCsv(`${activeSubject.code}_attendance_report.csv`, rows);
  }

  const totalUnits = subjects.reduce((acc, s) => acc + s.total_units, 0);
  const completedUnits = subjects.reduce((acc, s) => acc + s.completed_units, 0);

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

        {loading && !profile ? <SkeletonRows rows={5} /> : null}

        {tab === 'profile' && profile && (
          <>
            <PageHeader
              title="Faculty Workspace"
              description={`${profile.designation} · ${profile.department_name}`}
            />

            <MetricStrip
              items={[
                { label: 'Assigned Subjects', value: subjects.length, detail: 'Active this semester' },
                {
                  label: 'Syllabus Progress',
                  value: `${completedUnits} / ${totalUnits}`,
                  detail: 'Units completed',
                  tone: 'default',
                },
                { label: 'Students Taught', value: subjects[0]?.enrolled_students ?? 0, detail: `${profile.department_code} cohort` },
                { label: 'Office Room', value: profile.office_room, detail: profile.employee_code },
              ]}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="flex items-center gap-4">
                  {profile.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt={profile.full_name}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-blue-100 text-blue-800 flex items-center justify-center font-semibold text-lg shrink-0">
                      {profile.full_name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-semibold text-slate-900 truncate">
                      {profile.full_name}
                    </h2>
                    <p className="text-xs text-slate-500">{profile.designation}</p>
                    <div className="mt-1">
                      <StatusText label={profile.status} tone="positive" />
                    </div>
                  </div>
                </div>
                <dl className="pt-4 border-t border-slate-100 space-y-2.5 text-xs">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Employee ID</dt>
                    <dd className="font-mono font-medium text-slate-900">{profile.employee_code}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Email</dt>
                    <dd className="text-slate-900 truncate">{profile.email}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="font-mono text-slate-900">{profile.phone}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Qualification</dt>
                    <dd className="text-slate-900 text-right">{profile.qualification}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Specialization</dt>
                    <dd className="text-slate-900 text-right">{profile.specialization}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Joined</dt>
                    <dd className="font-mono text-slate-900">{formatDateShort(profile.joining_date)}</dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200">
                  <h2 className="text-sm font-semibold text-slate-900">Assigned Subjects</h2>
                </div>
                <div className="divide-y divide-slate-100">
                  {subjects.map((sub) => {
                    const pct = sub.total_units > 0 ? Math.round((sub.completed_units / sub.total_units) * 100) : 0;
                    return (
                      <div key={sub.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-blue-700">{sub.code}</span>
                            <span aria-hidden="true">·</span>
                            <span>Semester {sub.semester}</span>
                            <span aria-hidden="true">·</span>
                            <span>{sub.credits} Credits</span>
                          </div>
                          <h3 className="mt-1 text-base font-semibold text-slate-900">{sub.title}</h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {sub.completed_units} of {sub.total_units} syllabus units completed ({pct}%)
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSubjectId(sub.id);
                              setTab('syllabus');
                            }}
                            className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                          >
                            Syllabus
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSubjectId(sub.id);
                              setTab('attendance');
                            }}
                            className="px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                          >
                            Mark Attendance
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}

        {(tab === 'syllabus' || tab === 'attendance' || tab === 'reports') && subjects.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 mr-1">Subject:</span>
            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg gap-1">
              {subjects.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSubjectId(sub.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    selectedSubjectId === sub.id
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sub.code} · {sub.title}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'syllabus' && activeSubject && (
          <>
            <PageHeader
              title={`${activeSubject.code} Unit-wise Syllabus`}
              description={`${activeSubject.title} · Track planned instructional hours and unit completion.`}
            />

            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {syllabusUnits.map((unit) => (
                <div key={unit.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">Unit {unit.unit_number}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{unit.planned_hours} hrs</span>
                      <span aria-hidden="true">·</span>
                      <StatusText
                        label={unit.status}
                        tone={
                          unit.status === 'Completed'
                            ? 'positive'
                            : unit.status === 'In Progress'
                              ? 'info'
                              : 'muted'
                        }
                      />
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900">{unit.unit_title}</h3>
                    <p className="mt-1 text-sm text-slate-600 leading-relaxed">{unit.topics}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUnit({ ...unit })}
                    className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Update Unit
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'attendance' && activeSubject && (
          <>
            <PageHeader
              title={`Mark Attendance — ${activeSubject.code}`}
              description="Select class date, toggle student attendance status, and save to database."
              actions={
                <div className="flex items-center gap-2.5">
                  <input
                    type="date"
                    value={attDate}
                    onChange={(e) => setAttDate(e.target.value)}
                    className="h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveAttendance}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg whitespace-nowrap"
                  >
                    {saving ? 'Saving...' : 'Save Attendance'}
                  </button>
                </div>
              }
            />

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Roll No.</th>
                    <th className="px-5 py-3">Student Name</th>
                    <th className="px-5 py-3">Section</th>
                    <th className="px-5 py-3">Record State</th>
                    <th className="px-5 py-3 text-right">Mark Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roster.map((st) => (
                    <tr key={st.student_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">{st.roll_number}</td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{st.full_name}</td>
                      <td className="px-5 py-3.5 text-slate-600">Sec {st.section}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-500">
                        {st.is_marked ? 'Saved' : 'Not yet saved'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex p-0.5 bg-slate-100 rounded-lg gap-0.5">
                          {(['Present', 'Absent', 'Excused'] as const).map((statusOption) => {
                            const active = st.status === statusOption;
                            return (
                              <button
                                key={statusOption}
                                type="button"
                                onClick={() =>
                                  setRoster((prev) =>
                                    prev.map((item) =>
                                      item.student_id === st.student_id
                                        ? { ...item, status: statusOption }
                                        : item
                                    )
                                  )
                                }
                                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                  active
                                    ? statusOption === 'Present'
                                      ? 'bg-emerald-600 text-white'
                                      : statusOption === 'Absent'
                                        ? 'bg-red-600 text-white'
                                        : 'bg-amber-600 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {statusOption}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'reports' && activeSubject && (
          <>
            <PageHeader
              title={`Attendance Report — ${activeSubject.code}`}
              description={`Cumulative attendance metrics for ${activeSubject.title}.`}
              actions={
                <button
                  type="button"
                  onClick={exportReportCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Download className="w-4 h-4" />
                  Export CSV
                </button>
              }
            />

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Roll No.</th>
                    <th className="px-5 py-3">Student Name</th>
                    <th className="px-5 py-3 text-right">Present</th>
                    <th className="px-5 py-3 text-right">Excused</th>
                    <th className="px-5 py-3 text-right">Absent</th>
                    <th className="px-5 py-3 text-right">Total</th>
                    <th className="px-5 py-3 w-48">Percentage</th>
                    <th className="px-5 py-3">Standing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reportRows.map((row) => (
                    <tr key={row.student_id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">{row.roll_number}</td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{row.full_name}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-emerald-700">{row.present_count}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-amber-700">{row.excused_count}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-red-700">{row.absent_count}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-700">{row.total_classes}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <AttendanceBar percentage={row.percentage} />
                          <span className="text-xs font-mono font-semibold tabular-nums w-11 text-right">
                            {row.percentage}%
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusText
                          label={row.percentage >= 75 ? 'Eligible' : 'Low Attendance'}
                          tone={row.percentage >= 75 ? 'positive' : 'danger'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Edit Syllabus Unit Modal */}
      <ModalDialog
        open={Boolean(editingUnit)}
        title={editingUnit ? `Update Unit ${editingUnit.unit_number}` : ''}
        subtitle={activeSubject ? `${activeSubject.code} · ${activeSubject.title}` : undefined}
        onClose={() => setEditingUnit(null)}
      >
        {editingUnit && (
          <form onSubmit={handleSaveUnit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit Title</label>
              <input
                required
                type="text"
                value={editingUnit.unit_title}
                onChange={(e) => setEditingUnit({ ...editingUnit, unit_title: e.target.value })}
                className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Topics Covered</label>
              <textarea
                required
                rows={3}
                value={editingUnit.topics}
                onChange={(e) => setEditingUnit({ ...editingUnit, topics: e.target.value })}
                className="w-full p-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Planned Hours</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={60}
                  value={editingUnit.planned_hours}
                  onChange={(e) =>
                    setEditingUnit({ ...editingUnit, planned_hours: Number(e.target.value) || 1 })
                  }
                  className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Completion Status</label>
                <select
                  value={editingUnit.status}
                  onChange={(e) =>
                    setEditingUnit({
                      ...editingUnit,
                      status: e.target.value as SyllabusUnit['status'],
                    })
                  }
                  className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Scheduled">Scheduled</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUnit(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </PortalShell>
  );
}
