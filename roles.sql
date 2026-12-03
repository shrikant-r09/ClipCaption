create schema cc_private;
revoke all on schema cc_private from public,anon;
grant usage on schema cc_private to authenticated;
create table cc_private.owner(email text primary key,uid uuid);
insert into cc_private.owner(email) values ('REPLACE_WITH_OWNER_EMAIL');
create table cc_private.access(uid uuid primary key references auth.users on delete cascade, admin_email text, paused boolean not null default false);
create table cc_private.audit(actor uuid,subject uuid,operation text,at timestamptz default now());
revoke all on all tables in schema cc_private from public,anon,authenticated;
create function cc_private.allowed() returns boolean stable language sql security definer set search_path='' as $$
 select not exists(select from cc_private.access where uid=auth.uid() and paused)
$$;
create policy active_account on public.caption_projects as restrictive to authenticated
using ((select cc_private.allowed())) with check ((select cc_private.allowed()));
create function cc_private.manage(op text,target text) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); addr text; boss cc_private.owner; level text:='user'; person auth.users; result jsonb;
begin
 select * into strict boss from cc_private.owner for update;
 select lower(email) into addr from auth.users where id=me and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<now()) and lower(email)=lower(auth.jwt()->>'email');
 if addr is null then raise exception 'Verified login required'; end if;
 if addr=boss.email and (boss.uid is null or boss.uid=me) then
   if boss.uid is null then update cc_private.owner set uid=me where email=boss.email; boss.uid:=me; end if;
   level:='owner';
 elsif not cc_private.allowed() then level:='paused';
 elsif exists(select from cc_private.access where uid=me and admin_email=addr) then level:='admin';
 end if;
 if op='role' then return to_jsonb(level);end if;
 if level not in ('admin','owner') then raise exception 'Admin access required';end if;
 if op='list' then
   select coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into result from (
    select u.email,u.email_confirmed_at is not null as verified,coalesce(a.paused,false) as paused,
     case when u.id=boss.uid or lower(u.email)=boss.email then 'owner' when a.admin_email=lower(u.email) then 'admin' else 'user' end as role
    from auth.users u left join cc_private.access a on a.uid=u.id
    where u.deleted_at is null and strpos(lower(u.email),lower(trim(target)))>0 order by u.email limit 100
   ) x;
   return result;
 end if;
 select * into strict person from auth.users where lower(email)=lower(trim(target)) and deleted_at is null for share;
 if person.id=me or person.id=boss.uid or lower(person.email)=boss.email then raise exception 'Protected account';end if;
 insert into cc_private.access(uid) values(person.id) on conflict do nothing;
 if op in ('grant','revoke') and level='owner' then
   if op='grant' and (person.email_confirmed_at is null or exists(select from cc_private.access where uid=person.id and paused)) then raise exception 'Verified active account required';end if;
   update cc_private.access set admin_email=case when op='grant' then lower(person.email) end where uid=person.id;
 elsif op in ('pause','restore') and (level='owner' or not exists(select from cc_private.access where uid=person.id and admin_email is not null)) then
   update cc_private.access set paused=(op='pause') where uid=person.id;
 else raise exception 'Action not permitted';end if;
 insert into cc_private.audit(actor,subject,operation) values(me,person.id,op);
 return 'true'::jsonb;
end $$;
create function public.manage_caption_accounts(op text,target text) returns jsonb language sql security invoker set search_path='' as $$select cc_private.manage(op,target)$$;
revoke all on function cc_private.allowed(),cc_private.manage(text,text),public.manage_caption_accounts(text,text) from public,anon;
grant execute on function cc_private.allowed(),cc_private.manage(text,text),public.manage_caption_accounts(text,text) to authenticated;
