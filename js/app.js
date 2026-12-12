// سكان المأمون — الشاشات
import { CONFIG } from './config.js';
import { api, MODE } from './db.js';
import {
  h, num, money, sum, todayStr, monthKey, monthOf, monthLabel, addMonths, fmtDate, fmtTime, timeAgo,
  waLink, compressImage, safeImg, toast, copyText, sheet, closeSheet, ask, errText, icon,
} from './ui.js';

const app = document.getElementById('app');
const BASE_ROUTES = [['home', 'الرئيسية', 'home'], ['money', 'الفلوس', 'money'], ['tickets', 'الأعطال', 'wrench'], ['talk', 'التواصل', 'chat'], ['building', 'العمارة', 'building']];
const routes = () => (S.boot?.platform ? [...BASE_ROUTES, ['platform', 'المنصة', 'grid']] : BASE_ROUTES);
const S = { boot: null, d: null, pb: null, route: 'home', tab: { money: 'dues', talk: 'news', tickets: 'open' }, month: monthKey(), filter: 'all', unsub: null, last: '' };

const EXP_CATS = ['بواب', 'كهربا السلم', 'مية', 'نضافة', 'أسانسير', 'صيانة', 'أمن', 'أخرى'];
const TICKET_CATS = ['أسانسير', 'كهربا', 'مية وصرف', 'نضافة', 'أمن', 'أخرى'];
const METHODS = ['كاش', 'فودافون كاش', 'إنستاباي', 'تحويل بنكي', 'شيك'];
const REL = { owner: 'مالك', tenant: 'مستأجر', family: 'من الأسرة' };
const TST = { open: ['مفتوح', 'st-open'], progress: ['جاري الشغل', 'st-prog'], done: ['اتحل', 'st-done'] };

// ---------- مساعدات ----------
const D = () => S.d;
const ul = u => (u ? 'شقة ' + u.number : 'من غير شقة');
const unitName = u => (u ? (u.tenant_name || u.owner_name || '') : '');
const unitPhone = u => (u ? (u.tenant_phone || u.owner_phone || '') : '');
const chargeTitle = c => (c.kind === 'monthly' ? 'اشتراك ' + monthLabel(c.period) : c.title);
const opt = (v, label, sel) => `<option value="${h(v)}"${String(v) === String(sel) ? ' selected' : ''}>${h(label)}</option>`;
const field = (label, input, hint = '') => `<label class="field"><span>${h(label)}</span>${input}${hint ? `<em>${h(hint)}</em>` : ''}</label>`;
const inp = (name, val = '', attrs = '') => `<input name="${name}" value="${h(val)}" ${attrs}>`;
const empty = (text, btn = '') => `<div class="empty"><p>${h(text)}</p>${btn}</div>`;
const items = n => (n === 1 ? 'مبلغ واحد' : n === 2 ? 'مبلغين' : num(n) + ' مبالغ');
const IN_APP = /AlmamounResidentsApp/.test(navigator.userAgent);
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const apkLink = (cls = 'link') => CONFIG.ANDROID_APK && !IN_APP && !IS_IOS ? `<a class="${cls}" href="${h(CONFIG.ANDROID_APK)}" target="_blank" rel="noopener">نزّل تطبيق أندرويد</a>` : '';
const firstName = s => String(s || '').replace(/^(م\.|د\.|أ\.)\s*/, '').split(' ')[0];

function derive(d) {
  d.unitById = Object.fromEntries(d.units.map(u => [u.id, u]));
  d.isAdmin = d.me?.role === 'admin';
  d.active = d.members.filter(m => m.status === 'active');
  d.pending = d.members.filter(m => m.status === 'pending');
  d.unpaid = d.charges.filter(c => c.status === 'unpaid');
  d.collected = sum(d.charges.filter(c => c.status === 'paid'), c => c.amount);
  d.spent = sum(d.expenses, e => e.amount);
  d.balance = Number(d.building.opening_balance || 0) + d.collected - d.spent;
  d.debt = {};
  d.unpaid.forEach(c => (d.debt[c.unit_id] = (d.debt[c.unit_id] || 0) + Number(c.amount)));
  d.myUnit = d.unitById[d.me?.unit_id];
  d.late = Object.entries(d.debt).map(([id, v]) => ({ u: d.unitById[id], v, n: d.unpaid.filter(c => c.unit_id === id).length }))
    .filter(x => x.u).sort((a, b) => b.v - a.v);
}
const nextReceipt = () => 'R-' + (Math.max(1000, ...D().charges.map(c => +String(c.receipt_no || '').replace(/\D/g, '') || 0)) + 1);

function receiptText(cs) {
  const d = D(), u = d.unitById[cs[0].unit_id];
  return [`إيصال استلام — ${d.building.name}`, `رقم: ${cs[0].receipt_no}`, `${ul(u)} — ${unitName(u)}`,
    ...cs.map(c => `${chargeTitle(c)}: ${num(c.amount)} ${CONFIG.CURRENCY}`),
    cs.length > 1 ? `الإجمالي: ${num(sum(cs, c => c.amount))} ${CONFIG.CURRENCY}` : '',
    `التاريخ: ${fmtDate(cs[0].paid_at)} — ${cs[0].method || ''}`, CONFIG.APP_NAME].filter(Boolean).join('\n');
}
function reminderText(u) {
  const d = D(), items = d.unpaid.filter(c => c.unit_id === u.id);
  return `أهلًا أستاذ/ة ${unitName(u)}، تذكير ودّي من اتحاد ملاك ${d.building.name}:\n` +
    items.map(c => `• ${chargeTitle(c)}: ${num(c.amount)} ${CONFIG.CURRENCY}`).join('\n') +
    `\nالإجمالي ${num(d.debt[u.id])} ${CONFIG.CURRENCY}. شكرًا لتعاونك.`;
}

// ===================================================================
//  الهيكل
// ===================================================================
function shell(body) {
  const d = D(), me = d.me || {};
  const demo = MODE === 'demo' ? `<div class="demo-bar"><p>نسخة تجريبية ببيانات أمثلة على الجهاز ده بس.</p>
    <div class="seg" role="group" aria-label="شوفها كـ">
      <button data-act="persona" data-p="admin" class="${api.persona() === 'admin' ? 'on' : ''}">مجلس الإدارة</button>
      <button data-act="persona" data-p="resident" class="${api.persona() === 'resident' ? 'on' : ''}">ساكن</button>
      <button data-act="persona" data-p="platform" class="${api.persona() === 'platform' ? 'on' : ''}">المأمون</button>
    </div><button class="link" data-act="demo-reset">ابدأ من الأول</button></div>` : '';
  return `<header class="top">
    <a class="brand" href="#home"><img src="icons/mark.svg" alt="" width="44" height="19"><span><b>${h(CONFIG.APP_NAME)}</b><small>${h(d.building.name)}</small></span></a>
    <button class="me-chip" data-act="profile">${icon('user')}<span>${h(firstName(me.full_name))}</span>${d.isAdmin ? '<i>المجلس</i>' : ''}</button>
  </header>${demo}
  <div class="layout">
    <nav class="nav" aria-label="الأقسام">${routes().map(([r, t, ic]) => `<a href="#${r}" class="${S.route === r ? 'on' : ''}"${S.route === r ? ' aria-current="page"' : ''}>${icon(ic)}<span>${t}</span>${r === 'building' && d.isAdmin && d.pending.length ? `<b class="dot">${d.pending.length}</b>` : ''}</a>`).join('')}</nav>
    <main id="main" class="r-${S.route}">${body}</main>
  </div>`;
}

function render() {
  if (!S.d) return;
  const keepY = S.last === S.route + S.tab[S.route] ? window.scrollY : 0;
  const ci = document.getElementById('chat-input'); const draft = ci?.value; const focused = document.activeElement === ci;
  app.innerHTML = shell(VIEWS[S.route]());
  S.last = S.route + S.tab[S.route];
  const nci = document.getElementById('chat-input');
  if (nci && draft) nci.value = draft;
  if (nci && focused) nci.focus({ preventScroll: true });
  const log = document.getElementById('chat-log');
  if (log) window.scrollTo(0, document.body.scrollHeight); else window.scrollTo(0, keepY);
}

const tabs = (key, list) => `<div class="tabs" role="tablist">${list.map(([k, t, n]) =>
  `<button role="tab" aria-selected="${S.tab[key] === k}" data-act="tab" data-k="${key}" data-v="${k}">${t}${n ? `<b>${n}</b>` : ''}</button>`).join('')}</div>`;
const monthNav = () => `<div class="month-nav">
  <button class="icon-btn" data-act="month" data-n="-1" aria-label="الشهر اللي فات">${icon('right')}</button>
  <b>${monthLabel(S.month)}</b>
  <button class="icon-btn" data-act="month" data-n="1" aria-label="الشهر الجاي">${icon('left')}</button></div>`;
const bar = (p, cls = '') => `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, p)).toFixed(1)}%"></i></div>`;

