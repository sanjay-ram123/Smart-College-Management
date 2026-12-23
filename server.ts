import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { closeDb, getDb } from './server/db.ts';
import {
  createSession,
  deleteSession,
  hashPassword,
  requireAuth,
  requireRole,
  verifyPassword,
  type AuthedRequest,
  type UserRole,
} from './server/auth.ts';

const VALID_ROLES = new Set<UserRole>(['hod', 'faculty', 'student', 'ao', 'placement']);
const VALID_ATT_STATUS = new Set(['Present', 'Absent', 'Excused']);
const VALID_STAFF_ATT_STATUS = new Set(['Present', 'Absent', 'On Leave']);
const VALID_SYLLABUS_STATUS = new Set(['Completed', 'In Progress', 'Scheduled']);
const VALID_HOLIDAY_TYPES = new Set(['Academic', 'National', 'Festival', 'Exam Break']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isNonEmptyString(value: unknown, maxLen = 200): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLen;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE_RE.test(value) && !Number.isNaN(Date.parse(value));
}

function parsePositiveInt(value: unknown): number | null {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

function cleanText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

// Initialize DB on boot
getDb();

const app = express();
app.use(express.json({ limit: '1mb' }));

// Security headers suitable for AI Studio iframe preview
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({ ok: true, status: 'healthy' });
});

// =========================================================
// AUTH ROUTES
// =========================================================

