-- StudyQuiz: anonymous, daily rotating browser traffic statistics.
-- No account ID, email, IP, user agent, question, or answer is saved here.
create schema if not exists studyquiz_analytics;
revoke all on schema studyquiz_analytics from public, anon, authenticated;
grant usage on schema studyquiz_analytics to anon, authenticated;

create table if not exists studyquiz_analytics.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists studyquiz_analytics.daily_visitors (
  visit_day date not null,
  visitor uuid not null,
  last_seen timestamptz not null,
  last_view timestamptz,
  subject text not null check (subject in ('Ma','Xi','Jin','Si','Mao')),
  mode text not null check (mode in ('practice','study','exam','wrongbook')),
  ma_views integer not null default 0 check (ma_views between 0 and 1440),
  xi_views integer not null default 0 check (xi_views between 0 and 1440),
  jin_views integer not null default 0 check (jin_views between 0 and 1440),
  si_views integer not null default 0 check (si_views between 0 and 1440),
  mao_views integer not null default 0 check (mao_views between 0 and 1440),
  primary key (visit_day, visitor)
);
alter table studyquiz_analytics.admins enable row level security;
alter table studyquiz_analytics.daily_visitors enable row level security;
revoke all on all tables in schema studyquiz_analytics from public, anon, authenticated;

create or replace function studyquiz_analytics.ping(p_visitor uuid, p_subject text, p_mode text, p_view boolean)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_now timestamptz := statement_timestamp();
  v_day date := (v_now at time zone 'Asia/Shanghai')::date;
  v_view boolean := coalesce(p_view,false);
  v_previous record;
begin
  if p_visitor is null or p_subject is null or p_subject not in ('Ma','Xi','Jin','Si','Mao')
      or p_mode is null or p_mode not in ('practice','study','exam','wrongbook')
      or (p_subject <> 'Ma' and p_mode='exam') then
    return;
  end if;
  select d.last_seen,d.last_view,d.subject,d.mode
    into v_previous from studyquiz_analytics.daily_visitors d
    where d.visit_day=v_day and d.visitor=p_visitor for update;
  if not found then
    -- Bound persistent growth even if an untrusted client generates many IDs.
    perform pg_advisory_xact_lock(782190, v_day - date '2000-01-01');
    if not exists (select 1 from studyquiz_analytics.daily_visitors d
      where d.visit_day=v_day and d.visitor=p_visitor) then
      if (select count(*) from studyquiz_analytics.daily_visitors d where d.visit_day=v_day)>=5000 then return; end if;
      delete from studyquiz_analytics.daily_visitors where visit_day < v_day-29;
      insert into studyquiz_analytics.daily_visitors(visit_day,visitor,last_seen,last_view,subject,mode,ma_views,xi_views,jin_views,si_views,mao_views)
      values(v_day,p_visitor,v_now,case when v_view then v_now end,p_subject,p_mode,
        case when v_view and p_subject='Ma' then 1 else 0 end,
        case when v_view and p_subject='Xi' then 1 else 0 end,
        case when v_view and p_subject='Jin' then 1 else 0 end,
        case when v_view and p_subject='Si' then 1 else 0 end,
        case when v_view and p_subject='Mao' then 1 else 0 end)
      on conflict (visit_day,visitor) do nothing;
      return;
    end if;
    select d.last_seen,d.last_view,d.subject,d.mode into v_previous
      from studyquiz_analytics.daily_visitors d where d.visit_day=v_day and d.visitor=p_visitor for update;
  end if;
  v_view := v_view and (v_previous.last_view is null or v_previous.last_view <= v_now - interval '3 seconds');
  if not v_view and v_previous.last_seen > v_now - interval '15 seconds' then return; end if;
  update studyquiz_analytics.daily_visitors
  set last_seen=greatest(last_seen,v_now),
      last_view=case when v_view then greatest(last_view,v_now) else last_view end,
      subject=p_subject,mode=p_mode,
      ma_views=least(1440,ma_views+case when v_view and p_subject='Ma' then 1 else 0 end),
      xi_views=least(1440,xi_views+case when v_view and p_subject='Xi' then 1 else 0 end),
      jin_views=least(1440,jin_views+case when v_view and p_subject='Jin' then 1 else 0 end),
      si_views=least(1440,si_views+case when v_view and p_subject='Si' then 1 else 0 end),
      mao_views=least(1440,mao_views+case when v_view and p_subject='Mao' then 1 else 0 end)
  where visit_day=v_day and visitor=p_visitor;
