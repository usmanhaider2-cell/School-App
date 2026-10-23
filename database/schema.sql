-- =============================================================================
-- NORTHSTAR ACADEMY ERP — NORMALIZED POSTGRESQL DATABASE SCHEMA (DDL)
-- Supports Section 7 & Section 15 Data Integrity Rules:
--   1. Calculated balances derived from charges, discounts, fines, and payments
--   2. Uniqueness constraints on admission_no, employee_id, and attendance entries
--   3. Referential integrity with explicit foreign keys and soft-archival flags
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Schools & Institutional Configuration
CREATE TABLE schools (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(160) NOT NULL,
  code VARCHAR(32) NOT NULL UNIQUE,
  motto VARCHAR(255),
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  address TEXT NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'America/New_York',
  currency VARCHAR(12) NOT NULL DEFAULT 'USD',
  current_academic_year_id VARCHAR(36) NOT NULL,
  allow_decimal_marks BOOLEAN NOT NULL DEFAULT FALSE,
  approved_leave_counts_as_present BOOLEAN NOT NULL DEFAULT TRUE,
  teacher_can_view_fee_status BOOLEAN NOT NULL DEFAULT TRUE,
  attendance_edit_window_days INTEGER NOT NULL DEFAULT 7,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Academic Years & Terms
CREATE TABLE academic_years (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(64) NOT NULL UNIQUE,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(24) NOT NULL CHECK (status IN ('Active', 'Upcoming', 'Archived'))
);

CREATE TABLE academic_terms (
  id VARCHAR(36) PRIMARY KEY,
  academic_year_id VARCHAR(36) NOT NULL REFERENCES academic_years(id) ON DELETE RESTRICT,
  name VARCHAR(80) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE
);

-- 3. Users, Roles & Authentication
CREATE TABLE users (
  id VARCHAR(36) PRIMARY KEY,
  email VARCHAR(160) NOT NULL UNIQUE,
  username VARCHAR(80) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  full_name VARCHAR(140) NOT NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('Admin', 'Teacher', 'Student')),
  status VARCHAR(24) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'Archived')),
  phone VARCHAR(40),
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_role_status ON users(role, status);

-- 4. Classes, Sections & Subjects
CREATE TABLE classes (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(64) NOT NULL,
  grade_level INTEGER NOT NULL,
  academic_year_id VARCHAR(36) NOT NULL REFERENCES academic_years(id),
  room_number VARCHAR(32),
  capacity INTEGER NOT NULL DEFAULT 35,
  status VARCHAR(24) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Archived')),
  UNIQUE (name, academic_year_id)
);

CREATE TABLE sections (
  id VARCHAR(36) PRIMARY KEY,
  class_id VARCHAR(36) NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  name VARCHAR(32) NOT NULL,
  class_teacher_id VARCHAR(36) REFERENCES users(id),
  capacity INTEGER NOT NULL DEFAULT 30,
  room VARCHAR(32),
  UNIQUE (class_id, name)
);

CREATE TABLE subjects (
  id VARCHAR(36) PRIMARY KEY,
  code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  department VARCHAR(80) NOT NULL,
  max_marks INTEGER NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  pass_marks INTEGER NOT NULL DEFAULT 40 CHECK (pass_marks >= 0),
  is_elective BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(24) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Archived'))
);

-- 5. Teacher Profiles & Class-Subject Assignments
CREATE TABLE teacher_profiles (
  user_id VARCHAR(36) PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  employee_id VARCHAR(32) NOT NULL UNIQUE,
  department VARCHAR(80) NOT NULL,
  qualification VARCHAR(160) NOT NULL,
  specialization VARCHAR(160),
  joining_date DATE NOT NULL,
  address TEXT,
  emergency_contact VARCHAR(80)
);

CREATE TABLE teacher_assignments (
  id VARCHAR(36) PRIMARY KEY,
  teacher_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  class_id VARCHAR(36) NOT NULL REFERENCES classes(id) ON DELETE RESTRICT,
  section_id VARCHAR(36) NOT NULL REFERENCES sections(id) ON DELETE RESTRICT,
  subject_id VARCHAR(36) NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
  academic_year_id VARCHAR(36) NOT NULL REFERENCES academic_years(id),
  schedule_slot VARCHAR(80),
  UNIQUE (class_id, section_id, subject_id, academic_year_id)
);

CREATE INDEX idx_teacher_assignments_teacher ON teacher_assignments(teacher_id);

-- 6. Student Profiles, Guardians & Enrollment History
CREATE TABLE student_profiles (
  user_id VARCHAR(36) PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  admission_no VARCHAR(32) NOT NULL UNIQUE,
  roll_no VARCHAR(24) NOT NULL,
  date_of_birth DATE NOT NULL,
  gender VARCHAR(24) NOT NULL,
  blood_group VARCHAR(12),
  class_id VARCHAR(36) NOT NULL REFERENCES classes(id),
  section_id VARCHAR(36) NOT NULL REFERENCES sections(id),
  admission_date DATE NOT NULL,
  address TEXT NOT NULL,
  guardian_name VARCHAR(140) NOT NULL,
  guardian_relation VARCHAR(40) NOT NULL,
  guardian_phone VARCHAR(40) NOT NULL,
  guardian_email VARCHAR(160),
  guardian_occupation VARCHAR(100),
  medical_notes TEXT
);