app.post('/api/auth/login', (req: Request, res: Response) => {
  const { identifier, password, role } = req.body ?? {};

  if (!isNonEmptyString(identifier, 160) || !isNonEmptyString(password, 200)) {
    res.status(400).json({ error: 'Username/email and password are required.' });
    return;
  }

  const normalizedId = identifier.trim().toLowerCase();
  const db = getDb();

  const user = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.password_hash, u.role, u.full_name,
              u.department_id, u.phone, u.avatar_url, u.is_active,
              d.code AS department_code, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE lower(u.username) = ? OR lower(u.email) = ?`
    )
    .get(normalizedId, normalizedId) as
    | {
        id: number;
        username: string;
        email: string;
        password_hash: string;
        role: UserRole;
        full_name: string;
        department_id: number | null;
        phone: string;
        avatar_url: string | null;
        is_active: number;
        department_code: string | null;
        department_name: string | null;
      }
    | undefined;

  if (!user || user.is_active !== 1 || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials. Please verify your username/email and password.' });
    return;
  }

  if (typeof role === 'string' && VALID_ROLES.has(role as UserRole) && user.role !== role) {
    res.status(403).json({
      error: 'Selected role does not match this account. Please select the assigned role and try again.',
    });
    return;
  }

  const session = createSession(user.id);

  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
      departmentId: user.department_id,
      departmentCode: user.department_code,
      departmentName: user.department_name,
      phone: user.phone,
      avatarUrl: user.avatar_url,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  if (req.sessionTokenHash) {
    deleteSession(req.sessionTokenHash);
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const { identifier, note } = req.body ?? {};
  if (!isNonEmptyString(identifier, 160)) {
    res.status(400).json({ error: 'Please enter your username or college email address.' });
    return;
  }

  const db = getDb();
  const normalized = identifier.trim().toLowerCase();
  const user = db
    .prepare('SELECT id FROM users WHERE lower(username) = ? OR lower(email) = ?')
    .get(normalized, normalized) as { id: number } | undefined;

  db.prepare('INSERT INTO password_resets (user_id, identifier, note) VALUES (?, ?, ?)').run(
    user?.id ?? null,
    identifier.trim().slice(0, 160),
    cleanText(note, 300)
  );

  // Generic confirmation message to avoid account enumeration
  res.json({
    ok: true,
    message:
      'If an account matches those details, a password reset request has been logged for the Administrative Office.',
  });
});

// =========================================================
// COMMON AUTHENTICATED ROUTES
// =========================================================

app.get('/api/common/holidays', requireAuth, (_req: AuthedRequest, res: Response) => {
  const db = getDb();
  const holidays = db
    .prepare(
      `SELECT id, title, holiday_date, holiday_type, description
       FROM holidays
       ORDER BY holiday_date ASC`
    )
    .all();
  res.json({ holidays });
});

app.get('/api/common/announcements', requireAuth, (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const roleAudience =
    req.user?.role === 'student'
      ? 'Students'
      : req.user?.role === 'faculty'
        ? 'Faculty'
        : null;

  const announcements =
    req.user?.role === 'hod' || req.user?.role === 'ao' || req.user?.role === 'placement'
      ? db
          .prepare(
            `SELECT id, title, body, category, audience, author_name, is_pinned, created_at
             FROM announcements
             ORDER BY is_pinned DESC, created_at DESC`
          )
          .all()
      : db
          .prepare(
            `SELECT id, title, body, category, audience, author_name, is_pinned, created_at
             FROM announcements
             WHERE audience = 'All' OR audience = ?
             ORDER BY is_pinned DESC, created_at DESC`
          )
          .all(roleAudience);

  res.json({ announcements });
});

app.get('/api/common/jobs', requireAuth, (_req: AuthedRequest, res: Response) => {
  const db = getDb();
  const jobs = db
    .prepare(
      `SELECT id, company_name, company_sector, job_role, package_lpa, location,
              description, eligibility_criteria, min_cgpa, eligible_departments,
              deadline, status, created_at
       FROM job_notifications
       ORDER BY CASE WHEN status = 'Open' THEN 0 ELSE 1 END, deadline ASC`
    )
    .all();
  res.json({ jobs });
});

// =========================================================
// HOD ROUTES
// =========================================================

app.get('/api/hod/overview', requireAuth, requireRole('hod'), (_req: AuthedRequest, res: Response) => {
  const db = getDb();

  const deptCount = (db.prepare('SELECT COUNT(*) AS c FROM departments').get() as { c: number }).c;
  const studentCount = (db.prepare('SELECT COUNT(*) AS c FROM students').get() as { c: number }).c;
  const facultyCount = (db.prepare('SELECT COUNT(*) AS c FROM faculty').get() as { c: number }).c;
  const activeFacultyCount = (
    db.prepare("SELECT COUNT(*) AS c FROM faculty WHERE status = 'Active'").get() as { c: number }
  ).c;

  const overallAtt = db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN status IN ('Present', 'Excused') THEN 1 ELSE 0 END) AS present
       FROM attendance`
    )
    .get() as { total: number; present: number | null };

  const overallAttendancePct =
    overallAtt.total > 0 ? Math.round(((overallAtt.present ?? 0) / overallAtt.total) * 1000) / 10 : 0;

  const departments = db
    .prepare(
      `SELECT d.id, d.code, d.name, d.building, d.hod_name, d.established_year,
              d.intake_capacity, d.description,
              (SELECT COUNT(*) FROM faculty f WHERE f.department_id = d.id) AS faculty_count,
              (SELECT COUNT(*) FROM students s WHERE s.department_id = d.id) AS student_count,
              (SELECT COUNT(*) FROM subjects sub WHERE sub.department_id = d.id) AS subject_count
       FROM departments d
       ORDER BY d.code ASC`
    )
    .all();

  const subjectAttendance = db
    .prepare(
      `SELECT sub.id, sub.code, sub.title, d.code AS department_code,
              u.full_name AS faculty_name,
              COUNT(a.id) AS total_records,
              SUM(CASE WHEN a.status IN ('Present', 'Excused') THEN 1 ELSE 0 END) AS present_records
       FROM subjects sub
       JOIN departments d ON d.id = sub.department_id
       JOIN faculty f ON f.id = sub.faculty_id
       JOIN users u ON u.id = f.user_id
       LEFT JOIN attendance a ON a.subject_id = sub.id
       GROUP BY sub.id
       ORDER BY sub.code ASC`
    )
    .all()
    .map((row) => {
      const r = row as {
        id: number;
        code: string;
        title: string;
        department_code: string;
        faculty_name: string;
        total_records: number;
        present_records: number | null;
      };
      return {
        ...r,
        percentage:
          r.total_records > 0 ? Math.round(((r.present_records ?? 0) / r.total_records) * 1000) / 10 : 0,
      };
    });

  const lowAttendanceCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM (
           SELECT student_id,
                  (SUM(CASE WHEN status IN ('Present', 'Excused') THEN 1 ELSE 0 END) * 100.0 / COUNT(*)) AS pct
           FROM attendance
           GROUP BY student_id
           HAVING pct < 75
         )`
      )
      .get() as { c: number }
  ).c;

  const upcomingHolidays = db
    .prepare(
      `SELECT id, title, holiday_date, holiday_type, description
       FROM holidays
       ORDER BY holiday_date ASC
       LIMIT 6`
    )
    .all();

  const announcements = db
    .prepare(
      `SELECT id, title, body, category, audience, author_name, is_pinned, created_at
       FROM announcements
       ORDER BY is_pinned DESC, created_at DESC`
    )
    .all();

  res.json({
    metrics: {
      departmentCount: deptCount,
      studentCount,
      facultyCount,
      activeFacultyCount,
      overallAttendancePct,
      lowAttendanceCount,
    },
    departments,
    subjectAttendance,
    upcomingHolidays,
    announcements,
  });
});

app.get('/api/hod/staff', requireAuth, requireRole('hod'), (_req: AuthedRequest, res: Response) => {
  const db = getDb();
  const staff = db
    .prepare(
      `SELECT f.id, f.employee_code, f.designation, f.qualification, f.specialization,
              f.joining_date, f.office_room, f.status, f.department_id,
              u.full_name, u.email, u.phone, u.username,
              d.code AS department_code, d.name AS department_name,
              (SELECT COUNT(*) FROM subjects sub WHERE sub.faculty_id = f.id) AS subject_count,
              (SELECT ROUND(SUM(CASE WHEN sa.status = 'Present' THEN 1 ELSE 0 END) * 100.0 / MAX(COUNT(*), 1), 1)
               FROM staff_attendance sa WHERE sa.faculty_id = f.id) AS attendance_pct
       FROM faculty f
       JOIN users u ON u.id = f.user_id
       JOIN departments d ON d.id = f.department_id
       ORDER BY d.code ASC, u.full_name ASC`
    )
    .all();
  res.json({ staff });
});

app.post('/api/hod/staff', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const { fullName, email, username, departmentId, designation, qualification, specialization, officeRoom, phone, password } =
    req.body ?? {};

  if (
    !isNonEmptyString(fullName, 120) ||
    !isNonEmptyString(email, 160) ||
    !isNonEmptyString(username, 64) ||
    !isNonEmptyString(designation, 80) ||
    !isNonEmptyString(password, 120)
  ) {
    res.status(400).json({ error: 'Name, email, username, designation, and initial password are required.' });
    return;
  }

  const deptIdNum = parsePositiveInt(departmentId);
  if (!deptIdNum) {
    res.status(400).json({ error: 'Valid department is required.' });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
    return;
  }

  const db = getDb();
  const dept = db.prepare('SELECT id, code FROM departments WHERE id = ?').get(deptIdNum) as
    | { id: number; code: string }
    | undefined;
  if (!dept) {
    res.status(400).json({ error: 'Selected department does not exist.' });
    return;
  }

  const existingUser = db
    .prepare('SELECT id FROM users WHERE lower(email) = ? OR lower(username) = ?')
    .get(email.trim().toLowerCase(), username.trim().toLowerCase());
  if (existingUser) {
    res.status(409).json({ error: 'A user with that email or username already exists.' });
    return;
  }

  const empCode = `EMP-${dept.code}-${Math.floor(400 + Math.random() * 599)}`;

  db.exec('BEGIN TRANSACTION;');
  try {
    const uRes = db
      .prepare(
        `INSERT INTO users (username, email, password_hash, role, full_name, department_id, phone)
         VALUES (?, ?, ?, 'faculty', ?, ?, ?)`
      )
      .run(
        username.trim().toLowerCase(),
        email.trim().toLowerCase(),
        hashPassword(password),
        fullName.trim(),
        dept.id,
        cleanText(phone, 32)
      );

    const fRes = db
      .prepare(
        `INSERT INTO faculty (user_id, employee_code, department_id, designation, qualification, specialization, joining_date, office_room, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')`
      )
      .run(
        Number(uRes.lastInsertRowid),
        empCode,
        dept.id,
        designation.trim(),
        cleanText(qualification, 120) || 'M.Tech',
        cleanText(specialization, 160) || 'General Engineering',
        new Date().toISOString().slice(0, 10),
        cleanText(officeRoom, 32) || 'TBD'
      );

    db.exec('COMMIT;');
    res.status(201).json({ ok: true, facultyId: Number(fRes.lastInsertRowid), employeeCode: empCode });
  } catch {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: 'Could not add faculty member.' });
  }
});