// ===================================================================
//  الرئيسية
// ===================================================================
function homeView() {
  const d = D(), cur = monthKey();
  const mc = d.charges.filter(c => c.period === cur && c.kind === 'monthly');
  const got = sum(mc.filter(c => c.status === 'paid'), c => c.amount), want = sum(mc, c => c.amount);
  const openT = d.tickets.filter(t => t.status !== 'done');
  const monthExp = sum(d.expenses.filter(e => monthOf(e.spent_at) === cur), e => e.amount);
  const poll = d.polls.find(p => !p.closes_on || p.closes_on >= todayStr());
  const ann = [...d.announcements].sort((a, b) => b.pinned - a.pinned)[0];
  const lateTotal = sum(d.late, x => x.v);

  let hero;
  if (d.isAdmin) {
    hero = `<section class="hero">
      <div><p class="lbl">رصيد الخزنة النهارده</p><p class="big">${money(d.balance)}</p>
      <p class="sub">اشتراك ${monthLabel(cur)}: اتحصّل ${num(got)} من ${num(want)} ${h(CONFIG.CURRENCY)}</p>${want ? bar(got / want * 100, 'light') : '<p class="sub">لسه ما اتعملش اشتراك الشهر ده</p>'}</div>
      <div class="hero-stats">
        <a href="#money" data-act="tab" data-k="money" data-v="late"><span>متأخرين</span><b class="n">${d.late.length}</b><small>شقة · ${num(lateTotal)} ${h(CONFIG.CURRENCY)}</small></a>
        <a href="#tickets"><span>أعطال مفتوحة</span><b class="n">${openT.length}</b><small>${openT.filter(t => t.status === 'progress').length} جاري الشغل فيها</small></a>
        <a href="#money" data-act="tab" data-k="money" data-v="expenses"><span>مصروفات الشهر</span><b class="n">${num(monthExp)}</b><small>${h(CONFIG.CURRENCY)}</small></a>
      </div></section>
      <div class="quick">
        <button class="btn primary" data-act="pay-unit">${icon('receipt')}تسجيل دفعة</button>
        <button class="btn" data-act="expense-new">${icon('money')}مصروف جديد</button>
        <button class="btn" data-act="ann-new">${icon('bell')}إعلان</button>
        ${mc.length < d.units.length ? `<button class="btn" data-act="issue" data-m="${cur}">${icon('plus')}اشتراك ${monthLabel(cur).split(' ')[0]}</button>` : ''}
      </div>`;
  } else {
    const mine = d.myUnit ? d.unpaid.filter(c => c.unit_id === d.myUnit.id) : [];
    const owe = sum(mine, c => c.amount);
    hero = `<section class="hero">
      <div><p class="lbl">${h(ul(d.myUnit))}${d.myUnit ? ' · الدور ' + num(d.myUnit.floor) : ''}</p>
      ${owe ? `<p class="big">${money(owe)}</p><p class="sub">عليك ${items(mine.length)}: ${mine.map(c => h(chargeTitle(c))).join('، ')}</p>
        <button class="btn on-red" data-act="how-pay">إزاي أدفع؟</button>`
      : `<p class="big ok">${icon('check')} مفيش عليك حاجة</p><p class="sub">كل اشتراكاتك مدفوعة. شكرًا لالتزامك.</p>`}</div>
      <div class="hero-stats">
        <a href="#money" data-act="tab" data-k="money" data-v="treasury"><span>رصيد الخزنة</span><b class="n">${num(d.balance)}</b><small>${h(CONFIG.CURRENCY)}</small></a>
        <a href="#tickets"><span>أعطال مفتوحة</span><b class="n">${openT.length}</b><small>في العمارة</small></a>
        <a href="#money"><span>دفعوا الشهر ده</span><b class="n">${mc.filter(c => c.status === 'paid').length}/${mc.length}</b><small>شقة</small></a>
      </div></section>
      <div class="quick">
        <button class="btn primary" data-act="ticket-new">${icon('wrench')}بلّغ عن عطل</button>
        <a class="btn" href="#talk" data-act="tab" data-k="talk" data-v="chat">${icon('chat')}شات العمارة</a>
        ${poll ? `<a class="btn" href="#talk" data-act="tab" data-k="talk" data-v="polls">${icon('vote')}صوّت</a>` : ''}
      </div>`;
  }

  const pend = d.isAdmin && d.pending.length ? `<a class="alert" href="#building">${icon('user')}<span><b>${num(d.pending.length)} طلب انضمام</b> مستنيين موافقتك</span>${icon('left')}</a>` : '';
  const lateCard = d.isAdmin ? `<section class="card"><header><h3>المتأخرين في الدفع</h3><a href="#money" data-act="tab" data-k="money" data-v="late">الكل</a></header>
    ${d.late.length ? `<ul class="rows">${d.late.slice(0, 5).map(x => `<li><span class="unit-no n">${h(x.u.number)}</span><span class="grow"><b>${h(unitName(x.u))}</b><small>${items(x.n)}</small></span><b class="neg">${money(x.v)}</b>
      ${unitPhone(x.u) ? `<a class="icon-btn wa" href="${h(waLink(unitPhone(x.u), reminderText(x.u)))}" target="_blank" rel="noopener" aria-label="تذكير واتساب">${icon('wa')}</a>` : ''}</li>`).join('')}</ul>` : empty('كل الشقق دافعة. ممتاز.')}</section>` : '';
  const tk = `<section class="card"><header><h3>آخر الأعطال</h3><a href="#tickets">الكل</a></header>
    ${d.tickets.length ? `<ul class="rows">${d.tickets.slice(0, 3).map(t => `<li><span class="grow"><b>${h(t.title)}</b><small>${h(t.category || '')} · ${timeAgo(t.created_at)}</small></span><span class="chip ${TST[t.status][1]}">${TST[t.status][0]}</span></li>`).join('')}</ul>` : empty('مفيش أعطال متسجلة')}</section>`;
  const an = `<section class="card"><header><h3>آخر إعلان</h3><a href="#talk" data-act="tab" data-k="talk" data-v="news">الإعلانات</a></header>
    ${ann ? `<article class="ann-mini">${ann.pinned ? `<span class="chip pin">${icon('pin')}مثبّت</span>` : ''}<h4>${h(ann.title)}</h4><p>${h(ann.body || '')}</p><small>${timeAgo(ann.created_at)}</small></article>` : empty('مفيش إعلانات لسه')}</section>`;
  const pl = poll ? `<section class="card"><header><h3>تصويت مفتوح</h3><a href="#talk" data-act="tab" data-k="talk" data-v="polls">صوّت</a></header>${pollCard(poll, true)}</section>` : '';
  return `${hero}${pend}<div class="grid">${lateCard}${tk}${an}${pl}</div>`;
}

// ===================================================================
//  الفلوس
// ===================================================================
function moneyView() {
  const d = D();
  const t = tabs('money', [['dues', 'الاشتراكات'], ['late', 'المتأخرات', d.late.length || ''], ['expenses', 'المصروفات'], ['treasury', 'الخزنة']]);
  return `<h1 class="page-t">الفلوس</h1>${t}${({ dues: duesTab, late: lateTab, expenses: expensesTab, treasury: treasuryTab })[S.tab.money]()}`;
}

function duesTab() {
  const d = D(), k = S.month;
  const cs = d.charges.filter(c => c.period === k);
  const want = sum(cs, c => c.amount), got = sum(cs.filter(c => c.status === 'paid'), c => c.amount);
  const monthlyN = cs.filter(c => c.kind === 'monthly').length;
  const groups = {};
  cs.forEach(c => (groups[chargeTitle(c)] ||= []).push(c));
  const f = S.filter;
  const admin = d.isAdmin ? `<div class="actions">
    ${monthlyN < d.units.length ? `<button class="btn primary" data-act="issue" data-m="${k}">${icon('plus')}إصدار اشتراك ${monthLabel(k)}</button>` : ''}
    <button class="btn" data-act="special">${icon('plus')}مطالبة خاصة</button>
    <button class="btn" data-act="pay-unit">${icon('receipt')}تسجيل دفعة</button></div>` : '';
  const chips = `<div class="chips">${[['all', 'الكل'], ['paid', 'دفعوا'], ['unpaid', 'ما دفعوش']].map(([v, l]) => `<button data-act="filter" data-v="${v}" class="${f === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const list = Object.entries(groups).map(([title, arr]) => {
    const paidN = arr.filter(c => c.status === 'paid').length;
    const rows = arr.filter(c => f === 'all' || c.status === f)
      .sort((a, b) => (d.unitById[a.unit_id]?.floor - d.unitById[b.unit_id]?.floor) || String(d.unitById[a.unit_id]?.number).localeCompare(d.unitById[b.unit_id]?.number));
    return `<section class="card"><header><h3>${h(title)}</h3><small>${num(paidN)} من ${num(arr.length)} دفعوا</small></header>
      ${bar(paidN / arr.length * 100)}
      <ul class="rows">${rows.map(c => { const u = d.unitById[c.unit_id]; const mine = u && u.id === d.myUnit?.id;
        return `<li class="${d.isAdmin || mine ? 'tap' : ''}${mine ? ' mine' : ''}" ${d.isAdmin || mine ? `data-act="charge" data-id="${h(c.id)}" tabindex="0" role="button"` : ''}>
          <span class="unit-no n">${h(u?.number || '؟')}</span><span class="grow"><b>${h(unitName(u))}</b><small>${c.status === 'paid' ? 'دفع ' + fmtDate(c.paid_at) + (c.method ? ' · ' + h(c.method) : '') : 'لسه'}</small></span>
          <span class="amt">${money(c.amount)}</span><span class="chip ${c.status === 'paid' ? 'paid' : 'unpaid'}">${c.status === 'paid' ? 'دفع' : 'ما دفعش'}</span></li>`; }).join('') || '<li class="muted">مفيش حد هنا</li>'}</ul></section>`;
  }).join('');
  return `${monthNav()}
    <div class="sum3"><div><span>المطلوب</span><b>${money(want)}</b></div><div><span>اتحصّل</span><b class="pos">${money(got)}</b></div><div><span>فاضل</span><b class="neg">${money(want - got)}</b></div></div>
    ${admin}${cs.length ? chips + list : empty(`مفيش اشتراكات متسجلة لـ ${monthLabel(k)}`, d.isAdmin ? `<button class="btn primary" data-act="issue" data-m="${k}">إصدار اشتراك الشهر</button>` : '')}`;
}

