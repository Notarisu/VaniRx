create table if not exists public.doctors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  registration_number text not null unique,
  specialty text not null,
  language text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  age int check (age between 0 and 120),
  language text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.encounters (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id),
  patient_id uuid not null references public.patients (id) on delete cascade,
  consent_at timestamptz,
  allergy_status text not null default 'unconfirmed' check (allergy_status in ('unconfirmed', 'none_reported', 'listed')),
  allergies jsonb not null default '[]'::jsonb,
  allergy_suggestions jsonb,
  allergy_suggested_turns int not null default 0,
  share_token_hash text unique,
  share_expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.turns (
  id uuid primary key default gen_random_uuid(),
  position bigint generated always as identity,
  encounter_id uuid not null references public.encounters (id) on delete cascade,
  speaker text not null check (speaker in ('doctor', 'patient')),
  phrase_id text,
  source_language text not null,
  target_language text not null,
  source_text text not null,
  translated_text text,
  back_translation text,
  status text not null check (status in ('checking', 'passed', 'flagged')),
  flags jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references public.encounters (id) on delete cascade,
  version int not null default 1,
  status text not null default 'draft' check (status in ('draft', 'approved', 'superseded')),
  dictations jsonb not null default '[]'::jsonb,
  advice_text text,
  advice_translation text,
  advice_back_translation text,
  advice_status text not null default 'none' check (advice_status in ('none', 'passed', 'flagged')),
  advice_flags jsonb not null default '[]'::jsonb,
  advice_approved_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (encounter_id, version)
);

create table if not exists public.rx_items (
  id uuid primary key default gen_random_uuid(),
  position bigint generated always as identity,
  prescription_id uuid not null references public.prescriptions (id) on delete cascade,
  medicine_generic text,
  brand text,
  strength text,
  form text,
  dose_qty numeric check (dose_qty > 0),
  schedule jsonb not null default '{"morning": false, "afternoon": false, "evening": false, "night": false}'::jsonb,
  food text check (food in ('before', 'after', 'with', 'any')),
  duration_days int check (duration_days between 1 and 365),
  as_needed boolean not null default false,
  as_needed_reason text,
  source_text text,
  flags jsonb not null default '[]'::jsonb,
  approved_at timestamptz
);

create table if not exists public.patient_audio (
  cache_hash text primary key,
  kind text not null check (kind in ('instruction', 'phrase')),
  language text not null,
  voice text not null,
  storage_path text,
  used_by uuid[] not null default '{}',
  claimed_at timestamptz not null default now()
);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  encounter_id uuid not null references public.encounters (id) on delete cascade,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.api_usage (
  day date not null,
  service text not null,
  calls int not null default 0,
  primary key (day, service)
);

create index if not exists encounters_created_idx on public.encounters (created_at desc);
create index if not exists encounters_doctor_idx on public.encounters (doctor_id);
create index if not exists encounters_patient_idx on public.encounters (patient_id);
create index if not exists turns_encounter_idx on public.turns (encounter_id, position);
create index if not exists rx_items_prescription_idx on public.rx_items (prescription_id, position);
create index if not exists audit_log_encounter_idx on public.audit_log (encounter_id);
create unique index if not exists one_draft_per_encounter on public.prescriptions (encounter_id) where status = 'draft';
create unique index if not exists one_approved_per_encounter on public.prescriptions (encounter_id) where status = 'approved';

-- Approved lines are frozen in the database itself, so a bug in the app cannot change what a patient hears.
create or replace function public.protect_approved_items() returns trigger
language plpgsql set search_path = '' as $$
declare
  owner_id uuid := case when tg_op = 'DELETE' then old.prescription_id else new.prescription_id end;
  owner_status text;
begin
  select status into owner_status from public.prescriptions where id = owner_id for share;
  if owner_status is not null and owner_status <> 'draft' then
    raise exception 'prescription_locked';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists protect_approved_items on public.rx_items;
create trigger protect_approved_items before insert or update or delete on public.rx_items
for each row execute function public.protect_approved_items();

create or replace function public.approve_prescription(p_id uuid) returns void
language plpgsql set search_path = '' as $$
declare
  rx public.prescriptions;
  allergy text;
begin
  select * into rx from public.prescriptions where id = p_id for update;
  if rx.id is null or rx.status <> 'draft' then
    raise exception 'not_a_draft';
  end if;
  select allergy_status into allergy from public.encounters where id = rx.encounter_id for update;
  if allergy = 'unconfirmed' then
    raise exception 'allergies_unconfirmed';
  end if;
  if not exists (select 1 from public.rx_items where prescription_id = p_id) then
    raise exception 'no_items';
  end if;
  if exists (select 1 from public.rx_items where prescription_id = p_id and approved_at is null) then
    raise exception 'items_unapproved';
  end if;
  if rx.advice_text is not null and rx.advice_approved_at is null then
    raise exception 'advice_unapproved';
  end if;
  update public.prescriptions set status = 'superseded' where encounter_id = rx.encounter_id and status = 'approved';
  update public.prescriptions set status = 'approved', approved_at = now() where id = p_id;
end;
$$;

