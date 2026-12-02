begin;
-- YW610 private, append-only staging for explicitly synthetic YW-IMG-001.
-- No canonical CRM, job, photo evidence, entitlement or public publication writes.
-- Exact owner + MFA + existing session required. No caller-supplied tenant/actor.
create function public.ywi_610_import_authorized()
returns boolean language sql stable security definer set search_path='' as $fn$
 select coalesce(auth.uid() is not null and auth.jwt()->>'aal'='aal2'
 and exists(select 1 from public.ywi_companies c
   where c.id='03bcf48e-a4f5-4427-9aba-b0f91f39b16b'::uuid
   and c.name='Rosevear Landscaping' and c.owner_user_id=auth.uid())
 and exists(select 1 from auth.sessions s where s.user_id=auth.uid()
   and s.id::text=auth.jwt()->>'session_id'
   and (s.not_after is null or s.not_after>now())),false)
$fn$;
revoke all on function public.ywi_610_import_authorized() from public,anon,authenticated,service_role;
grant execute on function public.ywi_610_import_authorized() to authenticated;
-- This fixed ID is intentionally a new private bucket; conflicts fail closed.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('yw610-rosevear-demo','yw610-rosevear-demo',false,10485760,array['image/webp','application/json']);
-- Restrictive policies prevent pre-existing permissive Storage policies from
-- widening this particular bucket; other buckets are unaffected.
-- Public/anon must be denied even when another policy is permissive.
create policy yw610_no_other_bucket_read on storage.objects as restrictive for select to public
using (case when bucket_id='yw610-rosevear-demo' then
 case when (select auth.uid()) is null then false else
   (select public.ywi_610_import_authorized()) and
   name ~ '^03bcf48e-a4f5-4427-9aba-b0f91f39b16b/(images/[A-Za-z0-9][A-Za-z0-9_-]{0,119}/[a-f0-9]{64}\.webp|manifests/[a-f0-9]{64}\.json)$'
 end else true end);
create policy yw610_no_other_bucket_insert on storage.objects as restrictive for insert to public
with check (case when bucket_id='yw610-rosevear-demo' then
 case when (select auth.uid()) is null then false else
   (select public.ywi_610_import_authorized()) and
   name ~ '^03bcf48e-a4f5-4427-9aba-b0f91f39b16b/(images/[A-Za-z0-9][A-Za-z0-9_-]{0,119}/[a-f0-9]{64}\.webp|manifests/[a-f0-9]{64}\.json)$'
 end else true end);
create policy yw610_no_overwrite on storage.objects as restrictive for update to public
using(bucket_id<>'yw610-rosevear-demo') with check(bucket_id<>'yw610-rosevear-demo');
create policy yw610_no_delete on storage.objects as restrictive for delete to public
using(bucket_id<>'yw610-rosevear-demo');
create policy yw610_owner_read on storage.objects for select to authenticated
using(bucket_id='yw610-rosevear-demo' and (select public.ywi_610_import_authorized()));
create policy yw610_owner_insert on storage.objects for insert to authenticated
with check(bucket_id='yw610-rosevear-demo' and (select public.ywi_610_import_authorized()));
commit;