function lateTab() {
  const d = D();
  if (!d.late.length) return empty('مفيش متأخرات. كل الشقق دافعة.');
  const total = sum(d.late, x => x.v);
  const group = `متأخرات ${d.building.name}:\n` + d.late.map(x => `• ${ul(x.u)}: ${num(x.v)} ${CONFIG.CURRENCY}`).join('\n') + '\nيا ريت اللي عليه حاجة يدفع في أقرب وقت. شكرًا.';
  return `<div class="sum3 two"><div><span>إجمالي المتأخرات</span><b class="neg">${money(total)}</b></div><div><span>عدد الشقق</span><b class="n">${num(d.late.length)}</b></div></div>
    ${d.isAdmin ? `<div class="actions"><button class="btn" data-act="copy" data-text="${h(group)}">${icon('copy')}نسخ رسالة للجروب</button></div>` : ''}
    <section class="card"><ul class="rows">${d.late.map(x => `<li><span class="unit-no n">${h(x.u.number)}</span>
      <span class="grow"><b>${h(unitName(x.u))}</b><small>${d.unpaid.filter(c => c.unit_id === x.u.id).map(c => h(chargeTitle(c))).join('، ')}</small></span>
      <b class="neg">${money(x.v)}</b>
      ${d.isAdmin ? `<button class="icon-btn" data-act="pay-unit" data-unit="${h(x.u.id)}" aria-label="تسجيل دفعة">${icon('receipt')}</button>` : ''}
      ${d.isAdmin && unitPhone(x.u) ? `<a class="icon-btn wa" href="${h(waLink(unitPhone(x.u), reminderText(x.u)))}" target="_blank" rel="noopener" aria-label="تذكير على واتساب">${icon('wa')}</a>` : ''}</li>`).join('')}</ul></section>`;
}

function expensesTab() {
  const d = D(), k = S.month;
  const list = d.expenses.filter(e => monthOf(e.spent_at) === k).sort((a, b) => b.spent_at.localeCompare(a.spent_at));
  const total = sum(list, e => e.amount);
  const cats = {}; list.forEach(e => (cats[e.category] = (cats[e.category] || 0) + Number(e.amount)));
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  return `${monthNav()}
    <div class="sum3 two"><div><span>مصروفات ${monthLabel(k)}</span><b class="neg">${money(total)}</b></div><div><span>عدد الفواتير</span><b class="n">${num(list.length)}</b></div></div>
    ${d.isAdmin ? `<div class="actions"><button class="btn primary" data-act="expense-new">${icon('plus')}مصروف جديد</button></div>` : ''}
    ${top.length ? `<section class="card"><header><h3>رايحة فين؟</h3></header><ul class="hbars">${top.map(([c, v]) => `<li><span>${h(c)}</span>${bar(v / top[0][1] * 100, 'red')}<b class="n">${num(v)}</b></li>`).join('')}</ul></section>` : ''}
    ${list.length ? `<section class="card"><ul class="rows">${list.map(e => `<li class="tap" data-act="expense" data-id="${h(e.id)}" tabindex="0" role="button">
      <span class="unit-no cat${e.has_photo ? ' has-ph' : ''}">${icon(e.has_photo ? 'camera' : 'receipt')}</span>
      <span class="grow"><b>${h(e.category)}</b><small>${h(e.description || '')} · ${fmtDate(e.spent_at)}</small></span><b>${money(e.amount)}</b></li>`).join('')}</ul></section>`
      : empty(`مفيش مصروفات في ${monthLabel(k)}`)}`;
}

function treasuryTab() {
  const d = D(), cur = monthKey();
  const months = Array.from({ length: 6 }, (_, i) => addMonths(cur, i - 5));
  const inM = m => sum(d.charges.filter(c => c.status === 'paid' && monthOf(c.paid_at) === m), c => c.amount);
  const outM = m => sum(d.expenses.filter(e => monthOf(e.spent_at) === m), e => e.amount);
  const max = Math.max(1, ...months.map(m => Math.max(inM(m), outM(m))));
  const cats = {}; d.expenses.forEach(e => (cats[e.category] = (cats[e.category] || 0) + Number(e.amount)));
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  return `<section class="hero slim"><div><p class="lbl">رصيد الخزنة</p><p class="big">${money(d.balance)}</p></div>
      <ul class="formula"><li><span>رصيد البداية</span><b>${num(d.building.opening_balance)}</b></li><li><span>+ إجمالي اللي اتحصّل</span><b>${num(d.collected)}</b></li><li><span>− إجمالي المصروفات</span><b>${num(d.spent)}</b></li></ul></section>
    <section class="card"><header><h3>داخل وخارج آخر 6 شهور</h3><small class="legend"><i class="in"></i>داخل <i class="out"></i>خارج</small></header>
      <div class="cols">${months.map(m => `<div class="col"><div class="pair"><i class="in" style="height:${(inM(m) / max * 100).toFixed(1)}%" title="${num(inM(m))}"></i><i class="out" style="height:${(outM(m) / max * 100).toFixed(1)}%" title="${num(outM(m))}"></i></div>
        <span>${monthLabel(m).split(' ')[0]}</span><small class="n">+${num(inM(m))}</small><small class="n neg">−${num(outM(m))}</small></div>`).join('')}</div></section>
    ${top.length ? `<section class="card"><header><h3>المصروفات حسب النوع (من الأول)</h3></header><ul class="hbars">${top.map(([c, v]) => `<li><span>${h(c)}</span>${bar(v / top[0][1] * 100, 'red')}<b class="n">${num(v)}</b></li>`).join('')}</ul></section>` : ''}`;
}

// ===================================================================
//  الأعطال
// ===================================================================
function ticketsView() {
  const d = D(), f = S.tab.tickets;
  const cnt = s => d.tickets.filter(t => t.status === s).length;
  const list = d.tickets.filter(t => f === 'all' || t.status === f);
  return `<h1 class="page-t">الأعطال والطلبات</h1>
    <div class="actions"><button class="btn primary" data-act="ticket-new">${icon('plus')}بلّغ عن عطل</button></div>
    ${tabs('tickets', [['open', 'مفتوحة', cnt('open') || ''], ['progress', 'جاري الشغل', cnt('progress') || ''], ['done', 'اتحلت'], ['all', 'الكل']])}
    ${list.length ? `<div class="grid">${list.map(t => { const u = d.unitById[t.unit_id]; const own = t.created_by === d.me?.user_id;
      return `<article class="card ticket"><header><span class="chip ${TST[t.status][1]}">${TST[t.status][0]}</span><small>${h(t.category || '')}</small></header>
        <h3>${h(t.title)}</h3>${t.details ? `<p>${h(t.details)}</p>` : ''}
        ${t.has_photo ? `<button class="btn sm photo-btn" data-act="photo" data-t="tickets" data-id="${h(t.id)}">${icon('camera')}شوف الصورة</button>` : ''}
        <footer><small>${h(t.author_name || '')}${u ? ' · ' + ul(u) : ''} · ${timeAgo(t.created_at)}</small>
        <span class="row-btns">${d.isAdmin && t.status !== 'progress' && t.status !== 'done' ? `<button class="btn sm" data-act="t-status" data-id="${h(t.id)}" data-s="progress">جاري الشغل</button>` : ''}
        ${d.isAdmin && t.status !== 'done' ? `<button class="btn sm ok" data-act="t-status" data-id="${h(t.id)}" data-s="done">${icon('check')}اتحل</button>` : ''}
        ${d.isAdmin && t.status === 'done' ? `<button class="btn sm" data-act="t-status" data-id="${h(t.id)}" data-s="open">افتحه تاني</button>` : ''}
        ${d.isAdmin || own ? `<button class="icon-btn" data-act="t-del" data-id="${h(t.id)}" aria-label="امسح">${icon('trash')}</button>` : ''}</span></footer></article>`; }).join('')}</div>`
      : empty(f === 'open' ? 'مفيش أعطال مفتوحة. كله تمام.' : 'مفيش حاجة هنا')}`;
}

// ===================================================================
//  التواصل
// ===================================================================
function talkView() {
  const d = D();
  const live = d.polls.filter(p => !p.closes_on || p.closes_on >= todayStr()).length;
  return `<h1 class="page-t">التواصل</h1>${tabs('talk', [['news', 'الإعلانات'], ['chat', 'الشات'], ['polls', 'التصويت', live || '']])}
    ${({ news: newsTab, chat: chatTab, polls: pollsTab })[S.tab.talk]()}`;
}

