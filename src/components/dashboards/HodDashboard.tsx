import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CalendarDays,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { PortalShell, type NavItem } from '../PortalShell.tsx';
import {
  AttendanceBar,
  EmptyState,
  FeedbackBanner,
  MetricStrip,
  ModalDialog,
  PageHeader,
  SkeletonRows,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiFetch, formatDateShort } from '../../lib/api.ts';
import type { AnnouncementItem, AuthUser, DepartmentItem, HolidayItem } from '../../types.ts';

interface HodOverview {
  metrics: {
    departmentCount: number;
    studentCount: number;
    facultyCount: number;
    activeFacultyCount: number;
    overallAttendancePct: number;
    lowAttendanceCount: number;
  };
  departments: DepartmentItem[];
  subjectAttendance: Array<{
    id: number;
    code: string;
    title: string;
    department_code: string;
    faculty_name: string;
    total_records: number;
    present_records: number;
    percentage: number;
  }>;
  upcomingHolidays: HolidayItem[];
  announcements: AnnouncementItem[];
}

interface StaffRow {
  id: number;
  employee_code: string;
  designation: string;
  qualification: string;
  specialization: string;
  joining_date: string;
  office_room: string;
  status: 'Active' | 'On Leave';
  department_id: number;
  full_name: string;
  email: string;
  phone: string;
  department_code: string;
  department_name: string;
  subject_count: number;
  attendance_pct: number;
}

interface StaffAttendanceRecord {
  faculty_id: number;
  employee_code: string;
  designation: string;
  full_name: string;
  department_code: string;
  status: 'Present' | 'Absent' | 'On Leave';
  remarks: string;
}

interface StudentAttSummary {
  id: number;
  roll_number: string;
  year_of_study: number;
  semester: number;
  section: string;
  full_name: string;
  department_code: string;
  total_classes: number;
  attended_classes: number;
  percentage: number;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'staff', label: 'Staff Management', icon: Users },
  { id: 'staff-attendance', label: 'Staff Attendance', icon: ClipboardCheck },
  { id: 'student-attendance', label: 'Student Attendance', icon: GraduationCap },
  { id: 'departments', label: 'Departments', icon: Building2 },
  { id: 'holidays', label: 'Holidays', icon: CalendarDays },
  { id: 'notifications', label: 'Notifications', icon: Megaphone },
];

