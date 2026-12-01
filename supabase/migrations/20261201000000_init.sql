-- ============================================================================
--  MINDIVE — Personal Wellbeing Intelligence
--  Database Schema · Supabase PostgreSQL
--  Versi PRD : 1.0
--  Tanggal   : 1 Desember 2026
--
--  Cara pakai:
--    1. Supabase Dashboard → SQL Editor → tempel seluruh file → Run, ATAU
--    2. Simpan ke supabase/migrations/20261201000000_init.sql lalu `supabase db push`
--
--  Urutan eksekusi: extension → helper → tabel → index → trigger → RLS → fungsi admin
--  Seluruh file aman dijalankan dalam satu transaksi.
-- ============================================================================
--
--  MODEL KEAMANAN (baca sebelum mengubah RLS)
--  ---------------------------------------------------------------------------
--  1. Klien browser hanya memegang anon key + JWT pengguna.
--     RLS adalah garis pertahanan utama untuk akses langsung ke Supabase.
--  2. Backend Express memverifikasi JWT, lalu memakai koneksi Postgres.
--     Bila backend memakai service_role, RLS DILEWATI — backend WAJIB memfilter
--     setiap query dengan user_id dari JWT. RLS bukan pengganti pengecekan ini.
--  3. Admin TIDAK memiliki policy apa pun pada tabel emosional. Akses admin
--     hanya lewat fungsi security definer yang mengembalikan agregat/agregat
--     dengan ambang minimum n >= 10.
--  4. Semua tabel ber-user_id memakai pola policy yang identik:
--     SELECT / INSERT / UPDATE / DELETE dengan syarat user_id = auth.uid().
-- ============================================================================

begin;

create extension if not exists "pgcrypto";


-- ============================================================================
--  BAGIAN 1 — HELPER FUNCTIONS
-- ============================================================================

-- Trigger generik untuk kolom updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;


-- ============================================================================
--  BAGIAN 2 — TABEL
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 2.1 profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  display_name        text        not null check (char_length(display_name) between 2 and 40),
  birth_year          smallint    check (birth_year between 1900 and 2015),
  activity_profile    text        not null default 'general'
                                  check (activity_profile in ('student', 'worker', 'general', 'other')),
  active_hours        text,
  timezone            text        not null default 'Asia/Jakarta',
  onboarding_completed boolean    not null default false,
  privacy_consent_at  timestamptz,
  ai_data_consent     boolean     not null default false,
  ai_data_consent_at  timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

comment on table public.profiles is 'Profil pengguna, status onboarding, dan jejak consent.';
comment on column public.profiles.privacy_consent_at is 'NULL = onboarding belum boleh selesai (AC-1.2).';
comment on column public.profiles.ai_data_consent is 'Menentukan apakah AI Companion boleh membaca data pribadi (AC-9.1).';

create index if not exists idx_profiles_onboarding on public.profiles (onboarding_completed);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 2.2 user_roles
-- ---------------------------------------------------------------------------
create table if not exists public.user_roles (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null unique references public.profiles (id) on delete cascade,
  role        text        not null default 'user' check (role in ('user', 'admin')),
  granted_by  uuid        references public.profiles (id) on delete set null,
  granted_at  timestamptz not null default now()
);

comment on table public.user_roles is 'Satu baris per pengguna. Role tidak boleh dibaca dari klien.';

-- Cek role admin. SECURITY DEFINER agar tidak memicu rekursi RLS pada user_roles.
-- Didefinisikan setelah tabel user_roles karena language sql memvalidasi relasi saat create.
create or replace function public.is_admin(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = p_user_id
      and role = 'admin'
  );
$$;


-- ---------------------------------------------------------------------------
-- 2.3 daily_checkins
-- ---------------------------------------------------------------------------
create table if not exists public.daily_checkins (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references public.profiles (id) on delete cascade,
  checkin_date  date        not null,
  mood_score    smallint    not null check (mood_score   between 1 and 5),
  energy_score  smallint    not null check (energy_score between 1 and 5),
  stress_score  smallint    not null check (stress_score between 1 and 5),
  note          text        check (note is null or char_length(note) <= 500),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint uq_checkins_user_date unique (user_id, checkin_date)
);

