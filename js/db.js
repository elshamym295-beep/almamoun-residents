// طبقة البيانات: نفس الواجهة للنسخة الأونلاين (Supabase) والنسخة التجريبية (على الجهاز)
import { CONFIG } from './config.js';
import { uid, todayStr, monthKey, addMonths, monthLabel } from './ui.js';

export const MODE = CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY ? 'online' : 'demo';
const TABLES = ['units', 'members', 'charges', 'expenses', 'tickets', 'announcements', 'messages', 'polls', 'votes'];
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* التخزين مقفول */ } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};

// ===================================================================
//  النسخة الأونلاين
// ===================================================================
function onlineApi() {
  let sb, user = null, member = null, bid = store.get('sakan-building');
  const must = ({ data, error }) => { if (error) throw error; return data; };

  return {
    mode: 'online',
    async boot() {
      if (!sb) {
        const m = await import(CONFIG.SUPABASE_LIB);
        sb = m.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
      }
      const { data: { session } } = await sb.auth.getSession();
      user = session?.user || null;
      if (!user) return { state: 'auth' };
      const [mineR, platR] = await Promise.all([
        sb.from('members').select('*').eq('user_id', user.id),
        sb.rpc('is_platform_admin'),
      ]);
      const mine = must(mineR), platform = !platR.error && platR.data === true;
      const active = mine.filter(m => m.status === 'active');
      if (active.length) {
        const names = must(await sb.from('buildings').select('id,name').in('id', active.map(m => m.building_id)));
        active.forEach(m => (m.building_name = names.find(n => n.id === m.building_id)?.name || ''));
      }
      if (!active.length) return { state: platform ? 'platform' : mine.length ? 'pending' : 'onboard', user, platform, memberships: mine };
      member = active.find(m => m.building_id === bid) || active[0];
      bid = member.building_id; store.set('sakan-building', bid);
      return { state: 'ready', user, member, platform, memberships: active };
    },
    async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    async signUp(email, password, full_name, phone) {
      const d = must(await sb.auth.signUp({ email, password, options: { data: { full_name, phone } } }));
      return { needsConfirm: !d.session };
    },
    async resetPassword(email) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
    async signOut() { await sb.auth.signOut(); member = null; },
    selectBuilding(id) { bid = id; store.set('sakan-building', id); },
    userMeta() { return user?.user_metadata || {}; },
    userEmail() { return user?.email || ''; },
    async loadAll() {
      const q = t => sb.from(t).select('*').eq('building_id', bid);
      const [b, ...rest] = await Promise.all([
        sb.from('buildings').select('*').eq('id', bid).single(),
        q('units').order('floor').order('number'),
        q('members').order('created_at'),
        q('charges').order('period', { ascending: false }),
        // الصور مش بتتحمّل مع القايمة (علشان استهلاك النت يفضل جوه الباقة المجانية)؛ بتتجاب لما حد يفتحها
        sb.from('expenses').select('id,building_id,category,description,amount,spent_at,has_photo,created_by,created_at').eq('building_id', bid).order('spent_at', { ascending: false }),
        sb.from('tickets').select('id,building_id,unit_id,title,details,category,status,has_photo,author_name,created_by,created_at,updated_at').eq('building_id', bid).order('created_at', { ascending: false }),
        q('announcements').order('created_at', { ascending: false }),
        q('messages').order('created_at', { ascending: false }).limit(200),
        q('polls').order('created_at', { ascending: false }),
        q('votes'),
      ]);
      const out = { building: must(b) };
      rest.forEach((r, i) => (out[TABLES[i]] = must(r)));
      out.messages.reverse();
      out.me = out.members.find(m => m.user_id === user.id) || member;
      return out;
    },
    async insert(t, rows) {
      const list = (Array.isArray(rows) ? rows : [rows]).map(r => ({ building_id: bid, ...r }));
      return must(await sb.from(t).insert(list).select());
    },
    async update(t, id, patch) {
      const d = must(await sb.from(t).update(patch).eq('id', id).select('id'));
      if (!d.length) throw new Error('مش مسموح لك تعدّل ده');
      return d[0];
    },
    async remove(t, id) { must(await sb.from(t).delete().eq('id', id)); },
    async photo(t, id) { return must(await sb.from(t).select('photo').eq('id', id).single()).photo; },
    async rpc(name, args) { return must(await sb.rpc(name, args)); },
    subscribe(tables, cb) {
      const ch = sb.channel('b-' + bid + '-' + Date.now());
      tables.forEach(t => ch.on('postgres_changes', { event: '*', schema: 'public', table: t, filter: `building_id=eq.${bid}` }, cb));
      ch.subscribe();
      return () => sb.removeChannel(ch);
    },
  };
}