function newsTab() {
  const d = D(), list = [...d.announcements].sort((a, b) => (b.pinned - a.pinned) || b.created_at.localeCompare(a.created_at));
  return `${d.isAdmin ? `<div class="actions"><button class="btn primary" data-act="ann-new">${icon('plus')}إعلان جديد</button></div>` : ''}
    ${list.length ? list.map(a => `<article class="card ann">${a.pinned ? `<span class="chip pin">${icon('pin')}مثبّت</span>` : ''}
      <h3>${h(a.title)}</h3><p>${h(a.body || '')}</p>
      <footer><small>${timeAgo(a.created_at)}</small><span class="row-btns">
        <button class="icon-btn" data-act="copy" data-text="${h(a.title + '\n' + (a.body || ''))}" aria-label="نسخ">${icon('copy')}</button>
        ${d.isAdmin ? `<button class="icon-btn" data-act="ann-pin" data-id="${h(a.id)}" aria-label="${a.pinned ? 'إلغاء التثبيت' : 'تثبيت'}">${icon('pin')}</button>
        <button class="icon-btn" data-act="ann-del" data-id="${h(a.id)}" aria-label="امسح">${icon('trash')}</button>` : ''}</span></footer></article>`).join('')
      : empty('مفيش إعلانات لسه')}`;
}

function chatTab() {
  const d = D(); let lastDay = '';
  const log = d.messages.map(m => {
    const day = new Date(m.created_at).toDateString(); const sep = day !== lastDay ? `<p class="day">${fmtDate(m.created_at)}</p>` : ''; lastDay = day;
    const mine = m.user_id === d.me?.user_id;
    return `${sep}<div class="msg${mine ? ' mine' : ''}">${mine ? '' : `<b>${h(m.author_name || '')} <small>${h(m.unit_label || '')}</small></b>`}
      <p>${h(m.body)}</p><small class="t">${fmtTime(m.created_at)}${mine || d.isAdmin ? ` <button class="link" data-act="msg-del" data-id="${h(m.id)}">امسح</button>` : ''}</small></div>`;
  }).join('');
  return `<div id="chat-log" class="chat">${log || empty('ابدأ أول رسالة في جروب العمارة')}</div>
    <form class="composer" data-form="chat"><textarea id="chat-input" name="body" rows="1" placeholder="اكتب رسالة للجيران…" maxlength="2000" aria-label="الرسالة"></textarea>
    <button class="icon-btn send" aria-label="ابعت">${icon('send')}</button></form>`;
}

function pollCard(p, compact = false) {
  const d = D(), vs = d.votes.filter(v => v.poll_id === p.id), total = vs.length;
  const mine = d.myUnit ? vs.find(v => v.unit_id === d.myUnit.id) : null;
  const closed = p.closes_on && p.closes_on < todayStr();
  const opts = Array.isArray(p.options) ? p.options : [];
  return `<div class="poll"><h4>${h(p.question)}</h4>
    <ul>${opts.map((o, i) => { const n = vs.filter(v => v.option === i).length, pc = total ? n / total * 100 : 0;
      return `<li><button class="opt${mine?.option === i ? ' chosen' : ''}" ${closed ? 'disabled' : `data-act="vote" data-id="${h(p.id)}" data-o="${i}"`}>
        <i style="width:${pc.toFixed(1)}%"></i><span>${mine?.option === i ? icon('check') : ''}${h(o)}</span><b class="n">${num(n)}</b></button></li>`; }).join('')}</ul>
    <small>صوّت ${num(total)} من ${num(d.units.length)} شقة · ${closed ? 'التصويت قفل' : p.closes_on ? 'بيقفل ' + fmtDate(p.closes_on) : 'مفتوح'}${!compact && mine ? ' · تقدر تغيّر صوتك' : ''}</small></div>`;
}

function pollsTab() {
  const d = D();
  return `${d.isAdmin ? `<div class="actions"><button class="btn primary" data-act="poll-new">${icon('plus')}تصويت جديد</button></div>` : ''}
    <p class="note">صوت واحد لكل شقة.</p>
    ${d.polls.length ? `<div class="grid">${d.polls.map(p => `<article class="card">${pollCard(p)}
      ${d.isAdmin ? `<footer><span></span><span class="row-btns">${!p.closes_on || p.closes_on >= todayStr() ? `<button class="btn sm" data-act="poll-close" data-id="${h(p.id)}">اقفل التصويت</button>` : ''}
      <button class="icon-btn" data-act="poll-del" data-id="${h(p.id)}" aria-label="امسح">${icon('trash')}</button></span></footer>` : ''}</article>`).join('')}</div>`
      : empty('مفيش تصويتات لسه')}`;
}

// ===================================================================
//  العمارة
// ===================================================================
function buildingView() {
  const d = D(), b = d.building;
  const invite = `انضم لتطبيق ${CONFIG.APP_NAME} بتاع ${b.name}:\n${location.href.split('#')[0]}` + (CONFIG.ANDROID_APK ? `\nأو نزّل تطبيق أندرويد: ${CONFIG.ANDROID_APK}` : '') + `\nاعمل حساب واكتب كود العمارة: ${b.join_code}`;
  const pend = d.isAdmin && d.pending.length ? `<section class="card warn"><header><h3>طلبات انضمام</h3><small>${num(d.pending.length)}</small></header>
    <ul class="rows">${d.pending.map(m => `<li><span class="grow"><b>${h(m.full_name)}</b><small>${h(REL[m.relation] || '')} · ${h(ul(d.unitById[m.unit_id]))} · <span dir="ltr">${h(m.phone || '')}</span></small></span>
      <button class="btn sm ok" data-act="approve" data-id="${h(m.id)}">${icon('check')}وافق</button><button class="icon-btn" data-act="reject" data-id="${h(m.id)}" aria-label="ارفض">${icon('x')}</button></li>`).join('')}</ul></section>` : '';
  const people = id => d.active.filter(m => m.unit_id === id);
  return `<h1 class="page-t">${h(b.name)}</h1>
    <section class="card info"><div><p class="muted">${h(b.address || '')}</p>
      <p>الاشتراك الشهري: <b>${money(b.monthly_fee)}</b></p>
      <p class="code-l">كود الانضمام</p><p class="code n" dir="ltr">${h(b.join_code)}</p>
      <p class="muted">ابعت الكود للجيران؛ أي حد يكتبه بيوصلك طلب انضمام توافق عليه.</p></div>
      <div class="row-btns"><button class="btn" data-act="copy" data-text="${h(invite)}">${icon('copy')}نسخ الدعوة</button>
      <a class="btn wa" href="${h('https://wa.me/?text=' + encodeURIComponent(invite))}" target="_blank" rel="noopener">${icon('wa')}ابعت على واتساب</a>
      ${d.isAdmin ? `<button class="btn" data-act="b-edit">${icon('edit')}إعدادات العمارة</button>` : ''}</div></section>
    ${pend}
    <section class="card"><header><h3>الشقق</h3><small>${num(d.units.length)} شقة</small>${d.isAdmin ? `<button class="btn sm" data-act="unit-new">${icon('plus')}شقة</button>` : ''}</header>
      <ul class="rows">${d.units.map(u => `<li class="${d.isAdmin ? 'tap' : ''}" ${d.isAdmin ? `data-act="unit" data-id="${h(u.id)}" tabindex="0" role="button"` : ''}>
        <span class="unit-no n">${h(u.number)}</span><span class="grow"><b>${h(u.owner_name || 'من غير اسم')}</b>
        <small>${u.tenant_name ? 'مستأجر: ' + h(u.tenant_name) + ' · ' : ''}${num(people(u.id).length)} على التطبيق</small></span>
        ${d.debt[u.id] ? `<b class="neg">${money(d.debt[u.id])}</b>` : '<span class="chip paid">خالص</span>'}</li>`).join('')}</ul></section>
    <section class="card"><header><h3>السكان على التطبيق</h3><small>${num(d.active.length)}</small></header>
      <ul class="rows">${d.active.map(m => `<li class="${d.isAdmin ? 'tap' : ''}" ${d.isAdmin ? `data-act="member" data-id="${h(m.id)}" tabindex="0" role="button"` : ''}>
        <span class="avatar">${h(firstName(m.full_name).slice(0, 1))}</span><span class="grow"><b>${h(m.full_name)}${m.role === 'admin' ? ' <i class="chip pin">المجلس</i>' : ''}</b>
        <small>${h(ul(d.unitById[m.unit_id]))} · ${h(REL[m.relation] || '')}${m.phone ? ` · <span dir="ltr">${h(m.phone)}</span>` : ''}</small></span>
        ${m.phone && m.id !== d.me?.id ? `<a class="icon-btn wa" href="${h(waLink(m.phone, ''))}" target="_blank" rel="noopener" aria-label="واتساب">${icon('wa')}</a>` : ''}</li>`).join('')}</ul></section>`;
}

// ===================================================================
//  لوحة المأمون (للشركة بس)
// ===================================================================
const presidentMsg = name => `أهلًا، علشان نفعّل لك إدارة ${name ? name + ' ' : 'عمارتك '}على تطبيق ${CONFIG.APP_NAME}:\n1) افتح التطبيق: ${location.href.split('#')[0]}` + (CONFIG.ANDROID_APK ? `\n   أو نزّل تطبيق أندرويد: ${CONFIG.ANDROID_APK}` : '') + `\n2) اعمل حساب جديد\n3) ابعتلنا الإيميل اللي سجّلت بيه، وإحنا هنضيفك رئيس لمجلس الإدارة.`;