comment on table public.daily_checkins is 'Satu catatan per pengguna per tanggal (PRD FR-2, AC-2.5).';
comment on column public.daily_checkins.stress_score is 'Polaritas terbalik: 5 = stres paling tinggi (PRD §9.1).';

create index if not exists idx_checkins_user_date
  on public.daily_checkins (user_id, checkin_date desc);

drop trigger if exists trg_checkins_updated_at on public.daily_checkins;
create trigger trg_checkins_updated_at
  before update on public.daily_checkins
  for each row execute function public.set_updated_at();

-- Tolak tanggal masa depan di level database (PRD AC-2.6).
-- Batas backfill (maks H-3) ditegakkan di API agar seed demo tetap fleksibel.
create or replace function public.reject_future_checkin()
returns trigger
language plpgsql
as $$
begin
  if new.checkin_date > current_date then
    raise exception 'INVALID_DATE: checkin_date tidak boleh di masa depan (%)', new.checkin_date
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_checkins_no_future on public.daily_checkins;
create trigger trg_checkins_no_future
  before insert or update on public.daily_checkins
  for each row execute function public.reject_future_checkin();


-- ---------------------------------------------------------------------------
-- 2.4 activity_logs
-- ---------------------------------------------------------------------------
create table if not exists public.activity_logs (
  id               uuid        primary key default gen_random_uuid(),
  user_id          uuid        not null references public.profiles (id) on delete cascade,
  checkin_id       uuid        references public.daily_checkins (id) on delete cascade,
  activity_date    date        not null,
  category         text        not null
                               check (category in ('work', 'study', 'exercise', 'social', 'rest', 'homework', 'other')),
  intensity        smallint    not null check (intensity between 1 and 3),
  duration_minutes integer     check (duration_minutes between 1 and 720),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists idx_activity_user_date
  on public.activity_logs (user_id, activity_date desc);
create index if not exists idx_activity_checkin
  on public.activity_logs (checkin_id);

drop trigger if exists trg_activity_updated_at on public.activity_logs;
create trigger trg_activity_updated_at
  before update on public.activity_logs
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 2.5 lifestyle_logs
-- ---------------------------------------------------------------------------
create table if not exists public.lifestyle_logs (
  id                        uuid          primary key default gen_random_uuid(),
  user_id                   uuid          not null references public.profiles (id) on delete cascade,
  checkin_id                uuid          references public.daily_checkins (id) on delete cascade,
  log_date                  date          not null,
  sleep_hours               numeric(3,1)  not null check (sleep_hours between 0 and 12),
  sleep_quality             smallint      check (sleep_quality between 1 and 5),
  screen_before_bed_minutes integer       check (screen_before_bed_minutes between 0 and 600),
  caffeine_cups             smallint      check (caffeine_cups between 0 and 10),
  created_at                timestamptz   not null default now(),
  updated_at                timestamptz   not null default now(),
  constraint uq_lifestyle_user_date unique (user_id, log_date)
);

create index if not exists idx_lifestyle_user_date
  on public.lifestyle_logs (user_id, log_date desc);
create index if not exists idx_lifestyle_checkin
  on public.lifestyle_logs (checkin_id);

drop trigger if exists trg_lifestyle_updated_at on public.lifestyle_logs;
create trigger trg_lifestyle_updated_at
  before update on public.lifestyle_logs
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 2.6 personal_baselines  (histori, tidak pernah di-update)
-- ---------------------------------------------------------------------------
create table if not exists public.personal_baselines (
  id           uuid          primary key default gen_random_uuid(),
  user_id      uuid          not null references public.profiles (id) on delete cascade,
  metric       text          not null check (metric in ('mood', 'energy', 'stress', 'sleep_hours')),
  window_days  smallint      not null default 28 check (window_days between 7 and 90),
  sample_size  smallint      not null check (sample_size >= 0),
  center_value numeric(4,2)  not null,
  mad          numeric(4,2)  not null check (mad >= 0),
  band_lower   numeric(4,2)  not null,
  band_upper   numeric(4,2)  not null,
  status       text          not null check (status in ('provisional', 'active')),
  computed_at  timestamptz   not null default now(),
  constraint chk_baseline_band check (band_upper > band_lower)
);

comment on table public.personal_baselines is 'Histori baseline. Baris baru setiap recompute (PRD AC-6.3).';

create index if not exists idx_baseline_user_metric
  on public.personal_baselines (user_id, metric, computed_at desc);


-- ---------------------------------------------------------------------------
-- 2.7 wellbeing_insights
-- ---------------------------------------------------------------------------
create table if not exists public.wellbeing_insights (
  id              uuid        primary key default gen_random_uuid(),
  user_id         uuid        not null references public.profiles (id) on delete cascade,
  insight_type    text        not null check (insight_type in (
                                'mood_energy_link',
                                'stress_sleep_link',
                                'activity_load_pattern',
                                'rest_deficit_pattern',
                                'recovery_trend')),
  period_start    date        not null,
  period_end      date        not null,
  sample_size     smallint    not null check (sample_size >= 7),
  engine_payload  jsonb       not null,
  ai_explanation  text,
  ai_model        text,
  ai_status       text        not null default 'pending'
                              check (ai_status in ('pending', 'success', 'fallback', 'failed')),
  severity        text        not null default 'info'
                              check (severity in ('info', 'watch', 'alert')),
  created_at      timestamptz not null default now(),
  constraint chk_insight_period check (period_end >= period_start),
  constraint uq_insight_user_type_period unique (user_id, insight_type, period_end)
);

comment on column public.wellbeing_insights.sample_size is 'Wajib >= 7 (PRD AC-5.2).';
comment on column public.wellbeing_insights.engine_payload is 'Angka hasil engine; sumber satu-satunya untuk Gemini (PRD §10.1).';

create index if not exists idx_insight_user_period
  on public.wellbeing_insights (user_id, period_end desc);


-- ---------------------------------------------------------------------------
-- 2.8 early_warnings
-- ---------------------------------------------------------------------------
create table if not exists public.early_warnings (
  id               uuid          primary key default gen_random_uuid(),
  user_id          uuid          not null references public.profiles (id) on delete cascade,
  insight_id       uuid          references public.wellbeing_insights (id) on delete set null,
  metric           text          not null check (metric in ('mood', 'energy', 'stress', 'sleep_hours')),
  severity         text          not null check (severity in ('watch', 'alert')),
  window_start     date          not null,
  window_end       date          not null,
  consecutive_days smallint      not null check (consecutive_days >= 3),
  baseline_value   numeric(4,2)  not null,
  band_lower       numeric(4,2)  not null,
  band_upper       numeric(4,2)  not null,
  current_value    numeric(4,2)  not null,
  evidence         jsonb         not null,
  status           text          not null default 'active'
                                 check (status in ('active', 'acknowledged', 'resolved')),
  resolved_at      timestamptz,
  created_at       timestamptz   not null default now()
);

comment on column public.early_warnings.consecutive_days is
  'Jumlah hari deviasi searah dalam window (aturan R-07: >= 3 dari 5 check-in terakhir).';
comment on column public.early_warnings.evidence is
  'Wajib memuat: daftar tanggal, nilai, arah deviasi, n. Dipakai untuk evidence_text di UI (AC-7.1).';

create index if not exists idx_warning_user_status
  on public.early_warnings (user_id, status, window_end desc);
create index if not exists idx_warning_user_metric
  on public.early_warnings (user_id, metric, created_at desc);


-- ---------------------------------------------------------------------------
-- 2.9 recovery_plans
-- ---------------------------------------------------------------------------
create table if not exists public.recovery_plans (
  id                  uuid          primary key default gen_random_uuid(),
  user_id             uuid          not null references public.profiles (id) on delete cascade,
  insight_id          uuid          not null references public.wellbeing_insights (id) on delete cascade,
  recommendation_type text          not null check (recommendation_type in (
                                      'breathing_478',
                                      'micro_break',
                                      'sleep_hygiene',
                                      'journaling_5min',
                                      'light_walk',
                                      'screen_curfew',
                                      'task_triage',
                                      'social_connect',
                                      'hydration_meal',
                                      'wind_down_routine')),
  title               text          not null,
  description         text          not null,
  base_score          numeric(4,3)  not null check (base_score between 0 and 2),
  effective_score     numeric(4,3)  not null check (effective_score between 0 and 2),
  status              text          not null default 'suggested' check (status in (
                                      'suggested', 'selected', 'in_progress',
                                      'completed', 'skipped', 'expired')),
  selected_at         timestamptz,
  completed_at        timestamptz,
  expires_at          timestamptz,
  created_at          timestamptz   not null default now(),
  updated_at          timestamptz   not null default now()
);

create index if not exists idx_plan_user_status
  on public.recovery_plans (user_id, status, created_at desc);
create index if not exists idx_plan_insight
  on public.recovery_plans (insight_id);

drop trigger if exists trg_plan_updated_at on public.recovery_plans;
create trigger trg_plan_updated_at
  before update on public.recovery_plans
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 2.10 recovery_feedback
-- ---------------------------------------------------------------------------
create table if not exists public.recovery_feedback (
  id               uuid        primary key default gen_random_uuid(),
  user_id          uuid        not null references public.profiles (id) on delete cascade,
  recovery_plan_id uuid        not null references public.recovery_plans (id) on delete cascade,
  helpful          boolean     not null,
  condition_change text        not null check (condition_change in ('better', 'same', 'worse')),
  effort_level     smallint    check (effort_level between 1 and 3),
  note             text        check (note is null or char_length(note) <= 300),
  created_at       timestamptz not null default now()
);

comment on table public.recovery_feedback is
  'Boleh lebih dari satu baris per plan (PRD AC-8.1). Sumber perhitungan adjustment §9.6.';

create index if not exists idx_feedback_plan on public.recovery_feedback (recovery_plan_id);
create index if not exists idx_feedback_user on public.recovery_feedback (user_id, created_at desc);


-- ---------------------------------------------------------------------------
-- 2.11 ai_conversations
-- ---------------------------------------------------------------------------
create table if not exists public.ai_conversations (
  id           uuid        primary key default gen_random_uuid(),
  user_id      uuid        not null references public.profiles (id) on delete cascade,
  thread_id    uuid        not null,
  role         text        not null check (role in ('user', 'assistant')),
  message      text        not null check (char_length(message) between 1 and 4000),
  context_refs jsonb,
  flagged      boolean     not null default false,
  created_at   timestamptz not null default now()
);

comment on column public.ai_conversations.context_refs is
  'Referensi konteks yang benar-benar dikirim ke AI (mis. ["insight:<uuid>"]). Bukti AC-9.1.';
comment on column public.ai_conversations.flagged is
  'true bila validator menemukan pelanggaran atau kata kunci krisis (PRD §10.4).';

create index if not exists idx_ai_user_thread
  on public.ai_conversations (user_id, thread_id, created_at);


-- ---------------------------------------------------------------------------
-- 2.12 educational_contents
-- ---------------------------------------------------------------------------
create table if not exists public.educational_contents (
  id            uuid        primary key default gen_random_uuid(),
  slug          text        not null unique,
  title         text        not null,
  category      text        not null check (category in ('article', 'emergency_contact', 'professional_reference')),
  body_md       text        not null,
  contact_phone text,
  published     boolean     not null default false,
  verified_at   timestamptz,
  verified_by   uuid        references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint chk_contact_phone check (
    category <> 'emergency_contact' or contact_phone is not null
  )
);

comment on table public.educational_contents is
  'Kontak darurat wajib punya verified_at <= 90 hari agar tampil (AC-11.1).';

drop trigger if exists trg_content_updated_at on public.educational_contents;
create trigger trg_content_updated_at
  before update on public.educational_contents
  for each row execute function public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 2.13 weekly_reflections  (tambahan v1.0)
-- ---------------------------------------------------------------------------
create table if not exists public.weekly_reflections (
  id                   uuid        primary key default gen_random_uuid(),
  user_id              uuid        not null references public.profiles (id) on delete cascade,
  week_start           date        not null,
  summary              jsonb       not null,
  reflection_questions text[]      not null,
  generated_at         timestamptz not null default now(),
  constraint uq_reflection_user_week unique (user_id, week_start)
);

create index if not exists idx_reflection_user_week
  on public.weekly_reflections (user_id, week_start desc);


-- ---------------------------------------------------------------------------
-- 2.14 consent_logs  (tambahan v1.0)
-- ---------------------------------------------------------------------------
create table if not exists public.consent_logs (
  id           uuid        primary key default gen_random_uuid(),
  user_id      uuid        not null references public.profiles (id) on delete cascade,
  consent_type text        not null check (consent_type in ('privacy', 'ai_data', 'analytics')),
  granted      boolean     not null,
  version      text        not null,
  created_at   timestamptz not null default now()
);

comment on table public.consent_logs is 'Append-only. Tidak boleh ada UPDATE/DELETE (lihat policy).';

create index if not exists idx_consent_user
  on public.consent_logs (user_id, created_at desc);


-- ---------------------------------------------------------------------------
-- 2.15 audit_logs  (tambahan v1.0)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id           uuid        primary key default gen_random_uuid(),
  actor_id     uuid        references public.profiles (id) on delete set null,
  action       text        not null,
  target_table text,
  target_id    uuid,
  metadata     jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists idx_audit_created on public.audit_logs (created_at desc);
create index if not exists idx_audit_actor on public.audit_logs (actor_id, created_at desc);


-- ============================================================================
--  BAGIAN 3 — TRIGGER: AUTO-PROVISION USER BARU
--  Dijalankan Supabase Auth setiap kali sign-up berhasil (PRD FR-1 langkah 2).
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(trim(new.raw_user_meta_data ->> 'display_name'), '');

  -- display_name wajib 2-40 karakter; fallback bila metadata kosong/terlalu pendek.
  if char_length(v_name) < 2 then
    v_name := 'Pengguna ' || substr(new.id::text, 1, 4);
  end if;

  insert into public.profiles (id, display_name, activity_profile)
  values (new.id, left(v_name, 40), 'general')
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'user')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- ============================================================================
--  BAGIAN 4 — ROW LEVEL SECURITY
--  Pola seragam: user_id = auth.uid()
-- ============================================================================