// ===================================================================
//  النسخة التجريبية (بيانات أمثلة على الجهاز)
// ===================================================================
const DEMO_KEY = 'sakan-demo-v1';

function seed() {
  const B = 'b-demo', now = new Date(), cur = monthKey(now);
  const ago = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();
  const day = (m, d) => m.slice(0, 8) + String(d).padStart(2, '0');
  const names = [
    ['101', 1, 'م. أحمد سامي', '01001234567', '', ''],
    ['102', 1, 'محمد عبد الرحمن', '01112345678', '', ''],
    ['201', 2, 'سارة حسن', '01223456789', '', ''],
    ['202', 2, 'خالد فتحي', '01034567891', 'كريم ناصر', '01545678912'],
    ['301', 3, 'هالة محمود', '01156789123', '', ''],
    ['302', 3, 'إنت (الساكن)', '01267891234', '', ''],
    ['401', 4, 'عمرو الشريف', '01078912345', '', ''],
    ['402', 4, 'منى إبراهيم', '01189123456', '', ''],
    ['501', 5, 'يوسف عادل', '01291234567', 'أسماء رجب', '01012398765'],
    ['502', 5, 'طارق منصور', '01123987654', '', ''],
    ['601', 6, 'نادية صلاح', '01234598761', '', ''],
    ['602', 6, 'شريف كامل', '01098761234', '', ''],
  ];
  const units = names.map(([n, f, o, p, t, tp]) => ({
    id: 'u' + n, building_id: B, number: n, floor: f, owner_name: o, owner_phone: p,
    tenant_name: t || null, tenant_phone: tp || null, fee_override: null, notes: null, created_at: ago(120),
  }));
  const members = [
    { id: 'm-admin', user_id: 'user-admin', unit_id: 'u101', role: 'admin', relation: 'owner', full_name: 'م. أحمد سامي', phone: '01001234567' },
    { id: 'm-res', user_id: 'user-res', unit_id: 'u302', role: 'resident', relation: 'owner', full_name: 'إنت (الساكن)', phone: '01267891234' },
    { id: 'm3', user_id: 'x3', unit_id: 'u201', role: 'admin', relation: 'owner', full_name: 'سارة حسن', phone: '01223456789' },
    { id: 'm4', user_id: 'x4', unit_id: 'u102', role: 'resident', relation: 'owner', full_name: 'محمد عبد الرحمن', phone: '01112345678' },
    { id: 'm5', user_id: 'x5', unit_id: 'u202', role: 'resident', relation: 'tenant', full_name: 'كريم ناصر', phone: '01545678912' },
    { id: 'm6', user_id: 'x6', unit_id: 'u301', role: 'resident', relation: 'owner', full_name: 'هالة محمود', phone: '01156789123' },
    { id: 'm7', user_id: 'x7', unit_id: 'u401', role: 'resident', relation: 'owner', full_name: 'عمرو الشريف', phone: '01078912345' },
    { id: 'm8', user_id: 'x8', unit_id: 'u501', role: 'resident', relation: 'tenant', full_name: 'أسماء رجب', phone: '01012398765' },
    { id: 'm9', user_id: 'x9', unit_id: 'u601', role: 'resident', relation: 'owner', full_name: 'نادية صلاح', phone: '01234598761' },
    { id: 'm10', user_id: 'x10', unit_id: 'u602', role: 'resident', relation: 'family', full_name: 'ليلى شريف', phone: '01011122233', status: 'pending' },
  ].map(m => ({ building_id: B, status: 'active', created_at: ago(90), ...m }));

  // اشتراكات آخر 3 شهور: القديم أغلبه مدفوع، الحالي نصه
  const charges = []; let r = 1000;
  const unpaid = { [addMonths(cur, -2)]: ['u402'], [addMonths(cur, -1)]: ['u402', 'u502', 'u302'], [cur]: ['u302', 'u402', 'u502', 'u601', 'u202', 'u401', 'u102'] };
  const methods = ['كاش', 'فودافون كاش', 'إنستاباي', 'كاش', 'تحويل بنكي'];
  for (const k of [addMonths(cur, -2), addMonths(cur, -1), cur]) {
    units.forEach((u, i) => {
      const paid = !unpaid[k].includes(u.id);
      const isCur = k === cur;
      charges.push({
        id: uid(), building_id: B, unit_id: u.id, kind: 'monthly', title: 'اشتراك ' + monthLabel(k), period: k, amount: 300,
        status: paid ? 'paid' : 'unpaid', paid_at: paid ? day(k, isCur ? Math.min(now.getDate(), 2 + (i % 5)) : 3 + (i % 9)) : null,
        method: paid ? methods[i % 5] : null, receipt_no: paid ? 'R-' + (++r) : null, note: null, created_at: ago(10),
      });
    });
  }
  const prev = addMonths(cur, -1);
  units.forEach((u, i) => charges.push({
    id: uid(), building_id: B, unit_id: u.id, kind: 'special', title: 'تغيير كابلات الأسانسير', period: prev, amount: 750,
    status: i % 4 === 3 ? 'unpaid' : 'paid', paid_at: i % 4 === 3 ? null : day(prev, 12 + (i % 6)),
    method: i % 4 === 3 ? null : 'كاش', receipt_no: i % 4 === 3 ? null : 'R-' + (++r), note: null, created_at: ago(30),
  }));

  const exp = (m, d, category, description, amount) => ({ id: uid(), building_id: B, category, description, amount, spent_at: day(m, d), photo: null, created_at: ago(5) });
  const m2 = addMonths(cur, -2);
  const expenses = [
    exp(m2, 5, 'بواب', 'مرتب عم سيد', 2500), exp(m2, 8, 'كهربا السلم', 'فاتورة الشهر', 480), exp(m2, 15, 'نضافة', 'نضافة السلم والمدخل', 600), exp(m2, 20, 'أسانسير', 'عقد الصيانة الشهري', 900),
    exp(prev, 5, 'بواب', 'مرتب عم سيد', 2500), exp(prev, 9, 'كهربا السلم', 'فاتورة الشهر', 510), exp(prev, 15, 'نضافة', 'نضافة السلم والمدخل', 600), exp(prev, 18, 'أسانسير', 'تغيير الكابلات', 8400), exp(prev, 20, 'أسانسير', 'عقد الصيانة الشهري', 900), exp(prev, 24, 'مية', 'تغيير عوامة الخزان', 350),
    exp(cur, Math.min(now.getDate(), 5), 'بواب', 'مرتب عم سيد', 2500), exp(cur, Math.min(now.getDate(), 7), 'كهربا السلم', 'فاتورة الشهر', 495),
  ];
  const tickets = [
    { id: uid(), building_id: B, unit_id: 'u401', title: 'لمبة السلم في الدور الرابع محروقة', details: 'السلم ضلمة بالليل من يومين', category: 'كهربا', status: 'open', author_name: 'عمرو الشريف', created_by: 'x7', created_at: ago(0, 5), updated_at: ago(0, 5), photo: null },
    { id: uid(), building_id: B, unit_id: 'u201', title: 'ريحة صرف عند المدخل', details: 'الريحة بتزيد الصبح، محتاجين حد يكشف على البيبة', category: 'مية وصرف', status: 'progress', author_name: 'سارة حسن', created_by: 'x3', created_at: ago(2), updated_at: ago(1), photo: null },
    { id: uid(), building_id: B, unit_id: 'u302', title: 'باب الأسانسير بيقفل بالعافية', details: '', category: 'أسانسير', status: 'done', author_name: 'إنت (الساكن)', created_by: 'user-res', created_at: ago(12), updated_at: ago(9), photo: null },
  ];
  const announcements = [
    { id: uid(), building_id: B, title: 'اجتماع اتحاد الملاك يوم الجمعة الجاية', body: 'الساعة 8 بالليل في مدخل العمارة. هنتكلم في دهان الواجهة وميزانية السنة الجديدة. يا ريت كل شقة يحضر منها حد.', pinned: true, created_by: 'user-admin', created_at: ago(1) },
    { id: uid(), building_id: B, title: 'الأسانسير اشتغل بالكابلات الجديدة', body: 'شكرًا لكل اللي دفع حصته بسرعة. لو لسه ما دفعتش يا ريت تدفع للأستاذة سارة.', pinned: false, created_by: 'user-admin', created_at: ago(15) },
  ];
  const msg = (user_id, author_name, unit_label, body, d, hr) => ({ id: uid(), building_id: B, user_id, author_name, unit_label, body, created_at: ago(d, hr) });
  const messages = [
    msg('x3', 'سارة حسن', 'شقة 201', 'صباح الخير يا جماعة، حد يعرف سبّاك كويس؟', 1, 6),
    msg('x6', 'هالة محمود', 'شقة 301', 'عندي رقم الأسطى حمدي، شاطر جدًا وأمين. هبعته لك.', 1, 5),
    msg('user-admin', 'م. أحمد سامي', 'شقة 101', 'تمام، وأنا كلمت شركة الأسانسير وهييجوا السبت للصيانة.', 0, 9),
    msg('x7', 'عمرو الشريف', 'شقة 401', 'بلّغت عن لمبة السلم في الأعطال 👍', 0, 5),
  ];
  const polls = [{ id: 'p1', building_id: B, question: 'نختار أنهي لون لدهان الواجهة؟', options: ['بيج فاتح زي ما هو', 'رمادي مع أبيض', 'نأجل الدهان للسنة الجاية'], closes_on: todayStr(new Date(Date.now() + 6 * 864e5)), created_by: 'user-admin', created_at: ago(3) }];
  const votes = [['u101', 1], ['u102', 0], ['u201', 1], ['u301', 1], ['u401', 2], ['u501', 0], ['u601', 1]]
    .map(([unit_id, option]) => ({ id: uid(), poll_id: 'p1', building_id: B, unit_id, user_id: 'v-' + unit_id, option, created_at: ago(2) }));

  return {
    building: { id: B, name: 'عمارة الياسمين', address: 'مدينة السادات — الحي السابع', monthly_fee: 300, opening_balance: 12000, join_code: 'YAS305', created_at: ago(120) },
    units, members, charges, expenses, tickets, announcements, messages, polls, votes,
  };
}

