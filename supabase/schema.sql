-- =====================================================================
--  سكان المأمون — قاعدة البيانات (Supabase / PostgreSQL)
--  افتح مشروعك في Supabase ← SQL Editor ← New query ← الصق الملف كله ← Run
--  الملف ده بيتشغّل مرة واحدة على مشروع جديد.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- الجداول ----------

create table if not exists buildings (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  address         text,
  monthly_fee     numeric(12,2) not null default 0,
  opening_balance numeric(12,2) not null default 0,
  join_code       text not null unique,
  created_at      timestamptz not null default now()
);

create table if not exists units (
  id           uuid primary key default gen_random_uuid(),
  building_id  uuid not null references buildings(id) on delete cascade,
  number       text not null,
  floor        int,
  owner_name   text,
  owner_phone  text,
  tenant_name  text,
  tenant_phone text,
  fee_override numeric(12,2),          -- اشتراك مختلف لوحدة معينة (محل، روف...)
  notes        text,
  created_at   timestamptz not null default now(),
  unique (building_id, number)
);

create table if not exists members (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  unit_id     uuid references units(id) on delete set null,
  role        text not null default 'resident' check (role in ('admin','resident')),
  status      text not null default 'pending'  check (status in ('pending','active')),
  relation    text not null default 'owner'    check (relation in ('owner','tenant','family')),
  full_name   text not null,
  phone       text,
  created_at  timestamptz not null default now(),
  unique (building_id, user_id)
);