function platformBody() {
  const list = S.pb || [];
  return `<h1 class="page-t">لوحة المأمون</h1>
    <p class="note">من هنا بتعمل العماير وتعيّن مجلس الإدارة. الصفحة دي للشركة بس، والسكان مش بيشوفوها. وإنت كمان مش بتشوف فلوس العماير ولا الشات بتاعها، غير لو ضفت نفسك في مجلسها.</p>
    <div class="sum3 two"><div><span>العماير</span><b class="n">${num(list.length)}</b></div><div><span>السكان على التطبيق</span><b class="n">${num(sum(list, b => b.residents))}</b></div></div>
    <div class="actions"><button class="btn primary" data-act="pb-new">${icon('plus')}عمارة جديدة</button>
      <button class="btn" data-act="copy" data-text="${h(presidentMsg(''))}">${icon('copy')}رسالة لرئيس مجلس جديد</button></div>
    ${list.length ? `<div class="grid">${list.map(b => `<article class="card pb">
      <header><h3>${h(b.name)}</h3><span class="code-chip n" dir="ltr" title="كود انضمام السكان">${h(b.join_code)}</span></header>
      ${b.address ? `<p class="muted">${h(b.address)}</p>` : ''}
      <ul class="facts"><li><b class="n">${num(b.units)}</b><span>شقة</span></li><li><b class="n">${num(b.residents)}</b><span>على التطبيق</span></li><li><b class="n">${num(b.pending)}</b><span>مستني موافقة</span></li></ul>
      <p class="lbl2">مجلس الإدارة</p>
      ${(b.admins || []).length ? `<ul class="rows">${b.admins.map(a => `<li><span class="avatar">${h(firstName(a.name).slice(0, 1))}</span><span class="grow"><b>${h(a.name)}</b><small dir="ltr">${h(a.email || a.phone || '')}</small></span></li>`).join('')}</ul>`
        : `<p class="note">لسه مفيش رئيس مجلس. ابعتله الرسالة، وأول ما يعمل حساب ضيفه بالإيميل بتاعه.</p>`}
      <footer><span class="row-btns">
        <button class="btn sm" data-act="pb-admin" data-id="${h(b.id)}" data-name="${h(b.name)}">${icon('user')}إضافة للمجلس</button>
        ${(b.admins || []).length ? '' : `<button class="btn sm" data-act="copy" data-text="${h(presidentMsg(b.name))}">${icon('copy')}رسالة لرئيس المجلس</button>`}
      </span><span class="row-btns">${b.joined ? `<button class="btn sm primary" data-act="pb-enter" data-id="${h(b.id)}">افتح العمارة</button>`
        : `<button class="btn sm" data-act="pb-self" data-id="${h(b.id)}">ضيفني في المجلس</button>`}</span></footer></article>`).join('')}</div>`
      : empty('لسه مفيش عماير. اعمل أول عمارة.', `<button class="btn primary" data-act="pb-new">${icon('plus')}عمارة جديدة</button>`)}`;
}

// شركة المأمون من غير ما تكون عضو في أي عمارة
function platformStandalone() {
  app.innerHTML = `<header class="top">
    <a class="brand" href="#"><img src="icons/mark.svg" alt="" width="44" height="19"><span><b>${h(CONFIG.APP_NAME)}</b><small>لوحة المأمون</small></span></a>
    <button class="me-chip" data-act="logout">${icon('out')}<span>خروج</span></button></header>
    <main id="main" class="solo">${platformBody()}</main>`;
}

async function refreshPlatform() {
  S.pb = await api.rpc('platform_buildings');
  if (S.d) render(); else platformStandalone();
}
async function pAct(fn, ok) {
  try { await fn(); if (ok) toast(ok); } catch (e) { toast(errText(e), true); return false; }
  await refreshPlatform().catch(e => toast(errText(e), true));
  return true;
}

function platformNewSheet() {
  sheet('عمارة جديدة', `${field('اسم العمارة', inp('name', '', 'required placeholder="مثلًا: عمارة 305"'))}${field('العنوان', inp('address', '', 'placeholder="مثلًا: مدينة السادات — الحي السابع"'))}
    <div class="two">${field('عدد الأدوار', inp('floors', '5', 'type="number" min="0" max="60" inputmode="numeric"'))}${field('شقق في الدور', inp('per', '2', 'type="number" min="0" max="20" inputmode="numeric"'))}</div>
    ${field('الاشتراك الشهري', inp('fee', '', 'type="number" min="0" step="any" inputmode="decimal" placeholder="بالجنيه، وتقدر تغيّره بعدين"'))}
    ${field('إيميل رئيس مجلس الإدارة', inp('email', '', 'type="email" dir="ltr" placeholder="اختياري"'), 'لازم يكون عامل حساب على التطبيق. لو لسه، سيبه فاضي وضيفه بعدين.')}
    <p class="note">الشقق هتتعمل بأرقام زي 101 و102 و201، والمجلس يقدر يعدّلها.</p>`, {
    submit: 'اعمل العمارة',
    onSubmit: v => pAct(() => api.rpc('platform_create_building', { p_name: v.name.trim(), p_address: v.address || null, p_fee: +v.fee || 0, p_floors: +v.floors || 0, p_per_floor: +v.per || 0, p_admin_email: v.email.trim() || null }), 'العمارة اتعملت'),
  });
}

function platformAdminSheet(id, name) {
  sheet('إضافة لمجلس إدارة ' + name, `<p class="ask">اكتب الإيميل اللي رئيس المجلس (أو عضو المجلس) عمل بيه حسابه على التطبيق.</p>
    ${field('الإيميل', inp('email', '', 'type="email" dir="ltr" required'))}
    <p class="note">لو لسه ما عملش حساب، ابعتله «رسالة لرئيس المجلس» الأول.</p>`, {
    submit: 'ضيفه',
    onSubmit: v => pAct(() => api.rpc('platform_add_admin', { p_building: id, p_email: v.email.trim() }), 'اتضاف لمجلس الإدارة'),
  });
}

const VIEWS = { home: homeView, money: moneyView, tickets: ticketsView, talk: talkView, building: buildingView, platform: platformBody };

// ===================================================================
//  النوافذ والأفعال
// ===================================================================
// ينفّذ ويحدّث الشاشة؛ يرجّع false لو حصل خطأ (فالنافذة تفضل مفتوحة)
async function act(fn, ok) {
  try { await fn(); if (ok) toast(ok); } catch (e) { toast(errText(e), true); await refresh().catch(() => { }); return false; }
  await refresh().catch(e => toast(errText(e), true));
  return true;
}
const unitOptions = (sel, blank = '') => (blank ? opt('', blank, sel) : '') + D().units.map(u => opt(u.id, ul(u) + (unitName(u) ? ' — ' + unitName(u) : ''), sel)).join('');

function paySheet(unitId) {
  const d = D();
  const form = sheet('تسجيل دفعة', `${field('الشقة', `<select name="unit" required>${unitOptions(unitId || '', 'اختار الشقة')}</select>`)}
    <div id="pay-items"></div>
    <div class="two">${field('طريقة الدفع', `<select name="method">${METHODS.map(m => opt(m, m)).join('')}</select>`)}${field('التاريخ', inp('paid_at', todayStr(), 'type="date" required'))}</div>
    ${field('ملاحظة', inp('note', '', 'placeholder="اختياري"'))}`, {
    submit: 'سجّل الدفع',
    onSubmit: async (v, f) => {
      const ids = [...f.querySelectorAll('[name=c]:checked')].map(x => x.value);
      if (!ids.length) { toast('اختار المبالغ اللي اتدفعت', true); return false; }
      const receipt_no = nextReceipt();
      if (!await act(async () => { for (const id of ids) await api.update('charges', id, { status: 'paid', paid_at: v.paid_at, method: v.method, note: v.note || null, receipt_no }); }, 'اتسجّل الدفع')) return false;
      const done = S.d.charges.filter(c => ids.includes(c.id));
      setTimeout(() => receiptSheet(done), 50);
    },
  });
  const sel = form.querySelector('[name=unit]');
  const fill = () => {
    const items = d.unpaid.filter(c => c.unit_id === sel.value).sort((a, b) => a.period.localeCompare(b.period));
    form.querySelector('#pay-items').innerHTML = !sel.value ? '' : items.length
      ? `<fieldset class="checks"><legend>المبالغ المستحقة</legend>${items.map(c => `<label><input type="checkbox" name="c" value="${h(c.id)}" checked><span>${h(chargeTitle(c))}</span><b>${money(c.amount)}</b></label>`).join('')}</fieldset>`
      : '<p class="note ok">الشقة دي مفيش عليها حاجة.</p>';
  };
  sel.addEventListener('change', fill); fill();
}

// الصور بتتجاب وقت ما تتفتح بس
const photoSlot = (t, id) => `<div class="ph" data-photo="${h(t)}:${h(id)}">جاري تحميل الصورة…</div>`;
async function fillPhotos() {
  for (const el of document.querySelectorAll('[data-photo]')) {
    const [t, id] = el.dataset.photo.split(':'); el.removeAttribute('data-photo');
    try { const src = safeImg(await api.photo(t, id)); el.outerHTML = src ? `<img class="big-photo" src="${src}" alt="الصورة">` : '<p class="note">الصورة مش موجودة</p>'; }
    catch (e) { el.textContent = errText(e); }
  }
}