function demoApi() {
  let db = store.get(DEMO_KEY);
  if (!db || !db.building) { db = seed(); store.set(DEMO_KEY, db); }
  const save = () => store.set(DEMO_KEY, db);
  const persona = () => store.get('sakan-demo-persona') || 'admin';
  const me = () => db.members.find(m => m.id === (persona() === 'resident' ? 'm-res' : 'm-admin'));
  const clone = x => JSON.parse(JSON.stringify(x));

  return {
    mode: 'demo',
    persona,
    setPersona(p) { store.set('sakan-demo-persona', p); },
    reset() { db = seed(); save(); },
    async boot() {
      const m = { ...me(), building_name: db.building.name };
      return { state: 'ready', user: { id: m.user_id }, member: m, platform: persona() === 'platform', memberships: [m] };
    },
    async signOut() { },
    userMeta() { return {}; },
    userEmail() { return 'almamoun@example.com'; },
    async loadAll() {
      const out = clone(db);
      out.messages = out.messages.slice(-200);
      for (const t of ['expenses', 'tickets']) out[t].forEach(r => { r.has_photo = !!r.photo; delete r.photo; });
      out.me = out.members.find(m => m.id === me().id);
      return out;
    },
    async insert(t, rows) {
      const m = me(); const unit = db.units.find(u => u.id === m.unit_id);
      const list = (Array.isArray(rows) ? rows : [rows]).map(r => {
        const row = { id: uid(), building_id: db.building.id, created_at: new Date().toISOString(), created_by: m.user_id, ...r };
        if (t === 'messages') Object.assign(row, { user_id: m.user_id, author_name: m.full_name, unit_label: unit ? 'شقة ' + unit.number : '' });
        if (t === 'tickets') Object.assign(row, { author_name: m.full_name, unit_id: r.unit_id || m.unit_id, status: 'open', updated_at: row.created_at });
        if (t === 'charges' && row.kind === 'monthly' && db.charges.some(c => c.kind === 'monthly' && c.unit_id === row.unit_id && c.period === row.period)) throw new Error('duplicate key');
        return row;
      });
      db[t].push(...list); save(); return clone(list);
    },
    async update(t, id, patch) {
      if (t === 'buildings') { Object.assign(db.building, patch); save(); return clone(db.building); }
      const row = db[t].find(x => x.id === id); if (!row) throw new Error('مش موجود');
      Object.assign(row, patch, t === 'tickets' ? { updated_at: new Date().toISOString() } : {}); save(); return clone(row);
    },
    async photo(t, id) { return db[t].find(x => x.id === id)?.photo || null; },
    async remove(t, id) {
      db[t] = db[t].filter(x => x.id !== id);
      if (t === 'polls') db.votes = db.votes.filter(v => v.poll_id !== id);
      if (t === 'units') { db.charges = db.charges.filter(c => c.unit_id !== id); db.members.forEach(m => { if (m.unit_id === id) m.unit_id = null; }); }
      save();
    },
    async rpc(name, a) {
      const m = me();
      if (name === 'cast_vote') {
        const p = db.polls.find(x => x.id === a.p_poll);
        if (p.closes_on && p.closes_on < todayStr()) throw new Error('التصويت ده قفل');
        if (!m.unit_id) throw new Error('لازم تكون مربوط بشقة علشان تصوّت');
        const v = db.votes.find(x => x.poll_id === p.id && x.unit_id === m.unit_id);
        if (v) Object.assign(v, { option: a.p_option, user_id: m.user_id });
        else db.votes.push({ id: uid(), poll_id: p.id, building_id: p.building_id, unit_id: m.unit_id, user_id: m.user_id, option: a.p_option, created_at: new Date().toISOString() });
        save(); return;
      }
      if (name === 'platform_buildings') {
        const b = db.building, act = db.members.filter(x => x.status === 'active');
        return [{ id: b.id, name: b.name, address: b.address, join_code: b.join_code, monthly_fee: b.monthly_fee, created_at: b.created_at,
          units: db.units.length, residents: act.length, pending: db.members.length - act.length, joined: true,
          admins: act.filter(x => x.role === 'admin').map(x => ({ name: x.full_name, email: '', phone: x.phone })) }];
      }
      if (name.startsWith('platform_')) throw new Error('النسخة التجريبية فيها عمارة واحدة بس؛ ده بيشتغل في النسخة الأونلاين');
      if (name === 'update_my_profile') { Object.assign(m, { full_name: a.p_full_name, phone: a.p_phone }); save(); return; }
      throw new Error('مش متاحة في النسخة التجريبية');
    },
    subscribe() { return () => { }; },
  };
}

export const api = MODE === 'online' ? onlineApi() : demoApi();
