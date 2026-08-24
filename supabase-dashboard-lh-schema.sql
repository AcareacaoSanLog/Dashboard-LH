begin;

create table if not exists public.dashboard_allowed_users (
  email text primary key,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.dashboard_state (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create or replace function public.dashboard_claim_email()
returns text
language sql
stable
security invoker
set search_path = public
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.dashboard_is_allowed()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
    from public.dashboard_allowed_users allowed
    where allowed.email = public.dashboard_claim_email()
      and allowed.active = true
  );
$$;

create or replace function public.dashboard_record_timestamp(item jsonb, field_name text)
returns timestamptz
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  if item is null or nullif(item ->> field_name, '') is null then
    return null;
  end if;
  return (item ->> field_name)::timestamptz;
exception when others then
  return null;
end;
$$;

create or replace function public.dashboard_payload_import_epoch(payload jsonb)
returns numeric
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  return coalesce(nullif(payload ->> 'importEpoch', '')::numeric, 0);
exception when others then
  return 0;
end;
$$;

create or replace function public.dashboard_merge_registry_by_timestamp(
  existing_registry jsonb,
  incoming_registry jsonb,
  timestamp_field text
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  result jsonb := coalesce(existing_registry, '{}'::jsonb);
  entry record;
  current_item jsonb;
  incoming_ts timestamptz;
  current_ts timestamptz;
begin
  if jsonb_typeof(coalesce(incoming_registry, '{}'::jsonb)) <> 'object' then
    return result;
  end if;

  for entry in select key, value from jsonb_each(incoming_registry) loop
    current_item := result -> entry.key;
    incoming_ts := public.dashboard_record_timestamp(entry.value, timestamp_field);
    current_ts := public.dashboard_record_timestamp(current_item, timestamp_field);

    if current_item is null
       or current_ts is null
       or (incoming_ts is not null and incoming_ts >= current_ts) then
      result := jsonb_set(result, array[entry.key], entry.value, true);
    end if;
  end loop;

  return result;
end;
$$;

create or replace function public.set_dashboard_state_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  new.updated_by = auth.uid();
  return new;
end;
$$;

drop trigger if exists trg_dashboard_state_updated_at on public.dashboard_state;
create trigger trg_dashboard_state_updated_at
before insert or update on public.dashboard_state
for each row execute function public.set_dashboard_state_updated_at();

create index if not exists dashboard_state_updated_by_idx
on public.dashboard_state (updated_by);

create or replace function public.save_dashboard_state(p_id text, p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  existing_payload jsonb;
  merged_payload jsonb;
  existing_epoch numeric;
  incoming_epoch numeric;
begin
  if p_id <> 'torre-controle-txf-latest' then
    raise exception 'dashboard_state id invalido' using errcode = '22023';
  end if;

  if not public.dashboard_is_allowed() then
    raise exception 'usuario sem permissao para salvar o Dashboard LH' using errcode = '42501';
  end if;

  select payload
    into existing_payload
    from public.dashboard_state
   where id = p_id
   for update;

  if existing_payload is null then
    merged_payload := coalesce(p_payload, '{}'::jsonb);
  else
    existing_epoch := public.dashboard_payload_import_epoch(existing_payload);
    incoming_epoch := public.dashboard_payload_import_epoch(p_payload);

    if incoming_epoch >= existing_epoch then
      merged_payload := existing_payload || coalesce(p_payload, '{}'::jsonb);
    else
      merged_payload := existing_payload || jsonb_build_object(
        'savedAt', coalesce(p_payload ->> 'savedAt', existing_payload ->> 'savedAt'),
        'lastStaleSaveAt', now()
      );
    end if;

    merged_payload := jsonb_set(
      merged_payload,
      '{treatmentRegistry}',
      public.dashboard_merge_registry_by_timestamp(
        existing_payload -> 'treatmentRegistry',
        p_payload -> 'treatmentRegistry',
        'updatedAt'
      ),
      true
    );

    merged_payload := jsonb_set(
      merged_payload,
      '{damageRegistry}',
      public.dashboard_merge_registry_by_timestamp(
        existing_payload -> 'damageRegistry',
        p_payload -> 'damageRegistry',
        'createdAt'
      ),
      true
    );

    merged_payload := jsonb_set(
      merged_payload,
      '{manualCepRegistry}',
      public.dashboard_merge_registry_by_timestamp(
        existing_payload -> 'manualCepRegistry',
        p_payload -> 'manualCepRegistry',
        'updatedAt'
      ),
      true
    );
  end if;

  insert into public.dashboard_state (id, payload)
  values (p_id, merged_payload)
  on conflict (id) do update
    set payload = excluded.payload
  returning payload into merged_payload;

  return merged_payload;
end;
$$;

alter table public.dashboard_allowed_users enable row level security;
alter table public.dashboard_state enable row level security;

drop policy if exists "dashboard allowed users can read own access" on public.dashboard_allowed_users;
create policy "dashboard allowed users can read own access"
on public.dashboard_allowed_users
for select
to authenticated
using (
  active = true
  and email = public.dashboard_claim_email()
);

drop policy if exists "dashboard state read for allowed users" on public.dashboard_state;
create policy "dashboard state read for allowed users"
on public.dashboard_state
for select
to authenticated
using (
  id = 'torre-controle-txf-latest'
  and public.dashboard_is_allowed()
);

drop policy if exists "dashboard state insert for allowed users" on public.dashboard_state;
create policy "dashboard state insert for allowed users"
on public.dashboard_state
for insert
to authenticated
with check (
  id = 'torre-controle-txf-latest'
  and public.dashboard_is_allowed()
);

drop policy if exists "dashboard state update for allowed users" on public.dashboard_state;
create policy "dashboard state update for allowed users"
on public.dashboard_state
for update
to authenticated
using (
  id = 'torre-controle-txf-latest'
  and public.dashboard_is_allowed()
)
with check (
  id = 'torre-controle-txf-latest'
  and public.dashboard_is_allowed()
);

revoke all on table public.dashboard_allowed_users from anon, authenticated;
revoke all on table public.dashboard_state from anon, authenticated;
grant usage on schema public to authenticated;
grant select on table public.dashboard_allowed_users to authenticated;
grant select, insert, update on table public.dashboard_state to authenticated;

revoke all on function public.dashboard_claim_email() from public;
revoke all on function public.dashboard_is_allowed() from public;
revoke all on function public.dashboard_record_timestamp(jsonb, text) from public;
revoke all on function public.dashboard_payload_import_epoch(jsonb) from public;
revoke all on function public.dashboard_merge_registry_by_timestamp(jsonb, jsonb, text) from public;
revoke all on function public.set_dashboard_state_updated_at() from public;
revoke all on function public.save_dashboard_state(text, jsonb) from public;

grant execute on function public.dashboard_claim_email() to authenticated;
grant execute on function public.dashboard_is_allowed() to authenticated;
grant execute on function public.dashboard_record_timestamp(jsonb, text) to authenticated;
grant execute on function public.dashboard_payload_import_epoch(jsonb) to authenticated;
grant execute on function public.dashboard_merge_registry_by_timestamp(jsonb, jsonb, text) to authenticated;
grant execute on function public.set_dashboard_state_updated_at() to authenticated;
grant execute on function public.save_dashboard_state(text, jsonb) to authenticated;

do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'rls_auto_enable'
  ) then
    revoke all on function public.rls_auto_enable() from public;
    revoke all on function public.rls_auto_enable() from anon;
    revoke all on function public.rls_auto_enable() from authenticated;
  end if;
end;
$$;

insert into public.dashboard_allowed_users (email, active)
values ('torrede.controle_txf@sanlog.com', true)
on conflict (email) do update set active = excluded.active;

insert into public.dashboard_state (id, payload)
values ('torre-controle-txf-latest', '{}'::jsonb)
on conflict (id) do nothing;

commit;