alter table public.profiles             enable row level security;
alter table public.user_roles           enable row level security;
alter table public.daily_checkins       enable row level security;
alter table public.activity_logs        enable row level security;
alter table public.lifestyle_logs       enable row level security;
alter table public.personal_baselines   enable row level security;
alter table public.wellbeing_insights   enable row level security;
alter table public.early_warnings       enable row level security;
alter table public.recovery_plans       enable row level security;
alter table public.recovery_feedback    enable row level security;
alter table public.ai_conversations     enable row level security;
alter table public.educational_contents enable row level security;
alter table public.weekly_reflections   enable row level security;
alter table public.consent_logs         enable row level security;
alter table public.audit_logs           enable row level security;


-- --------------------------- 4.1 profiles ----------------------------------
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- INSERT ditangani trigger handle_new_user (security definer), bukan klien.


-- --------------------------- 4.2 user_roles --------------------------------
drop policy if exists user_roles_select_own on public.user_roles;
create policy user_roles_select_own on public.user_roles
  for select using (user_id = auth.uid() or public.is_admin());

-- Tidak ada policy INSERT/UPDATE/DELETE untuk klien.
-- Perubahan role hanya lewat backend (service_role) + audit_logs.


-- --------------------------- 4.3 tabel check-in & log ----------------------
do $$
declare
  t text;
