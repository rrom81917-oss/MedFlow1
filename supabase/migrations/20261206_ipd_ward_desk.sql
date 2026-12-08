-- IPD Ward Desk: structured nursing notes (shift notes, IV / catheter lines, discharge checklist) per patient.
-- Run once in the Supabase SQL editor (safe to re-run).
-- Also needs patients.lab_sample from 20261206_lab_desk.sql (sample collection timestamps shared with the Laboratory Desk).
alter table public.patients add column if not exists ward_notes jsonb not null default '{}'::jsonb;
-- shape: { shiftNotes: [{id, shift, text, at, by, ward, dayLabel}], lines: {...}, discharge: { items: {key: bool}, updatedAt, by } }
alter table public.patients add column if not exists lab_sample jsonb; -- { collected, at, by, ward, tests: { "<test>": { at, by } } }