create table if not exists charges (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings(id) on delete cascade,
  unit_id     uuid not null references units(id) on delete cascade,
  kind        text not null default 'monthly' check (kind in ('monthly','special')),
  title       text not null,
  period      date not null,               -- أول يوم في الشهر
  amount      numeric(12,2) not null check (amount >= 0),
  status      text not null default 'unpaid' check (status in ('unpaid','paid')),
  paid_at     date,
  method      text,
  receipt_no  text,
  note        text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create unique index if not exists charges_one_monthly_per_unit
  on charges (unit_id, period) where kind = 'monthly';

create table if not exists expenses (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings(id) on delete cascade,
  category    text not null,
  description text,
  amount      numeric(12,2) not null check (amount >= 0),
  spent_at    date not null default current_date,
  photo       text,                        -- صورة الفاتورة (مضغوطة)
  has_photo   boolean generated always as (photo is not null) stored,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

create table if not exists tickets (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings(id) on delete cascade,
  unit_id     uuid references units(id) on delete set null,
  title       text not null,
  details     text,
  category    text,
  status      text not null default 'open' check (status in ('open','progress','done')),
  photo       text,
  has_photo   boolean generated always as (photo is not null) stored,
  author_name text,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists announcements (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings(id) on delete cascade,
  title       text not null,
  body        text,
  pinned      boolean not null default false,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

create table if not exists messages (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings(id) on delete cascade,
  user_id     uuid default auth.uid(),
  author_name text,
  unit_label  text,
  body        text not null check (length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);

create table if not exists polls (
  id          uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings(id) on delete cascade,
  question    text not null,
  options     jsonb not null,               -- ["اختيار 1","اختيار 2"]
  closes_on   date,
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

create table if not exists votes (
  id          uuid primary key default gen_random_uuid(),
  poll_id     uuid not null references polls(id) on delete cascade,
  building_id uuid not null references buildings(id) on delete cascade,
  unit_id     uuid not null references units(id) on delete cascade,
  user_id     uuid not null,
  option      int not null,
  created_at  timestamptz not null default now(),
  unique (poll_id, unit_id)                 -- صوت واحد لكل شقة
);

create index if not exists idx_units_b    on units(building_id);
create index if not exists idx_members_b  on members(building_id);
create index if not exists idx_members_u  on members(user_id);
create index if not exists idx_charges_b  on charges(building_id, period);
create index if not exists idx_expenses_b on expenses(building_id, spent_at);
create index if not exists idx_tickets_b  on tickets(building_id, created_at);
create index if not exists idx_ann_b      on announcements(building_id, created_at);
create index if not exists idx_msg_b      on messages(building_id, created_at);
create index if not exists idx_polls_b    on polls(building_id);
create index if not exists idx_votes_b    on votes(building_id);

-- ---------- دوال الصلاحيات ----------

create or replace function is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members
                 where building_id = b and user_id = auth.uid() and status = 'active');
$$;

create or replace function is_admin(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members
                 where building_id = b and user_id = auth.uid()
                   and status = 'active' and role = 'admin');
$$;

-- اسم الكاتب ورقم شقته بيتحطوا من السيرفر، محدش يقدر يكتب باسم حد تاني
create or replace function fill_author() returns trigger
language plpgsql security definer set search_path = public as $$
declare m members%rowtype; u units%rowtype;
begin
  select * into m from members
   where building_id = new.building_id and user_id = auth.uid() and status = 'active';
  if m.id is not null then
    new.author_name := m.full_name;
    if m.unit_id is not null then
      select * into u from units where id = m.unit_id;
      if tg_table_name = 'messages' then
        new.unit_label := 'شقة ' || u.number;
      elsif tg_table_name = 'tickets' then
        if new.unit_id is null then new.unit_id := m.unit_id; end if;
      end if;
    end if;
  end if;
  if tg_table_name = 'messages' then new.user_id := auth.uid(); end if;
  return new;
end $$;

drop trigger if exists trg_msg_author on messages;
create trigger trg_msg_author before insert on messages
  for each row execute function fill_author();
drop trigger if exists trg_ticket_author on tickets;
create trigger trg_ticket_author before insert on tickets
  for each row execute function fill_author();

create or replace function touch_updated() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists trg_ticket_touch on tickets;
create trigger trg_ticket_touch before update on tickets
  for each row execute function touch_updated();

-- ---------- Row Level Security ----------

alter table buildings     enable row level security;
alter table units         enable row level security;
alter table members       enable row level security;
alter table charges       enable row level security;
alter table expenses      enable row level security;
alter table tickets       enable row level security;
alter table announcements enable row level security;
alter table messages      enable row level security;
alter table polls         enable row level security;
alter table votes         enable row level security;

-- العمارة: السكان يشوفوها، المجلس يعدّلها
drop policy if exists b_read on buildings;
create policy b_read on buildings for select using (is_member(id));
drop policy if exists b_edit on buildings;
create policy b_edit on buildings for update using (is_admin(id)) with check (is_admin(id));

-- جداول السكان يقروها والمجلس بس يكتب فيها
do $$
declare t text;
begin
  foreach t in array array['units','charges','expenses','announcements','polls'] loop
    execute format('drop policy if exists %1$s_read on %1$s', t);
    execute format('create policy %1$s_read on %1$s for select using (is_member(building_id))', t);
    execute format('drop policy if exists %1$s_ins on %1$s', t);
    execute format('create policy %1$s_ins on %1$s for insert with check (is_admin(building_id))', t);
    execute format('drop policy if exists %1$s_upd on %1$s', t);
    execute format('create policy %1$s_upd on %1$s for update using (is_admin(building_id)) with check (is_admin(building_id))', t);
    execute format('drop policy if exists %1$s_del on %1$s', t);
    execute format('create policy %1$s_del on %1$s for delete using (is_admin(building_id))', t);
  end loop;
end $$;

-- الأعضاء
drop policy if exists m_read on members;
create policy m_read on members for select using (is_member(building_id) or user_id = auth.uid());
drop policy if exists m_upd on members;
create policy m_upd on members for update using (is_admin(building_id)) with check (is_admin(building_id));
drop policy if exists m_del on members;
create policy m_del on members for delete using (is_admin(building_id) or user_id = auth.uid());

-- الأعطال: أي ساكن يبلّغ، المجلس أو صاحب البلاغ يعدّل
drop policy if exists t_read on tickets;
create policy t_read on tickets for select using (is_member(building_id));
drop policy if exists t_ins on tickets;
create policy t_ins on tickets for insert with check (is_member(building_id));
drop policy if exists t_upd on tickets;
create policy t_upd on tickets for update
  using (is_admin(building_id) or (created_by = auth.uid() and is_member(building_id)))
  with check (is_member(building_id));
drop policy if exists t_del on tickets;
create policy t_del on tickets for delete using (is_admin(building_id) or created_by = auth.uid());

-- الشات
drop policy if exists msg_read on messages;
create policy msg_read on messages for select using (is_member(building_id));
drop policy if exists msg_ins on messages;
create policy msg_ins on messages for insert with check (is_member(building_id));
drop policy if exists msg_del on messages;
create policy msg_del on messages for delete using (user_id = auth.uid() or is_admin(building_id));

-- التصويت: القراية للكل، والتصويت من خلال دالة cast_vote بس
drop policy if exists v_read on votes;
create policy v_read on votes for select using (is_member(building_id));

-- ---------- دوال التطبيق ----------

-- لما حد يكتب كود العمارة: يرجع اسمها وقايمة الشقق علشان يختار شقته
create or replace function building_by_code(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', b.id, 'name', b.name, 'address', b.address,
    'units', coalesce((select json_agg(json_build_object('id', u.id, 'number', u.number, 'floor', u.floor)
                                       order by u.floor, u.number)
                       from units u where u.building_id = b.id), '[]'::json))
  from buildings b where b.join_code = upper(trim(p_code));
$$;

-- طلب انضمام: بيستنى موافقة المجلس
create or replace function request_join(
  p_code text, p_unit uuid, p_relation text, p_full_name text, p_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare b uuid; m uuid;
begin
  if auth.uid() is null then raise exception 'سجّل دخول الأول'; end if;
  select id into b from buildings where join_code = upper(trim(p_code));
  if b is null then raise exception 'الكود ده مش صحيح'; end if;
  if p_unit is not null and not exists (select 1 from units where id = p_unit and building_id = b) then
    raise exception 'الشقة دي مش في العمارة دي';
  end if;
  insert into members (building_id, user_id, unit_id, relation, full_name, phone, role, status)
  values (b, auth.uid(), p_unit, coalesce(p_relation, 'owner'), p_full_name, p_phone, 'resident', 'pending')
  on conflict (building_id, user_id) do update
    set unit_id = excluded.unit_id, relation = excluded.relation,
        full_name = excluded.full_name, phone = excluded.phone
  returning id into m;
  return m;
end $$;

-- التصويت: صوت واحد لكل شقة، وتقدر تغيّره قبل ما التصويت يقفل
create or replace function cast_vote(p_poll uuid, p_option int) returns void
language plpgsql security definer set search_path = public as $$
declare p polls%rowtype; m members%rowtype;
begin
  select * into p from polls where id = p_poll;
  if p.id is null then raise exception 'التصويت ده مش موجود'; end if;
  if p.closes_on is not null and p.closes_on < current_date then raise exception 'التصويت ده قفل'; end if;
  if p_option < 0 or p_option >= jsonb_array_length(p.options) then raise exception 'اختيار غلط'; end if;
  select * into m from members
   where building_id = p.building_id and user_id = auth.uid() and status = 'active';
  if m.id is null then raise exception 'إنت مش عضو في العمارة دي'; end if;
  if m.unit_id is null then raise exception 'لازم تكون مربوط بشقة علشان تصوّت'; end if;
  insert into votes (poll_id, building_id, unit_id, user_id, option)
  values (p.id, p.building_id, m.unit_id, auth.uid(), p_option)
  on conflict (poll_id, unit_id) do update set option = excluded.option, user_id = excluded.user_id, created_at = now();
end $$;

-- تعديل اسمي ورقمي
create or replace function update_my_profile(p_building uuid, p_full_name text, p_phone text) returns void
language sql security definer set search_path = public as $$
  update members set full_name = p_full_name, phone = p_phone
   where building_id = p_building and user_id = auth.uid();
$$;

-- نبضة خفيفة بيستخدمها GitHub كل كام يوم علشان المشروع المجاني ميناموش
create or replace function ping() returns text language sql stable as $$ select 'ok' $$;
grant execute on function ping() to anon, authenticated;

grant execute on function building_by_code(text)                                to authenticated;
grant execute on function request_join(text,uuid,text,text,text)               to authenticated;
grant execute on function cast_vote(uuid,int)                                   to authenticated;
grant execute on function update_my_profile(uuid,text,text)                     to authenticated;

-- ---------- صلاحيات الوصول للجداول (القواعد اللي فوق هي اللي بتحدد مين يشوف إيه) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------- التحديث اللحظي (الشات والإعلانات والأعطال) ----------
do $$
begin
  begin alter publication supabase_realtime add table messages;      exception when others then null; end;
  begin alter publication supabase_realtime add table announcements; exception when others then null; end;
  begin alter publication supabase_realtime add table tickets;       exception when others then null; end;
end $$;

-- =====================================================================
--  شركة المأمون بس هي اللي تعمل العماير وتعيّن رئيس المجلس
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