CREATE INDEX idx_student_class_section ON student_profiles(class_id, section_id);

CREATE TABLE enrollment_history (
  id VARCHAR(36) PRIMARY KEY,
  student_id VARCHAR(36) NOT NULL REFERENCES users(id),
  academic_year_id VARCHAR(36) NOT NULL REFERENCES academic_years(id),
  from_class_id VARCHAR(36),
  from_section_id VARCHAR(36),
  to_class_id VARCHAR(36) NOT NULL REFERENCES classes(id),
  to_section_id VARCHAR(36) NOT NULL REFERENCES sections(id),
  action_type VARCHAR(32) NOT NULL CHECK (action_type IN ('Initial Admission', 'Promotion', 'Section Transfer', 'Class Transfer')),
  notes TEXT,
  recorded_by VARCHAR(36) NOT NULL REFERENCES users(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Attendance Sessions, Records & Amendment History
CREATE TABLE attendance_records (
  id VARCHAR(36) PRIMARY KEY,
  student_id VARCHAR(36) NOT NULL REFERENCES users(id),
  class_id VARCHAR(36) NOT NULL REFERENCES classes(id),
  section_id VARCHAR(36) NOT NULL REFERENCES sections(id),
  date DATE NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('Present', 'Absent', 'Late', 'Approved Leave')),
  session_state VARCHAR(24) NOT NULL DEFAULT 'Saved' CHECK (session_state IN ('Draft', 'Saved', 'Finalized')),
  remarks TEXT,
  recorded_by VARCHAR(36) NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, class_id, section_id, date)
);

CREATE INDEX idx_attendance_date_class ON attendance_records(date, class_id, section_id);

-- 8. Assessments & Student Marks
CREATE TABLE assessments (
  id VARCHAR(36) PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  type VARCHAR(32) NOT NULL CHECK (type IN ('Midterm Exam', 'Final Exam', 'Quiz', 'Assignment', 'Lab Practical')),
  academic_year_id VARCHAR(36) NOT NULL REFERENCES academic_years(id),
  term_id VARCHAR(36) NOT NULL REFERENCES academic_terms(id),
  class_id VARCHAR(36) NOT NULL REFERENCES classes(id),
  section_id VARCHAR(36) NOT NULL REFERENCES sections(id),
  subject_id VARCHAR(36) NOT NULL REFERENCES subjects(id),
  max_marks NUMERIC(6,2) NOT NULL CHECK (max_marks > 0),
  pass_marks NUMERIC(6,2) NOT NULL CHECK (pass_marks >= 0),
  weightage_percent NUMERIC(5,2) NOT NULL DEFAULT 100,
  scheduled_date DATE NOT NULL,
  due_date DATE,
  instructions TEXT,
  workflow_status VARCHAR(24) NOT NULL DEFAULT 'Draft' CHECK (workflow_status IN ('Draft', 'Submitted', 'Approved', 'Returned', 'Locked')),
  created_by VARCHAR(36) NOT NULL REFERENCES users(id),
  approved_by VARCHAR(36) REFERENCES users(id),
  approved_at TIMESTAMPTZ
);

CREATE TABLE student_marks (
  id VARCHAR(36) PRIMARY KEY,
  assessment_id VARCHAR(36) NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  student_id VARCHAR(36) NOT NULL REFERENCES users(id),
  obtained_marks NUMERIC(6,2) NOT NULL CHECK (obtained_marks >= 0),
  grade VARCHAR(8) NOT NULL,
  teacher_remarks TEXT,
  remarks_visible_to_student BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by VARCHAR(36) NOT NULL REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assessment_id, student_id)
);