app.patch('/api/hod/staff/:id', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const facultyId = parsePositiveInt(req.params.id);
  if (!facultyId) {
    res.status(400).json({ error: 'Invalid staff ID.' });
    return;
  }
  const { status, designation, officeRoom } = req.body ?? {};
  const db = getDb();
  const existing = db.prepare('SELECT id, status, designation, office_room FROM faculty WHERE id = ?').get(facultyId) as
    | { id: number; status: string; designation: string; office_room: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Staff record not found.' });
    return;
  }

  const nextStatus = status === 'Active' || status === 'On Leave' ? status : existing.status;
  const nextDesignation = isNonEmptyString(designation, 80) ? designation.trim() : existing.designation;
  const nextRoom = isNonEmptyString(officeRoom, 32) ? officeRoom.trim() : existing.office_room;

  db.prepare('UPDATE faculty SET status = ?, designation = ?, office_room = ? WHERE id = ?').run(
    nextStatus,
    nextDesignation,
    nextRoom,
    facultyId
  );

  res.json({ ok: true });
});

app.get('/api/hod/staff-attendance', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const dateParam = typeof req.query.date === 'string' && isIsoDate(req.query.date) ? req.query.date : '2026-12-22';
  const db = getDb();
  const records = db
    .prepare(
      `SELECT f.id AS faculty_id, f.employee_code, f.designation, u.full_name,
              d.code AS department_code,
              COALESCE(sa.status, 'Present') AS status,
              COALESCE(sa.remarks, '') AS remarks
       FROM faculty f
       JOIN users u ON u.id = f.user_id
       JOIN departments d ON d.id = f.department_id
       LEFT JOIN staff_attendance sa ON sa.faculty_id = f.id AND sa.attendance_date = ?
       ORDER BY d.code ASC, u.full_name ASC`
    )
    .all(dateParam);

  res.json({ date: dateParam, records });
});

