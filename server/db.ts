import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;

function hashSeedPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function resolveDbPath(): string {
  if (process.env.SQLITE_DB_PATH) {
    const customDir = path.dirname(path.resolve(process.env.SQLITE_DB_PATH));
    if (!fs.existsSync(customDir)) {
      fs.mkdirSync(customDir, { recursive: true });
    }
    return path.resolve(process.env.SQLITE_DB_PATH);
  }

  const localDataDir = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(localDataDir)) {
      fs.mkdirSync(localDataDir, { recursive: true });
    }
    fs.accessSync(localDataDir, fs.constants.W_OK);
    return path.join(localDataDir, 'college.db');
  } catch {
    // Fallback to writable temp directory in read-only container environments
    const tmpDir = path.join(os.tmpdir(), 'smart-college-data');
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    return path.join(tmpDir, 'college.db');
  }
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // Ignore close errors during shutdown
    }
    dbInstance = null;
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = resolveDbPath();
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  // Use standard DELETE journal mode to avoid lingering -wal/-shm files during packaging/publishing
  db.exec('PRAGMA journal_mode = DELETE;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initializeSchema(db);
  seedIfEmpty(db);

  dbInstance = db;
  return db;
}

function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      building TEXT NOT NULL,
      hod_name TEXT NOT NULL,
      established_year INTEGER NOT NULL,
      intake_capacity INTEGER NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('hod', 'faculty', 'student', 'ao', 'placement')),
      full_name TEXT NOT NULL,
      department_id INTEGER NULL REFERENCES departments(id) ON DELETE SET NULL,
      phone TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      roll_number TEXT NOT NULL UNIQUE,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      year_of_study INTEGER NOT NULL,
      semester INTEGER NOT NULL,
      section TEXT NOT NULL,
      admission_year INTEGER NOT NULL,
      cgpa REAL NOT NULL DEFAULT 0,
      guardian_name TEXT NOT NULL,
      guardian_phone TEXT NOT NULL,
      address TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS faculty (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      employee_code TEXT NOT NULL UNIQUE,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      designation TEXT NOT NULL,
      qualification TEXT NOT NULL,
      specialization TEXT NOT NULL,
      joining_date TEXT NOT NULL,
      office_room TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'On Leave'))
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      faculty_id INTEGER NOT NULL REFERENCES faculty(id),
      semester INTEGER NOT NULL,
      credits INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS syllabus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      unit_number INTEGER NOT NULL,
      unit_title TEXT NOT NULL,
      topics TEXT NOT NULL,
      planned_hours INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Completed', 'In Progress', 'Scheduled')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(subject_id, unit_number)
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Excused')),
      marked_by INTEGER NOT NULL REFERENCES users(id),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, subject_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS staff_attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      faculty_id INTEGER NOT NULL REFERENCES faculty(id) ON DELETE CASCADE,
      attendance_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'On Leave')),
      remarks TEXT NOT NULL DEFAULT '',
      UNIQUE(faculty_id, attendance_date)
    );

    CREATE TABLE IF NOT EXISTS fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      academic_term TEXT NOT NULL,
      tuition_fee REAL NOT NULL,
      exam_fee REAL NOT NULL,
      lab_fee REAL NOT NULL,
      total_fee REAL NOT NULL,
      amount_paid REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Paid', 'Partial', 'Pending')),
      last_payment_date TEXT NULL,
      receipt_no TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      holiday_date TEXT NOT NULL,
      holiday_type TEXT NOT NULL CHECK (holiday_type IN ('Academic', 'National', 'Festival', 'Exam Break')),
      description TEXT NOT NULL DEFAULT '',
      created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS job_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company_name TEXT NOT NULL,
      company_sector TEXT NOT NULL,
      job_role TEXT NOT NULL,
      package_lpa TEXT NOT NULL,
      location TEXT NOT NULL,
      description TEXT NOT NULL,
      eligibility_criteria TEXT NOT NULL,
      min_cgpa REAL NOT NULL DEFAULT 6.0,
      eligible_departments TEXT NOT NULL,
      deadline TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Closed')),
      posted_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL,
      audience TEXT NOT NULL,
      created_by INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NULL REFERENCES users(id) ON DELETE SET NULL,
      identifier TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Requested',
      requested_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_att_student ON attendance(student_id);
    CREATE INDEX IF NOT EXISTS idx_att_subject_date ON attendance(subject_id, attendance_date);
    CREATE INDEX IF NOT EXISTS idx_fees_student ON fees(student_id);
    CREATE INDEX IF NOT EXISTS idx_students_roll ON students(roll_number);
  `);
}

function seedIfEmpty(db: DatabaseSync): void {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM departments').get() as { count: number };
  if (existing.count > 0) {
    return;
  }

  db.exec('BEGIN TRANSACTION;');
  try {
    const insertDept = db.prepare(`
      INSERT INTO departments (code, name, building, hod_name, established_year, intake_capacity, description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const cseId = Number(
      insertDept.run(
        'CSE',
        'Computer Science & Engineering',
        'North Atrium, Block A',
        'Dr. Priya Menon',
        2008,
        180,
        'Core computing sciences, distributed systems, data engineering, and applied machine intelligence.'
      ).lastInsertRowid
    );
    const eceId = Number(
      insertDept.run(
        'ECE',
        'Electronics & Communication',
        'Science Wing, Block B',
        'Dr. Rajesh Iyer',
        2009,
        120,
        'Embedded architectures, VLSI design, signal processing, and wireless communication labs.'
      ).lastInsertRowid
    );
    const mechId = Number(
      insertDept.run(
        'MECH',
        'Mechanical Engineering',
        'Engineering Hall, Block C',
        'Dr. Kavita Rao',
        2011,
        120,
        'Thermodynamics, precision manufacturing, CAD/CAM systems, and industrial robotics.'
      ).lastInsertRowid
    );

    const insertUser = db.prepare(`
      INSERT INTO users (username, email, password_hash, role, full_name, department_id, phone, avatar_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const hodAvatar = '/src/assets/images/avatar_hod_1798021891743.jpg';
    const facultyAvatar = '/src/assets/images/avatar_faculty_1798021892134.jpg';
    const studentAvatar = '/src/assets/images/avatar_student_1798021892313.jpg';

    // Administrative / Leadership Accounts
    const hodUserId = Number(
      insertUser.run(
        'hod.cse',
        'hod.cse@iasa.edu.in',
        hashSeedPassword('Hod@2026'),
        'hod',
        'Dr. Priya Menon',
        cseId,
        '+91 98400 11001',
        hodAvatar
      ).lastInsertRowid
    );

    const aoUserId = Number(
      insertUser.run(
        'ao.office',
        'ao.office@iasa.edu.in',
        hashSeedPassword('Admin@2026'),
        'ao',
        'Suresh Narayanan',
        null,
        '+91 98400 11002',
        null
      ).lastInsertRowid
    );

    const placementUserId = Number(
      insertUser.run(
        'placement.cell',
        'placement@iasa.edu.in',
        hashSeedPassword('Place@2026'),
        'placement',
        'Meera Subramanian',
        null,
        '+91 98400 11003',
        null
      ).lastInsertRowid
    );

    // Faculty Accounts
    const insertFaculty = db.prepare(`
      INSERT INTO faculty (user_id, employee_code, department_id, designation, qualification, specialization, joining_date, office_room, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const fac1UserId = Number(
      insertUser.run(
        'david.chen',
        'david.chen@iasa.edu.in',
        hashSeedPassword('Faculty@2026'),
        'faculty',
        'Prof. David Chen',
        cseId,
        '+91 98400 22001',
        facultyAvatar
      ).lastInsertRowid
    );
    const fac1Id = Number(
      insertFaculty.run(
        fac1UserId,
        'EMP-CSE-104',
        cseId,
        'Associate Professor',
        'M.Tech, Ph.D (Computer Science)',
        'Database Systems & Distributed Architecture',
        '2017-07-10',
        'A-304',
        'Active'
      ).lastInsertRowid
    );

    const fac2UserId = Number(
      insertUser.run(
        'ananya.sharma',
        'ananya.sharma@iasa.edu.in',
        hashSeedPassword('Faculty@2026'),
        'faculty',
        'Dr. Ananya Sharma',
        cseId,
        '+91 98400 22002',
        null
      ).lastInsertRowid
    );
    const fac2Id = Number(
      insertFaculty.run(
        fac2UserId,
        'EMP-CSE-109',
        cseId,
        'Assistant Professor',
        'Ph.D (Networks & Security)',
        'Computer Networks & Applied Cryptography',
        '2019-06-18',
        'A-308',
        'Active'
      ).lastInsertRowid
    );

    const fac3UserId = Number(
      insertUser.run(
        'vikram.patel',
        'vikram.patel@iasa.edu.in',
        hashSeedPassword('Faculty@2026'),
        'faculty',
        'Prof. Vikram Patel',
        cseId,
        '+91 98400 22003',
        null
      ).lastInsertRowid
    );
    const fac3Id = Number(
      insertFaculty.run(
        fac3UserId,
        'EMP-CSE-112',
        cseId,
        'Assistant Professor',
        'M.Tech (Software Engineering)',
        'Operating Systems & Compiler Design',
        '2021-01-12',
        'A-311',
        'Active'
      ).lastInsertRowid
    );

    const fac4UserId = Number(
      insertUser.run(
        'deepa.verma',
        'deepa.verma@iasa.edu.in',
        hashSeedPassword('Faculty@2026'),
        'faculty',
        'Dr. Deepa Verma',
        eceId,
        '+91 98400 22004',
        null
      ).lastInsertRowid
    );
    const fac4Id = Number(
      insertFaculty.run(
        fac4UserId,
        'EMP-ECE-205',
        eceId,
        'Associate Professor',
        'Ph.D (VLSI Design)',
        'Digital Circuits & Embedded Systems',
        '2016-08-01',
        'B-202',
        'Active'
      ).lastInsertRowid
    );

    const fac5UserId = Number(
      insertUser.run(
        'karthik.menon',
        'karthik.menon@iasa.edu.in',
        hashSeedPassword('Faculty@2026'),
        'faculty',
        'Prof. Karthik Menon',
        mechId,
        '+91 98400 22005',
        null
      ).lastInsertRowid
    );
    const fac5Id = Number(
      insertFaculty.run(
        fac5UserId,
        'EMP-MEC-301',
        mechId,
        'Senior Lecturer',
        'M.E. (Thermal Engineering)',
        'Fluid Mechanics & Energy Systems',
        '2018-07-04',
        'C-114',
        'On Leave'
      ).lastInsertRowid
    );

    // Subjects
    const insertSubject = db.prepare(`
      INSERT INTO subjects (code, title, department_id, faculty_id, semester, credits)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const subDbms = Number(insertSubject.run('CS501', 'Database Management Systems', cseId, fac1Id, 5, 4).lastInsertRowid);
    const subWeb = Number(insertSubject.run('CS502', 'Full-Stack Web Engineering', cseId, fac1Id, 5, 3).lastInsertRowid);
    const subCn = Number(insertSubject.run('CS503', 'Computer Networks', cseId, fac2Id, 5, 4).lastInsertRowid);
    const subOs = Number(insertSubject.run('CS504', 'Operating Systems', cseId, fac3Id, 5, 4).lastInsertRowid);
    const subSe = Number(insertSubject.run('CS505', 'Software Architecture', cseId, fac2Id, 5, 3).lastInsertRowid);
    const subEce = Number(insertSubject.run('EC501', 'Microcontrollers & Embedded Lab', eceId, fac4Id, 5, 4).lastInsertRowid);

    // Syllabus Units
    const insertSyllabus = db.prepare(`
      INSERT INTO syllabus (subject_id, unit_number, unit_title, topics, planned_hours, status)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const syllabusRows: Array<[number, number, string, string, number, string]> = [
      [subDbms, 1, 'Relational Model & ER Design', 'Conceptual modeling, cardinality, relational algebra, keys and integrity constraints.', 10, 'Completed'],
      [subDbms, 2, 'SQL & Query Optimization', 'Joins, subqueries, views, indexing with B+ trees, execution plans and tuning.', 12, 'Completed'],
      [subDbms, 3, 'Normalization & Schema Design', 'Functional dependencies, 1NF to BCNF decomposition, lossless join and dependency preservation.', 10, 'In Progress'],
      [subDbms, 4, 'Transactions & Concurrency Control', 'ACID properties, serializability, two-phase locking, deadlock handling, recovery logs.', 10, 'Scheduled'],

      [subWeb, 1, 'Semantic HTML & Modern Layout', 'Accessible markup, CSS Grid, Flexbox, responsive design systems and typography.', 8, 'Completed'],
      [subWeb, 2, 'Client Architecture & State', 'Component hierarchies, hooks, form validation, asynchronous requests and error boundaries.', 10, 'Completed'],
      [subWeb, 3, 'REST APIs & Authentication', 'HTTP methods, middleware pipelines, password hashing, session security and RBAC.', 10, 'In Progress'],
      [subWeb, 4, 'Database Integration & Deployment', 'Parameterized queries, migrations, environment configs, production bundling.', 8, 'Scheduled'],

      [subCn, 1, 'Network Layers & Physical Media', 'OSI and TCP/IP reference models, switching, framing, error detection codes.', 10, 'Completed'],
      [subCn, 2, 'Data Link & Routing Protocols', 'MAC addressing, ARP, subnetting, CIDR, Dijkstra and distance vector routing.', 12, 'Completed'],
      [subCn, 3, 'Transport Layer & Congestion Control', 'TCP handshake, sliding window, flow control, UDP datagrams and AIMD.', 10, 'In Progress'],
      [subCn, 4, 'Application Layer & Security', 'DNS, HTTP/2, TLS handshake, SMTP and firewall policy fundamentals.', 8, 'Scheduled'],

      [subOs, 1, 'Processes & Thread Scheduling', 'Process lifecycle, context switching, CPU scheduling algorithms, POSIX threads.', 10, 'Completed'],
      [subOs, 2, 'Process Synchronization', 'Critical section problem, mutexes, semaphores, monitors and classic sync problems.', 10, 'In Progress'],
      [subOs, 3, 'Memory Management', 'Paging, segmentation, TLB, virtual memory, page replacement policies.', 12, 'Scheduled'],
      [subOs, 4, 'File Systems & Storage', 'Inode structures, directory implementation, disk scheduling and journaling.', 8, 'Scheduled'],

      [subSe, 1, 'Requirements & System Modeling', 'Functional specs, UML sequence diagrams, stakeholder analysis and feasibility.', 8, 'Completed'],
      [subSe, 2, 'Modular Design & Patterns', 'SOLID principles, layered architecture, repository pattern and dependency inversion.', 10, 'In Progress'],
      [subSe, 3, 'Testing & Quality Verification', 'Unit testing, integration testing, boundary analysis and regression suites.', 8, 'Scheduled'],
      [subSe, 4, 'Maintenance & Documentation', 'Refactoring workflows, semantic versioning, technical ADRs and release checklists.', 6, 'Scheduled'],

      [subEce, 1, 'ARM Cortex Architecture', 'Registers, pipeline stages, instruction sets and memory-mapped I/O.', 10, 'Completed'],
      [subEce, 2, 'Timers, Interrupts & PWM', 'NVIC priority, hardware timers, waveform generation and debouncing.', 10, 'Completed'],
      [subEce, 3, 'Serial Communication Interfaces', 'UART, SPI, I2C bus protocols, framing and logic analyzer debugging.', 10, 'In Progress'],
      [subEce, 4, 'Real-Time Control Mini-Projects', 'Sensor interfacing, closed-loop PID basics and low-power sleep states.', 10, 'Scheduled'],
    ];

    for (const row of syllabusRows) {
      insertSyllabus.run(...row);
    }

    // Students (fictional accounts)
    const insertStudent = db.prepare(`
      INSERT INTO students (user_id, roll_number, department_id, year_of_study, semester, section, admission_year, cgpa, guardian_name, guardian_phone, address)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const studentSpecs = [
      { username: 'cs2401', email: 'aarav.nair@iasa.edu.in', name: 'Aarav Nair', dept: cseId, roll: 'CS2401', year: 3, sem: 5, sec: 'A', adm: 2024, cgpa: 8.72, phone: '+91 98401 30001', gName: 'Ramesh Nair', gPhone: '+91 98401 40001', addr: '14 Lakeview Road, Indiranagar', avatar: studentAvatar, paid: 85000, total: 85000, status: 'Paid', receipt: 'RCP-2026-1041', payDate: '2026-08-14' },
      { username: 'cs2402', email: 'maya.deshmukh@iasa.edu.in', name: 'Maya Deshmukh', dept: cseId, roll: 'CS2402', year: 3, sem: 5, sec: 'A', adm: 2024, cgpa: 9.14, phone: '+91 98401 30002', gName: 'Sanjay Deshmukh', gPhone: '+91 98401 40002', addr: '28 Cedar Park, Koramangala', avatar: null, paid: 50000, total: 85000, status: 'Partial', receipt: 'RCP-2026-1088', payDate: '2026-09-02' },
      { username: 'cs2403', email: 'rohan.kulkarni@iasa.edu.in', name: 'Rohan Kulkarni', dept: cseId, roll: 'CS2403', year: 3, sem: 5, sec: 'A', adm: 2024, cgpa: 7.45, phone: '+91 98401 30003', gName: 'Mahesh Kulkarni', gPhone: '+91 98401 40003', addr: '7 Maple Avenue, Jayanagar', avatar: null, paid: 0, total: 85000, status: 'Pending', receipt: null, payDate: null },
      { username: 'cs2404', email: 'diya.krishnan@iasa.edu.in', name: 'Diya Krishnan', dept: cseId, roll: 'CS2404', year: 3, sem: 5, sec: 'A', adm: 2024, cgpa: 8.88, phone: '+91 98401 30004', gName: 'Sunil Krishnan', gPhone: '+91 98401 40004', addr: '42 Green Crescent, Whitefield', avatar: null, paid: 85000, total: 85000, status: 'Paid', receipt: 'RCP-2026-1112', payDate: '2026-08-19' },
      { username: 'cs2405', email: 'aditya.rao@iasa.edu.in', name: 'Aditya Rao', dept: cseId, roll: 'CS2405', year: 3, sem: 5, sec: 'A', adm: 2024, cgpa: 7.92, phone: '+91 98401 30005', gName: 'Prakash Rao', gPhone: '+91 98401 40005', addr: '91 Oak Terrace, HSR Layout', avatar: null, paid: 42500, total: 85000, status: 'Partial', receipt: 'RCP-2026-1156', payDate: '2026-10-05' },
      { username: 'cs2406', email: 'sneha.bhat@iasa.edu.in', name: 'Sneha Bhat', dept: cseId, roll: 'CS2406', year: 3, sem: 5, sec: 'B', adm: 2024, cgpa: 8.31, phone: '+91 98401 30006', gName: 'Ganesh Bhat', gPhone: '+91 98401 40006', addr: '19 Riverbend Lane, Malleshwaram', avatar: null, paid: 85000, total: 85000, status: 'Paid', receipt: 'RCP-2026-1180', payDate: '2026-08-22' },
      { username: 'ec2401', email: 'nithin.jose@iasa.edu.in', name: 'Nithin Jose', dept: eceId, roll: 'EC2401', year: 3, sem: 5, sec: 'A', adm: 2024, cgpa: 8.05, phone: '+91 98401 30007', gName: 'Thomas Jose', gPhone: '+91 98401 40007', addr: '66 Silver Birch Rd, Hebbal', avatar: null, paid: 30000, total: 82000, status: 'Partial', receipt: 'RCP-2026-1204', payDate: '2026-09-17' },
      { username: 'me2401', email: 'tanvi.joshi@iasa.edu.in', name: 'Tanvi Joshi', dept: mechId, roll: 'ME2401', year: 3, sem: 5, sec: 'A', adm: 2024, cgpa: 8.54, phone: '+91 98401 30008', gName: 'Vinay Joshi', gPhone: '+91 98401 40008', addr: '5 Station Road, Rajajinagar', avatar: null, paid: 0, total: 78000, status: 'Pending', receipt: null, payDate: null },
    ];

    const insertFee = db.prepare(`
      INSERT INTO fees (student_id, academic_term, tuition_fee, exam_fee, lab_fee, total_fee, amount_paid, due_date, status, last_payment_date, receipt_no)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const studentIds: Array<{ id: number; dept: number; roll: string }> = [];

    for (const s of studentSpecs) {
      const uId = Number(
        insertUser.run(
          s.username,
          s.email,
          hashSeedPassword('Student@2026'),
          'student',
          s.name,
          s.dept,
          s.phone,
          s.avatar
        ).lastInsertRowid
      );

      const stId = Number(
        insertStudent.run(
          uId,
          s.roll,
          s.dept,
          s.year,
          s.sem,
          s.sec,
          s.adm,
          s.cgpa,
          s.gName,
          s.gPhone,
          s.addr
        ).lastInsertRowid
      );

      studentIds.push({ id: stId, dept: s.dept, roll: s.roll });

      const examFee = 5000;
      const labFee = s.dept === mechId ? 8000 : 10000;
      const tuitionFee = s.total - examFee - labFee;
      insertFee.run(
        stId,
        '2026–27 · Semester V',
        tuitionFee,
        examFee,
        labFee,
        s.total,
        s.paid,
        '2027-01-15',
        s.status,
        s.payDate,
        s.receipt
      );
    }

    // Seed Attendance records over recent class dates (deterministic realistic variation)
    const dates = [
      '2026-11-23', '2026-11-25', '2026-11-27', '2026-11-30',
      '2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09',
      '2026-12-11', '2026-12-14', '2026-12-16', '2026-12-18',
      '2026-12-21', '2026-12-22',
    ];

    const cseSubjects = [
      { id: subDbms, marker: fac1UserId },
      { id: subWeb, marker: fac1UserId },
      { id: subCn, marker: fac2UserId },
      { id: subOs, marker: fac3UserId },
      { id: subSe, marker: fac2UserId },
    ];

    const insertAtt = db.prepare(`
      INSERT OR IGNORE INTO attendance (student_id, subject_id, attendance_date, status, marked_by)
      VALUES (?, ?, ?, ?, ?)
    `);

    for (const st of studentIds) {
      if (st.dept === cseId) {
        for (let si = 0; si < cseSubjects.length; si++) {
          const subj = cseSubjects[si];
          for (let di = 0; di < dates.length; di++) {
            let status = 'Present';
            // Give distinct per-student attendance profiles so Student A vs Student B is clearly visible
            if (st.roll === 'CS2401') {
              // Strong attendance ~91%
              if ((di + si) % 13 === 4) status = 'Absent';
              else if (di === 9 && si === 3) status = 'Excused';
            } else if (st.roll === 'CS2402') {
              // Moderate-high ~81% with shortfall in CS504
              if (si === 3 && [1, 4, 7, 10, 12].includes(di)) status = 'Absent';
              else if ((di + si * 2) % 7 === 0) status = 'Absent';
            } else if (st.roll === 'CS2403') {
              // Low attendance warning ~64%
              if ((di + si) % 3 === 0) status = 'Absent';
            } else if (st.roll === 'CS2404') {
              if (di === 6 && si === 2) status = 'Absent';
            } else if (st.roll === 'CS2405') {
              if ((di + si) % 5 === 2) status = 'Absent';
            } else if (st.roll === 'CS2406') {
              if ((di + si) % 8 === 1) status = 'Absent';
            }
            insertAtt.run(st.id, subj.id, dates[di], status, subj.marker);
          }
        }
      } else {
        for (let di = 0; di < dates.length; di++) {
          const status = di % 6 === 2 ? 'Absent' : 'Present';
          insertAtt.run(st.id, subEce, dates[di], status, fac4UserId);
        }
      }
    }

    // Staff attendance for HOD dashboard
    const insertStaffAtt = db.prepare(`
      INSERT OR IGNORE INTO staff_attendance (faculty_id, attendance_date, status, remarks)
      VALUES (?, ?, ?, ?)
    `);
    const staffDates = ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22'];
    const allFaculty = [fac1Id, fac2Id, fac3Id, fac4Id, fac5Id];
    for (const fId of allFaculty) {
      for (let i = 0; i < staffDates.length; i++) {
        let status = 'Present';
        let remarks = '';
        if (fId === fac5Id && i >= 3) {
          status = 'On Leave';
          remarks = 'Approved medical leave';
        } else if (fId === fac3Id && i === 1) {
          status = 'On Leave';
          remarks = 'Conference travel';
        }
        insertStaffAtt.run(fId, staffDates[i], status, remarks);
      }
    }

    // Holidays
    const insertHoliday = db.prepare(`
      INSERT INTO holidays (title, holiday_date, holiday_type, description, created_by)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertHoliday.run('Winter Break Begins', '2026-12-25', 'Academic', 'Campus closes for winter recess; labs resume January 2.', hodUserId);
    insertHoliday.run('New Year Day', '2027-01-01', 'National', 'Public holiday across all departments and offices.', hodUserId);
    insertHoliday.run('Harvest Festival (Pongal / Sankranti)', '2027-01-14', 'Festival', 'Traditional festival holiday; hostels remain open.', hodUserId);
    insertHoliday.run('Republic Day', '2027-01-26', 'National', 'Flag hoisting at Main Courtyard at 8:30 AM.', hodUserId);
    insertHoliday.run('Mid-Semester Preparation Break', '2027-03-04', 'Exam Break', 'Study leave prior to Semester V internal assessments.', hodUserId);

    // Job Notifications (Placement Office)
    const insertJob = db.prepare(`
      INSERT INTO job_notifications (company_name, company_sector, job_role, package_lpa, location, description, eligibility_criteria, min_cgpa, eligible_departments, deadline, status, posted_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertJob.run(
      'Northstar Cloud Systems',
      'Enterprise Software',
      'Associate Software Engineer',
      '9.5 LPA',
      'Bengaluru · Hybrid',
      'Build backend API services, distributed data pipelines, and internal developer tooling across core cloud infrastructure teams.',
      'No active backlogs; strong proficiency in data structures, SQL, and RESTful architecture.',
      7.5,
      'CSE, ECE',
      '2027-01-20',
      'Open',
      placementUserId
    );
    insertJob.run(
      'Meridian Semiconductor',
      'Hardware & Silicon',
      'Embedded Firmware Intern (PPO)',
      '7.2 LPA',
      'Hyderabad · Onsite',
      'Six-month internship focused on bare-metal C programming, RTOS drivers, and hardware-in-the-loop verification.',
      'Coursework in Microcontrollers or Operating Systems required; lab project preferred.',
      7.0,
      'ECE, CSE',
      '2027-01-12',
      'Open',
      placementUserId
    );
    insertJob.run(
      'Apex Analytics Group',
      'Data & FinTech',
      'Junior Data Engineer',
      '8.4 LPA',
      'Pune · Hybrid',
      'Design warehouse schemas, automate ETL workflows, and collaborate with risk analysts on reporting pipelines.',
      'Demonstrated SQL tuning skills and Python or Node.js scripting familiarity.',
      7.8,
      'CSE',
      '2027-01-28',
      'Open',
      placementUserId
    );
    insertJob.run(
      'Helios Automation',
      'Industrial Robotics',
      'Graduate Control Systems Engineer',
      '6.8 LPA',
      'Chennai · Onsite',
      'Assist senior engineers with PLC integration, CAD prototyping, and automated assembly cell diagnostics.',
      'Final or pre-final year students with no standing arrears.',
      6.5,
      'MECH, ECE',
      '2027-02-05',
      'Open',
      placementUserId
    );
    insertJob.run(
      'Riverbend Digital Labs',
      'Product Engineering',
      'Frontend Engineering Trainee',
      '6.2 LPA',
      'Bengaluru · Remote',
      'Ship accessible React interfaces, design system components, and automated browser test coverage.',
      'Portfolio with at least two deployed web applications.',
      6.8,
      'CSE, ECE',
      '2026-12-15',
      'Closed',
      placementUserId
    );

    // Announcements
    const insertAnn = db.prepare(`
      INSERT INTO announcements (title, body, category, audience, created_by, author_name, is_pinned)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    insertAnn.run(
      'Semester V Internal Assessment Timetable',
      'Internal Theory Examinations begin January 18, 2027. Seating arrangements will be published by the department office three days prior. Minimum 75% attendance is required for hall ticket clearance.',
      'Academics',
      'All',
      hodUserId,
      'Dr. Priya Menon',
      1
    );
    insertAnn.run(
      'Semester V Tuition Fee Deadline Reminder',
      'Students with pending or partial Semester V balances are requested to settle dues through the Administrative Office before January 15, 2027 to avoid late registration surcharges.',
      'Accounts',
      'Students',
      aoUserId,
      'Suresh Narayanan',
      1
    );
    insertAnn.run(
      'Northstar Cloud Pre-Placement Talk',
      'A mandatory pre-placement briefing for registered CSE and ECE candidates is scheduled for January 6, 2027 at 10:30 AM in the Main Auditorium. Bring your updated resume copy.',
      'Placements',
      'Students',
      placementUserId,
      'Meera Subramanian',
      0
    );
    insertAnn.run(
      'Faculty Syllabus Audit Meeting',
      'All CSE course coordinators are requested to submit updated Unit 3 completion notes ahead of the departmental review on December 24 at 2:00 PM in Conference Room A-201.',
      'Department',
      'Faculty',
      hodUserId,
      'Dr. Priya Menon',
      0
    );
    insertAnn.run(
      'Winter Break Library & Lab Hours',
      'The Central Library remains open from 9:00 AM to 4:00 PM on non-holiday weekdays during winter recess. Computing labs close for maintenance between December 26 and December 30.',
      'Campus',
      'All',
      hodUserId,
      'Dr. Priya Menon',
      0
    );

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