export function HodDashboard({ user, onLogout }: { user: AuthUser; onLogout: () => void }) {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState<HodOverview | null>(null);
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [studentAtt, setStudentAtt] = useState<StudentAttSummary[]>([]);
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [studentSearch, setStudentSearch] = useState('');
  const [staffSearch, setStaffSearch] = useState('');
  const [attDate, setAttDate] = useState('2026-12-22');
  const [staffAttRows, setStaffAttRows] = useState<StaffAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Add Staff modal
  const [addStaffOpen, setAddStaffOpen] = useState(false);
  const [newStaff, setNewStaff] = useState({
    fullName: '',
    email: '',
    username: '',
    departmentId: '1',
    designation: 'Assistant Professor',
    qualification: '',
    specialization: '',
    officeRoom: '',
    phone: '',
    password: '',
  });

  // Add Holiday modal
  const [addHolidayOpen, setAddHolidayOpen] = useState(false);
  const [newHoliday, setNewHoliday] = useState({
    title: '',
    holidayDate: '2027-02-15',
    holidayType: 'Academic',
    description: '',
  });

  // Add Announcement modal
  const [addAnnOpen, setAddAnnOpen] = useState(false);
  const [newAnn, setNewAnn] = useState({
    title: '',
    body: '',
    category: 'Department',
    audience: 'All',
    isPinned: false,
  });

  const loadCore = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, st, hl] = await Promise.all([
        apiFetch<HodOverview>('/api/hod/overview'),
        apiFetch<{ staff: StaffRow[] }>('/api/hod/staff'),
        apiFetch<{ holidays: HolidayItem[] }>('/api/common/holidays'),
      ]);
      setOverview(ov);
      setStaff(st.staff);
      setHolidays(hl.holidays);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load dashboard data.' });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStudentAttendance = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ dept: deptFilter, search: studentSearch });
      const res = await apiFetch<{ students: StudentAttSummary[] }>(`/api/hod/students-attendance?${qs.toString()}`);
      setStudentAtt(res.students);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load student attendance.' });
    }
  }, [deptFilter, studentSearch]);

  const loadStaffAttendance = useCallback(async (dateVal: string) => {
    try {
      const res = await apiFetch<{ records: StaffAttendanceRecord[] }>(`/api/hod/staff-attendance?date=${dateVal}`);
      setStaffAttRows(res.records);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load staff attendance.' });
    }
  }, []);

  useEffect(() => {
    loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (tab === 'student-attendance') loadStudentAttendance();
  }, [tab, loadStudentAttendance]);

  useEffect(() => {
    if (tab === 'staff-attendance') loadStaffAttendance(attDate);
  }, [tab, attDate, loadStaffAttendance]);

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/hod/staff', {
        method: 'POST',
        body: JSON.stringify({ ...newStaff, departmentId: Number(newStaff.departmentId) }),
      });
      setAddStaffOpen(false);
      setNewStaff({
        fullName: '',
        email: '',
        username: '',
        departmentId: '1',
        designation: 'Assistant Professor',
        qualification: '',
        specialization: '',
        officeRoom: '',
        phone: '',
        password: '',
      });
      setFeedback({ type: 'success', message: 'Faculty member added successfully.' });
      loadCore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not add staff.' });
    }
  }

  async function toggleStaffStatus(row: StaffRow) {
    const nextStatus = row.status === 'Active' ? 'On Leave' : 'Active';
    try {
      await apiFetch(`/api/hod/staff/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback({ type: 'success', message: `${row.full_name} marked as ${nextStatus}.` });
      loadCore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Update failed.' });
    }
  }

  async function handleSaveStaffAttendance() {
    try {
      await apiFetch('/api/hod/staff-attendance', {
        method: 'POST',
        body: JSON.stringify({
          date: attDate,
          entries: staffAttRows.map((r) => ({
            facultyId: r.faculty_id,
            status: r.status,
            remarks: r.remarks,
          })),
        }),
      });
      setFeedback({ type: 'success', message: `Staff attendance saved for ${formatDateShort(attDate)}.` });
      loadCore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not save attendance.' });
    }
  }

  async function handleAddHoliday(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/hod/holidays', {
        method: 'POST',
        body: JSON.stringify(newHoliday),
      });
      setAddHolidayOpen(false);
      setNewHoliday({ title: '', holidayDate: '2027-02-15', holidayType: 'Academic', description: '' });
      setFeedback({ type: 'success', message: 'Holiday added to college calendar.' });
      loadCore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not add holiday.' });
    }
  }

  async function handleDeleteHoliday(id: number) {
    try {
      await apiFetch(`/api/hod/holidays/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', message: 'Holiday removed from calendar.' });
      loadCore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not delete holiday.' });
    }
  }

  async function handleAddAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/hod/announcements', {
        method: 'POST',
        body: JSON.stringify(newAnn),
      });
      setAddAnnOpen(false);
      setNewAnn({ title: '', body: '', category: 'Department', audience: 'All', isPinned: false });
      setFeedback({ type: 'success', message: 'Notification published.' });
      loadCore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not publish notice.' });
    }
  }

  async function handleDeleteAnnouncement(id: number) {
    try {
      await apiFetch(`/api/hod/announcements/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'success', message: 'Notification deleted.' });
      loadCore();
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Could not delete notice.' });
    }
  }

  const filteredStaff = staff.filter((s) => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.full_name.toLowerCase().includes(q) ||
      s.employee_code.toLowerCase().includes(q) ||
      s.department_code.toLowerCase().includes(q)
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

        {loading && !overview ? (
          <SkeletonRows rows={6} />
        ) : null}

        {tab === 'overview' && overview && (
          <>
            <PageHeader
              title="Department Overview"
              description={`Academic summary for ${user.departmentName ?? 'Institute Departments'} · Semester V (2026–27)`}
              actions={
                <button
                  type="button"
                  onClick={() => setAddAnnOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  New Notification
                </button>
              }
            />

            <MetricStrip
              items={[
                { label: 'Total Students', value: overview.metrics.studentCount, detail: `${overview.metrics.departmentCount} departments active` },
                { label: 'Faculty Strength', value: overview.metrics.facultyCount, detail: `${overview.metrics.activeFacultyCount} currently active` },
                {
                  label: 'Overall Student Attendance',
                  value: `${overview.metrics.overallAttendancePct}%`,
                  detail: 'Threshold target 75%',
                  tone: overview.metrics.overallAttendancePct >= 75 ? 'positive' : 'danger',
                },
                {
                  label: 'Below 75% Attendance',
                  value: overview.metrics.lowAttendanceCount,
                  detail: 'Students needing follow-up',
                  tone: overview.metrics.lowAttendanceCount > 0 ? 'warning' : 'positive',
                },
              ]}
            />

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Subject Attendance Breakdown */}
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Subject-wise Attendance Overview</h2>
                  <button
                    type="button"
                    onClick={() => setTab('student-attendance')}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    View all students
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {overview.subjectAttendance.map((sub) => (
                    <div key={sub.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-medium text-slate-700">{sub.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{sub.department_code}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{sub.faculty_name}</span>
                        </div>
                        <div className="text-sm font-medium text-slate-900 truncate mt-0.5">{sub.title}</div>
                      </div>
                      <div className="w-full sm:w-44 flex items-center gap-3 shrink-0">
                        <AttendanceBar percentage={sub.percentage} />
                        <span className="text-xs font-mono font-semibold tabular-nums w-12 text-right text-slate-800">
                          {sub.percentage}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Upcoming Holidays */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Upcoming Holidays</h2>
                  <button
                    type="button"
                    onClick={() => setTab('holidays')}
                    className="text-xs font-medium text-blue-700 hover:underline"
                  >
                    Manage
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {overview.upcomingHolidays.slice(0, 5).map((h) => (
                    <div key={h.id} className="px-5 py-3.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono text-blue-700 font-medium">{formatDateShort(h.holiday_date)}</span>
                        <span>{h.holiday_type}</span>
                      </div>
                      <div className="mt-1 text-sm font-medium text-slate-900">{h.title}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'staff' && (
          <>
            <PageHeader
              title="Staff Management"
              description="Directory of department faculty members, assignments, and availability."
              actions={
                <button
                  type="button"
                  onClick={() => setAddStaffOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add Faculty
                </button>
              }
            />

            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder="Search by name, code, or department..."
                className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Faculty Member</th>
                    <th className="px-5 py-3">Emp. Code</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">Designation</th>
                    <th className="px-5 py-3 text-right">Attendance</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaff.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">{row.full_name}</div>
                        <div className="text-xs text-slate-500">{row.email} · Room {row.office_room}</div>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-700">{row.employee_code}</td>
                      <td className="px-5 py-3.5 text-slate-700">{row.department_code}</td>
                      <td className="px-5 py-3.5 text-slate-700">{row.designation}</td>
                      <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-800">
                        {row.attendance_pct ?? 100}%
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusText
                          label={row.status}
                          tone={row.status === 'Active' ? 'positive' : 'warning'}
                        />
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => toggleStaffStatus(row)}
                          className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
                        >
                          {row.status === 'Active' ? 'Mark Leave' : 'Set Active'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'staff-attendance' && (
          <>
            <PageHeader
              title="Staff Attendance"
              description="Record and review daily faculty presence across departments."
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
                    onClick={handleSaveStaffAttendance}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                  >
                    Save Attendance
                  </button>
                </div>
              }
            />

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Faculty Member</th>
                    <th className="px-5 py-3">Department</th>
                    <th className="px-5 py-3">Attendance Status</th>
                    <th className="px-5 py-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffAttRows.map((rec) => (
                    <tr key={rec.faculty_id}>
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">{rec.full_name}</div>
                        <div className="text-xs text-slate-500 font-mono">{rec.employee_code}</div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">{rec.department_code}</td>
                      <td className="px-5 py-3.5">
                        <div className="inline-flex p-0.5 bg-slate-100 rounded-lg gap-0.5">
                          {(['Present', 'Absent', 'On Leave'] as const).map((statusOption) => {
                            const active = rec.status === statusOption;
                            return (
                              <button
                                key={statusOption}
                                type="button"
                                onClick={() =>
                                  setStaffAttRows((prev) =>
                                    prev.map((item) =>
                                      item.faculty_id === rec.faculty_id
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
                      <td className="px-5 py-3.5">
                        <input
                          type="text"
                          value={rec.remarks}
                          onChange={(e) =>
                            setStaffAttRows((prev) =>
                              prev.map((item) =>
                                item.faculty_id === rec.faculty_id
                                  ? { ...item, remarks: e.target.value }
                                  : item
                              )
                            )
                          }
                          placeholder="Optional note..."
                          className="w-full max-w-xs h-9 px-2.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'student-attendance' && (
          <>
            <PageHeader
              title="Student Attendance Overview"
              description="Aggregated attendance percentages across departments (minimum 75% required for exam eligibility)."
            />

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="inline-flex p-1 bg-slate-200/70 rounded-lg gap-1 self-start">
                {['ALL', 'CSE', 'ECE', 'MECH'].map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setDeptFilter(code)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                      deptFilter === code
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {code === 'ALL' ? 'All Departments' : code}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search roll number or name..."
                  className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {studentAtt.length === 0 ? (
              <EmptyState
                title="No matching student records"
                description="Try clearing the search query or switching department filter."
              />
            ) : (
              <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Roll No.</th>
                      <th className="px-5 py-3">Student Name</th>
                      <th className="px-5 py-3">Dept / Sem</th>
                      <th className="px-5 py-3 text-right">Attended</th>
                      <th className="px-5 py-3 w-48">Progress</th>
                      <th className="px-5 py-3">Eligibility</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentAtt.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">{st.roll_number}</td>
                        <td className="px-5 py-3.5 font-medium text-slate-900">{st.full_name}</td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {st.department_code} · Sem {st.semester} ({st.section})
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums text-slate-700">
                          {st.attended_classes} / {st.total_classes}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <AttendanceBar percentage={st.percentage} />
                            <span className="text-xs font-mono tabular-nums w-11 text-right font-semibold">
                              {st.percentage}%
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusText
                            label={st.percentage >= 75 ? 'Eligible' : 'Shortfall'}
                            tone={st.percentage >= 75 ? 'positive' : 'danger'}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === 'departments' && overview && (
          <>
            <PageHeader
              title="Department Information"
              description="Academic departments, buildings, leadership, and enrolled capacities."
            />

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {overview.departments.map((dept) => (
                <article
                  key={dept.id}
                  className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-mono font-semibold text-blue-700">{dept.code}</span>
                      <span>Est. {dept.established_year}</span>
                    </div>
                    <h3 className="mt-2 font-display text-lg font-semibold text-slate-900">
                      {dept.name}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      {dept.description}
                    </p>
                  </div>
                  <div className="pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                    <div className="flex justify-between">
                      <span>Head of Dept.</span>
                      <span className="font-medium text-slate-900">{dept.hod_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Location</span>
                      <span className="font-medium text-slate-900">{dept.building}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Faculty / Subjects</span>
                      <span className="font-mono text-slate-900">{dept.faculty_count} / {dept.subject_count}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Intake Capacity</span>
                      <span className="font-mono text-slate-900">{dept.intake_capacity} seats</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {tab === 'holidays' && (
          <>
            <PageHeader
              title="College Holiday Management"
              description="Academic calendar dates visible across student and faculty portals."
              actions={
                <button
                  type="button"
                  onClick={() => setAddHolidayOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Add Holiday
                </button>
              }
            />

            <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Occasion</th>
                    <th className="px-5 py-3">Category</th>
                    <th className="px-5 py-3">Notes</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {holidays.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono text-xs font-medium text-blue-700 whitespace-nowrap">
                        {formatDateShort(h.holiday_date)}
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-900">{h.title}</td>
                      <td className="px-5 py-3.5 text-slate-600">{h.holiday_type}</td>
                      <td className="px-5 py-3.5 text-slate-500 text-xs">{h.description}</td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteHoliday(h.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                          aria-label={`Delete ${h.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'notifications' && overview && (
          <>
            <PageHeader
              title="Department Notifications"
              description="Publish and manage campus announcements distributed to students and staff."
              actions={
                <button
                  type="button"
                  onClick={() => setAddAnnOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  Publish Notice
                </button>
              }
            />

            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {overview.announcements.map((ann) => (
                <div key={ann.id} className="p-5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-blue-700">{ann.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Audience: {ann.audience}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateShort(ann.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span>By {ann.author_name}</span>
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900">
                      {ann.is_pinned ? '[Pinned] ' : ''}{ann.title}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600 max-w-3xl leading-relaxed">
                      {ann.body}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAnnouncement(ann.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 rounded-md shrink-0"
                    aria-label={`Delete ${ann.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Add Faculty Modal */}
      <ModalDialog
        open={addStaffOpen}
        title="Add Faculty Member"
        subtitle="Creates a faculty profile and login account in SQLite with a hashed password."
        onClose={() => setAddStaffOpen(false)}
      >
        <form onSubmit={handleAddStaff} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input required type="text" value={newStaff.fullName} onChange={(e) => setNewStaff({ ...newStaff, fullName: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
              <input required type="text" value={newStaff.username} onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })} placeholder="e.g. r.nair" className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input required type="email" value={newStaff.email} onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Password (min 8 chars)</label>
              <input required minLength={8} type="password" value={newStaff.password} onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
              <select value={newStaff.departmentId} onChange={(e) => setNewStaff({ ...newStaff, departmentId: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg bg-white">
                {overview?.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.code} — {d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
              <input required type="text" value={newStaff.designation} onChange={(e) => setNewStaff({ ...newStaff, designation: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Office Room</label>
              <input type="text" value={newStaff.officeRoom} onChange={(e) => setNewStaff({ ...newStaff, officeRoom: e.target.value })} placeholder="e.g. A-315" className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input type="text" value={newStaff.phone} onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setAddStaffOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Add Faculty</button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Holiday Modal */}
      <ModalDialog
        open={addHolidayOpen}
        title="Add College Holiday"
        onClose={() => setAddHolidayOpen(false)}
      >
        <form onSubmit={handleAddHoliday} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Holiday Title</label>
            <input required type="text" value={newHoliday.title} onChange={(e) => setNewHoliday({ ...newHoliday, title: e.target.value })} placeholder="e.g. Annual Sports Day" className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
              <input required type="date" value={newHoliday.holidayDate} onChange={(e) => setNewHoliday({ ...newHoliday, holidayDate: e.target.value })} className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select value={newHoliday.holidayType} onChange={(e) => setNewHoliday({ ...newHoliday, holidayType: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Academic">Academic</option>
                <option value="National">National</option>
                <option value="Festival">Festival</option>
                <option value="Exam Break">Exam Break</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea rows={2} value={newHoliday.description} onChange={(e) => setNewHoliday({ ...newHoliday, description: e.target.value })} className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddHolidayOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Save Holiday</button>
          </div>
        </form>
      </ModalDialog>

      {/* Add Announcement Modal */}
      <ModalDialog
        open={addAnnOpen}
        title="Publish Notification"
        onClose={() => setAddAnnOpen(false)}
      >
        <form onSubmit={handleAddAnnouncement} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
            <input required type="text" value={newAnn.title} onChange={(e) => setNewAnn({ ...newAnn, title: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select value={newAnn.category} onChange={(e) => setNewAnn({ ...newAnn, category: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Department">Department</option>
                <option value="Academics">Academics</option>
                <option value="Exams">Exams</option>
                <option value="Campus">Campus</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Audience</label>
              <select value={newAnn.audience} onChange={(e) => setNewAnn({ ...newAnn, audience: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="All">All Users</option>
                <option value="Students">Students Only</option>
                <option value="Faculty">Faculty Only</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
            <textarea required rows={3} value={newAnn.body} onChange={(e) => setNewAnn({ ...newAnn, body: e.target.value })} className="w-full p-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={newAnn.isPinned} onChange={(e) => setNewAnn({ ...newAnn, isPinned: e.target.checked })} />
            Pin to top of announcements
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddAnnOpen(false)} className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Publish</button>
          </div>
        </form>
      </ModalDialog>
    </PortalShell>
  );
}