create or replace function public.start_revision(p_encounter uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  current_rx public.prescriptions;
  new_id uuid;
begin
  select * into current_rx from public.prescriptions
    where encounter_id = p_encounter and status = 'approved' for update;
  if current_rx.id is null then
    raise exception 'nothing_to_revise';
  end if;
  insert into public.prescriptions
    (encounter_id, version, dictations, advice_text, advice_translation, advice_back_translation, advice_status, advice_flags)
  values
    (p_encounter, current_rx.version + 1, current_rx.dictations, current_rx.advice_text, current_rx.advice_translation,
     current_rx.advice_back_translation, current_rx.advice_status, current_rx.advice_flags)
  returning id into new_id;
  insert into public.rx_items
    (prescription_id, medicine_generic, brand, strength, form, dose_qty, schedule, food, duration_days, as_needed,
     as_needed_reason, source_text, flags)
  select new_id, medicine_generic, brand, strength, form, dose_qty, schedule, food, duration_days, as_needed,
     as_needed_reason, source_text, flags
  from public.rx_items where prescription_id = current_rx.id order by position;
  return new_id;
end;
$$;

-- Counting and checking happen in one step, so parallel requests cannot slip past the daily limit.
create or replace function public.claim_api_call(p_service text, p_limit int) returns boolean
language plpgsql set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  used int;
begin
  perform pg_advisory_xact_lock(hashtext('vanirx_api_usage'));
  select coalesce(sum(calls), 0) into used from public.api_usage where day = today and service not like 'login:%';
  if used >= p_limit then
    return false;
  end if;
  insert into public.api_usage (day, service, calls) values (today, p_service, 1)
    on conflict (day, service) do update set calls = public.api_usage.calls + 1;
  return true;
end;
$$;

create or replace function public.count_login_attempt(p_client text) returns int
language plpgsql set search_path = '' as $$
declare
  attempts int;
begin
  delete from public.api_usage where service like 'login:%' and day < (now() at time zone 'Asia/Kolkata')::date;
  insert into public.api_usage (day, service, calls)
    values ((now() at time zone 'Asia/Kolkata')::date, 'login:' || p_client, 1)
    on conflict (day, service) do update set calls = public.api_usage.calls + 1
    returning calls into attempts;
  return attempts;
end;
$$;

-- Returns 'ready', 'pending' or 'claimed'. Only the caller that gets 'claimed' creates the clip.
create or replace function public.claim_clip(
  p_hash text, p_kind text, p_language text, p_voice text, p_encounter uuid
) returns text
language plpgsql set search_path = '' as $$
declare
  clip public.patient_audio;
begin
  insert into public.patient_audio (cache_hash, kind, language, voice, used_by)
    values (p_hash, p_kind, p_language, p_voice, array_remove(array[p_encounter], null))
    on conflict (cache_hash) do nothing
    returning * into clip;
  if clip.cache_hash is not null then
    return 'claimed';
  end if;
  select * into clip from public.patient_audio where cache_hash = p_hash for update;
  if p_encounter is not null and not (p_encounter = any (clip.used_by)) then
    update public.patient_audio set used_by = array_append(used_by, p_encounter) where cache_hash = p_hash;
  end if;
  if clip.storage_path is not null then
    return 'ready';
  end if;
  if clip.claimed_at < now() - interval '2 minutes' then
    update public.patient_audio set claimed_at = now() where cache_hash = p_hash;
    return 'claimed';
  end if;
  return 'pending';
end;
$$;

-- Deletes a visit and returns the storage paths of clips that no other visit uses.
create or replace function public.delete_visit(p_encounter uuid) returns setof text
language plpgsql set search_path = '' as $$
begin
  delete from public.patients where id = (select patient_id from public.encounters where id = p_encounter);
  update public.patient_audio set used_by = array_remove(used_by, p_encounter) where p_encounter = any (used_by);
  return query
    delete from public.patient_audio where kind = 'instruction' and used_by = '{}' returning coalesce(storage_path, '');
end;
$$;

alter table public.doctors enable row level security;
alter table public.patients enable row level security;
alter table public.encounters enable row level security;
alter table public.turns enable row level security;
alter table public.prescriptions enable row level security;
alter table public.rx_items enable row level security;
alter table public.patient_audio enable row level security;
alter table public.audit_log enable row level security;
alter table public.api_usage enable row level security;

revoke all on public.doctors, public.patients, public.encounters, public.turns, public.prescriptions, public.rx_items,
  public.patient_audio, public.audit_log, public.api_usage from anon, authenticated;
grant select, insert, update, delete on public.doctors, public.patients, public.encounters, public.turns,
  public.prescriptions, public.rx_items, public.patient_audio, public.audit_log, public.api_usage to service_role;
revoke execute on function public.approve_prescription(uuid), public.start_revision(uuid),
  public.claim_api_call(text, int), public.count_login_attempt(text), public.protect_approved_items(),
  public.claim_clip(text, text, text, text, uuid), public.delete_visit(uuid)
  from public, anon, authenticated;
grant execute on function public.approve_prescription(uuid), public.start_revision(uuid),
  public.claim_api_call(text, int), public.count_login_attempt(text),
  public.claim_clip(text, text, text, text, uuid), public.delete_visit(uuid) to service_role;

insert into storage.buckets (id, name, public) values ('patient-audio', 'patient-audio', false)
on conflict (id) do update set public = false;
