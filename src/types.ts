export type UserRole = 'hod' | 'faculty' | 'student' | 'ao' | 'placement';

export interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: UserRole;
  fullName: string;
  departmentId: number | null;
  departmentCode: string | null;
  departmentName: string | null;
  phone: string;
  avatarUrl: string | null;
}

export interface HolidayItem {
  id: number;
  title: string;
  holiday_date: string;
  holiday_type: 'Academic' | 'National' | 'Festival' | 'Exam Break';
  description: string;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  body: string;
  category: string;
  audience: string;
  author_name: string;
  is_pinned: number;
  created_at: string;
}

export interface JobNotification {
  id: number;
  company_name: string;
  company_sector: string;
  job_role: string;
  package_lpa: string;
  location: string;
  description: string;
  eligibility_criteria: string;
  min_cgpa: number;
  eligible_departments: string;
  deadline: string;
  status: 'Open' | 'Closed';
  created_at: string;
  eligible_count?: number;
}

export interface DepartmentItem {
  id: number;
  code: string;
  name: string;
  building: string;
  hod_name: string;
  established_year: number;
  intake_capacity: number;
  description: string;
  faculty_count: number;
  student_count: number;
  subject_count: number;
}

export const ROLE_META: Record<
  UserRole,
  { label: string; shortLabel: string; subtitle: string }
> = {
  hod: {
    label: 'Head of Department',
    shortLabel: 'HOD',
    subtitle: 'Department oversight, staff & calendar',
  },
  faculty: {
    label: 'Faculty Member',
    shortLabel: 'Faculty',
    subtitle: 'Subjects, syllabus & student attendance',
  },
  student: {
    label: 'Student',
    shortLabel: 'Student',
    subtitle: 'Personal attendance, fees & notices',
  },
  ao: {
    label: 'Administrative Office',
    shortLabel: 'Admin Office',
    subtitle: 'Fee records, payments & reports',
  },
  placement: {
    label: 'Placement Officer',
    shortLabel: 'Placement',
    subtitle: 'Recruiters, drives & announcements',
  },
};
