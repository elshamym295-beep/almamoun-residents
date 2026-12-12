-- =====================================================================
--  002: شركة المأمون بس هي اللي تعمل العماير وتعيّن رئيس المجلس
--  (لقاعدة بيانات اتعمل عليها schema.sql قبل كده)
-- =====================================================================

create table if not exists platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table platform_admins enable row level security;   -- مفيش قواعد = محدش يقراه أو يعدّله غير من الدوال

create or replace function is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;

-- الدالة القديمة كانت بتسمح لأي حد يعمل عمارة
drop function if exists create_building(text, text, numeric, int, int, text, text);

-- تعيين مسؤول (مجلس إدارة) لعمارة بإيميل حساب موجود على التطبيق
create or replace function platform_add_admin(p_building uuid, p_email text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare u record;
begin
  if not is_platform_admin() then raise exception 'مش مسموح: دي صلاحية شركة المأمون بس'; end if;
  if not exists (select 1 from buildings where id = p_building) then raise exception 'العمارة دي مش موجودة'; end if;
  select id, email, raw_user_meta_data as meta into u
    from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if u.id is null then
    raise exception 'مفيش حساب على التطبيق بالإيميل ده. خلّي رئيس المجلس يعمل حساب الأول وبعدين ضيفه';
  end if;
  insert into members (building_id, user_id, role, status, relation, full_name, phone)
  values (p_building, u.id, 'admin', 'active', 'owner',
          coalesce(nullif(u.meta->>'full_name', ''), split_part(u.email, '@', 1)), nullif(u.meta->>'phone', ''))
  on conflict (building_id, user_id) do update set role = 'admin', status = 'active';
end $$;

-- إنشاء عمارة: لشركة المأمون بس، والشقق بتتعمل أوتوماتيك
create or replace function platform_create_building(
  p_name text, p_address text, p_fee numeric, p_floors int, p_per_floor int, p_admin_email text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare b uuid; f int; a int; code text;
begin
  if not is_platform_admin() then raise exception 'مش مسموح: إنشاء العماير لشركة المأمون بس'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'اكتب اسم العمارة'; end if;
  loop
    code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from buildings where join_code = code);
  end loop;
  insert into buildings (name, address, monthly_fee, join_code)
  values (trim(p_name), nullif(trim(p_address), ''), coalesce(p_fee, 0), code) returning id into b;
  for f in 1..least(greatest(coalesce(p_floors, 0), 0), 60) loop
    for a in 1..least(greatest(coalesce(p_per_floor, 0), 0), 20) loop
      insert into units (building_id, number, floor) values (b, (f * 100 + a)::text, f);
    end loop;
  end loop;
  if coalesce(trim(p_admin_email), '') <> '' then
    perform platform_add_admin(b, p_admin_email);
  end if;
  return b;
end $$;

-- كل العماير على المنصة (ملخص بس — من غير شات ولا فلوس السكان)
create or replace function platform_buildings() returns json
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not is_platform_admin() then raise exception 'مش مسموح: دي صلاحية شركة المأمون بس'; end if;
  return (
    select coalesce(json_agg(json_build_object(
      'id', b.id, 'name', b.name, 'address', b.address, 'join_code', b.join_code,
      'monthly_fee', b.monthly_fee, 'created_at', b.created_at,
      'units',     (select count(*) from units u where u.building_id = b.id),
      'residents', (select count(*) from members m where m.building_id = b.id and m.status = 'active'),
      'pending',   (select count(*) from members m where m.building_id = b.id and m.status = 'pending'),
      'admins',    (select coalesce(json_agg(json_build_object('name', m.full_name, 'email', au.email, 'phone', m.phone)), '[]'::json)
                      from members m join auth.users au on au.id = m.user_id
                     where m.building_id = b.id and m.role = 'admin' and m.status = 'active'),
      'joined',    exists (select 1 from members m where m.building_id = b.id and m.user_id = auth.uid() and m.status = 'active')
    ) order by b.created_at desc), '[]'::json)
    from buildings b
  );
end $$;

grant execute on function is_platform_admin()                                     to authenticated;
grant execute on function platform_add_admin(uuid, text)                          to authenticated;
grant execute on function platform_create_building(text, text, numeric, int, int, text) to authenticated;
grant execute on function platform_buildings()                                    to authenticated;