app.post('/api/hod/staff-attendance', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const { date, entries } = req.body ?? {};
  if (!isIsoDate(date) || !Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: 'Valid date and attendance entries are required.' });
    return;
  }

  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO staff_attendance (faculty_id, attendance_date, status, remarks)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(faculty_id, attendance_date)
    DO UPDATE SET status = excluded.status, remarks = excluded.remarks
  `);

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const entry of entries) {
      const fId = parsePositiveInt(entry?.facultyId);
      const status = typeof entry?.status === 'string' ? entry.status : '';
      if (!fId || !VALID_STAFF_ATT_STATUS.has(status)) {
        continue;
      }
      stmt.run(fId, date, status, cleanText(entry?.remarks, 200));
    }
    db.exec('COMMIT;');
    res.json({ ok: true });
  } catch {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: 'Failed to save staff attendance.' });
  }
});

app.get('/api/hod/students-attendance', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const deptFilter = typeof req.query.dept === 'string' ? req.query.dept.trim().toUpperCase() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const db = getDb();

  let sql = `
    SELECT s.id, s.roll_number, s.year_of_study, s.semester, s.section,
           u.full_name, d.code AS department_code, d.name AS department_name,
           COUNT(a.id) AS total_classes,
           SUM(CASE WHEN a.status IN ('Present', 'Excused') THEN 1 ELSE 0 END) AS attended_classes
    FROM students s
    JOIN users u ON u.id = s.user_id
    JOIN departments d ON d.id = s.department_id
    LEFT JOIN attendance a ON a.student_id = s.id
    WHERE 1=1
  `;
  const params: Array<string> = [];
  if (deptFilter && deptFilter !== 'ALL') {
    sql += ' AND d.code = ?';
    params.push(deptFilter);
  }
  if (search) {
    sql += ' AND (lower(s.roll_number) LIKE ? OR lower(u.full_name) LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }
  sql += ' GROUP BY s.id ORDER BY s.roll_number ASC';

  const students = db
    .prepare(sql)
    .all(...params)
    .map((row) => {
      const r = row as {
        id: number;
        roll_number: string;
        year_of_study: number;
        semester: number;
        section: string;
        full_name: string;
        department_code: string;
        department_name: string;
        total_classes: number;
        attended_classes: number | null;
      };
      const percentage =
        r.total_classes > 0 ? Math.round(((r.attended_classes ?? 0) / r.total_classes) * 1000) / 10 : 0;
      return {
        ...r,
        attended_classes: r.attended_classes ?? 0,
        percentage,
      };
    });

  res.json({ students });
});

app.post('/api/hod/holidays', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const { title, holidayDate, holidayType, description } = req.body ?? {};
  if (
    !isNonEmptyString(title, 140) ||
    !isIsoDate(holidayDate) ||
    typeof holidayType !== 'string' ||
    !VALID_HOLIDAY_TYPES.has(holidayType)
  ) {
    res.status(400).json({ error: 'Valid holiday title, date, and type are required.' });
    return;
  }
  const db = getDb();
  const result = db
    .prepare(
      'INSERT INTO holidays (title, holiday_date, holiday_type, description, created_by) VALUES (?, ?, ?, ?, ?)'
    )
    .run(title.trim(), holidayDate, holidayType, cleanText(description, 255), req.user!.id);
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.delete('/api/hod/holidays/:id', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid holiday ID.' });
    return;
  }
  const db = getDb();
  db.prepare('DELETE FROM holidays WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/hod/announcements', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const { title, body, category, audience, isPinned } = req.body ?? {};
  if (!isNonEmptyString(title, 160) || !isNonEmptyString(body, 1000)) {
    res.status(400).json({ error: 'Announcement title and message are required.' });
    return;
  }
  const safeAudience = ['All', 'Students', 'Faculty'].includes(audience) ? audience : 'All';
  const safeCategory = ['Academics', 'Department', 'Campus', 'Exams'].includes(category) ? category : 'Department';
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO announcements (title, body, category, audience, created_by, author_name, is_pinned)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title.trim(), body.trim(), safeCategory, safeAudience, req.user!.id, req.user!.fullName, isPinned ? 1 : 0);
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.delete('/api/hod/announcements/:id', requireAuth, requireRole('hod'), (req: AuthedRequest, res: Response) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid announcement ID.' });
    return;
  }
  getDb().prepare('DELETE FROM announcements WHERE id = ?').run(id);
  res.json({ ok: true });
});

// =========================================================
// FACULTY ROUTES
// =========================================================

app.get('/api/faculty/profile', requireAuth, requireRole('faculty'), (req: AuthedRequest, res: Response) => {
  const db = getDb();
  const profile = db
    .prepare(
      `SELECT f.id, f.employee_code, f.designation, f.qualification, f.specialization,
              f.joining_date, f.office_room, f.status, f.department_id,
              u.full_name, u.email, u.phone, u.avatar_url,
              d.code AS department_code, d.name AS department_name
       FROM faculty f
       JOIN users u ON u.id = f.user_id
       JOIN departments d ON d.id = f.department_id
       WHERE f.user_id = ?`
    )
    .get(req.user!.id) as { id: number; department_id: number } | undefined;

  if (!profile) {
    res.status(404).json({ error: 'Faculty profile not found.' });
    return;
  }

  const subjects = db
    .prepare(
      `SELECT sub.id, sub.code, sub.title, sub.semester, sub.credits,
              d.code AS department_code,
              (SELECT COUNT(*) FROM syllabus sy WHERE sy.subject_id = sub.id) AS total_units,
              (SELECT COUNT(*) FROM syllabus sy WHERE sy.subject_id = sub.id AND sy.status = 'Completed') AS completed_units,
              (SELECT COUNT(*) FROM students st WHERE st.department_id = sub.department_id) AS enrolled_students
       FROM subjects sub
       JOIN departments d ON d.id = sub.department_id
       WHERE sub.faculty_id = ?
       ORDER BY sub.code ASC`
    )
    .all(profile.id);

  res.json({ profile, subjects });
});

function ensureFacultyOwnsSubject(userId: number, subjectId: number): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT sub.id
       FROM subjects sub
       JOIN faculty f ON f.id = sub.faculty_id
       WHERE sub.id = ? AND f.user_id = ?`
    )
    .get(subjectId, userId);
  return Boolean(row);
}

app.get('/api/faculty/subjects/:subjectId/syllabus', requireAuth, requireRole('faculty'), (req: AuthedRequest, res: Response) => {
  const subjectId = parsePositiveInt(req.params.subjectId);
  if (!subjectId || !ensureFacultyOwnsSubject(req.user!.id, subjectId)) {
    res.status(403).json({ error: 'You are not authorized to access this subject syllabus.' });
    return;
  }
  const units = getDb()
    .prepare(
      `SELECT id, subject_id, unit_number, unit_title, topics, planned_hours, status, updated_at
       FROM syllabus
       WHERE subject_id = ?
       ORDER BY unit_number ASC`
    )
    .all(subjectId);
  res.json({ units });
});