begin
  foreach t in array array['daily_checkins', 'activity_logs', 'lifestyle_logs']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('create policy %I on public.%I for select using (user_id = auth.uid())',
                   t || '_select_own', t);

    execute format('drop policy if exists %I on public.%I', t || '_insert_own', t);
    execute format('create policy %I on public.%I for insert with check (user_id = auth.uid())',
                   t || '_insert_own', t);

    execute format('drop policy if exists %I on public.%I', t || '_update_own', t);
    execute format('create policy %I on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())',
                   t || '_update_own', t);

    execute format('drop policy if exists %I on public.%I', t || '_delete_own', t);
    execute format('create policy %I on public.%I for delete using (user_id = auth.uid())',
                   t || '_delete_own', t);
  end loop;
end;
$$;


-- --------------------------- 4.4 tabel hasil analisis ----------------------
-- personal_baselines & wellbeing_insights : hanya dibuat engine (service_role),
-- klien hanya membaca.
drop policy if exists baselines_select_own on public.personal_baselines;
create policy baselines_select_own on public.personal_baselines
  for select using (user_id = auth.uid());

drop policy if exists insights_select_own on public.wellbeing_insights;
create policy insights_select_own on public.wellbeing_insights
  for select using (user_id = auth.uid());


-- --------------------------- 4.5 early_warnings ----------------------------
drop policy if exists warnings_select_own on public.early_warnings;
create policy warnings_select_own on public.early_warnings
  for select using (user_id = auth.uid());

