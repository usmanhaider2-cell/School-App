-- Run once in the existing school database before restarting all updated servers.
-- This inbox is deliberately outside ERP snapshots, imports and browser access.
BEGIN;
CREATE TABLE IF NOT EXISTS public.student_signup_requests (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  full_name text NOT NULL,
  admission_no text NOT NULL,
  username text NOT NULL,
  password_hash text,
  password_salt text,
  verified_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  rejected boolean NOT NULL DEFAULT false,
  CHECK ((rejected AND password_hash IS NULL AND password_salt IS NULL)
     OR (NOT rejected AND password_hash IS NOT NULL AND password_hash ~ '^[0-9a-f]{128}$'
       AND password_salt IS NOT NULL AND password_salt ~ '^[0-9a-f]{32}$'))
);
ALTER TABLE public.student_signup_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.student_signup_requests FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS student_signup_requests_expiry_idx ON public.student_signup_requests (expires_at);
-- Reserve the checked number only after approval. An unverified or pending
-- application must never lock out another applicant.
CREATE TABLE IF NOT EXISTS public.student_signup_admissions (
  user_id text PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  admission_no text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS student_signup_admissions_number_idx
  ON public.student_signup_admissions (lower(admission_no));
ALTER TABLE public.student_signup_admissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.student_signup_admissions FROM PUBLIC, anon, authenticated;
COMMIT;