app.put('/api/faculty/syllabus/:unitId', requireAuth, requireRole('faculty'), (req: AuthedRequest, res: Response) => {
  const unitId = parsePositiveInt(req.params.unitId);
  if (!unitId) {
    res.status(400).json({ error: 'Invalid syllabus unit ID.' });
    return;
  }
  const db = getDb();
  const unit = db
    .prepare('SELECT id, subject_id, unit_title, topics, planned_hours, status FROM syllabus WHERE id = ?')
    .get(unitId) as
    | { id: number; subject_id: number; unit_title: string; topics: string; planned_hours: number; status: string }
    | undefined;

  if (!unit || !ensureFacultyOwnsSubject(req.user!.id, unit.subject_id)) {
    res.status(403).json({ error: 'You are not authorized to update this syllabus unit.' });
    return;
  }

  const { status, unitTitle, topics, plannedHours } = req.body ?? {};
  const nextStatus = typeof status === 'string' && VALID_SYLLABUS_STATUS.has(status) ? status : unit.status;
  const nextTitle = isNonEmptyString(unitTitle, 160) ? unitTitle.trim() : unit.unit_title;
  const nextTopics = isNonEmptyString(topics, 600) ? topics.trim() : unit.topics;
  const nextHours =
    Number.isInteger(Number(plannedHours)) && Number(plannedHours) >= 1 && Number(plannedHours) <= 60
      ? Number(plannedHours)
      : unit.planned_hours;

  db.prepare(
    `UPDATE syllabus
     SET unit_title = ?, topics = ?, planned_hours = ?, status = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextTitle, nextTopics, nextHours, nextStatus, unitId);

  res.json({ ok: true });
});

app.get('/api/faculty/subjects/:subjectId/attendance', requireAuth, requireRole('faculty'), (req: AuthedRequest, res: Response) => {
  const subjectId = parsePositiveInt(req.params.subjectId);
  const dateParam = typeof req.query.date === 'string' && isIsoDate(req.query.date) ? req.query.date : '2026-12-22';
  if (!subjectId || !ensureFacultyOwnsSubject(req.user!.id, subjectId)) {
    res.status(403).json({ error: 'You are not authorized to view attendance for this subject.' });
    return;
  }

  const db = getDb();
  const subject = db.prepare('SELECT id, code, title, department_id FROM subjects WHERE id = ?').get(subjectId) as {
    id: number;
    code: string;
    title: string;
    department_id: number;
  };

  const students = db
    .prepare(
      `SELECT st.id AS student_id, st.roll_number, st.section, st.semester,
              u.full_name,
              COALESCE(a.status, 'Present') AS status,
              CASE WHEN a.id IS NULL THEN 0 ELSE 1 END AS is_marked
       FROM students st
       JOIN users u ON u.id = st.user_id
       LEFT JOIN attendance a ON a.student_id = st.id AND a.subject_id = ? AND a.attendance_date = ?
       WHERE st.department_id = ?
       ORDER BY st.roll_number ASC`
    )
    .all(subjectId, dateParam, subject.department_id);

  res.json({ subject, date: dateParam, students });
});

app.post('/api/faculty/attendance', requireAuth, requireRole('faculty'), (req: AuthedRequest, res: Response) => {
  const { subjectId, date, entries } = req.body ?? {};
  const subjIdNum = parsePositiveInt(subjectId);
  if (!subjIdNum || !isIsoDate(date) || !Array.isArray(entries) || entries.length === 0) {
    res.status(400).json({ error: 'Subject, valid date, and attendance records are required.' });
    return;
  }
  if (!ensureFacultyOwnsSubject(req.user!.id, subjIdNum)) {
    res.status(403).json({ error: 'You are not authorized to mark attendance for this subject.' });
    return;
  }

  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO attendance (student_id, subject_id, attendance_date, status, marked_by, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(student_id, subject_id, attendance_date)
    DO UPDATE SET status = excluded.status, marked_by = excluded.marked_by, updated_at = datetime('now')
  `);

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const entry of entries) {
      const stId = parsePositiveInt(entry?.studentId);
      const status = typeof entry?.status === 'string' ? entry.status : '';
      if (!stId || !VALID_ATT_STATUS.has(status)) {
        continue;
      }
      stmt.run(stId, subjIdNum, date, status, req.user!.id);
    }
    db.exec('COMMIT;');
    res.json({ ok: true });
  } catch {
    db.exec('ROLLBACK;');
    res.status(500).json({ error: 'Failed to save attendance records.' });
  }
});