function receiptSheet(cs) {
  if (!cs.length) return;
  const d = D(), u = d.unitById[cs[0].unit_id], txt = receiptText(cs);
  sheet('إيصال استلام', `<div class="receipt"><img src="icons/mark.svg" alt="" width="64" height="27"><h3>${h(d.building.name)}</h3>
    <p class="n" dir="ltr">${h(cs[0].receipt_no || '')}</p><p><b>${h(ul(u))}</b> — ${h(unitName(u))}</p>
    <ul>${cs.map(c => `<li><span>${h(chargeTitle(c))}</span><b>${money(c.amount)}</b></li>`).join('')}</ul>
    ${cs.length > 1 ? `<p class="tot">الإجمالي ${money(sum(cs, c => c.amount))}</p>` : ''}<small>${fmtDate(cs[0].paid_at)} · ${h(cs[0].method || '')}</small></div>
    <div class="row-btns center">${unitPhone(u) ? `<a class="btn wa" href="${h(waLink(unitPhone(u), txt))}" target="_blank" rel="noopener">${icon('wa')}ابعته واتساب</a>` : ''}
    <button type="button" class="btn" data-act="copy" data-text="${h(txt)}">${icon('copy')}نسخ</button></div>`);
}

function chargeSheet(id) {
  const d = D(), c = d.charges.find(x => x.id === id); if (!c) return;
  const u = d.unitById[c.unit_id];
  if (c.status === 'paid') {
    receiptSheet(d.charges.filter(x => x.receipt_no && x.receipt_no === c.receipt_no && x.unit_id === c.unit_id));
    if (d.isAdmin) document.querySelector('.sheet-body').insertAdjacentHTML('beforeend', `<div class="row-btns center"><button type="button" class="btn sm" data-act="unpay" data-id="${h(c.id)}">إلغاء تسجيل الدفع</button></div>`);
    return;
  }
  if (!d.isAdmin) return;
  sheet(chargeTitle(c), `<p class="ask"><b>${h(ul(u))}</b> — ${h(unitName(u))}</p>
    ${field('المبلغ', inp('amount', c.amount, 'type="number" min="0" step="any" inputmode="decimal" required'))}
    <div class="row-btns"><button type="button" class="btn primary" data-act="pay-unit" data-unit="${h(c.unit_id)}">${icon('receipt')}سجّل دفع</button>
    <button type="button" class="btn" data-act="charge-del" data-id="${h(c.id)}">${icon('trash')}امسح المطالبة</button></div>`,
  { submit: 'حفظ المبلغ', onSubmit: v => act(() => api.update('charges', c.id, { amount: +v.amount }), 'اتعدّل') });
}

function issueSheet(k) {
  const d = D();
  const have = new Set(d.charges.filter(c => c.kind === 'monthly' && c.period === k).map(c => c.unit_id));
  const todo = d.units.filter(u => !have.has(u.id));
  sheet(`إصدار اشتراك ${monthLabel(k)}`, `<p class="ask">هيتعمل اشتراك ${monthLabel(k)} لـ <b>${num(todo.length)}</b> شقة${have.size ? ` (فيه ${num(have.size)} متعملهم قبل كده)` : ''}.</p>
    ${field('قيمة الاشتراك', inp('amount', d.building.monthly_fee, 'type="number" min="0" step="any" inputmode="decimal" required'), 'الشقق اللي ليها اشتراك مختلف هتاخد قيمتها الخاصة')}`, {
    submit: 'إصدار',
    onSubmit: v => act(() => api.insert('charges', todo.map(u => ({ unit_id: u.id, kind: 'monthly', title: 'اشتراك ' + monthLabel(k), period: k, amount: u.fee_override ?? +v.amount, status: 'unpaid' }))), 'اتعمل اشتراك الشهر'),
  });
}

function specialSheet() {
  sheet('مطالبة خاصة على كل الشقق', `${field('السبب', inp('title', '', 'required placeholder="مثلًا: دهان الواجهة"'))}
    ${field('المبلغ على كل شقة', inp('amount', '', 'type="number" min="0" step="any" inputmode="decimal" required'))}
    ${field('تتحسب على شهر', `<select name="period">${Array.from({ length: 13 }, (_, i) => addMonths(S.month, i - 6)).map(m => opt(m, monthLabel(m), S.month)).join('')}</select>`)}`, {
    submit: 'إضافة',
    onSubmit: v => act(() => api.insert('charges', D().units.map(u => ({ unit_id: u.id, kind: 'special', title: v.title.trim(), period: v.period, amount: +v.amount, status: 'unpaid' }))), 'اتضافت المطالبة'),
  });
}

function expenseSheet(id) {
  const d = D(), e = d.expenses.find(x => x.id === id) || {};
  if (id && !d.isAdmin) {
    sheet(e.category, `${e.has_photo ? photoSlot('expenses', e.id) : ''}<p class="ask">${h(e.description || '')}</p><p>${money(e.amount)} · ${fmtDate(e.spent_at)}</p>`);
    return fillPhotos();
  }
  sheet(id ? 'تعديل مصروف' : 'مصروف جديد', `${field('النوع', `<select name="category">${EXP_CATS.map(c => opt(c, c, e.category)).join('')}</select>`)}
    ${field('التفاصيل', inp('description', e.description || '', 'placeholder="مثلًا: فاتورة كهربا السلم"'))}
    <div class="two">${field('المبلغ', inp('amount', e.amount ?? '', 'type="number" min="0" step="any" inputmode="decimal" required'))}${field('التاريخ', inp('spent_at', e.spent_at || todayStr(), 'type="date" required'))}</div>
    ${field('صورة الفاتورة', `<input type="file" name="file" accept="image/*">`, 'اختياري')}
    ${e.has_photo ? photoSlot('expenses', e.id) : ''}`, {
    extra: id ? `<button type="button" class="btn ghost danger-t" data-act="expense-del" data-id="${h(id)}">${icon('trash')}امسح</button>` : '',
    onSubmit: async (v, f) => {
      const file = f.querySelector('[name=file]').files[0];
      const row = { category: v.category, description: v.description || null, amount: +v.amount, spent_at: v.spent_at };
      if (file) row.photo = await compressImage(file);
      return act(() => (id ? api.update('expenses', id, row) : api.insert('expenses', row)), 'اتسجّل المصروف');
    },
  });
  fillPhotos();
}

function ticketSheet() {
  sheet('بلّغ عن عطل', `${field('إيه المشكلة؟', inp('title', '', 'required maxlength="120" placeholder="مثلًا: لمبة السلم محروقة"'))}
    ${field('النوع', `<select name="category">${TICKET_CATS.map(c => opt(c, c)).join('')}</select>`)}
    ${field('تفاصيل', '<textarea name="details" rows="3" placeholder="فين بالظبط ومن إمتى؟"></textarea>')}
    ${field('صورة', '<input type="file" name="file" accept="image/*">', 'اختياري — صورة بتسهّل على اللي هيصلّح')}`, {
    submit: 'ابعت البلاغ',
    onSubmit: async (v, f) => {
      const file = f.querySelector('[name=file]').files[0];
      const row = { title: v.title.trim(), category: v.category, details: v.details || null };
      if (file) row.photo = await compressImage(file);
      if (!await act(() => api.insert('tickets', row), 'البلاغ وصل للمجلس')) return false;
      if (S.route !== 'tickets') location.hash = 'tickets';
    },
  });
}

function annSheet() {
  sheet('إعلان جديد', `${field('العنوان', inp('title', '', 'required maxlength="120"'))}${field('التفاصيل', '<textarea name="body" rows="5"></textarea>')}
    <label class="check"><input type="checkbox" name="pinned"> ثبّته فوق</label>`, {
    submit: 'انشر',
    onSubmit: v => act(() => api.insert('announcements', { title: v.title.trim(), body: v.body || null, pinned: !!v.pinned }), 'اتنشر الإعلان'),
  });
}

function pollSheet() {
  sheet('تصويت جديد', `${field('السؤال', inp('question', '', 'required maxlength="200"'))}
    ${field('الاختيارات', '<textarea name="options" rows="4" required placeholder="كل اختيار في سطر"></textarea>', 'كل اختيار في سطر لوحده، من 2 لـ 6')}
    ${field('بيقفل يوم', inp('closes_on', todayStr(new Date(Date.now() + 7 * 864e5)), 'type="date"'))}`, {
    submit: 'ابدأ التصويت',
    onSubmit: v => {
      const options = v.options.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 6);
      if (options.length < 2) { toast('محتاج اختيارين على الأقل', true); return false; }
      return act(() => api.insert('polls', { question: v.question.trim(), options, closes_on: v.closes_on || null }), 'التصويت بدأ');
    },
  });
}