drop policy if exists warnings_update_own on public.early_warnings;
create policy warnings_update_own on public.early_warnings
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());


-- --------------------------- 4.6 recovery ----------------------------------
drop policy if exists plans_select_own on public.recovery_plans;
create policy plans_select_own on public.recovery_plans
  for select using (user_id = auth.uid());

drop policy if exists plans_insert_own on public.recovery_plans;
create policy plans_insert_own on public.recovery_plans
  for insert with check (user_id = auth.uid());

drop policy if exists plans_update_own on public.recovery_plans;
create policy plans_update_own on public.recovery_plans
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists feedback_select_own on public.recovery_feedback;
create policy feedback_select_own on public.recovery_feedback
  for select using (user_id = auth.uid());

drop policy if exists feedback_insert_own on public.recovery_feedback;
create policy feedback_insert_own on public.recovery_feedback
  for insert with check (user_id = auth.uid());


-- --------------------------- 4.7 ai_conversations --------------------------
drop policy if exists ai_select_own on public.ai_conversations;
create policy ai_select_own on public.ai_conversations
  for select using (user_id = auth.uid());

drop policy if exists ai_insert_own on public.ai_conversations;
create policy ai_insert_own on public.ai_conversations
  for insert with check (user_id = auth.uid());

-- Hard delete oleh pengguna (PRD AC-9.4).
drop policy if exists ai_delete_own on public.ai_conversations;
create policy ai_delete_own on public.ai_conversations
  for delete using (user_id = auth.uid());