app.get('/api/faculty/subjects/:subjectId/report', requireAuth, requireRole('faculty'), (req: AuthedRequest, res: Response) => {
  const subjectId = parsePositiveInt(req.params.subjectId);
  if (!subjectId || !ensureFacultyOwnsSubject(req.user!.id, subjectId)) {
    res.status(403).json({ error: 'You are not authorized to view reports for this subject.' });
    return;
  }

  const db = getDb();
  const subject = db.prepare('SELECT id, code, title, department_id FROM subjects WHERE id = ?').get(subjectId) as {
    id: number;
    code: string;
    title: string;
    department_id: number;
  };

  const rows = db
    .prepare(
      `SELECT st.id AS student_id, st.roll_number, st.section, u.full_name,
              COUNT(a.id) AS total_classes,
              SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count,
              SUM(CASE WHEN a.status = 'Excused' THEN 1 ELSE 0 END) AS excused_count,
              SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent_count
       FROM students st
       JOIN users u ON u.id = st.user_id
       LEFT JOIN attendance a ON a.student_id = st.id AND a.subject_id = ?
       WHERE st.department_id = ?
       GROUP BY st.id
       ORDER BY st.roll_number ASC`
    )
    .all(subjectId, subject.department_id)
    .map((row) => {
      const r = row as {
        student_id: number;
        roll_number: string;
        section: string;
        full_name: string;
        total_classes: number;
        present_count: number | null;
        excused_count: number | null;
        absent_count: number | null;
      };
      const attended = (r.present_count ?? 0) + (r.excused_count ?? 0);
      const percentage = r.total_classes > 0 ? Math.round((attended / r.total_classes) * 1000) / 10 : 0;
      return {
        ...r,
        present_count: r.present_count ?? 0,
        excused_count: r.excused_count ?? 0,
        absent_count: r.absent_count ?? 0,
        percentage,
      };
    });

  res.json({ subject, report: rows });
});

// =========================================================
// STUDENT ROUTES (Strictly isolated to req.user.id)
// =========================================================

app.get('/api/student/dashboard', requireAuth, requireRole('student'), (req: AuthedRequest, res: Response) => {
  const db = getDb();

  // Always resolve student record strictly from the authenticated token user ID
  const profile = db
    .prepare(
      `SELECT st.id AS student_id, st.roll_number, st.year_of_study, st.semester,
              st.section, st.admission_year, st.cgpa, st.guardian_name, st.guardian_phone, st.address,
              u.full_name, u.email, u.phone, u.avatar_url,
              d.code AS department_code, d.name AS department_name
       FROM students st
       JOIN users u ON u.id = st.user_id
       JOIN departments d ON d.id = st.department_id
       WHERE st.user_id = ?`
    )
    .get(req.user!.id) as { student_id: number; department_code: string; cgpa: number } | undefined;

  if (!profile) {
    res.status(404).json({ error: 'Student profile not found.' });
    return;
  }

  const subjectAttendance = db
    .prepare(
      `SELECT sub.id AS subject_id, sub.code, sub.title, sub.credits,
              u.full_name AS faculty_name,
              COUNT(a.id) AS total_classes,
              SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) AS present_count,
              SUM(CASE WHEN a.status = 'Excused' THEN 1 ELSE 0 END) AS excused_count,
              SUM(CASE WHEN a.status = 'Absent' THEN 1 ELSE 0 END) AS absent_count
       FROM subjects sub
       JOIN faculty f ON f.id = sub.faculty_id
       JOIN users u ON u.id = f.user_id
       LEFT JOIN attendance a ON a.subject_id = sub.id AND a.student_id = ?
       WHERE sub.department_id = (SELECT department_id FROM students WHERE id = ?)
       GROUP BY sub.id
       ORDER BY sub.code ASC`
    )
    .all(profile.student_id, profile.student_id)
    .map((row) => {
      const r = row as {
        subject_id: number;
        code: string;
        title: string;
        credits: number;
        faculty_name: string;
        total_classes: number;
        present_count: number | null;
        excused_count: number | null;
        absent_count: number | null;
      };
      const attended = (r.present_count ?? 0) + (r.excused_count ?? 0);
      const percentage = r.total_classes > 0 ? Math.round((attended / r.total_classes) * 1000) / 10 : 0;
      return {
        ...r,
        present_count: r.present_count ?? 0,
        excused_count: r.excused_count ?? 0,
        absent_count: r.absent_count ?? 0,
        attended_count: attended,
        percentage,
      };
    });

  const totals = subjectAttendance.reduce(
    (acc, s) => ({
      totalClasses: acc.totalClasses + s.total_classes,
      attendedClasses: acc.attendedClasses + s.attended_count,
      absentClasses: acc.absentClasses + s.absent_count,
    }),
    { totalClasses: 0, attendedClasses: 0, absentClasses: 0 }
  );

  const overallPercentage =
    totals.totalClasses > 0 ? Math.round((totals.attendedClasses / totals.totalClasses) * 1000) / 10 : 0;

  const fees = db
    .prepare(
      `SELECT id, academic_term, tuition_fee, exam_fee, lab_fee, total_fee,
              amount_paid, (total_fee - amount_paid) AS balance_due,
              due_date, status, last_payment_date, receipt_no
       FROM fees
       WHERE student_id = ?
       ORDER BY due_date DESC`
    )
    .all(profile.student_id);

  const announcements = db
    .prepare(
      `SELECT id, title, body, category, audience, author_name, is_pinned, created_at
       FROM announcements
       WHERE audience IN ('All', 'Students')
       ORDER BY is_pinned DESC, created_at DESC`
    )
    .all();

  const holidays = db
    .prepare(
      `SELECT id, title, holiday_date, holiday_type, description
       FROM holidays
       ORDER BY holiday_date ASC`
    )
    .all();

  res.json({
    profile,
    overallAttendance: {
      totalClasses: totals.totalClasses,
      attendedClasses: totals.attendedClasses,
      absentClasses: totals.absentClasses,
      percentage: overallPercentage,
    },
    subjectAttendance,
    fees,
    announcements,
    holidays,
  });
});

