-- MySQL-compatible schema for Smart College Management System
-- Engine: InnoDB | Charset: utf8mb4
-- Use this file when migrating from SQLite to MySQL 8.0+

CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(16) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  building VARCHAR(120) NOT NULL,
  hod_name VARCHAR(120) NOT NULL,
  established_year INT NOT NULL,
  intake_capacity INT NOT NULL,
  description TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('hod', 'faculty', 'student', 'ao', 'placement') NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  department_id INT NULL,
  phone VARCHAR(32) NOT NULL DEFAULT '',
  avatar_url VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_dept FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS students (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  roll_number VARCHAR(32) NOT NULL UNIQUE,
  department_id INT NOT NULL,
  year_of_study TINYINT NOT NULL,
  semester TINYINT NOT NULL,
  section VARCHAR(8) NOT NULL,
  admission_year INT NOT NULL,
  cgpa DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  guardian_name VARCHAR(120) NOT NULL,
  guardian_phone VARCHAR(32) NOT NULL,
  address VARCHAR(255) NOT NULL,
  CONSTRAINT fk_students_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_students_dept FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS faculty (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  employee_code VARCHAR(32) NOT NULL UNIQUE,
  department_id INT NOT NULL,
  designation VARCHAR(80) NOT NULL,
  qualification VARCHAR(120) NOT NULL,
  specialization VARCHAR(160) NOT NULL,
  joining_date DATE NOT NULL,
  office_room VARCHAR(32) NOT NULL,
  status ENUM('Active', 'On Leave') NOT NULL DEFAULT 'Active',
  CONSTRAINT fk_faculty_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_faculty_dept FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS subjects (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(24) NOT NULL UNIQUE,
  title VARCHAR(140) NOT NULL,
  department_id INT NOT NULL,
  faculty_id INT NOT NULL,
  semester TINYINT NOT NULL,
  credits TINYINT NOT NULL,
  CONSTRAINT fk_subjects_dept FOREIGN KEY (department_id) REFERENCES departments(id),
  CONSTRAINT fk_subjects_faculty FOREIGN KEY (faculty_id) REFERENCES faculty(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS syllabus (
  id INT AUTO_INCREMENT PRIMARY KEY,
  subject_id INT NOT NULL,
  unit_number TINYINT NOT NULL,
  unit_title VARCHAR(160) NOT NULL,
  topics TEXT NOT NULL,
  planned_hours TINYINT NOT NULL,
  status ENUM('Completed', 'In Progress', 'Scheduled') NOT NULL DEFAULT 'Scheduled',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_subject_unit (subject_id, unit_number),
  CONSTRAINT fk_syllabus_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  subject_id INT NOT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('Present', 'Absent', 'Excused') NOT NULL,
  marked_by INT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_student_subject_date (student_id, subject_id, attendance_date),
  CONSTRAINT fk_att_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
  CONSTRAINT fk_att_subject FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
  CONSTRAINT fk_att_marker FOREIGN KEY (marked_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS staff_attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  faculty_id INT NOT NULL,
  attendance_date DATE NOT NULL,
  status ENUM('Present', 'Absent', 'On Leave') NOT NULL,
  remarks VARCHAR(200) NOT NULL DEFAULT '',
  UNIQUE KEY uq_staff_date (faculty_id, attendance_date),
  CONSTRAINT fk_staff_att_faculty FOREIGN KEY (faculty_id) REFERENCES faculty(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS fees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  academic_term VARCHAR(48) NOT NULL,
  tuition_fee DECIMAL(10,2) NOT NULL,
  exam_fee DECIMAL(10,2) NOT NULL,
  lab_fee DECIMAL(10,2) NOT NULL,
  total_fee DECIMAL(10,2) NOT NULL,
  amount_paid DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  due_date DATE NOT NULL,
  status ENUM('Paid', 'Partial', 'Pending') NOT NULL DEFAULT 'Pending',
  last_payment_date DATE NULL,
  receipt_no VARCHAR(48) NULL,
  CONSTRAINT fk_fees_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS holidays (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(140) NOT NULL,
  holiday_date DATE NOT NULL,
  holiday_type ENUM('Academic', 'National', 'Festival', 'Exam Break') NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  created_by INT NULL,
  CONSTRAINT fk_holidays_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS job_notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(120) NOT NULL,
  company_sector VARCHAR(80) NOT NULL,
  job_role VARCHAR(120) NOT NULL,
  package_lpa VARCHAR(40) NOT NULL,
  location VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  eligibility_criteria TEXT NOT NULL,
  min_cgpa DECIMAL(3,2) NOT NULL DEFAULT 6.00,
  eligible_departments VARCHAR(120) NOT NULL,
  deadline DATE NOT NULL,
  status ENUM('Open', 'Closed') NOT NULL DEFAULT 'Open',
  posted_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_jobs_user FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS announcements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  category VARCHAR(48) NOT NULL,
  audience VARCHAR(48) NOT NULL,
  created_by INT NULL,
  author_name VARCHAR(120) NOT NULL,
  is_pinned TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ann_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