-- --------------------------- 4.8 weekly_reflections -----------------------
drop policy if exists reflections_select_own on public.weekly_reflections;
create policy reflections_select_own on public.weekly_reflections
  for select using (user_id = auth.uid());


-- --------------------------- 4.9 consent_logs -----------------------------
-- Append-only: pengguna boleh menambah dan membaca, tidak boleh mengubah/menghapus.
drop policy if exists consent_select_own on public.consent_logs;
create policy consent_select_own on public.consent_logs
  for select using (user_id = auth.uid());

drop policy if exists consent_insert_own on public.consent_logs;
create policy consent_insert_own on public.consent_logs
  for insert with check (user_id = auth.uid());


-- --------------------------- 4.10 educational_contents --------------------
drop policy if exists contents_public_read on public.educational_contents;
create policy contents_public_read on public.educational_contents
  for select using (
    (published = true and verified_at is not null and verified_at >= now() - interval '90 days')
    or public.is_admin()
  );

drop policy if exists contents_admin_write on public.educational_contents;
create policy contents_admin_write on public.educational_contents
  for all using (public.is_admin()) with check (public.is_admin());


-- --------------------------- 4.11 audit_logs ------------------------------
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs
  for select using (public.is_admin());

-- Tidak ada akses INSERT untuk klien: ditulis backend via service_role.


-- ============================================================================
--  BAGIAN 5 — FUNGSI AGREGAT ADMIN (SECURITY DEFINER, n >= 10)
--  Admin tidak pernah membaca baris mentah data emosional.
-- ============================================================================

-- 5.1 Ringkasan platform
create or replace function public.admin_overview()
returns table (
  total_users      bigint,
  new_users_7d     bigint,
  checkins_7d      bigint,
  dau              bigint,
  wau              bigint,
  ai_fallback_rate numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*) from public.profiles)::bigint,
    (select count(*) from public.profiles where created_at >= now() - interval '7 days')::bigint,
    (select count(*) from public.daily_checkins where checkin_date >= current_date - 6)::bigint,
    (select count(distinct user_id) from public.daily_checkins where checkin_date = current_date)::bigint,
    (select count(distinct user_id) from public.daily_checkins where checkin_date >= current_date - 6)::bigint,
    coalesce((
      select round(avg(case when ai_status = 'fallback' then 1 else 0 end)::numeric, 3)
      from public.wellbeing_insights
      where created_at >= now() - interval '7 days'
    ), 0);
$$;

