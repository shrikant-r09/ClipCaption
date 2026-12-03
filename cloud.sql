create table public.caption_projects (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check(length(title) between 1 and 150),
 fingerprint text not null check(length(fingerprint)<=20000),
 state jsonb not null check(octet_length(state::text)<=1000000),
 rev integer not null default 1,
 touched timestamptz not null default now()
);
create index on public.caption_projects(owner,touched);
alter table public.caption_projects enable row level security;
revoke all on public.caption_projects from public,anon,authenticated;
grant select,delete,insert(title,fingerprint,state),update(title,state,touched) on public.caption_projects to authenticated;
create policy own_projects on public.caption_projects to authenticated
using (owner=(select auth.uid()) and touched>now()-interval '720 hours')
with check(owner=(select auth.uid()));
create function public.touch_caption() returns trigger language plpgsql set search_path='' as $$
begin
 new.touched:=now();
 if new.state is distinct from old.state or new.title is distinct from old.title then new.rev:=old.rev+1; end if;
 return new;
end $$;
revoke all on function public.touch_caption() from public,anon,authenticated;
create trigger touch_caption before update on public.caption_projects for each row execute function public.touch_caption();
create extension if not exists pg_cron;
select cron.schedule('expire-captions','17 * * * *',$$delete from public.caption_projects where touched<=now()-interval '720 hours'$$);