function unitSheet(id) {
  const u = D().units.find(x => x.id === id) || {};
  sheet(id ? ul(u) : 'شقة جديدة', `<div class="two">${field('رقم الشقة', inp('number', u.number || '', 'required'))}${field('الدور', inp('floor', u.floor ?? '', 'type="number" inputmode="numeric"'))}</div>
    <div class="two">${field('اسم المالك', inp('owner_name', u.owner_name || ''))}${field('موبايل المالك', inp('owner_phone', u.owner_phone || '', 'type="tel" dir="ltr"'))}</div>
    <div class="two">${field('اسم المستأجر', inp('tenant_name', u.tenant_name || '', 'placeholder="لو فيه"'))}${field('موبايل المستأجر', inp('tenant_phone', u.tenant_phone || '', 'type="tel" dir="ltr"'))}</div>
    ${field('اشتراك خاص', inp('fee_override', u.fee_override ?? '', 'type="number" min="0" step="any" placeholder="فاضي = اشتراك العمارة العادي"'), 'لمحل أو روف أو شقة ليها اشتراك مختلف')}
    ${field('ملاحظات', inp('notes', u.notes || ''))}`, {
    extra: id ? `<button type="button" class="btn ghost danger-t" data-act="unit-del" data-id="${h(id)}">${icon('trash')}امسح</button>` : '',
    onSubmit: v => {
      const row = { number: v.number.trim(), floor: v.floor === '' ? null : +v.floor, owner_name: v.owner_name || null, owner_phone: v.owner_phone || null,
        tenant_name: v.tenant_name || null, tenant_phone: v.tenant_phone || null, fee_override: v.fee_override === '' ? null : +v.fee_override, notes: v.notes || null };
      return act(() => (id ? api.update('units', id, row) : api.insert('units', row)), 'اتحفظت');
    },
  });
}

function memberSheet(id) {
  const d = D(), m = d.members.find(x => x.id === id); if (!m) return;
  const self = m.id === d.me?.id;
  sheet(m.full_name, `${field('الشقة', `<select name="unit_id">${unitOptions(m.unit_id || '', 'من غير شقة')}</select>`)}
    ${field('صفته', `<select name="relation">${Object.entries(REL).map(([k, v]) => opt(k, v, m.relation)).join('')}</select>`)}
    ${field('الصلاحية', `<select name="role"${self ? ' disabled' : ''}>${opt('resident', 'ساكن', m.role)}${opt('admin', 'مجلس الإدارة', m.role)}</select>`, self ? 'مينفعش تشيل صلاحيتك بنفسك' : 'مجلس الإدارة يقدر يسجّل فلوس ويعدّل كل حاجة')}`, {
    extra: !self ? `<button type="button" class="btn ghost danger-t" data-act="member-del" data-id="${h(id)}">${icon('trash')}شيله من العمارة</button>` : '',
    onSubmit: v => act(() => api.update('members', id, { unit_id: v.unit_id || null, relation: v.relation, ...(self ? {} : { role: v.role }) }), 'اتحفظ'),
  });
}

function buildingSheet() {
  const b = D().building;
  sheet('إعدادات العمارة', `${field('اسم العمارة', inp('name', b.name, 'required'))}${field('العنوان', inp('address', b.address || ''))}
    <div class="two">${field('الاشتراك الشهري', inp('monthly_fee', b.monthly_fee, 'type="number" min="0" step="any" required'))}${field('رصيد البداية', inp('opening_balance', b.opening_balance, 'type="number" step="any"'), 'اللي كان في الخزنة قبل التطبيق')}</div>`, {
    onSubmit: v => act(() => api.update('buildings', b.id, { name: v.name.trim(), address: v.address || null, monthly_fee: +v.monthly_fee, opening_balance: +v.opening_balance || 0 }), 'اتحفظ'),
  });
}

function profileSheet() {
  const d = D(), me = d.me || {};
  const switcher = (S.boot.memberships || []).length > 1 ? field('العمارة', `<select name="b">${S.boot.memberships.map(m => opt(m.building_id, m.building_name || (m.building_id === d.building.id ? d.building.name : 'عمارة تانية'), d.building.id)).join('')}</select>`) : '';
  sheet('حسابي', `${field('اسمك', inp('full_name', me.full_name || '', 'required'))}${field('موبايلك', inp('phone', me.phone || '', 'type="tel" dir="ltr"'))}
    ${switcher}<p class="note">${h(ul(d.myUnit))} · ${d.isAdmin ? 'مجلس الإدارة' : 'ساكن'}</p>`, {
    extra: MODE === 'online' ? `<button type="button" class="btn ghost" data-act="logout">${icon('out')}خروج</button>` : '',
    onSubmit: async v => {
      if (v.b && v.b !== d.building.id) { api.selectBuilding(v.b); closeSheet(); return start(); }
      return act(() => api.rpc('update_my_profile', { p_building: d.building.id, p_full_name: v.full_name.trim(), p_phone: v.phone || null }), 'اتحفظ');
    },
  });
}

function howPaySheet() {
  const d = D(), admins = d.active.filter(m => m.role === 'admin');
  sheet('إزاي أدفع؟', `<p class="ask">ادفع لحد من مجلس الإدارة كاش أو فودافون كاش أو إنستاباي، وهو هيسجّل الدفع ويبعتلك إيصال.</p>
    <ul class="rows">${admins.map(m => `<li><span class="avatar">${h(firstName(m.full_name).slice(0, 1))}</span><span class="grow"><b>${h(m.full_name)}</b><small dir="ltr">${h(m.phone || '')}</small></span>
    ${m.phone ? `<a class="icon-btn wa" href="${h(waLink(m.phone, 'أهلًا، عايز أدفع الاشتراك'))}" target="_blank" rel="noopener" aria-label="واتساب">${icon('wa')}</a>` : ''}</li>`).join('')}</ul>
    <p class="note">الدفع أونلاين من التطبيق نفسه جاي في تحديث قريب.</p>`);
}

const ACT = {
  tab: el => { S.tab[el.dataset.k] = el.dataset.v; if (S.route !== el.dataset.k) location.hash = el.dataset.k; else render(); },
  month: el => { S.month = addMonths(S.month, +el.dataset.n); render(); },
  filter: el => { S.filter = el.dataset.v; render(); },
  persona: el => { api.setPersona(el.dataset.p); start(); },
  'demo-reset': async () => { if (await ask('هترجّع البيانات التجريبية زي ما كانت؟', 'رجّعها', false)) { api.reset(); start(); } },
  profile: profileSheet,
  'how-pay': howPaySheet,
  logout: async () => { closeSheet(); await api.signOut(); start(); },
  copy: el => copyText(el.dataset.text),
  'pay-unit': el => paySheet(el.dataset.unit),
  charge: el => chargeSheet(el.dataset.id),
  unpay: async el => { if (await ask('هيرجع الشقة مدينة بالمبلغ ده تاني.', 'ألغي الدفع')) act(() => api.update('charges', el.dataset.id, { status: 'unpaid', paid_at: null, method: null, receipt_no: null }), 'اتلغى'); },
  'charge-del': async el => { if (await ask('هتمسح المطالبة دي من الشقة.', 'امسح')) act(() => api.remove('charges', el.dataset.id), 'اتمسحت'); },
  issue: el => issueSheet(el.dataset.m),
  special: specialSheet,
  'expense-new': () => expenseSheet(),
  expense: el => expenseSheet(el.dataset.id),
  'expense-del': async el => { if (await ask('هتمسح المصروف ده؟', 'امسح')) act(() => api.remove('expenses', el.dataset.id), 'اتمسح'); },
  'ticket-new': ticketSheet,
  't-status': el => act(() => api.update('tickets', el.dataset.id, { status: el.dataset.s }), el.dataset.s === 'done' ? 'تمام، اتقفل' : 'اتحدّث'),
  't-del': async el => { if (await ask('هتمسح البلاغ ده؟', 'امسح')) act(() => api.remove('tickets', el.dataset.id), 'اتمسح'); },
  photo: el => { const t = D()[el.dataset.t].find(x => x.id === el.dataset.id); sheet(t.title || t.category, photoSlot(el.dataset.t, t.id), { wide: true }); fillPhotos(); },
  'ann-new': () => { annSheet(); },
  'ann-pin': el => { const a = D().announcements.find(x => x.id === el.dataset.id); act(() => api.update('announcements', a.id, { pinned: !a.pinned })); },
  'ann-del': async el => { if (await ask('هتمسح الإعلان ده؟', 'امسح')) act(() => api.remove('announcements', el.dataset.id), 'اتمسح'); },
  'msg-del': async el => { if (await ask('هتمسح الرسالة دي؟', 'امسح')) act(() => api.remove('messages', el.dataset.id)); },
  vote: el => act(() => api.rpc('cast_vote', { p_poll: el.dataset.id, p_option: +el.dataset.o }), 'صوتك اتسجّل'),
  'poll-new': pollSheet,
  'poll-close': el => act(() => api.update('polls', el.dataset.id, { closes_on: todayStr(new Date(Date.now() - 864e5)) }), 'التصويت قفل'),
  'poll-del': async el => { if (await ask('هتمسح التصويت ده ونتايجه؟', 'امسح')) act(() => api.remove('polls', el.dataset.id), 'اتمسح'); },
  approve: el => act(() => api.update('members', el.dataset.id, { status: 'active' }), 'اتقبل'),
  reject: async el => { if (await ask('هترفض طلب الانضمام ده؟', 'ارفض')) act(() => api.remove('members', el.dataset.id), 'اترفض'); },
  'b-edit': buildingSheet,
  'pb-new': platformNewSheet,
  'pb-admin': el => platformAdminSheet(el.dataset.id, el.dataset.name),
  'pb-enter': el => { api.selectBuilding(el.dataset.id); start(); },
  'pb-self': async el => { if (await pAct(() => api.rpc('platform_add_admin', { p_building: el.dataset.id, p_email: api.userEmail() }), 'اتضفت لمجلس الإدارة')) { api.selectBuilding(el.dataset.id); start(); } },
  'unit-new': () => unitSheet(),
  unit: el => unitSheet(el.dataset.id),
  'unit-del': async el => { if (await ask('هتمسح الشقة وكل مطالباتها؟', 'امسح')) { closeSheet(); act(() => api.remove('units', el.dataset.id), 'اتمسحت'); } },
  member: el => memberSheet(el.dataset.id),
  'member-del': async el => { if (await ask('هيتشال من العمارة ومش هيقدر يدخل تاني غير بطلب جديد.', 'شيله')) act(() => api.remove('members', el.dataset.id), 'اتشال'); },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el || !ACT[el.dataset.act]) return;
  if (el.tagName === 'A' && el.dataset.act === 'tab') { S.tab[el.dataset.k] = el.dataset.v; if (S.route === el.dataset.k) { e.preventDefault(); render(); } return; }
  e.preventDefault();
  Promise.resolve(ACT[el.dataset.act](el, e)).catch(() => { });
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[role=button]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Escape') closeSheet();
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'chat-input') { e.preventDefault(); e.target.form.requestSubmit(); }
});
document.addEventListener('submit', async e => {
  const f = e.target; if (f.dataset.form !== 'chat') return;
  e.preventDefault();
  const ta = f.querySelector('textarea'), body = ta.value.trim(); if (!body) return;
  ta.value = '';
  if (!await act(() => api.insert('messages', { body }))) ta.value = body;
});
document.addEventListener('input', e => { if (e.target.id === 'chat-input') { e.target.style.height = 'auto'; e.target.style.height = Math.min(140, e.target.scrollHeight) + 'px'; } });

