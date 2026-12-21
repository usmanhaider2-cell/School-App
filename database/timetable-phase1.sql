-- Existing schools only. One additive change. No session, policy or account changes.
ALTER TABLE public.schools ADD COLUMN IF NOT EXISTS weekly_plans JSONB NOT NULL
  DEFAULT '[]'::jsonb CHECK (jsonb_typeof(weekly_plans) = 'array');