-- 9. Student Evaluations & Behavioral/Progress Notes
CREATE TABLE student_evaluations (
  id VARCHAR(36) PRIMARY KEY,
  student_id VARCHAR(36) NOT NULL REFERENCES users(id),
  teacher_id VARCHAR(36) NOT NULL REFERENCES users(id),
  subject_id VARCHAR(36) REFERENCES subjects(id),
  category VARCHAR(40) NOT NULL CHECK (category IN ('Academic Progress', 'Strengths & Growth', 'Participation', 'Classroom Observation')),
  note TEXT NOT NULL,
  strengths TEXT,
  improvement_areas TEXT,
  is_visible_to_student BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Finance: Fee Structures, Challans, Payments & Fines
CREATE TABLE fee_structures (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  class_id VARCHAR(36) NOT NULL REFERENCES classes(id),
  academic_year_id VARCHAR(36) NOT NULL REFERENCES academic_years(id),
  frequency VARCHAR(24) NOT NULL CHECK (frequency IN ('Monthly', 'Term', 'Annual')),
  tuition_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  laboratory_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  library_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  technology_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  sports_fee NUMERIC(10,2) NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'Active'
);

CREATE TABLE fee_challans (
  id VARCHAR(36) PRIMARY KEY,
  challan_no VARCHAR(40) NOT NULL UNIQUE,
  student_id VARCHAR(36) NOT NULL REFERENCES users(id),
  class_id VARCHAR(36) NOT NULL REFERENCES classes(id),
  section_id VARCHAR(36) NOT NULL REFERENCES sections(id),
  fee_structure_id VARCHAR(36) REFERENCES fee_structures(id),
  fee_period VARCHAR(64) NOT NULL,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  discount_reason VARCHAR(160),
  status VARCHAR(24) NOT NULL CHECK (status IN ('Draft', 'Issued', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled')),
  payment_instructions TEXT NOT NULL,
  created_by VARCHAR(36) NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE challan_items (
  id VARCHAR(36) PRIMARY KEY,
  challan_id VARCHAR(36) NOT NULL REFERENCES fee_challans(id) ON DELETE CASCADE,
  label VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL CHECK (category IN ('Tuition', 'Lab', 'Library', 'Technology', 'Sports', 'Fine', 'Arrears', 'Other')),
  amount NUMERIC(10,2) NOT NULL CHECK (amount >= 0)
);

CREATE TABLE payments (
  id VARCHAR(36) PRIMARY KEY,
  receipt_no VARCHAR(40) NOT NULL UNIQUE,
  challan_id VARCHAR(36) NOT NULL REFERENCES fee_challans(id) ON DELETE RESTRICT,
  student_id VARCHAR(36) NOT NULL REFERENCES users(id),
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  payment_date DATE NOT NULL,
  method VARCHAR(32) NOT NULL CHECK (method IN ('Bank Transfer', 'Bank Challan Deposit', 'Cash Counter', 'Demand Draft')),
  reference_no VARCHAR(80),
  recorded_by VARCHAR(36) NOT NULL REFERENCES users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE fines (
  id VARCHAR(36) PRIMARY KEY,
  student_id VARCHAR(36) NOT NULL REFERENCES users(id),
  challan_id VARCHAR(36) REFERENCES fee_challans(id),
  category VARCHAR(64) NOT NULL CHECK (category IN ('Late Fee', 'Library Overdue', 'Lab Equipment Damage', 'Disciplinary', 'Uniform/ID Card')),
  reason TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  issued_date DATE NOT NULL,
  due_date DATE NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('Unpaid', 'Paid', 'Waived')),
  waived_by VARCHAR(36) REFERENCES users(id),
  waived_reason TEXT,
  created_by VARCHAR(36) NOT NULL REFERENCES users(id)
);

-- 11. Feedback Submissions & Responses
CREATE TABLE feedback_submissions (
  id VARCHAR(36) PRIMARY KEY,
  submitted_by VARCHAR(36) NOT NULL REFERENCES users(id),
  submitter_role VARCHAR(20) NOT NULL,
  category VARCHAR(64) NOT NULL CHECK (category IN ('Academic Support', 'Facilities & Lab', 'Fee & Scholarship Query', 'Wellbeing & Counseling', 'General Suggestion')),
  subject VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  confidentiality VARCHAR(32) NOT NULL DEFAULT 'Admin Only' CHECK (confidentiality IN ('Admin Only', 'Admin & Class Teacher')),
  status VARCHAR(24) NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Under Review', 'Resolved')),
  admin_response TEXT,
  responded_by VARCHAR(36) REFERENCES users(id),
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Announcements & Notifications
CREATE TABLE announcements (
  id VARCHAR(36) PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  audience_type VARCHAR(32) NOT NULL CHECK (audience_type IN ('All', 'Teachers', 'Students', 'Class')),
  target_class_id VARCHAR(36) REFERENCES classes(id),
  target_section_id VARCHAR(36) REFERENCES sections(id),
  author_id VARCHAR(36) NOT NULL REFERENCES users(id),
  author_role VARCHAR(20) NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(24) NOT NULL DEFAULT 'Published' CHECK (status IN ('Draft', 'Scheduled', 'Published', 'Archived')),
  publish_date DATE NOT NULL,
  expiry_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL REFERENCES users(id),
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  category VARCHAR(40) NOT NULL CHECK (category IN ('Announcement', 'Marks', 'Finance', 'Attendance', 'Security', 'Feedback')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  link_tab VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Immutable Audit Trail
CREATE TABLE audit_logs (
  id VARCHAR(36) PRIMARY KEY,
  actor_id VARCHAR(36) NOT NULL,
  actor_name VARCHAR(140) NOT NULL,
  actor_role VARCHAR(20) NOT NULL,
  action VARCHAR(120) NOT NULL,
  module VARCHAR(64) NOT NULL,
  target_ref VARCHAR(120) NOT NULL,
  details TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