// =========================================================
// ADMINISTRATIVE OFFICE (AO) ROUTES
// =========================================================

app.get('/api/ao/fees', requireAuth, requireRole('ao'), (req: AuthedRequest, res: Response) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  const db = getDb();
  let sql = `
    SELECT f.id, f.student_id, f.academic_term, f.tuition_fee, f.exam_fee, f.lab_fee,
           f.total_fee, f.amount_paid, (f.total_fee - f.amount_paid) AS balance_due,
           f.due_date, f.status, f.last_payment_date, f.receipt_no,
           st.roll_number, st.year_of_study, st.semester, st.section,
           u.full_name, u.email,
           d.code AS department_code, d.name AS department_name
    FROM fees f
    JOIN students st ON st.id = f.student_id
    JOIN users u ON u.id = st.user_id
    JOIN departments d ON d.id = st.department_id
    WHERE 1=1
  `;
  const params: string[] = [];
  if (search) {
    sql += ' AND (lower(st.roll_number) LIKE ? OR lower(u.full_name) LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }
  if (statusFilter && ['Paid', 'Partial', 'Pending'].includes(statusFilter)) {
    sql += ' AND f.status = ?';
    params.push(statusFilter);
  }
  sql += ' ORDER BY st.roll_number ASC';

  const records = db.prepare(sql).all(...params);

  const summary = db
    .prepare(
      `SELECT
         COALESCE(SUM(total_fee), 0) AS total_billed,
         COALESCE(SUM(amount_paid), 0) AS total_collected,
         COALESCE(SUM(total_fee - amount_paid), 0) AS total_pending,
         SUM(CASE WHEN status = 'Paid' THEN 1 ELSE 0 END) AS paid_count,
         SUM(CASE WHEN status = 'Partial' THEN 1 ELSE 0 END) AS partial_count,
         SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_count
       FROM fees`
    )
    .get();

  const byDepartment = db
    .prepare(
      `SELECT d.code, d.name,
              COUNT(f.id) AS student_count,
              SUM(f.total_fee) AS billed,
              SUM(f.amount_paid) AS collected,
              SUM(f.total_fee - f.amount_paid) AS pending
       FROM fees f
       JOIN students st ON st.id = f.student_id
       JOIN departments d ON d.id = st.department_id
       GROUP BY d.id
       ORDER BY d.code ASC`
    )
    .all();

  res.json({ summary, byDepartment, records });
});

app.patch('/api/ao/fees/:feeId/payment', requireAuth, requireRole('ao'), (req: AuthedRequest, res: Response) => {
  const feeId = parsePositiveInt(req.params.feeId);
  const { amount } = req.body ?? {};
  const paymentAmount = Number(amount);

  if (!feeId || !Number.isFinite(paymentAmount) || paymentAmount <= 0) {
    res.status(400).json({ error: 'Valid positive payment amount is required.' });
    return;
  }

  const db = getDb();
  const fee = db
    .prepare('SELECT id, total_fee, amount_paid FROM fees WHERE id = ?')
    .get(feeId) as { id: number; total_fee: number; amount_paid: number } | undefined;

  if (!fee) {
    res.status(404).json({ error: 'Fee record not found.' });
    return;
  }

  const nextPaid = Math.min(fee.total_fee, Math.round((fee.amount_paid + paymentAmount) * 100) / 100);
  const nextStatus = nextPaid >= fee.total_fee ? 'Paid' : nextPaid > 0 ? 'Partial' : 'Pending';
  const today = new Date().toISOString().slice(0, 10);
  const receiptNo = `RCP-2026-${Math.floor(1300 + Math.random() * 8600)}`;

  db.prepare(
    `UPDATE fees
     SET amount_paid = ?, status = ?, last_payment_date = ?, receipt_no = ?
     WHERE id = ?`
  ).run(nextPaid, nextStatus, today, receiptNo, feeId);

  res.json({ ok: true, amountPaid: nextPaid, status: nextStatus, receiptNo, lastPaymentDate: today });
});

// =========================================================
// PLACEMENT OFFICER ROUTES
// =========================================================

app.get('/api/placement/overview', requireAuth, requireRole('placement'), (_req: AuthedRequest, res: Response) => {
  const db = getDb();
  const jobs = db
    .prepare(
      `SELECT id, company_name, company_sector, job_role, package_lpa, location,
              description, eligibility_criteria, min_cgpa, eligible_departments,
              deadline, status, created_at
       FROM job_notifications
       ORDER BY CASE WHEN status = 'Open' THEN 0 ELSE 1 END, deadline ASC`
    )
    .all()
    .map((job) => {
      const j = job as {
        id: number;
        company_name: string;
        status: string;
        min_cgpa: number;
        eligible_departments: string;
      };
      const depts = j.eligible_departments
        .split(',')
        .map((d) => d.trim().toUpperCase())
        .filter(Boolean);
      let eligibleCount = 0;
      if (depts.length > 0) {
        const placeholders = depts.map(() => '?').join(',');
        eligibleCount = (
          db
            .prepare(
              `SELECT COUNT(*) AS c
               FROM students st
               JOIN departments d ON d.id = st.department_id
               WHERE st.cgpa >= ? AND d.code IN (${placeholders})`
            )
            .get(j.min_cgpa, ...depts) as { c: number }
        ).c;
      }
      return { ...j, eligible_count: eligibleCount };
    });

  const announcements = db
    .prepare(
      `SELECT id, title, body, category, audience, author_name, is_pinned, created_at
       FROM announcements
       WHERE category = 'Placements' OR audience = 'Students' OR audience = 'All'
       ORDER BY is_pinned DESC, created_at DESC`
    )
    .all();

  const metrics = {
    totalDrives: jobs.length,
    openDrives: jobs.filter((j) => j.status === 'Open').length,
    companiesCount: new Set(jobs.map((j) => j.company_name)).size,
    totalStudents: (db.prepare('SELECT COUNT(*) AS c FROM students').get() as { c: number }).c,
  };

  res.json({ metrics, jobs, announcements });
});