end $function$;

create or replace function studyquiz_analytics.dashboard()
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare
  v_now timestamptz := statement_timestamp();
  v_day date := (v_now at time zone 'Asia/Shanghai')::date;
  v_result jsonb;
begin
  if auth.uid() is null or not exists (select 1 from studyquiz_analytics.admins where user_id=auth.uid()) then
    raise exception 'analytics administrator required' using errcode='42501';
  end if;
  with today as (
    select * from studyquiz_analytics.daily_visitors where visit_day=v_day
  ), online as (
    select * from today where last_seen>=v_now-interval '2 minutes'
  ), totals as (
    select count(*) as uv,coalesce(sum(ma_views+xi_views+jin_views+si_views+mao_views),0) as pv,
        coalesce(sum(ma_views),0) ma,coalesce(sum(xi_views),0) xi,coalesce(sum(jin_views),0) jin,
        coalesce(sum(si_views),0) si,coalesce(sum(mao_views),0) mao from today
  ), trend as (
    select v_day-offset_day as day,
      count(d.visitor) as uv,coalesce(sum(d.ma_views+d.xi_views+d.jin_views+d.si_views+d.mao_views),0) as pv
    from generate_series(0,29) offset_day
    left join studyquiz_analytics.daily_visitors d on d.visit_day=v_day-offset_day
    group by offset_day
  )
  select jsonb_build_object(
    'generated_at',v_now,'day',v_day,'online',(select count(*) from online),'uv',t.uv,'pv',t.pv,
    'registered_users',(select count(*) from auth.users where email_confirmed_at is not null),
    'courses',jsonb_build_object('Ma',jsonb_build_object('pv',t.ma,'online',(select count(*) from online where subject='Ma')),
      'Xi',jsonb_build_object('pv',t.xi,'online',(select count(*) from online where subject='Xi')),
      'Jin',jsonb_build_object('pv',t.jin,'online',(select count(*) from online where subject='Jin')),
      'Si',jsonb_build_object('pv',t.si,'online',(select count(*) from online where subject='Si')),
      'Mao',jsonb_build_object('pv',t.mao,'online',(select count(*) from online where subject='Mao'))),
    'modes',jsonb_build_object('practice',(select count(*) from online where mode='practice'),
      'study',(select count(*) from online where mode='study'),'exam',(select count(*) from online where mode='exam'),
      'wrongbook',(select count(*) from online where mode='wrongbook')),
    'trend',(select jsonb_agg(jsonb_build_object('day',day,'uv',uv,'pv',pv) order by day) from trend)
  ) into v_result from totals t;
  return v_result;
end $function$;

-- Exposed functions are SECURITY INVOKER wrappers, not privileged functions.
create or replace function public.studyquiz_analytics_ping(p_visitor uuid,p_subject text,p_mode text,p_view boolean)
returns void language sql security invoker set search_path='' as $function$
  select studyquiz_analytics.ping(p_visitor,p_subject,p_mode,p_view);
$function$;
create or replace function public.studyquiz_analytics_dashboard()
returns jsonb language sql stable security invoker set search_path='' as $function$
  select studyquiz_analytics.dashboard();
$function$;
revoke all on function studyquiz_analytics.ping(uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function studyquiz_analytics.dashboard() from public,anon,authenticated;
revoke all on function public.studyquiz_analytics_ping(uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function public.studyquiz_analytics_dashboard() from public,anon,authenticated;
grant execute on function studyquiz_analytics.ping(uuid,text,text,boolean),public.studyquiz_analytics_ping(uuid,text,text,boolean) to anon,authenticated;
grant execute on function studyquiz_analytics.dashboard(),public.studyquiz_analytics_dashboard() to authenticated;