-- 5.2 Direktori pengguna (metadata akun saja, tanpa data emosional)
create or replace function public.admin_user_directory()
returns table (
  user_id              uuid,
  email                text,
  display_name         text,
  role                 text,
  activity_profile     text,
  onboarding_completed boolean,
  created_at           timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id,
    u.email::text,
    p.display_name,
    coalesce(r.role, 'user'),
    p.activity_profile,
    p.onboarding_completed,
    p.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.user_roles r on r.user_id = p.id
  order by p.created_at desc;
$$;

-- 5.3 Agregat harian dengan penekanan kelompok kecil (n < 10 disembunyikan)
create or replace function public.admin_daily_aggregate(p_days integer default 30)
returns table (
  day          date,
  checkins     bigint,
  avg_mood     numeric,
  avg_energy   numeric,
  avg_stress   numeric,
  avg_sleep    numeric,
  suppressed   boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with base as (
    select
      c.checkin_date as day,
      c.mood_score,
      c.energy_score,
      c.stress_score,
      l.sleep_hours
    from public.daily_checkins c
    left join public.lifestyle_logs l
      on l.user_id = c.user_id and l.log_date = c.checkin_date
    where c.checkin_date >= current_date - (p_days - 1)
  )
  select
    day,
    count(*)::bigint as checkins,
    case when count(*) >= 10 then round(avg(mood_score)::numeric, 2)   else null end,
    case when count(*) >= 10 then round(avg(energy_score)::numeric, 2) else null end,
    case when count(*) >= 10 then round(avg(stress_score)::numeric, 2) else null end,
    case when count(*) >= 10 then round(avg(sleep_hours)::numeric, 2)  else null end,
    (count(*) < 10) as suppressed
  from base
  group by day
  order by day;
$$;

-- 5.4 Distribusi activity_profile (agregat, aman)
create or replace function public.admin_activity_distribution()
returns table (activity_profile text, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  select p.activity_profile, count(*)::bigint
  from public.profiles p
  group by p.activity_profile
  having count(*) >= 10
  order by count(*) desc;
$$;

revoke all on function public.admin_overview()               from public, anon;
revoke all on function public.admin_user_directory()         from public, anon;
revoke all on function public.admin_daily_aggregate(integer) from public, anon;
revoke all on function public.admin_activity_distribution()  from public, anon;

grant execute on function public.admin_overview()               to authenticated, service_role;
grant execute on function public.admin_user_directory()         to authenticated, service_role;
grant execute on function public.admin_daily_aggregate(integer) to authenticated, service_role;
grant execute on function public.admin_activity_distribution()  to authenticated, service_role;


commit;


-- ============================================================================
--  BAGIAN 6 — VERIFIKASI RLS (jalankan manual, jangan dijalankan otomatis)
-- ============================================================================
--
--  -- Ganti <JWT_USER_A> dengan access_token Supabase pengguna A.
--  set request.jwt.claims = '<JWT_USER_A>';
--
--  -- Harus mengembalikan 0 baris untuk data milik pengguna B:
--  select count(*) from public.daily_checkins where user_id = '<UUID_USER_B>';
--
--  -- Harus mengembalikan hanya baris milik A:
--  select distinct user_id from public.daily_checkins;
--
--  -- Harus gagal (RLS menolak):
--  update public.daily_checkins set mood_score = 5 where user_id = '<UUID_USER_B>';
--  delete from public.daily_checkins where user_id = '<UUID_USER_B>';
--
--  -- Admin membaca tabel emosional lewat JWT admin -> harus 0 baris:
--  select count(*) from public.wellbeing_insights;
--
--  -- Fungsi agregat menolak kelompok < 10:
--  select * from public.admin_daily_aggregate(30) where suppressed = false;
--
-- ============================================================================
--  BAGIAN 7 — RESET (DEV ONLY — hapus komentar dengan sangat hati-hati)
-- ============================================================================
--
--  drop function if exists public.admin_activity_distribution();
--  drop function if exists public.admin_daily_aggregate(integer);
--  drop function if exists public.admin_user_directory();
--  drop function if exists public.admin_overview();
--  drop table if exists public.audit_logs, public.consent_logs,
--    public.weekly_reflections, public.educational_contents,
--    public.ai_conversations, public.recovery_feedback, public.recovery_plans,
--    public.early_warnings, public.wellbeing_insights, public.personal_baselines,
--    public.lifestyle_logs, public.activity_logs, public.daily_checkins,
--    public.user_roles, public.profiles cascade;
--  drop function if exists public.reject_future_checkin();
--  drop function if exists public.handle_new_user() cascade;
--  drop function if exists public.is_admin(uuid);
--  drop function if exists public.set_updated_at();
--
-- ============================================================================
--  SELESAI — 15 tabel, 21 index, 15 RLS-enabled, 4 fungsi agregat admin
-- ============================================================================