// ===================================================================
//  الدخول والانضمام (النسخة الأونلاين)
// ===================================================================
const gate = (body) => `<div class="gate"><div class="gate-card"><img src="icons/mark.svg" alt="" width="96" height="40"><h1>${h(CONFIG.APP_NAME)}</h1><p class="muted">${h(CONFIG.APP_TAGLINE)}</p>${body}</div></div>`;

function authView(mode = 'in') {
  app.innerHTML = gate(`<div class="seg wide" role="tablist"><button data-m="in" class="${mode === 'in' ? 'on' : ''}">دخول</button><button data-m="up" class="${mode === 'up' ? 'on' : ''}">حساب جديد</button></div>
    <form id="auth" novalidate>${mode === 'up' ? field('اسمك', inp('name', '', 'required autocomplete="name"')) + field('موبايلك', inp('phone', '', 'type="tel" dir="ltr" autocomplete="tel"')) : ''}
    ${field('الإيميل', inp('email', '', 'type="email" dir="ltr" required autocomplete="email"'))}
    ${field('الباسورد', inp('password', '', `type="password" dir="ltr" required minlength="6" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}"`))}
    <button class="btn primary block">${mode === 'up' ? 'اعمل الحساب' : 'ادخل'}</button>
    ${mode === 'in' ? '<button type="button" class="link" id="forgot">نسيت الباسورد؟</button>' : ''}</form>${apkLink()}`);
  app.querySelectorAll('.seg button').forEach(b => b.onclick = () => authView(b.dataset.m));
  app.querySelector('#forgot')?.addEventListener('click', async () => {
    const email = app.querySelector('[name=email]').value.trim();
    if (!email) return toast('اكتب الإيميل الأول', true);
    try { await api.resetPassword(email); toast('بعتنالك لينك على الإيميل'); } catch (e) { toast(errText(e), true); }
  });
  app.querySelector('#auth').onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); const btn = e.target.querySelector('.btn'); btn.disabled = true;
    try {
      if (mode === 'up') {
        if (!v.name.trim()) throw new Error('اكتب اسمك');
        const r = await api.signUp(v.email.trim(), v.password, v.name.trim(), v.phone.trim());
        if (r.needsConfirm) { app.innerHTML = gate(`<p class="ask">بعتنالك إيميل تأكيد على <b dir="ltr">${h(v.email)}</b>. افتحه ودوس على اللينك، وبعدين ارجع هنا وادخل.</p><button class="btn primary block" onclick="location.reload()">رجوع للدخول</button>`); return; }
      } else await api.signIn(v.email.trim(), v.password);
      start();
    } catch (err) { toast(errText(err), true); btn.disabled = false; }
  };
}

function onboardView() {
  const meta = api.userMeta(), email = api.userEmail();
  app.innerHTML = gate(`<p class="ask">أهلًا ${h(meta.full_name || '')}!</p>
    <div class="choice"><button class="btn primary block" id="j">عندي كود عمارة (أنا ساكن)</button></div>
    <div class="note-box"><b>رئيس مجلس الإدارة؟</b><p>ابعت الإيميل ده لشركة المأمون، وهي هتضيفك مسؤول عن عمارتك:</p>
      <p class="mail" dir="ltr">${h(email)}</p>
      <div class="row-btns"><button class="btn sm" data-act="copy" data-text="${h(email)}">${icon('copy')}نسخ الإيميل</button>
      <button class="btn sm" id="r">${icon('refresh')}اتضفت؟ اتأكد</button></div></div>
    <button class="link" data-act="logout">خروج</button>`);
  app.querySelector('#j').onclick = joinView;
  app.querySelector('#r').onclick = start;
}

function joinView() {
  const meta = api.userMeta();
  app.innerHTML = gate(`<form id="find">${field('كود العمارة', inp('code', '', 'required dir="ltr" autocapitalize="characters" placeholder="ABC123"'))}<button class="btn primary block">دوّر</button></form><div id="found"></div><button class="link" id="back">رجوع</button>`);
  app.querySelector('#back').onclick = onboardView;
  app.querySelector('#find').onsubmit = async e => {
    e.preventDefault(); const code = e.target.code.value.trim();
    try {
      const b = await api.rpc('building_by_code', { p_code: code });
      if (!b) return toast('الكود ده مش صحيح', true);
      const box = app.querySelector('#found');
      box.innerHTML = `<form id="req"><p class="ask">لقينا <b>${h(b.name)}</b>${b.address ? ' — ' + h(b.address) : ''}</p>
        ${field('شقتك', `<select name="unit" required>${opt('', 'اختار شقتك', '')}${(b.units || []).map(u => opt(u.id, 'شقة ' + u.number + (u.floor != null ? ' — الدور ' + u.floor : ''), '')).join('')}</select>`)}
        ${field('إنت', `<select name="relation">${Object.entries(REL).map(([k, v]) => opt(k, v, 'owner')).join('')}</select>`)}
        ${field('اسمك', inp('name', meta.full_name || '', 'required'))}${field('موبايلك', inp('phone', meta.phone || '', 'type="tel" dir="ltr"'))}
        <button class="btn primary block">ابعت طلب الانضمام</button></form>`;
      box.querySelector('#req').onsubmit = async ev => {
        ev.preventDefault(); const v = Object.fromEntries(new FormData(ev.target));
        if (!v.unit || !v.name.trim()) return toast('اختار شقتك واكتب اسمك', true);
        try { await api.rpc('request_join', { p_code: code, p_unit: v.unit, p_relation: v.relation, p_full_name: v.name.trim(), p_phone: v.phone || null }); start(); }
        catch (err) { toast(errText(err), true); }
      };
    } catch (err) { toast(errText(err), true); }
  };
}

function pendingView() {
  app.innerHTML = gate(`<p class="ask">طلب انضمامك وصل لمجلس الإدارة. أول ما يوافقوا هتقدر تدخل.</p>
    <button class="btn primary block" id="r">${icon('refresh')}اتأكد تاني</button><button class="btn block" id="o">عندي كود عمارة تانية</button><button class="link" data-act="logout">خروج</button>`);
  app.querySelector('#r').onclick = start;
  app.querySelector('#o').onclick = joinView;
}

// ===================================================================
//  التشغيل
// ===================================================================
async function refresh() {
  const [d, pb] = await Promise.all([api.loadAll(), S.boot?.platform ? api.rpc('platform_buildings').catch(() => S.pb || []) : null]);
  derive(d); S.d = d; if (pb) S.pb = pb; render();
}

let liveTimer;
async function start() {
  closeSheet(); S.unsub?.(); S.unsub = null; S.d = null;
  app.innerHTML = '<div class="boot"><img src="icons/mark.svg" alt="" width="96" height="40"><p>جاري التحميل…</p></div>';
  try {
    S.boot = await api.boot();
    if (S.boot.state === 'auth') return authView();
    if (S.boot.state === 'onboard') return onboardView();
    if (S.boot.state === 'pending') return pendingView();
    if (S.boot.state === 'platform') { S.pb = await api.rpc('platform_buildings'); return platformStandalone(); }
    await refresh();
    S.unsub = api.subscribe(['messages', 'announcements', 'tickets'], () => { clearTimeout(liveTimer); liveTimer = setTimeout(() => refresh().catch(() => { }), 400); });
  } catch (e) {
    app.innerHTML = gate(`<p class="ask">${h(errText(e))}</p><button class="btn primary block" onclick="location.reload()">${icon('refresh')}جرّب تاني</button>`);
  }
}

function route() {
  const r = location.hash.slice(1);
  S.route = routes().some(x => x[0] === r) ? r : 'home';
  render();
}
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.d && MODE === 'online') refresh().catch(() => { }); });

S.route = ['home', 'money', 'tickets', 'talk', 'building', 'platform'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
start();

try {
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai') && !location.hostname.endsWith('claudeusercontent.com')) {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
} catch { /* مش متاح */ }