app.post('/api/placement/jobs', requireAuth, requireRole('placement'), (req: AuthedRequest, res: Response) => {
  const {
    companyName,
    companySector,
    jobRole,
    packageLpa,
    location,
    description,
    eligibilityCriteria,
    minCgpa,
    eligibleDepartments,
    deadline,
  } = req.body ?? {};

  if (
    !isNonEmptyString(companyName, 120) ||
    !isNonEmptyString(jobRole, 120) ||
    !isNonEmptyString(packageLpa, 40) ||
    !isNonEmptyString(description, 1200) ||
    !isNonEmptyString(eligibilityCriteria, 600) ||
    !isNonEmptyString(eligibleDepartments, 120) ||
    !isIsoDate(deadline)
  ) {
    res.status(400).json({ error: 'All required job notification fields and a valid deadline must be provided.' });
    return;
  }

  const safeCgpa = Number.isFinite(Number(minCgpa)) ? Math.max(0, Math.min(10, Number(minCgpa))) : 6.0;

  const result = getDb()
    .prepare(
      `INSERT INTO job_notifications
       (company_name, company_sector, job_role, package_lpa, location, description,
        eligibility_criteria, min_cgpa, eligible_departments, deadline, status, posted_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?)`
    )
    .run(
      companyName.trim(),
      cleanText(companySector, 80) || 'Technology',
      jobRole.trim(),
      packageLpa.trim(),
      cleanText(location, 100) || 'Bengaluru · Hybrid',
      description.trim(),
      eligibilityCriteria.trim(),
      safeCgpa,
      eligibleDepartments.trim().toUpperCase(),
      deadline,
      req.user!.id
    );

  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

app.put('/api/placement/jobs/:id', requireAuth, requireRole('placement'), (req: AuthedRequest, res: Response) => {
  const jobId = parsePositiveInt(req.params.id);
  if (!jobId) {
    res.status(400).json({ error: 'Invalid job notification ID.' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM job_notifications WHERE id = ?').get(jobId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Job notification not found.' });
    return;
  }

  const { status, deadline, packageLpa, description, eligibilityCriteria } = req.body ?? {};
  const nextStatus = status === 'Open' || status === 'Closed' ? status : String(existing.status);
  const nextDeadline = isIsoDate(deadline) ? deadline : String(existing.deadline);
  const nextPackage = isNonEmptyString(packageLpa, 40) ? packageLpa.trim() : String(existing.package_lpa);
  const nextDesc = isNonEmptyString(description, 1200) ? description.trim() : String(existing.description);
  const nextElig = isNonEmptyString(eligibilityCriteria, 600)
    ? eligibilityCriteria.trim()
    : String(existing.eligibility_criteria);

  db.prepare(
    `UPDATE job_notifications
     SET status = ?, deadline = ?, package_lpa = ?, description = ?, eligibility_criteria = ?
     WHERE id = ?`
  ).run(nextStatus, nextDeadline, nextPackage, nextDesc, nextElig, jobId);

  res.json({ ok: true });
});

app.delete('/api/placement/jobs/:id', requireAuth, requireRole('placement'), (req: AuthedRequest, res: Response) => {
  const jobId = parsePositiveInt(req.params.id);
  if (!jobId) {
    res.status(400).json({ error: 'Invalid job ID.' });
    return;
  }
  getDb().prepare('DELETE FROM job_notifications WHERE id = ?').run(jobId);
  res.json({ ok: true });
});

app.post('/api/placement/announcements', requireAuth, requireRole('placement'), (req: AuthedRequest, res: Response) => {
  const { title, body } = req.body ?? {};
  if (!isNonEmptyString(title, 160) || !isNonEmptyString(body, 1000)) {
    res.status(400).json({ error: 'Title and message are required.' });
    return;
  }
  const result = getDb()
    .prepare(
      `INSERT INTO announcements (title, body, category, audience, created_by, author_name, is_pinned)
       VALUES (?, ?, 'Placements', 'Students', ?, ?, 0)`
    )
    .run(title.trim(), body.trim(), req.user!.id, req.user!.fullName);
  res.status(201).json({ ok: true, id: Number(result.lastInsertRowid) });
});

// Unknown API routes return JSON 404
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// =========================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC SERVING
// =========================================================

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const distPath = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distPath, 'index.html');
  const isDev =
    process.env.NODE_ENV === 'development' ||
    process.env.npm_lifecycle_event === 'dev';
  const serveStatic =
    process.env.NODE_ENV === 'production' ||
    (!isDev && fs.existsSync(distIndex));

  if (serveStatic && fs.existsSync(distIndex)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Smart College Management System listening on http://localhost:${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
