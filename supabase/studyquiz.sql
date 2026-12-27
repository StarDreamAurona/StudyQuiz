
-- StudyQuiz account sync. Run in the project's SQL editor or as a migration.
create table if not exists public.studyquiz_records (
    user_id uuid not null references auth.users(id) on delete cascade,
    record_key text not null check (length(record_key) between 2 and 500),
    payload jsonb,
    deleted boolean not null default false,
    client_clock bigint not null check (client_clock >= 0),
    writer text not null check (length(writer) between 1 and 100),
    updated_at timestamptz not null default now(),
    primary key(user_id, record_key),
    check (deleted or payload is not null),
    check (payload is null or octet_length(payload::text) <= 524288)
);
alter table public.studyquiz_records enable row level security;
revoke all on public.studyquiz_records from anon, authenticated;
grant select, insert, update on public.studyquiz_records to authenticated;
drop policy if exists studyquiz_select_own on public.studyquiz_records;
drop policy if exists studyquiz_insert_own on public.studyquiz_records;
drop policy if exists studyquiz_update_own on public.studyquiz_records;
create policy studyquiz_select_own on public.studyquiz_records for select to authenticated
    using ((select auth.uid()) = user_id);
create policy studyquiz_insert_own on public.studyquiz_records for insert to authenticated
    with check ((select auth.uid()) = user_id);
create policy studyquiz_update_own on public.studyquiz_records for update to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create or replace function public.studyquiz_merge_records(p_user_id uuid, p_rows jsonb)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
    uid uuid := auth.uid();
begin
    if uid is null or uid is distinct from p_user_id then raise exception 'account mismatch'; end if;
    if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 150 then
        raise exception 'invalid record batch';
    end if;
    insert into public.studyquiz_records as dest
        (user_id, record_key, payload, deleted, client_clock, writer)
    select uid, r.record_key, r.payload, r.deleted, r.client_clock, r.writer
    from jsonb_to_recordset(p_rows) as r(record_key text, payload jsonb, deleted boolean, client_clock bigint, writer text)
    on conflict (user_id, record_key) do update set
        payload = excluded.payload, deleted = excluded.deleted,
        client_clock = excluded.client_clock, writer = excluded.writer, updated_at = now()
    where (excluded.client_clock, excluded.writer) > (dest.client_clock, dest.writer);
end;
$$;
revoke all on function public.studyquiz_merge_records(uuid,jsonb) from public, anon;
grant execute on function public.studyquiz_merge_records(uuid,jsonb) to authenticated;

create index if not exists studyquiz_records_user_updated_idx on public.studyquiz_records (user_id, updated_at);
