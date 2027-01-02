// UserCenter 前台普通用户控制台前端（零依赖原生 JS，严禁持有或默认使用管理员凭证）
const state = {
  token: localStorage.getItem('uc_token') || '',
  user: null,
  levels: [],
  apps: [],
  myApps: [],
  messages: [],
  entitlements: null,
  subInfo: null,
  planInfo: null,
  scopeLoading: false,
  scopeReqSeq: 0,
  scopeAppId: '10000000001',
  preferences: [],
  licenses: [],
  licensePlan: null,
  licenseProducts: [],
  selectedProductCode: localStorage.getItem('uc_license_product') || '',
  paymentChannelsInfo: null,
  paymentOrders: [],
  checkout: null,
  paymentReturnInfo: null,
  currentView: 'overview',
  outboxChannel: 'ALL',
  outboxStatus: 'ALL',
  outboxKeyword: '',
  docsSelectedId: '__guide',
  docsKeyword: ''
};

const DEMO_CLIENT_ID = 'demo-dev';
const DEMO_CLIENT_SECRET = 'uc-demo-dev-secret-2026';
const KNOWN_VIEWS = ['overview', 'membership', 'myapps', 'licenses', 'preferences', 'outbox', 'docs'];
const PROTECTED_VIEWS = { membership: '会员与权益', myapps: '应用注册与分配', licenses: '授权管理', preferences: '消息偏好', outbox: '我的消息记录' };

// 文档调试台若需调用管理员接口，仅在当前浏览器确实已登录后台时读取后台令牌，绝不使用默认管理员密钥
function adminTokenForDocs() { return localStorage.getItem('uc_admin_token') || ''; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtTime(s) { return s ? String(s).replace('T', ' ').replace(/\.\d+Z$/, ' UTC').slice(0, 25) : '-'; }

function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), 6500);
}

async function api(method, path, body, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const tk = opts.token || state.token;
  if (tk && !opts.noAuth) headers['Authorization'] = 'Bearer ' + tk;
  if (opts.headers) Object.assign(headers, opts.headers);
  const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data.error && (data.error.message || data.error.code)) || `HTTP ${res.status}`);
    err.status = res.status;
    err.code = data.error?.code;
    throw err;
  }
  return data;
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const buf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function signedAppFetch(method, pathWithQuery, body, clientId = DEMO_CLIENT_ID, secret = DEMO_CLIENT_SECRET) {
  const pathOnly = pathWithQuery.split('?')[0];
  const timestamp = String(Date.now());
  const nonce = crypto.randomUUID();
  const bodyText = body !== undefined ? JSON.stringify(body) : '';
  const bodyHash = await sha256Hex(bodyText);
  const canonical = [method.toUpperCase(), pathOnly, timestamp, nonce, bodyHash].join('\n');
  const signature = await hmacHex(secret, canonical);
  const headers = {
    'Content-Type': 'application/json',
    'X-Client-Id': clientId, 'X-Timestamp': timestamp, 'X-Nonce': nonce,
    'X-Signature': signature, 'Idempotency-Key': body?.report_id || crypto.randomUUID()
  };
  const res = await fetch(pathWithQuery, { method, headers, body: body !== undefined ? bodyText : undefined });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

function setSession(token) {
  state.token = token;
  localStorage.setItem('uc_token', token);
  document.cookie = `uc_session=${encodeURIComponent(token)}; path=/; SameSite=Lax; max-age=3600`;
}

function logout() {
  state.token = ''; state.user = null;
  localStorage.removeItem('uc_token');
  document.cookie = 'uc_session=; path=/; max-age=0';
  location.href = '/login';
}

function goLogin(viewName) {
  const target = viewName && viewName !== 'overview' ? `/?view=${encodeURIComponent(viewName)}` : '/';
  location.href = '/login?return_to=' + encodeURIComponent(target);
}

function renderTopUser() {
  const box = document.getElementById('top-user-area');
  if (!state.user) {
    box.innerHTML = `<a class="btn btn-sm" href="/login">用户登录 / 注册</a>`;
    return;
  }
  const name = state.user.nickname || state.user.identifier_masked || '用户';
  const initial = name.slice(0, 1).toUpperCase();
  box.innerHTML = `
    <div class="user-chip" onclick="toggleUserMenu(event)">
      <span class="avatar">${esc(initial)}</span>
      <span class="user-chip-name">${esc(name)}</span>
      <span style="color:#94a3b8;font-size:11px">▾</span>
      <div class="user-dropdown" id="user-dropdown">
        <div style="padding:8px 10px;font-size:11px;color:#64748b;border-bottom:1px solid #eef2f7;margin-bottom:4px">普通用户 · ${esc(state.user.platform_membership.level_name)}</div>
        <button onclick="switchView('membership')">我的会员与权益</button>
        <button onclick="switchView('myapps')">应用注册与分配</button>
        <button onclick="switchView('preferences')">消息订阅偏好</button>
        <button style="color:#dc2626" onclick="logout()">退出前台登录</button>
      </div>
    </div>`;
}
function toggleUserMenu(e) {
  e.stopPropagation();
  document.getElementById('user-dropdown')?.classList.toggle('open');
}
document.addEventListener('click', () => document.getElementById('user-dropdown')?.classList.remove('open'));

function switchView(name, updateUrl = true) {
  if (!KNOWN_VIEWS.includes(name)) name = 'overview';
  state.currentView = name;
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  if (updateUrl) {
    const url = name === 'docs' ? '/docs' : (name === 'overview' ? '/' : '/?view=' + name);
    history.replaceState({}, '', url);
  }
  renderView(name);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderView(name) {
  ({
    overview: renderOverview, membership: renderMembership, myapps: renderMyApps, licenses: renderLicenses,
    preferences: renderPreferences, outbox: renderOutbox, docs: renderDocs
  }[name] || renderOverview)();
}

function allScopeApps() {
  const map = new Map();
  for (const a of (state.apps || [])) {
    map.set(a.app_id, { app_id: a.app_id, name: a.name, category: a.category || '', status: a.status || 'ACTIVE' });
  }
  for (const m of (state.myApps || [])) {
    if (!m.app_id || m.app_id === 'PLATFORM') continue;
    const prev = map.get(m.app_id);
    map.set(m.app_id, { app_id: m.app_id, name: m.app_name || prev?.name || m.app_id, category: m.category || prev?.category || '', status: m.status || prev?.status || 'ACTIVE' });
  }
  for (const m of ((state.user && state.user.app_memberships) || [])) {
    if (!m.app_id || m.app_id === 'PLATFORM') continue;
    const prev = map.get(m.app_id);
    map.set(m.app_id, { app_id: m.app_id, name: m.app_name || prev?.name || m.app_id, category: prev?.category || '', status: prev?.status || 'ACTIVE' });
  }
  for (const l of (state.licenses || [])) {
    if (!l.app_id) continue;
    const prev = map.get(l.app_id);
    map.set(l.app_id, { app_id: l.app_id, name: prev?.name || l.app_name || l.app_id, category: prev?.category || 'SITE_LICENSE', status: prev?.status || 'ACTIVE' });
  }
  return Array.from(map.values());
}

function scopeAppName(id) {
  if (!id || id === 'PLATFORM') return '平台通用会员';
  return allScopeApps().find(a => a.app_id === id)?.name || id;
}

async function loadScopeData() {
  const reqId = ++state.scopeReqSeq;
  const scope = state.scopeAppId;
  state.subInfo = null;
  state.entitlements = null;
  state.planInfo = null;
  if (!state.user) { state.scopeLoading = false; return; }
  const tasks = [
    api('GET', `/api/v1/subscriptions/me?app_id=${encodeURIComponent(scope)}`).then(d => { if (reqId === state.scopeReqSeq) state.subInfo = d; }).catch(() => {}),
    api('GET', `/api/v1/membership-plans?app_id=${encodeURIComponent(scope)}`).then(d => { if (reqId === state.scopeReqSeq) state.planInfo = d; }).catch(() => {})
  ];
  if (scope !== 'PLATFORM') {
    tasks.push(api('GET', `/api/v1/apps/${encodeURIComponent(scope)}/entitlements/me`).then(d => { if (reqId === state.scopeReqSeq) state.entitlements = d; }).catch(() => {}));
  }
  await Promise.all(tasks);
  if (reqId === state.scopeReqSeq) state.scopeLoading = false;
}

async function refreshAll() {
  const tasks = [
    api('GET', '/api/v1/membership-levels', undefined, { noAuth: true }).then(d => { state.levels = d; }).catch(() => {}),
    api('GET', '/api/v1/apps', undefined, { noAuth: true }).then(d => {
      state.apps = d;
    }).catch(() => {})
  ];
  tasks.push(api('GET', '/api/v1/license/products', undefined, { noAuth: true }).then(d => {
    state.licenseProducts = Array.isArray(d) ? d : [];
    if (state.selectedProductCode && !state.licenseProducts.some(p => p.product_code === state.selectedProductCode)) {
      state.selectedProductCode = '';
    }
    if (!state.selectedProductCode && state.licenseProducts.length) {
      state.selectedProductCode = state.licenseProducts[0].product_code;
      localStorage.setItem('uc_license_product', state.selectedProductCode);
    }
    const cur = state.licenseProducts.find(p => p.product_code === state.selectedProductCode);
    state.licensePlan = cur ? cur.plan : (state.licensePlan || null);
  }).catch(() => {}));
  tasks.push(api('GET', '/api/v1/license/plan', undefined, { noAuth: true }).then(d => { if (!state.licensePlan) state.licensePlan = d; }).catch(() => {}));
  if (state.token) {
    tasks.push(api('GET', '/api/v1/licenses').then(d => { state.licenses = d; }).catch(() => { state.licenses = []; }));
    tasks.push(api('GET', '/api/v1/payments/channels').then(d => { state.paymentChannelsInfo = d; }).catch(() => { state.paymentChannelsInfo = null; }));
    tasks.push(api('GET', '/api/v1/payments/orders').then(d => { state.paymentOrders = Array.isArray(d) ? d : []; }).catch(() => { state.paymentOrders = []; }));
    tasks.push(api('GET', '/api/v1/users/me').then(d => { state.user = d; }).catch(() => { state.user = null; }));
    tasks.push(api('GET', '/api/v1/my/apps').then(d => { state.myApps = d; }).catch(() => { state.myApps = []; }));
    tasks.push(api('GET', '/api/v1/messages').then(d => { state.messages = d; }).catch(() => { state.messages = []; }));
    tasks.push(api('GET', '/api/v1/messages/preferences').then(d => { state.preferences = d; }).catch(() => { state.preferences = []; }));
  } else {
    state.user = null; state.myApps = []; state.messages = []; state.preferences = [];
  }
  await Promise.all(tasks);
  if (state.scopeAppId !== 'PLATFORM') {
    const knownIds = new Set(allScopeApps().map(a => a.app_id));
    if (!knownIds.has(state.scopeAppId) && state.apps.length) state.scopeAppId = state.apps[0].app_id;
  }
  state.scopeLoading = true;
  await loadScopeData();
  renderTopUser();
  renderView(state.currentView);
}

function needLoginHtml(viewName) {
  return `
    <div class="page-head"><div><h1>${esc(PROTECTED_VIEWS[viewName] || '前台个人中心')}</h1><p class="sub">该模块包含个人会员与消息数据，需要普通用户身份认证后查看</p></div></div>
    <div class="card empty-state">
      <div class="empty-icon">🔒</div>
      <h3>登录后查看您的专属数据</h3>
      <p class="sub" style="margin-bottom:20px">登录后即可查看个人会员等级、应用权益与消息通知。</p>
      <div class="form-inline" style="justify-content:center">
        <button class="btn btn-lg" onclick="goLogin('${viewName}')">立即登录 / 注册</button>
      </div>
    </div>`;
}

function statusBadge(status) {
  const map = { DELIVERED: 'badge-ok', ACTIVE: 'badge-ok', APPROVED: 'badge-ok', ACCEPTED: 'badge-ok', BLOCKED: 'badge-warn', SUSPENDED: 'badge-warn', PENDING: 'badge-warn', PARTIAL_ACCEPTED: 'badge-warn', REVIEW: 'badge-info', DRAFT: 'badge-info', DEV: 'badge-info', REJECTED: 'badge-danger', FAILED: 'badge-danger', EXPIRED: 'badge-neutral' };
  return `<span class="badge ${map[status] || 'badge-info'}">${esc(status)}</span>`;
}
function levelBadge(code) {
  const cls = code === 'LIFETIME' ? 'badge-warn' : code === 'YEARLY' ? 'badge-info' : code === 'MONTHLY' ? 'badge-ok' : 'badge-neutral';
  return `<span class="badge ${cls}">${esc(code)}</span>`;
}
function levelLabel(code) {
  return dbLevelName(code);
}
function dbLevelName(code) {
  const l = state.levels.find(x => x.code === code);
  return l ? l.name : ({ FREE: '免费用户', MONTHLY: '月度订阅会员', YEARLY: '年费订阅会员', LIFETIME: '终身会员' }[code] || code);
}

// ================= 前台概览 =================
function renderOverview() {
  const el = document.getElementById('view-overview');
  const u = state.user;
  if (!u) { el.innerHTML = ''; return; }
  const recentMsgs = state.messages.slice(0, 5);
  const scopeApp = allScopeApps().find(a => a.app_id === state.scopeAppId);
  const curLevel = state.subInfo?.level?.name || (u.app_memberships || []).find(m => m.app_id === state.scopeAppId)?.level_name || '免费用户';
  const paidCount = (u.app_memberships || []).filter(m => m.app_id !== 'PLATFORM' && m.level_code !== 'FREE').length;
  const crossApps = (u.app_memberships || []).filter(m => m.app_id !== 'PLATFORM').slice(0, 5);
  el.innerHTML = `
    <div class="hero-banner">
      <span class="portal-welcome-tag">● 个人账号空间 · 安全在线</span>
      <h1>您好，${esc(u.nickname || u.identifier_masked)}</h1>
      <p>在这里统一查看您的会员身份、已加入应用、授权站点与消息通知。您的会员等级在各应用中独立生效，互不干扰。</p>
      <div class="form-inline">
        <button class="btn btn-hero-light" onclick="switchView('membership')">会员与权益</button>
        <button class="btn btn-hero-outline" onclick="switchView('myapps')">浏览并加入应用</button>
        <button class="btn btn-hero-outline" onclick="switchView('licenses')">我的授权管理</button>
      </div>
    </div>

    <div class="grid grid-4" style="margin-bottom:20px">
      <div class="kpi-card"><div class="kpi-icon kpi-blue">♛</div><div><div class="kpi-num" style="font-size:20px">${esc(curLevel)}</div><div class="kpi-label">${esc(scopeApp?.name || '当前应用')} · ${(u.app_memberships || []).some(m => m.app_id === state.scopeAppId) ? '当前等级' : '加入后初始身份'}</div></div></div>
      <div class="kpi-card"><div class="kpi-icon kpi-teal">▣</div><div><div class="kpi-num">${state.myApps.length}</div><div class="kpi-label">已加入的应用</div></div></div>
      <div class="kpi-card"><div class="kpi-icon kpi-purple">◆</div><div><div class="kpi-num">${(state.licenses || []).length}</div><div class="kpi-label">我的授权站点（${paidCount} 个付费身份）</div></div></div>
      <div class="kpi-card"><div class="kpi-icon kpi-amber">✉</div><div><div class="kpi-num">${state.messages.length}</div><div class="kpi-label">累计收到消息通知</div></div></div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <div class="card-header"><h2>我在各应用的身份</h2><button class="btn btn-sm btn-ghost" onclick="switchView('membership')">管理会员</button></div>
        ${crossApps.length ? crossApps.map(m => `<div class="portal-identity-row"><div><strong style="font-size:13.5px">${esc(m.app_name)}</strong><div class="hint mono" style="font-size:11px">${esc(m.app_id)}</div></div><button class="btn btn-sm btn-ghost" style="gap:8px" onclick="changeScope('${esc(m.app_id)}');switchView('membership')">${levelBadge(m.level_code)} ${esc(m.level_name)}</button></div>`).join('') : '<p class="hint" style="padding:16px 0">您还未加入具体应用，前往「我的应用」即可一键开通该应用的免费会员身份。</p>'}
        <div style="margin-top:14px;padding-top:14px;border-top:1px solid #f1f5f9;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#64748b">
          <span>绑定账号：<b class="mono" style="color:#334155">${esc(u.identifier_masked)}</b></span><span>账号状态：<b style="color:#059669">正常</b></span>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h2>最新通知</h2><button class="btn btn-sm btn-ghost" onclick="switchView('outbox')">查看全部</button></div>
        ${recentMsgs.length ? recentMsgs.map(m => `<div class="portal-identity-row"><div style="min-width:0;flex:1"><strong style="font-size:13px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc((m.content || '').slice(0, 42))}</strong><span class="hint" style="font-size:11.5px">${esc(m.scene)} · ${fmtTime(m.created_at).slice(0, 16)}</span></div>${statusBadge(m.status)}</div>`).join('') : '<p class="hint" style="padding:20px 0">暂无个人消息。开通会员、续费或触发到期提醒后，通知会第一时间出现在这里。</p>'}
      </div>
    </div>`;
}

// ================= 会员与权益 =================
function renderMembership() {
  const el = document.getElementById('view-membership');
  if (!state.user) { el.innerHTML = needLoginHtml('membership'); return; }
  const u = state.user;
  const scope = state.scopeAppId;
  const scopeAppsList = allScopeApps();
  const scopeApp = scopeAppsList.find(a => a.app_id === scope);
  const scopeName = scopeApp ? scopeApp.name : (scope === 'PLATFORM' ? '平台通用会员' : scope);
  const sub = (!state.scopeLoading && state.subInfo?.scope_app_id === scope) ? state.subInfo.subscription : null;
  const fallbackM = (u.app_memberships || []).find(x => x.app_id === scope);
  const m = (state.subInfo?.scope_app_id === scope && state.subInfo?.level) ? {
    level_code: state.subInfo.level.code, level_name: state.subInfo.level.name,
    expires_at: sub?.expires_at || null, status: sub?.status || 'ACTIVE'
  } : (state.scopeLoading ? { level_code: 'FREE', level_name: '加载中…', expires_at: null, status: 'ACTIVE' }
    : fallbackM ? { level_code: fallbackM.level_code, level_name: fallbackM.level_name, expires_at: fallbackM.expires_at, status: 'ACTIVE' }
    : { level_code: 'FREE', level_name: '免费用户', expires_at: null, status: 'ACTIVE' });

  const optionItems = [{ app_id: 'PLATFORM', name: '平台通用会员（全站）' }, ...scopeAppsList];
  const scopeOptions = optionItems
    .map(a => `<option value="${esc(a.app_id)}" ${scope === a.app_id ? 'selected' : ''}>${esc(a.name)}${a.app_id === 'PLATFORM' ? '' : ` (${esc(a.app_id)})`}</option>`).join('');
  const crossAppChips = (u.app_memberships || []).filter(x => x.app_id !== 'PLATFORM').map(x =>
    `<button type="button" onclick="changeScope('${esc(x.app_id)}')" class="chip-scope ${x.app_id === scope ? 'active' : ''}" style="border:1px solid ${x.app_id === scope ? '#3b82f6' : '#e2e8f0'};background:${x.app_id === scope ? '#eff6ff' : '#fff'};border-radius:10px;padding:8px 12px;display:flex;align-items:center;gap:8px;cursor:pointer">
      <span style="font-size:12px;color:#334155;font-weight:600">${esc(x.app_name)}</span>
      <span class="badge ${x.level_code === 'FREE' ? 'badge-neutral' : 'badge-ok'}">${esc(x.level_name)}</span>
    </button>`).join('');

  const planReady = state.planInfo && state.planInfo.scope_app_id === scope && !state.scopeLoading;
  let planSection = '';
  if (!planReady) {
    planSection = `<div class="card"><div class="card-header"><h2>会员套餐加载中</h2></div><p class="hint" style="padding:14px 0">正在读取「${esc(scopeName)}」（${esc(scope)}）的专属套餐价格，请稍候…</p></div>`;
  } else if (state.planInfo.is_site_license) {
    const sl = state.planInfo.site_license || {};
    const isVipNow = m.level_code === 'LIFETIME';
    const targetAuthId = sl.my_auth_id || '';
    planSection = `<div class="card">
      <div class="card-header"><h2>站点 VIP 授权套餐（正式支付）</h2><span class="badge badge-info">仅适用于：${esc(scopeName)}（${esc(scope)}）</span></div>
      <p class="hint" style="margin-bottom:14px">该应用属于「站点授权」应用，绑定站点域名/IP 为 <b class="mono">${esc(sl.domain || '-')}</b>。它的付费会员与站点 VIP 授权绑定，需按站点 VIP 套餐一次性开通，不使用普通月度/年费套餐价格。</p>
      <div style="max-width:520px;border:1.5px solid #4f46e5;background:linear-gradient(135deg,#f5f7ff,#eff6ff);border-radius:14px;padding:20px 22px">
        <div style="font-weight:700;font-size:15px;color:#1e293b">${esc(sl.product_name || '站点 VIP')} · ${esc(sl.plan_name || 'VIP 全功能授权套餐')}</div>
        <div class="level-price" style="margin:10px 0">¥${esc(String(sl.price ?? '-'))} <small>${esc(sl.currency || 'CNY')} · 一次买断</small></div>
        <div class="hint" style="margin-bottom:14px">付款成功并确认到账后，该应用下会员等级升级为「终身会员」并解锁对应 VIP 增值模块权益。</div>
        ${isVipNow ? `<div class="badge badge-ok" style="padding:7px 12px;font-size:12.5px">您当前已是本应用终身会员（VIP）</div>` : (targetAuthId
          ? `<button class="btn" onclick="openLicenseCheckout('${esc(targetAuthId)}')">为绑定站点开通 VIP（走正式支付）</button>`
          : `<button class="btn" onclick="switchView('licenses')">前往「授权管理」选择站点开通 VIP</button>`)}
      </div>
      <p class="hint" style="margin-top:12px">如需管理员直接赠送/调整您的等级，可联系管理员在后台「前台普通用户 → 调整会员等级」手动开通。</p>
    </div>`;
  } else {
    const plans = state.planInfo.plans || [];
    planSection = `<div class="card">
      <div class="card-header"><h2>开通 / 续费 / 变更会员套餐</h2><span class="badge ${state.planInfo.payment_ready ? 'badge-ok' : 'badge-warn'}">${state.planInfo.payment_ready ? '在线支付已就绪（仅正式支付通道）' : '在线支付未开启 · 可联系管理员后台开通'}</span></div>
      <div style="padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;margin-bottom:16px;font-size:12.5px;color:#334155">
        当前购买范围：<b style="color:#1d4ed8">${esc(scopeName)}</b>（应用 ID：<code class="mono">${esc(scope)}</code>）。购买后仅升级该范围的会员等级，其他应用身份不受影响。价格由后台「支付通道设置」统一配置${scope !== 'PLATFORM' ? '（支持按应用单独定价）' : ''}。
      </div>
      <div class="grid grid-3">
        ${plans.map(p => `<div class="level-card ${p.level_code === 'YEARLY' ? 'featured' : ''}">
          ${p.level_code === 'YEARLY' ? '<span class="popular-ribbon">热门推荐</span>' : ''}
          <div class="level-name">${esc(p.name || levelLabel(p.level_code))}<span class="level-code-tag">${p.level_code}</span></div>
          <div class="level-price">¥${esc(String(p.price))} <small>${esc(p.unit)} CNY</small></div>
          <div class="level-desc">${esc(p.desc || '')}</div>
          <ul class="level-feats">${(p.feats || []).map(f => `<li>${esc(f)}</li>`).join('')}</ul>
          <button class="btn ${p.level_code === 'YEARLY' ? '' : 'btn-outline'} btn-block" ${!p.enabled ? 'disabled style="opacity:.55;cursor:not-allowed"' : ''} onclick="buyLevel('${p.level_code}')">${!p.enabled ? '该套餐暂未开放购买' : (m.level_code === p.level_code ? '续费延长（去支付）' : '开通 / 购买（去支付）')}</button>
        </div>`).join('')}
      </div>
      <p class="hint" style="margin-top:12px">说明：前台仅支持通过支付宝、PayPal、Stripe 等正式支付通道付款开通（不产生模拟扣款）；如需手动赠送或线下调整，请由管理员在后台「前台普通用户 → 调整会员等级」操作。</p>
    </div>`;
  }

  const scopeOrders = (state.paymentOrders || []).filter(o => o.is_membership_order && o.app_id === scope).slice(0, 5);
  const ordersHtml = scopeOrders.length ? `<div class="card">
    <div class="card-header"><h2>本范围最近会员订单</h2><span class="hint">仅显示「${esc(scopeName)}」的会员购买订单</span></div>
    <div class="table-wrap"><table>
      <thead><tr><th>订单号</th><th>套餐</th><th>通道</th><th>金额</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${scopeOrders.map(o => `<tr>
        <td class="mono" style="font-size:12px">${esc(o.out_trade_no)}</td>
        <td>${esc(o.product_name || o.subject)}</td>
        <td>${esc(o.channel_name || o.channel)}</td>
        <td><b>${esc(o.amount)} ${esc(o.currency)}</b></td>
        <td>${paymentStatusBadge(o.status)}</td>
        <td>${o.status === 'PENDING' ? `<button class="btn btn-sm btn-outline" onclick="continuePendingOrder('${esc(o.out_trade_no)}')">继续支付</button>` : (o.status === 'PAID' ? '<span class="hint">已到账开通</span>' : '<span class="hint">已关闭</span>')}</td>
      </tr>`).join('')}</tbody>
    </table></div>
  </div>` : '';

  const entMatchScope = state.entitlements && (state.entitlements.app_id === scope || (scope === 'PLATFORM' && !state.entitlements.app_id));
  const entBody = scope === 'PLATFORM'
    ? '<p class="hint">当前查看的是平台通用会员（PLATFORM）。请在右上角选择具体应用，查看您在该应用下合并后的最终权益矩阵。</p>'
    : (state.scopeLoading || !entMatchScope
      ? `<p class="hint" style="padding:12px 0">正在加载「${esc(scopeName)}」（${esc(scope)}）的最新权益…</p>`
      : `<p class="hint" style="margin-bottom:12px">合并优先级：用户级授予（GRANT）＞ 应用级等级绑定（APP）＞ 平台全局绑定（PLATFORM）。当前生效范围：<b>${esc(scopeName)}（${esc(scope)}）</b> · 等级：<b>${esc(m.level_name)}</b></p>
        <div class="table-wrap"><table>
          <thead><tr><th>权益编码</th><th>权益名称</th><th>类型</th><th>最终值</th><th>计算来源</th></tr></thead>
          <tbody>${(state.entitlements?.items || []).map(i => `<tr>
            <td><code>${esc(i.code)}</code></td><td>${esc(i.name)}</td><td><span class="badge badge-neutral">${esc(i.type)}</span></td>
            <td><strong>${typeof i.value === 'boolean' ? (i.value ? '✓ 已开启' : '— 未开启') : esc(i.value) + ' ' + esc(i.unit || '')}</strong></td>
            <td><code>${esc(i.source)}</code></td></tr>`).join('') || '<tr><td colspan="5">该应用暂无生效权益</td></tr>'}</tbody>
        </table></div>`);

  el.innerHTML = `
    <div class="page-head">
      <div><h1>会员与权益（按应用独立隔离）</h1><p class="sub">每个应用会员身份独立计算与生效。右上角选择的应用与下方会员、套餐价格、最终权益始终一一对应</p></div>
      <select id="membership-scope-select" onchange="changeScope(this.value)" style="min-width:300px">${scopeOptions}</select>
    </div>

    ${crossAppChips ? `<div class="card" style="padding:14px 18px"><div class="form-inline" style="gap:10px;flex-wrap:wrap"><span class="hint" style="margin-right:4px">我在各应用的身份（点击切换）：</span>${crossAppChips}</div></div>` : ''}

    <div class="member-hero">
      <div class="form-inline" style="justify-content:space-between">
        <span class="badge badge-info">当前应用：${esc(scopeName)} · ${esc(scope)}</span>
        <span class="badge badge-neutral">当前等级：${esc(m.level_name)}（仅在本范围生效）</span>
      </div>
      <h2 style="margin-top:10px">${esc(m.level_name)} ${levelBadge(m.level_code)}</h2>
      <div class="sub">user_id：<span class="mono">${esc(u.user_id)}</span> · 有效期：${m.expires_at ? fmtTime(m.expires_at) : '长期 / 永久有效'}</div>
      <div class="form-inline" style="margin-top:18px">
        <input id="nick-input" value="${esc(u.nickname)}" placeholder="修改昵称" style="max-width:180px" />
        <button class="btn btn-sm btn-outline" onclick="saveNickname()">保存昵称</button>
        <span style="color:rgba(255,255,255,.65);font-size:12px;margin-left:8px">会员开通与调整请联系管理员后台操作或通过下方正式支付购买</span>
      </div>
    </div>

    ${planSection}
    ${ordersHtml}

    <div class="card">
      <div class="card-header"><h2>最终权益实时计算结果${scope !== 'PLATFORM' ? ` · ${esc(scopeName)}（${esc(scope)}）` : ''}</h2>${scope !== 'PLATFORM' ? '<span class="badge badge-info">实时合并</span>' : ''}</div>
      ${entBody}
    </div>`;

  const sel = document.getElementById('membership-scope-select');
  if (sel) sel.value = scope;
}

async function saveNickname() {
  try {
    await api('PATCH', '/api/v1/users/me', { nickname: document.getElementById('nick-input').value });
    toast('昵称已更新'); await refreshAll();
  } catch (e) { toast(e.message, true); }
}
async function changeScope(appId) {
  if (!appId) appId = 'PLATFORM';
  state.scopeAppId = appId;
  state.scopeLoading = true;
  state.subInfo = null;
  state.entitlements = null;
  state.planInfo = null;
  if (state.currentView === 'membership') renderMembership();
  await loadScopeData();
  if (state.currentView === 'membership') renderMembership();
}
async function buyLevel(levelCode) {
  openMembershipCheckout(levelCode);
}
async function cancelSub(immediately) {
  try {
    await api('POST', '/api/v1/subscriptions/cancel', { immediately, app_id: state.scopeAppId });
    toast('已终止当前应用内的会员订阅');
    await refreshAll();
  } catch (e) { toast(e.message, true); }
}

// ================= 应用注册与自动分配 =================
function renderMyApps() {
  const el = document.getElementById('view-myapps');
  if (!state.user) { el.innerHTML = needLoginHtml('myapps'); return; }
  el.innerHTML = `
    <div class="page-head"><div><h1>应用注册与会员身份隔离</h1><p class="sub">每个应用拥有独立的 11 位数字应用 ID，且不绑定默认会员等级。用户注册或加入某个应用后初始身份均为免费用户（FREE）；后续在某一应用内付费开通会员，只影响该应用，其他应用仍是免费用户。</p></div></div>

    <div class="card" style="background:linear-gradient(135deg,#eff6ff,#f0fdfa);border-color:#bfdbfe">
      <div class="card-header"><h2>通过 11 位应用 ID 注册 / 加入应用</h2><span class="badge badge-info">幂等：重复加入不会重置已有等级</span></div>
      <div class="form-inline">
        <input id="join-app-input" class="mono" maxlength="11" placeholder="请输入 11 位数字应用 ID，例如 ${esc(state.apps[0]?.app_id || '')}" style="max-width:340px;font-size:15px;letter-spacing:1px" />
        <button class="btn" onclick="joinByInput()">免费注册加入该应用</button>
        <span class="hint">也可直接在注册接口 <code>POST /api/v1/users</code> 中传入 <code>app_id</code></span>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2>平台已开放应用（${state.apps.length}）</h2><span class="hint">由后台管理员创建并绑定后台管理 ID</span></div>
      <div class="grid grid-3">
        ${state.apps.map(a => {
          const mine = state.myApps.find(x => x.app_id === a.app_id);
          return `<div class="card" style="margin:0;background:#fff;box-shadow:none">
            <div class="form-inline" style="justify-content:space-between;margin-bottom:8px">
              <code style="font-size:16px;font-weight:700;color:#1d4ed8;letter-spacing:1px">${esc(a.app_id)}</code>
              <span class="badge badge-neutral">${esc(a.category)}</span>
            </div>
            <h3 style="font-size:16px;margin-bottom:6px">${esc(a.name)}</h3>
            <p class="hint">新用户初始身份：<b>免费用户（FREE）</b> · 付费后独立升级</p>
            <div style="margin-top:14px" class="form-inline">
              ${mine
                ? `<span class="badge ${mine.level_code === 'FREE' ? 'badge-neutral' : 'badge-ok'}">${esc(mine.level_name)}</span><button class="btn btn-sm btn-outline" onclick="viewAppMembership('${esc(a.app_id)}')">${mine.level_code === 'FREE' ? '开通本应用会员 / 权益' : '管理本应用会员'}</button>`
                : `<button class="btn btn-sm" onclick="joinApp('${esc(a.app_id)}')">免费加入该应用</button>`}
            </div>
          </div>`;
        }).join('') || '<p class="hint">暂无已激活上架的应用</p>'}
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2>我已注册的应用与会员分配记录（${state.myApps.length}）</h2><button class="btn btn-sm btn-ghost" onclick="refreshAll()">刷新</button></div>
      <div class="table-wrap"><table>
        <thead><tr><th>应用名称</th><th>11 位应用 ID</th><th>注册来源</th><th>首次自动分配</th><th>当前在该应用等级</th><th>有效期</th><th>操作</th></tr></thead>
        <tbody>${state.myApps.map(m => `<tr>
          <td><strong>${esc(m.app_name)}</strong></td>
          <td><code style="font-size:14px;font-weight:700">${esc(m.app_id)}</code></td>
          <td><span class="badge badge-neutral">${esc(m.source)}</span></td>
          <td>${levelBadge(m.assigned_level_code)}</td>
          <td><strong>${esc(m.level_name)}</strong></td>
          <td class="mono">${m.expires_at ? fmtTime(m.expires_at) : '长期有效'}</td>
          <td><button class="btn btn-sm btn-outline" onclick="viewAppMembership('${esc(m.app_id)}')">查看权益</button></td></tr>`).join('') || '<tr><td colspan="7">尚未加入任何具体应用。可在上方选择应用一键加入，或通过应用 Demo 完成 SSO 自动加入。</td></tr>'}</tbody>
      </table></div>
    </div>`;
}

async function joinApp(appId) {
  try {
    const d = await api('POST', `/api/v1/apps/${appId}/join`, {});
    toast(d.created ? `已加入应用 ${d.app_name}，初始身份：${levelLabel(d.subscription?.level_code || 'FREE')}（付费会员需在该应用内开通）` : `您已是该应用注册用户，当前等级保持不变`);
    await refreshAll();
    state.scopeAppId = appId;
    await loadScopeData();
    renderView(state.currentView);
  } catch (e) { toast(e.message, true); }
}
async function joinByInput() {
  const id = document.getElementById('join-app-input').value.trim();
  if (!/^[1-9]\d{10}$/.test(id)) { toast('请输入合法的 11 位数字应用 ID（首位非 0）', true); return; }
  await joinApp(id);
}
async function viewAppMembership(appId) {
  state.scopeAppId = appId;
  state.scopeLoading = true;
  await loadScopeData();
  switchView('membership');
}

// ================= 消息偏好 =================
function renderPreferences() {
  const el = document.getElementById('view-preferences');
  if (!state.user) { el.innerHTML = needLoginHtml('preferences'); return; }
  el.innerHTML = `
    <div class="page-head"><div><h1>消息偏好设置</h1><p class="sub">必要通知（验证码、安全与会员生命周期）保障账号安全不可退订；营销与业务推广通知默认关闭，需显式订阅</p></div></div>
    <div class="card">
      <div class="table-wrap"><table>
        <thead><tr><th>消息场景</th><th>投递通道</th><th>通知分类</th><th>订阅开关</th><th>最近更新</th></tr></thead>
        <tbody>${state.preferences.map(p => `<tr>
          <td><code>${esc(p.scene)}</code></td><td>${esc(p.channel)}</td>
          <td><span class="badge ${p.category === 'NECESSARY' ? 'badge-ok' : 'badge-info'}">${p.category === 'NECESSARY' ? '必要通知' : '营销通知'}</span></td>
          <td><label class="switch"><input type="checkbox" ${p.subscribed ? 'checked' : ''} ${p.category === 'NECESSARY' ? 'disabled' : ''} onchange="togglePref('${esc(p.scene)}','${esc(p.channel)}',this.checked)" /><span class="slider"></span></label></td>
          <td class="mono">${fmtTime(p.updated_at)}</td></tr>`).join('') || '<tr><td colspan="5">暂无偏好记录</td></tr>'}</tbody>
      </table></div>
    </div>`;
}
async function togglePref(scene, channel, subscribed) {
  try { await api('PATCH', '/api/v1/messages/preferences', { scene, channel, subscribed }); toast('消息偏好已实时生效'); await refreshAll(); }
  catch (e) { toast(e.message, true); refreshAll(); }
}

// ================= 我的消息记录 =================
function renderOutbox() {
  const el = document.getElementById('view-outbox');
  if (!state.user) { el.innerHTML = needLoginHtml('outbox'); return; }
  el.innerHTML = `
    <div class="page-head"><div><h1>我的消息记录</h1><p class="sub">仅展示当前登录用户本人的消息投递记录（使用普通用户令牌查询，不包含其他用户消息）</p></div></div>
    <div class="card">
      <div class="filter-bar">
        <select onchange="state.outboxChannel=this.value;renderOutbox()">
          ${['ALL', 'SMS', 'EMAIL'].map(c => `<option value="${c}" ${state.outboxChannel === c ? 'selected' : ''}>${c === 'ALL' ? '全部通道' : c}</option>`).join('')}
        </select>
        <select onchange="state.outboxStatus=this.value;renderOutbox()">
          ${['ALL', 'DELIVERED', 'BLOCKED', 'FAILED'].map(s => `<option value="${s}" ${state.outboxStatus === s ? 'selected' : ''}>${s === 'ALL' ? '全部状态' : s}</option>`).join('')}
        </select>
        <input id="outbox-kw" class="search-input" placeholder="搜索场景、内容…" value="${esc(state.outboxKeyword)}" oninput="state.outboxKeyword=this.value;renderOutbox()" />
        <button class="btn btn-sm btn-outline" onclick="refreshAll()">刷新记录</button>
      </div>
      ${outboxTableHtml(state.messages.filter(m =>
        (state.outboxChannel === 'ALL' || m.channel === state.outboxChannel) &&
        (state.outboxStatus === 'ALL' || m.status === state.outboxStatus) &&
        (!state.outboxKeyword || `${m.scene} ${m.content}`.toLowerCase().includes(state.outboxKeyword.toLowerCase()))
      ))}
    </div>`;
}
function outboxTableHtml(list) {
  return `<div class="table-wrap"><table>
    <thead><tr><th>发送时间</th><th>场景 / 通道</th><th>收件人</th><th>渲染后正文</th><th>投递状态</th><th>归属应用</th></tr></thead>
    <tbody>${list.map(m => `<tr>
      <td class="mono" style="white-space:nowrap">${fmtTime(m.sent_at)}</td>
      <td><code>${esc(m.scene)}</code><br/><span class="badge badge-neutral" style="margin-top:4px">${esc(m.channel)}</span></td>
      <td class="mono">${esc(m.recipient_masked)}</td>
      <td style="max-width:380px">${esc(m.content)}</td>
      <td>${statusBadge(m.status)}</td><td><code>${esc(m.app_id)}</code></td></tr>`).join('') || '<tr><td colspan="6">暂无消息记录</td></tr>'}</tbody>
  </table></div>`;
}

// ================= 在线 API 开发文档 =================
function renderDocs() {
  const el = document.getElementById('view-docs');
  const kw = state.docsKeyword.trim().toLowerCase();
  const navHtml = `
    <input class="docs-search" placeholder="搜索接口名、路径…" value="${esc(state.docsKeyword)}" oninput="state.docsKeyword=this.value;renderDocs();const s=document.querySelector('.docs-search');s.focus();s.setSelectionRange(s.value.length,s.value.length);" />
    <button class="docs-nav-item ${state.docsSelectedId === '__guide' ? 'active' : ''}" onclick="selectDoc('__guide')"><span class="method method-GET">DOC</span><span class="nav-path">接入指南 · 权限与签名</span></button>
    ${window.API_GROUPS.map(g => {
      const items = window.API_ENDPOINTS.filter(e => e.group === g.id && (!kw || `${e.title} ${e.path} ${e.method}`.toLowerCase().includes(kw)));
      if (!items.length) return '';
      return `<div class="docs-group-title">${esc(g.name)}</div>` + items.map(e => `<button class="docs-nav-item ${state.docsSelectedId === e.id ? 'active' : ''}" title="${esc(e.path)}" onclick="selectDoc('${e.id}')"><span class="method method-${e.method}">${e.method}</span><span class="nav-path">${esc(e.path)}</span></button>`).join('');
    }).join('')}`;
  el.innerHTML = `
    <div class="docs-top-card">
      <div><h1>API 开发文档</h1><p>与当前容器内运行的后端严格一致（共 ${window.API_ENDPOINTS.length} 个 HTTP 接口），包含前后台权限边界、字段说明、cURL 复制与在线调试。</p></div>
      <div class="form-inline">
        <a class="btn btn-hero-light btn-sm" href="/openapi.yaml" target="_blank">下载 OpenAPI 3.0</a>
        <a class="btn btn-hero-outline btn-sm" href="/docs" target="_blank">独立窗口打开</a>
      </div>
    </div>
    <div class="docs-layout">
      <aside class="docs-sidebar">${navHtml}</aside>
      <div id="doc-detail">${state.docsSelectedId === '__guide' ? renderDocGuide() : renderDocDetail(state.docsSelectedId)}</div>
    </div>`;
}
function selectDoc(id) { state.docsSelectedId = id; renderDocs(); }

function renderDocGuide() {
  const groupsHtml = window.API_GROUPS.map(g => {
    const eps = window.API_ENDPOINTS.filter(e => e.group === g.id);
    return `<div class="card"><div class="card-header"><h2>${esc(g.name)}</h2><span class="badge badge-neutral">${eps.length} 个接口</span></div>
      <p class="sub" style="margin-bottom:12px">${esc(g.desc)}</p>
      <div class="table-wrap"><table><tbody>${eps.map(e => `<tr><td style="width:62px"><span class="method method-${e.method}">${e.method}</span></td><td class="mono">${esc(e.path)}</td><td><button class="btn btn-sm btn-outline" onclick="selectDoc('${e.id}')">${esc(e.title)} →</button></td></tr>`).join('')}</tbody></table></div></div>`;
  }).join('');
  return `
    <div class="card">
      <h2>一、前后台权限隔离总则（重要）</h2>
      <div class="table-wrap"><table><thead><tr><th>域</th><th>登录入口</th><th>凭证与标识</th><th>权限边界</th></tr></thead><tbody>
        <tr><td><b>前台普通用户域</b></td><td><code>/login</code> → <code>POST /api/v1/auth/login</code></td><td><code>realm=USER</code> 的 RS256 JWT，存储于 <code>uc_token</code> / Cookie <code>uc_session</code></td><td>访问个人资料、订阅、应用权益、消息偏好；<b>调用任何后台接口一律 403</b></td></tr>
        <tr><td><b>后台管理员域</b></td><td>专属加密入口（不在前台公开） → <code>POST /api/admin/auth/login</code></td><td>独立管理员表 + 服务端会话校验，JWT <code>realm=ADMIN</code>、<code>aud=user-center-admin</code></td><td>创建应用（11 位 app_id）、绑定后台管理 ID、配置等级与审批；<b>不能访问前台用户接口</b></td></tr>
        <tr><td><b>应用接入域</b></td><td>应用服务端签名调用</td><td><code>X-Client-Id</code> + HMAC-SHA256</td><td>权益上报、沙箱预校验、代发消息、应用侧用户纳入</td></tr>
      </tbody></table></div>
      <h3 style="margin-top:20px">二、11 位应用 ID 与自动会员分配</h3>
      <pre>app_id 格式：正则 ^[1-9]\\d{10}$（11 位数字字符串，首位非 0，全局唯一，由服务端自动生成）
owner_admin_id：应用创建时绑定的后台管理 ID（adm_...）。普通管理员仅能管理自己绑定的应用；超级管理员可绑定/改绑任意有效管理员。
自动分配触发方式：
  1. POST /api/v1/users 请求体携带 app_id（11 位应用 ID）
  2. 已登录用户调用 POST /api/v1/apps/{appId}/join（幂等，不覆盖已有等级）
  3. 用户 SSO 首次登录该应用（/oauth/authorize 自动纳入）
  4. 应用服务端调用 POST /open/apps/{appId}/users:register（签名鉴权）</pre>
      <h3 style="margin-top:18px">三、应用态 HMAC-SHA256 签名算法</h3>
      <p class="sub">规范串 5 段（LF 换行 <code>\\n</code> 拼接），结果为小写 hex：</p>
      <pre>METHOD（大写）\\nPATH（不含 query）\\nX-Timestamp（毫秒）\\nX-Nonce\\nhex(SHA256(原始body字符串))</pre>
      <pre>${esc(window.AUTH_GUIDES.appSignature)}</pre>
    </div>
    ${groupsHtml}
    <div class="card">
      <div class="card-header"><h2>通用错误码表</h2><span class="hint">错误响应结构：{"error":{"code","message","details"?}}</span></div>
      <div class="table-wrap"><table><thead><tr><th>HTTP</th><th>错误码 code</th><th>含义与排查建议</th></tr></thead><tbody>
        ${window.COMMON_ERRORS.map(e => `<tr><td><b>${e.status}</b></td><td><code>${esc(e.code)}</code></td><td>${esc(e.desc)}</td></tr>`).join('')}
      </tbody></table></div>
    </div>`;
}

function defaultPathFor(ep) {
  return ep.path
    .replace('{appId}', state.apps[0]?.app_id || '10000000001')
    .replace('{userId}', 'usr_demo_0001')
    .replace('{reportId}', 'rep_dev_001')
    .replace('{draftId}', 'draft_xxx')
    .replace('{releaseId}', 'rel_xxx')
    .replace('{messageId}', 'msg_xxx');
}

function buildDocHeaders(ep, clientId, secret) {
  const h = [...window.AUTH_GUIDES.commonHeaders];
  if (ep.method !== 'GET') h.unshift({ name: 'Content-Type', required: '必填', example: 'application/json', desc: 'JSON 编码' });
  if (ep.authType === 'user') h.unshift({ name: 'Authorization', required: '必填', example: 'Bearer eyJhbGci...(realm=USER)', desc: '前台普通用户 access_token（有效期 1 小时）' });
  if (ep.authType === 'admin') h.unshift({ name: 'Authorization', required: '必填', example: 'Bearer eyJhbGci...(realm=ADMIN)', desc: '通过 /api/admin/auth/login 获取的后台管理员 JWT' });
  if (ep.authType === 'userOrAdmin') h.unshift({ name: 'Authorization', required: '必填', example: 'Bearer <用户令牌或管理员令牌>', desc: '依接口返回当前用户或管理视角数据' });
  if (ep.authType === 'browser') h.push({ name: 'Cookie / Authorization', required: '视会话而定', example: 'uc_session=<用户token>', desc: '前台用户 OAuth 会话凭证；管理员会话不能用于 SSO' });
  if (ep.authType === 'app') {
    h.unshift(
      { name: 'X-Client-Id', required: '必填', example: clientId, desc: '应用 DEV 环境 client_id' },
      { name: 'X-Timestamp', required: '必填', example: '1766726400000', desc: '毫秒时间戳，与服务器偏差 ≤ 300s' },
      { name: 'X-Nonce', required: '必填', example: '随机 UUID', desc: '防重放随机串' },
      { name: 'X-Signature', required: '必填', example: '<hmac-sha256 hex>', desc: '使用 client_secret 对规范串做 HMAC-SHA256' }
    );
  }
  return h;
}

function paramTable(rows, cols) {
  if (!rows || !rows.length) return '<p class="hint">无</p>';
  return `<div class="table-wrap"><table><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(r => `<tr><td><code>${esc(r.name)}</code></td><td>${r.type ? `<code>${esc(r.type)}</code>` : (r.required || '-')}</td><td>${r.required || ''}</td><td>${esc(r.desc)}</td></tr>`).join('')}
  </tbody></table></div>`;
}

function buildCurl(ep, pathVal, queryVal, bodyVal, clientId) {
  const fullUrl = location.origin + pathVal + (queryVal ? '?' + queryVal.replace(/^\?/, '') : '');
  const lines = [`curl -i -X ${ep.method} "${fullUrl}"`];
  if (ep.method !== 'GET') lines.push(`  -H "Content-Type: application/json"`);
  if (ep.authType === 'user' || ep.authType === 'browser') lines.push(`  -H "Authorization: Bearer <USER_ACCESS_TOKEN>"`);
  if (ep.authType === 'admin' || ep.authType === 'userOrAdmin') lines.push(`  -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>"`);
  if (ep.authType === 'app') lines.push(`  -H "X-Client-Id: ${clientId}" -H "X-Timestamp: $(date +%s%3N)" -H "X-Nonce: $(uuidgen)" -H "X-Signature: <HMAC_SHA256_SIGNATURE>"`);
  if (ep.authType === 'payment') lines.push(`  -H "X-Payment-Signature: <SHA256_OF_RAWBODY_COLON_SECRET>"`);
  if (bodyVal && ep.method !== 'GET') lines.push(`  -d '${bodyVal.replace(/'/g, "'\\''")}'`);
  return lines.join(' \\\n');
}

function renderDocDetail(id) {
  const ep = window.API_ENDPOINTS.find(e => e.id === id) || window.API_ENDPOINTS[0];
  const pathVal = defaultPathFor(ep);
  const bodyText = ep.sampleBody !== null && ep.sampleBody !== undefined && ep.method !== 'GET' ? JSON.stringify(ep.sampleBody, null, 2) : '';
  const clientId = 'demo-dev', secret = DEMO_CLIENT_SECRET;
  const headers = [...(ep.headers || []), ...buildDocHeaders(ep, clientId, secret)];
  const errs = [...(ep.errors || [])];
  const preQuery = ep.id === 'oauth-authorize' ? 'client_id=demo-dev&redirect_uri=http%3A%2F%2F127.0.0.1%3A3000%2Fdemo-app&response_type=code&scope=openid%20profile&state=demo_state&code_challenge=&code_challenge_method=S256' : '';

  return `
    <div class="card">
      <div class="card-header" style="margin-bottom:6px">
        <div><h2 style="font-size:22px;margin:0">${esc(ep.title)}</h2><p class="sub" style="margin-top:6px">分组：${esc(window.API_GROUPS.find(g => g.id === ep.group)?.name || '')}</p></div>
        <span class="badge badge-info">${esc(window.AUTH_LABELS[ep.authType] || ep.authType)}</span>
      </div>
      <div class="doc-endpoint-bar"><span class="method method-${ep.method}">${ep.method}</span><code>${esc(ep.path)}</code><button class="btn btn-sm btn-ghost" style="background:#1e293b;color:#e2e8f0" onclick="copyText('${esc(ep.path)}')">复制路径</button></div>
      <p class="sub" style="font-size:13.5px;color:#334155">${esc(ep.desc)}</p>

      ${ep.notes?.length ? `<div style="margin-top:14px;padding:12px 14px;background:#fffbeb;border:1px solid #fde68a;border-radius:9px;color:#92400e;font-size:12.5px;line-height:1.7">${ep.notes.map(n => `• ${esc(n)}`).join('<br/>')}</div>` : ''}

      <div class="doc-section"><h3>请求头（Headers）</h3><div class="table-wrap"><table><thead><tr><th>Header</th><th>必填</th><th>示例值</th><th>说明</th></tr></thead><tbody>
        ${headers.map(h => `<tr><td><code>${esc(h.name)}</code></td><td>${esc(h.required)}</td><td class="mono" style="word-break:break-all">${esc(h.example)}</td><td>${esc(h.desc)}</td></tr>`).join('')}
      </tbody></table></div></div>

      ${ep.pathParams?.length ? `<div class="doc-section"><h3>路径参数（Path Parameters）</h3><div class="table-wrap"><table><thead><tr><th>参数</th><th>必填</th><th>说明</th></tr></thead><tbody>${ep.pathParams.map(p => `<tr><td><code>${esc(p.name)}</code></td><td>${esc(p.required)}</td><td>${esc(p.desc)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      ${ep.queryParams?.length ? `<div class="doc-section"><h3>查询参数（Query Parameters）</h3><div class="table-wrap"><table><thead><tr><th>参数</th><th>必填</th><th>说明</th></tr></thead><tbody>${ep.queryParams.map(p => `<tr><td><code>${esc(p.name)}</code></td><td>${esc(p.required)}</td><td>${esc(p.desc)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}

      ${ep.bodyFields?.length ? `<div class="doc-section"><h3>请求体字段（Body JSON）</h3>${paramTable(ep.bodyFields, ['字段', '类型', '必填', '说明'])}</div>` : ''}
      ${ep.bodySubSchema?.length ? `<div class="doc-section"><h3>entitlements[] 子项字段约束</h3><div class="table-wrap"><table><thead><tr><th>字段</th><th>类型</th><th>约束说明</th></tr></thead><tbody>${ep.bodySubSchema.map(r => `<tr><td><code>${esc(r.name)}</code></td><td><code>${esc(r.type)}</code></td><td>${esc(r.desc)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}

      ${ep.sampleBody && ep.method !== 'GET' ? `<div class="doc-section"><h3>请求示例</h3><pre>${esc(JSON.stringify(ep.sampleBody, null, 2))}</pre></div>` : ''}
      <div class="doc-section"><h3>成功响应示例（HTTP ${ep.responseStatus}）</h3><pre>${esc(typeof ep.responseSample === 'string' ? ep.responseSample : JSON.stringify(ep.responseSample, null, 2))}</pre></div>

      ${errs.length ? `<div class="doc-section"><h3>本接口常见业务错误码</h3><div class="table-wrap"><table><thead><tr><th>HTTP</th><th>错误码 code</th><th>触发条件</th></tr></thead><tbody>${errs.map(e => `<tr><td>${e.status}</td><td><code>${esc(e.code)}</code></td><td>${esc(e.desc)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}

      <div class="doc-section">
        <div class="card" style="background:#f8fafc;border-style:dashed;margin:0">
          <div class="card-header"><h2>在线接口调试（Try it live）</h2><button class="btn btn-sm btn-outline" onclick="copyCurl('${ep.id}')">复制 cURL 命令</button></div>
          <div class="grid grid-2" style="margin-bottom:12px">
            <div class="form-row" style="margin:0"><label>请求路径 Path（可编辑）</label><input id="try-path" value="${esc(pathVal)}" /></div>
            <div class="form-row" style="margin:0"><label>Query 参数（不含前导 ?）</label><input id="try-query" value="${esc(preQuery)}" placeholder="a=1&b=2" /></div>
          </div>
          ${ep.authType === 'app' ? `<div class="grid grid-2" style="margin-bottom:12px"><div class="form-row" style="margin:0"><label>签名 client_id</label><input id="try-client-id" value="${clientId}" /></div><div class="form-row" style="margin:0"><label>签名 client_secret（DEV）</label><input id="try-client-secret" value="${secret}" /></div></div>` : ''}
          ${ep.method !== 'GET' ? `<div class="form-row"><label>请求体 JSON（发送字节将参与签名）</label><textarea id="try-body" rows="10" class="mono">${esc(bodyText)}</textarea></div>` : ''}
          <div class="form-inline">
            <button class="btn" id="try-btn" onclick="runApiTry('${ep.id}')">发送请求并查看响应</button>
            ${ep.id === 'oauth-authorize' ? '<button class="btn btn-outline" onclick="tryOAuthAuthorize()">以浏览器跳转方式发起 SSO（含自动 PKCE 生成）</button>' : ''}
          </div>
          <div id="try-result" class="hidden" style="margin-top:14px"></div>
        </div>
      </div>
    </div>`;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('已复制到剪贴板'); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('已复制'); }
}
async function copyCurl(epId) {
  const ep = window.API_ENDPOINTS.find(e => e.id === epId);
  const pathVal = document.getElementById('try-path')?.value || defaultPathFor(ep);
  const queryVal = document.getElementById('try-query')?.value || '';
  const bodyVal = document.getElementById('try-body')?.value || '';
  const clientId = document.getElementById('try-client-id')?.value || DEMO_CLIENT_ID;
  copyText(buildCurl(ep, pathVal, queryVal, bodyVal, clientId));
}

async function runApiTry(epId) {
  const ep = window.API_ENDPOINTS.find(e => e.id === epId);
  const btn = document.getElementById('try-btn');
  const out = document.getElementById('try-result');
  const pathVal = document.getElementById('try-path').value.trim();
  const q = document.getElementById('try-query').value.trim().replace(/^\?/, '');
  const url = pathVal + (q ? '?' + q : '');
  let body;
  const bodyEl = document.getElementById('try-body');
  if (bodyEl && ep.method !== 'GET') {
    const txt = bodyEl.value.trim();
    if (txt) {
      try { body = JSON.parse(txt); } catch (e) { toast('请求体不是合法 JSON：' + e.message, true); return; }
    }
  }
  btn.disabled = true; btn.textContent = '请求中…';
  const t0 = performance.now();
  try {
    let status, ok, data;
    if (ep.authType === 'app') {
      const cid = document.getElementById('try-client-id').value.trim();
      const sec = document.getElementById('try-client-secret').value.trim();
      const r = await signedAppFetch(ep.method, url, body, cid, sec);
      status = r.status; ok = r.ok; data = r.data;
    } else if (ep.authType === 'payment') {
      const raw = body !== undefined ? JSON.stringify(body) : '';
      const sig = await sha256Hex(raw + ':uc-dev-payment-secret-2026');
      const r = await fetch(url, { method: ep.method, headers: { 'Content-Type': 'application/json', 'X-Payment-Signature': sig }, body: raw });
      status = r.status; ok = r.ok; data = await r.json().catch(() => ({}));
    } else {
      const headers = {};
      if (ep.method !== 'GET') headers['Content-Type'] = 'application/json';
      const adminTk = adminTokenForDocs();
      if (ep.authType === 'user') headers['Authorization'] = 'Bearer ' + (state.token || '');
      if (ep.authType === 'admin') headers['Authorization'] = adminTk ? 'Bearer ' + adminTk : '';
      if (ep.authType === 'userOrAdmin') headers['Authorization'] = 'Bearer ' + (state.token || adminTk);
      const r = await fetch(url, { method: ep.method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
      status = r.status; ok = r.ok;
      data = r.status === 0 ? { note: '不透明重定向（opaqueredirect），浏览器将跟随 302；如需查看 Location 请使用 curl -i' } : await r.json().catch(() => ({}));
      if (ep.authType === 'admin' && !adminTk) data._hint = '当前浏览器未登录管理员身份，已返回鉴权错误属预期表现；请先登录管理后台后重试。';
    }
    const ms = Math.round(performance.now() - t0);
    out.innerHTML = `<div style="margin-bottom:6px;font-weight:600;color:${ok ? '#059669' : '#dc2626'}">HTTP ${status} · 耗时 ${ms} ms</div><pre>${esc(JSON.stringify(data, null, 2))}</pre>`;
    out.classList.remove('hidden');
    if (ep.method !== 'GET' && ok) refreshAll();
  } catch (e) {
    out.innerHTML = `<div style="color:#dc2626">请求异常：${esc(e.message)}</div>`;
    out.classList.remove('hidden');
  } finally { btn.disabled = false; btn.textContent = '发送请求并查看响应'; }
}

async function tryOAuthAuthorize() {
  const rawBytes = new Uint8Array(32); crypto.getRandomValues(rawBytes);
  const verifier = Array.from(rawBytes).map(b => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  sessionStorage.setItem('doc_pkce_verifier', verifier);
  const params = new URLSearchParams(document.getElementById('try-query').value);
  params.set('code_challenge', challenge);
  params.set('code_challenge_method', 'S256');
  if (!params.get('state')) params.set('state', 'doc_' + Date.now());
  sessionStorage.setItem('oauth_state', params.get('state'));
  location.href = '/oauth/authorize?' + params.toString();
}

// ================= 初始化与路由 =================
document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
document.getElementById('btn-refresh').addEventListener('click', async () => { await refreshAll(); toast('前台数据已刷新'); });
window.addEventListener('popstate', () => {
  const name = location.pathname === '/docs' ? 'docs' : (new URLSearchParams(location.search).get('view') || 'overview');
  switchView(name, false);
});

(async function init() {
  const isPaymentReturn = location.pathname === '/payment-return';
  const returnUrlBeforeRewrite = location.pathname + location.search;
  const forcedView = window.__UC_BOOTSTRAP__?.forceView || '';
  const initial = forcedView || (isPaymentReturn
    ? 'licenses'
    : (location.pathname === '/docs' ? 'docs' : (new URLSearchParams(location.search).get('view') || location.hash.replace(/^#/, '') || 'overview')));

  if (isPaymentReturn) {
    const q = new URLSearchParams(location.search);
    state.paymentReturnInfo = {
      channel: q.get('channel') || '', out_trade_no: q.get('out_trade_no') || '',
      session_id: q.get('session_id') || '', token: q.get('token') || '',
      cancelled: q.get('cancelled') === '1'
    };
    history.replaceState({}, '', '/');
  }

  if (state.token) {
    try { state.user = await api('GET', '/api/v1/users/me'); }
    catch { state.token = ''; localStorage.removeItem('uc_token'); document.cookie = 'uc_session=; path=/; max-age=0'; }
  }

  const gate = document.getElementById('portal-auth-gate');
  if (!state.user && initial !== 'docs') {
    // 纯用户系统：未登录一律回到独立登录/注册页，不展示任何访客工作台
    const target = isPaymentReturn ? returnUrlBeforeRewrite : ('/' + (initial !== 'overview' ? '?view=' + encodeURIComponent(initial) : ''));
    location.replace('/login?return_to=' + encodeURIComponent(target));
    return;
  }

  switchView(KNOWN_VIEWS.includes(initial) ? initial : 'overview', false);
  await refreshAll();
  gate?.remove();
  if (isPaymentReturn) await handlePaymentReturn();
})();

async function handlePaymentReturn() {
  const info = state.paymentReturnInfo;
  state.paymentReturnInfo = null;
  if (!info) return;
  if (info.cancelled) { toast('支付已取消，未产生扣款'); return; }
  if (!info.out_trade_no) return;
  if (!state.token) { toast('支付回跳已接收，请先登录前台账号后同步订单状态', true); return; }
  try {
    const res = await api('POST', `/api/v1/payments/orders/${encodeURIComponent(info.out_trade_no)}/sync`, { session_id: info.session_id || undefined, paypal_order_id: info.token || undefined });
    const isMemOrder = Boolean(res.order?.is_membership_order || res.order?.product_code === 'MEMBERSHIP');
    if (isMemOrder && res.order?.app_id) state.scopeAppId = res.order.app_id;
    await refreshAll();
    switchView(isMemOrder ? 'membership' : 'licenses', false);
    if (res.paid || res.order?.status === 'PAID') {
      toast(isMemOrder
        ? `支付成功！「${res.order.scope_name || scopeAppName(state.scopeAppId)}」的${res.order.level_name || '会员'}已开通并生效。`
        : `支付成功（订单 ${info.out_trade_no}）！VIP 已开通，回软件后台同步权益即可解锁全部模块。`);
    } else {
      toast(`已收到回跳，当前支付状态尚未完成：${res.order?.last_message || '如刚付款请稍后在页面点击刷新查询'}`, true);
    }
  } catch (e) {
    toast('支付结果确认提示：' + (e.message || '稍后可在支付订单中查询'), true);
  }
}

/* ==================== 授权管理（多授权程序选择 + 专属套餐/列表/教程 + 三通道在线支付） ==================== */
function moduleLabel(key) {
  return ({ novel: '小说模块', cinema: '影视模块', payment: '支付功能', download: '下载功能', shop: '积分商城', affiliate: '分销返佣', ads: '广告联盟插件' }[key]) || key;
}

function productModuleLabel(product, key) {
  const m = (product?.modules || []).find(x => x.key === key);
  return m ? m.name : moduleLabel(key);
}

function licenseStatusPill(rec) {
  if (rec.status !== 'ACTIVE') return '<span class="badge badge-danger">已注销解绑</span>';
  if (rec.is_vip) return '<span class="badge badge-ok">VIP 全功能已解锁</span>';
  return '<span class="badge badge-warn">已绑定 · 基础功能（未开 VIP）</span>';
}

function paymentStatusBadge(st) {
  const map = { PAID: ['badge-ok', '已支付'], PENDING: ['badge-warn', '待支付'], CLOSED: ['badge-neutral', '已关闭'], FAILED: ['badge-danger', '支付失败'] };
  const [cls, label] = map[st] || ['badge-neutral', st];
  return `<span class="badge ${cls}">${label}</span>`;
}

function selectLicenseProduct(code) {
  state.selectedProductCode = String(code || '');
  if (state.selectedProductCode) localStorage.setItem('uc_license_product', state.selectedProductCode);
  else localStorage.removeItem('uc_license_product');
  const p = (state.licenseProducts || []).find(x => x.product_code === state.selectedProductCode);
  state.licensePlan = p ? p.plan : null;
  renderLicenses();
}

function renderLicenses() {
  const el = document.getElementById('view-licenses');
  if (!el) return;
  if (!state.user) { el.innerHTML = needLoginHtml('licenses'); return; }

  const products = state.licenseProducts || [];
  const selected = products.find(p => p.product_code === state.selectedProductCode) || null;
  const allForSelected = selected ? (state.licenses || []).filter(x => (x.product_code || 'hyblog') === selected.product_code) : [];
  const allActiveForSelected = allForSelected.filter(x => x.status === 'ACTIVE');
  const vipCount = allActiveForSelected.filter(x => x.is_vip).length;

  const selectorHtml = `
    <div class="card" style="border-color:#c7d2fe;background:linear-gradient(180deg,#f8faff,#ffffff)">
      <div class="card-header" style="margin-bottom:12px">
        <h2>1. 选择授权程序 <span style="color:#dc2626">*</span></h2>
        <span class="hint">不同软件项目的套餐、权益与授权数据相互独立</span>
      </div>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:16px">
        <label for="license-product-select" style="font-size:13.5px;font-weight:600">当前授权程序：</label>
        <select id="license-product-select" onchange="selectLicenseProduct(this.value)" style="min-width:280px;max-width:100%;padding:9px 12px;font-size:14px;font-weight:600;border:1.5px solid #4f46e5;border-radius:8px;background:#fff;color:#1e293b">
          ${products.map(p => `<option value="${esc(p.product_code)}" ${selected && selected.product_code === p.product_code ? 'selected' : ''}>${esc(p.name)}（${esc(p.en_name || p.product_code)}） · ${esc(p.price)} ${esc(p.currency)}</option>`).join('')}
        </select>
        <span class="hint">后续上线的新项目会出现在此列表中，选择后才显示该项目的信息</span>
      </div>
      ${products.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px">
        ${products.map(p => {
          const mine = (state.licenses || []).filter(x => (x.product_code || 'hyblog') === p.product_code && x.status === 'ACTIVE');
          const isSel = selected && selected.product_code === p.product_code;
          const accent = /^#[0-9a-fA-F]{6}$/.test(p.accent || '') ? p.accent : '#4f46e5';
          return `<div onclick="selectLicenseProduct('${esc(p.product_code)}')" style="cursor:pointer;padding:14px 16px;border-radius:12px;border:2px solid ${isSel ? accent : '#e2e8f0'};background:${isSel ? '#f5f7ff' : '#fff'};transition:all .15s;box-shadow:${isSel ? '0 4px 14px rgba(79,70,229,.10)' : 'none'}">
            <div style="display:flex;align-items:center;gap:12px">
              <div style="width:42px;height:42px;border-radius:10px;background:${accent};color:#fff;font-weight:800;font-size:18px;display:flex;align-items:center;justify-content:center;flex-shrink:0">${esc(p.logo_text || p.name.slice(0, 1))}</div>
              <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:15px;color:#0f172a">${esc(p.name)} ${isSel ? '<span class="badge badge-info" style="margin-left:4px">已选中</span>' : ''}</div>
                <div class="mono" style="font-size:11.5px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">代号：${esc(p.en_name || p.product_code)} · <span style="color:#4f46e5;font-weight:600">${esc(p.price)} ${esc(p.currency)}</span></div>
              </div>
            </div>
            <div class="hint" style="margin-top:10px;line-height:1.55;min-height:34px">${esc(p.tagline || p.description || '')}</div>
            <div style="margin-top:8px;font-size:12px;color:#475569">我的有效授权：<strong>${mine.length}</strong> 个 · 已开 VIP：<strong>${mine.filter(x => x.is_vip).length}</strong> 个</div>
          </div>`;
        }).join('')}
      </div>` : '<p class="hint">暂无可用的授权项目，请联系管理员在后台「授权产品」中上架项目。</p>'}
    </div>`;

  if (!selected) {
    el.innerHTML = `
      <div class="page-head"><div><h1>授权管理</h1><p class="sub">先选择你要授权的软件项目，再查看对应套餐并创建专属授权。</p></div></div>
      ${selectorHtml}
      <div class="card empty-state">
        <div class="empty-icon">◆</div>
        <h3>请先选择要授权的软件项目</h3>
        <p class="sub">选择具体项目后，这里才会展示该项目的 VIP 套餐说明、创建授权入口、专属授权列表与绑定教程。</p>
      </div>`;
    return;
  }

  const plan = selected.plan || state.licensePlan || { price: selected.price, currency: selected.currency, modules: selected.modules || [], basic_features: selected.basic_features || [] };
  const ordersForSelected = (state.paymentOrders || []).filter(o => o.product_code === selected.product_code).slice(0, 8);

  el.innerHTML = `
    <div class="page-head">
      <div>
        <h1>授权管理 · <span style="color:#4f46e5">${esc(selected.name)}</span> <code class="mono" style="font-size:16px;font-weight:600;color:#64748b">${esc(selected.en_name || selected.product_code)}</code></h1>
        <p class="sub">${esc(selected.description || selected.tagline || '')}</p>
      </div>
      <button class="btn btn-outline btn-sm" onclick="refreshAll()">刷新授权状态</button>
    </div>

    ${selectorHtml}

    <div class="card" style="background:linear-gradient(135deg,#fff1f7,#f5f3ff);border-color:#fbcfe8">
      <div class="card-header">
        <h2>「${esc(selected.name)}」${esc(plan.plan_name || plan.name || 'VIP 套餐')} · ${esc(plan.price)} ${esc(plan.currency || 'CNY')} 一次性解锁全部</h2>
        <span class="badge badge-info">本项目有效应用：${allActiveForSelected.length} 个 · 已开 VIP：${vipCount} 个</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 12px">
        ${(plan.basic_features || []).map(b => `<span class="badge badge-ok">基础：${esc(b)}</span>`).join('')}
        ${(plan.modules || []).map(m => `<span class="badge badge-info">VIP：${esc(m.name)}</span>`).join('')}
      </div>
      <div class="hint">以下套餐价格、权益模块与授权应用均只属于 <strong>${esc(selected.name)}（${esc(selected.product_code)}）</strong>，与其它授权程序互不影响。</div>
    </div>

    <div class="card">
      <div class="card-header"><h2>创建新的${esc(selected.name)}授权应用 ID</h2><span class="hint">一个账号可创建多个应用，分别绑定不同域名/IP</span></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px">
        <div>
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">${esc(selected.site_noun || '站点')}名称（可选）</label>
          <input id="lic-name" placeholder="例如：我的${esc(selected.name)}主站" maxlength="60" />
        </div>
        <div>
          <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">绑定域名或 IP 地址 <span style="color:#dc2626">*</span></label>
          <input id="lic-domain" placeholder="例如：blog.example.com 或 1.2.3.4" maxlength="253" required />
        </div>
      </div>
      <div style="margin-top:10px;padding:10px 12px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;font-size:12.5px;color:#9a3412;line-height:1.7">
        <strong>绑定规则提醒：</strong>该应用 ID 专属于<strong>「${esc(selected.name)}」</strong>项目。创建后 <strong>应用 ID 与此域名/IP 唯一绑定</strong>，不能拿到其它域名或其它软件项目上使用；同一项目内同一域名/IP 也不能重复绑定。不同软件项目之间的授权互不通用。
      </div>
      <div class="form-inline" style="margin-top:14px">
        <button class="btn" id="btnCreateLicense" onclick="createLicenseApp()">生成「${esc(selected.name)}」应用 ID 与授权码</button>
        <span class="hint">生成后把授权码粘贴到${esc(selected.name)}后台「${esc(selected.admin_entry || '授权设置')}」即可。</span>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2>我的「${esc(selected.name)}」授权应用（${allForSelected.length}）</h2><span class="hint">仅显示当前所选程序的授权 · 授权码请妥善保管</span></div>
      <div style="display:flex;flex-direction:column;gap:14px">
        ${allForSelected.map(rec => `
          <div class="card" style="margin:0;box-shadow:none;border-color:${rec.status !== 'ACTIVE' ? '#e2e8f0' : (rec.is_vip ? '#86efac' : '#cbd5e1')};background:${rec.status !== 'ACTIVE' ? '#f8fafc' : '#fff'}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:10px">
              <div>
                <div style="font-size:16px;font-weight:700">${esc(rec.app_name || rec.domain)} ${licenseStatusPill(rec)}</div>
                <div style="margin-top:6px;font-size:13px;color:#475569"><span class="badge badge-info" style="font-size:10px">${esc(rec.product_name || selected.name)}</span> 绑定域名/IP：<strong class="mono">${esc(rec.domain)}</strong>（${rec.target_type === 'IP' ? 'IP 地址' : '域名'}） · 应用 ID：<code style="font-weight:700;color:#1d4ed8">${esc(rec.app_id)}</code></div>
              </div>
              <div style="font-size:12px;color:#64748b">创建于 ${fmtTime(rec.created_at)}${rec.last_verified_at ? '<br>最近站点验证：' + fmtTime(rec.last_verified_at) : ''}</div>
            </div>

            <div style="margin-top:12px;padding:10px 12px;background:#f8fafc;border-radius:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              <span style="font-size:12.5px;color:#64748b">授权码：</span>
              <code class="mono" id="lic-key-${esc(rec.auth_id)}" data-key="${esc(rec.license_key)}" data-shown="1" style="font-size:14px;font-weight:700;letter-spacing:.5px">${esc(rec.license_key)}</code>
              <button class="btn btn-sm btn-outline" onclick="copyLicenseKey('${esc(rec.license_key)}')">复制授权码</button>
              <button class="btn btn-sm btn-ghost" onclick="toggleLicenseKey('${esc(rec.auth_id)}')">显示 / 隐藏</button>
            </div>

            <div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap">
              <span class="badge badge-ok">${esc(selected.site_noun || '基础')}基础功能 ✓</span>
              ${Object.entries(rec.modules || {}).map(([k, v]) => `<span class="badge ${v ? 'badge-ok' : 'badge-neutral'}">${esc(productModuleLabel(selected, k))} ${v ? '✓' : '🔒'}</span>`).join('')}
            </div>

            <div class="form-inline" style="margin-top:14px">
              ${rec.status === 'ACTIVE' && !rec.is_vip ? `<button class="btn btn-sm" style="background:linear-gradient(135deg,#ec4899,#8b5cf6);border:none" onclick="openLicenseCheckout('${esc(rec.auth_id)}')">开通 VIP · ${esc(selected.price)} ${esc(selected.currency)} 解锁全部</button>` : ''}
              ${rec.status === 'ACTIVE' && rec.is_vip ? `<span class="badge badge-ok">已开通 VIP，全部增值模块已解锁</span>` : ''}
              ${rec.status === 'ACTIVE' ? `<button class="btn btn-sm btn-outline" onclick="revokeLicenseApp('${esc(rec.auth_id)}','${esc(rec.domain)}')">解绑并注销该授权</button>` : `<span class="hint">域名已释放，可在本项目下重新创建新授权</span>`}
            </div>
          </div>`).join('') || `<p class="hint">你在「${esc(selected.name)}」下还没有创建授权应用。在上方填写域名或 IP 并点击生成按钮即可创建第一个。</p>`}
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2>我的支付订单（${esc(selected.name)}）</h2><span class="hint">支持支付宝当面付、PayPal、Stripe Checkout</span></div>
      ${ordersForSelected.length ? `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px">
        <thead><tr style="text-align:left;color:#64748b;border-bottom:1px solid #e2e8f0">
          <th style="padding:8px 6px">商户订单号</th><th style="padding:8px 6px">绑定域名</th><th style="padding:8px 6px">支付通道</th><th style="padding:8px 6px">金额</th><th style="padding:8px 6px">状态</th><th style="padding:8px 6px">创建时间</th><th style="padding:8px 6px">操作</th>
        </tr></thead>
        <tbody>${ordersForSelected.map(o => `<tr style="border-bottom:1px solid #f1f5f9">
          <td class="mono" style="padding:8px 6px">${esc(o.out_trade_no)}</td>
          <td class="mono" style="padding:8px 6px">${esc(o.domain || '-')}</td>
          <td style="padding:8px 6px">${esc(o.channel_name || o.channel)}</td>
          <td style="padding:8px 6px;font-weight:700">${esc(o.amount)} ${esc(o.currency)}</td>
          <td style="padding:8px 6px">${paymentStatusBadge(o.status)}</td>
          <td style="padding:8px 6px;color:#64748b">${fmtTime(o.created_at)}</td>
          <td style="padding:8px 6px">${o.status === 'PENDING' ? `<button class="btn btn-sm btn-outline" onclick="continuePendingOrder('${esc(o.out_trade_no)}')">继续支付</button>` : (o.provider_trade_no ? `<span class="mono hint">${esc(String(o.provider_trade_no).slice(0, 22))}</span>` : '-')}</td>
        </tr>`).join('')}</tbody></table></div>` : '<p class="hint">当前项目暂无支付订单。</p>'}
    </div>

    <div class="card">
      <div class="card-header"><h2>如何绑定到「${esc(selected.name)}」程序？</h2></div>
      <ol style="margin:0;padding-left:20px;line-height:2;font-size:13.5px;color:#334155">
        ${(selected.guide_steps || []).map((s, i) => `<li>${esc(s).replace(/license_key/g, '<code>license_key</code>').replace(/(系统与成员 → 授权绑定)/g, '<strong>$1</strong>')}</li>`).join('')}
      </ol>
    </div>`;
}

async function createLicenseApp() {
  const name = (document.getElementById('lic-name')?.value || '').trim();
  const domain = (document.getElementById('lic-domain')?.value || '').trim();
  if (!state.selectedProductCode) { toast('请先选择授权程序', true); return; }
  if (!domain) { toast('请填写本应用要绑定的域名或 IP 地址', true); document.getElementById('lic-domain')?.focus(); return; }
  const btn = document.getElementById('btnCreateLicense');
  if (btn) { btn.disabled = true; btn.textContent = '正在生成...'; }
  try {
    const rec = await api('POST', '/api/v1/licenses', { name, domain, product_code: state.selectedProductCode });
    toast(`授权应用创建成功！应用 ID：${rec.app_id}（${rec.product_name || ''}）`);
    await refreshAll();
    switchView('licenses', false);
  } catch (e) {
    toast(e.message || '创建授权失败', true);
  } finally {
    const p = (state.licenseProducts || []).find(x => x.product_code === state.selectedProductCode);
    if (btn) { btn.disabled = false; btn.textContent = `生成「${p ? p.name : ''}」应用 ID 与授权码`; }
  }
}

function stopCheckoutTimer() {
  if (state.checkout && state.checkout.timer) { clearInterval(state.checkout.timer); state.checkout.timer = null; }
}

function closeCheckoutModal() {
  stopCheckoutTimer();
  state.checkout = null;
  const root = document.getElementById('checkout-modal-root');
  if (root) root.innerHTML = '';
}

function openLicenseCheckout(authId) {
  const rec = (state.licenses || []).find(x => x.auth_id === authId);
  if (!rec) { toast('未找到该授权记录，请刷新后重试', true); return; }
  const channels = (state.paymentChannelsInfo?.channels || []).filter(c => c.available);
  stopCheckoutTimer();
  state.checkout = {
    bizType: 'license',
    authId, rec,
    step: 'select',
    channel: channels[0]?.channel || '',
    order: null,
    timer: null
  };
  renderCheckoutModal();
}

function openMembershipCheckout(levelCode) {
  const pInfo = state.planInfo;
  const scope = state.scopeAppId;
  const plan = pInfo?.plans?.find(p => p.level_code === levelCode) || null;
  if (plan && !plan.enabled) { toast('该套餐暂未开放购买，请联系管理员', true); return; }
  const channels = (state.paymentChannelsInfo?.channels || []).filter(c => c.available);
  stopCheckoutTimer();
  state.checkout = {
    bizType: 'membership',
    levelCode, scopeAppId: scope,
    scopeName: pInfo?.scope_name || scopeAppName(scope),
    plan: plan || { name: levelLabel(levelCode), price: '', paypal_price: '', stripe_price: '' },
    step: 'select',
    channel: channels[0]?.channel || '',
    order: null,
    timer: null
  };
  renderCheckoutModal();
}

function ckChannelPriceLabel(ck, c) {
  if (ck.bizType === 'membership') {
    const p = ck.plan || {};
    if (c.channel === 'ALIPAY_F2F') return `${p.price} ${c.currency || 'CNY'}`;
    if (c.channel === 'PAYPAL') return `${p.paypal_price} ${c.currency || 'USD'}`;
    return `${p.stripe_price} ${c.currency || ''}`;
  }
  return c.price_is_product ? `${ck.rec?.vip_price ?? productPriceOf(ck.rec || {})} ${ck.rec?.currency || 'CNY'}` : `${c.price} ${c.currency}`;
}

function renderCheckoutModal() {
  const root = document.getElementById('checkout-modal-root');
  if (!root || !state.checkout) return;
  const ck = state.checkout;
  const isMem = ck.bizType === 'membership';
  const rec = ck.rec || {};
  const productName = isMem ? (ck.plan?.name || levelLabel(ck.levelCode)) : (rec.product_name || '当前项目');
  let body = '';

  if (ck.step === 'select') {
    const chs = (state.paymentChannelsInfo?.channels || []).filter(c => c.available);
    body = `
      ${isMem
        ? `<div style="font-size:13px;color:#64748b;margin-bottom:14px;line-height:1.8">当前购买范围：<strong style="color:#1d4ed8">${esc(ck.scopeName)}</strong>（应用 ID <code class="mono">${esc(ck.scopeAppId)}</code>）<br/>购买套餐：<strong>${esc(productName)}</strong> · 仅在本范围生效，支付成功后自动开通对应权益</div>`
        : `<div style="font-size:13px;color:#64748b;margin-bottom:14px">为 <strong>${esc(rec.domain || '')}</strong>（应用 ID <code class="mono">${esc(rec.app_id || '')}</code>）开通「${esc(productName)}」VIP 全功能授权</div>`}
      ${chs.length ? `<div style="display:flex;flex-direction:column;gap:10px">
        ${chs.map(c => {
          const active = ck.channel === c.channel;
          return `<label style="display:flex;align-items:center;gap:12px;padding:13px 14px;border:1.5px solid ${active ? '#4f46e5' : '#e2e8f0'};background:${active ? '#f5f7ff' : '#fff'};border-radius:10px;cursor:pointer" onclick="selectCheckoutChannel('${esc(c.channel)}')">
            <input type="radio" name="pay-channel" value="${esc(c.channel)}" ${active ? 'checked' : ''} onchange="selectCheckoutChannel('${esc(c.channel)}')" />
            <div style="width:36px;height:36px;border-radius:8px;background:${esc(c.brand_color || '#334155')};color:#fff;font-weight:800;font-size:17px;display:flex;align-items:center;justify-content:center">${esc(c.brand || '¥')}</div>
            <div style="flex:1">
              <div style="font-weight:700;font-size:14px;color:#0f172a">${esc(c.name)} <span style="font-size:11.5px;font-weight:500;color:#64748b;margin-left:4px">${esc(c.mode_label || '')}</span></div>
              <div style="font-size:12px;color:#64748b;margin-top:2px">${esc(c.description || '')}</div>
            </div>
            <div style="font-weight:800;font-size:15px;color:#0f172a;white-space:nowrap">${esc(ckChannelPriceLabel(ck, c))}</div>
          </label>`;
        }).join('')}
      </div>` : `<div style="padding:14px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;color:#9a3412;font-size:13px;line-height:1.8">
          <b>暂未开启在线支付通道</b>（系统不提供模拟测试支付）。<br/>
          您可以选择：<br/>
          ① 联系管理员到后台「支付通道设置」启用支付宝当面付、PayPal 或 Stripe 后重新购买；<br/>
          ② 联系管理员到后台「前台普通用户 → 调整会员等级」为您手动开通会员（立即享有对应权益）。
        </div>`}
      <div style="margin-top:20px;display:flex;justify-content:flex-end;gap:10px">
        <button class="btn btn-outline" onclick="closeCheckoutModal()">取消</button>
        <button class="btn" id="btn-submit-checkout" ${!ck.channel ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''} onclick="submitCheckout()">确认支付${isMem ? '并开通会员' : '并开通 VIP'}</button>
      </div>`;
  } else if (ck.step === 'paying' && ck.order) {
    const o = ck.order;
    const isQr = Boolean(o.qr_code);
    body = `
      <div style="text-align:center">
        <div style="font-size:13px;color:#64748b">支付通道：<strong>${esc(o.channel_name || '')}</strong> · ${o.is_membership_order ? '开通范围' : '绑定站点'}：<strong>${esc(o.scope_name || o.domain || ck.scopeName || rec.domain || '')}</strong></div>
        <div style="font-size:26px;font-weight:800;color:#0f172a;margin:8px 0 4px">${esc(o.amount)} <span style="font-size:14px;font-weight:600;color:#64748b">${esc(o.currency)}</span></div>
        <div class="mono" style="font-size:12px;color:#64748b">商户订单号：${esc(o.out_trade_no)}</div>
        ${isQr ? `<div id="checkout-qr-box" style="margin:18px auto 10px;width:236px;height:236px;padding:8px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;display:flex;align-items:center;justify-content:center"></div>
          <div style="font-size:13px;color:#334155;font-weight:600">请打开 <strong style="color:#1677ff">支付宝 App</strong> 「扫一扫」付款</div>` : ''}
        ${!isQr && o.approval_url ? `<div style="margin:20px 0;padding:18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px">
          <div style="font-size:13.5px;color:#334155;margin-bottom:14px;line-height:1.7">点击下方按钮前往 <strong>${esc(o.channel_name)}</strong> 安全收银台完成付款。<br>支付完成后页面会自动跳回，本窗口也会自动检测到账状态。</div>
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
            <button class="btn" onclick="location.href='${esc(o.approval_url)}'">当前窗口前往支付</button>
            <a class="btn btn-outline" href="${esc(o.approval_url)}" target="_blank" rel="noopener">在新标签页打开支付页 ↗</a>
          </div>
        </div>` : ''}
        <div id="checkout-status-line" class="hint" style="margin-top:12px;color:#64748b">等待支付完成，系统每 4 秒自动查询一次到账状态...</div>
        <div style="margin-top:18px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
          <button class="btn btn-sm" onclick="syncCheckoutNow(false)">我已完成支付，立即查询</button>
          <button class="btn btn-sm btn-outline" onclick="changeCheckoutMethod()">更换支付方式</button>
          <button class="btn btn-sm btn-ghost" onclick="closeCheckoutModal()">稍后支付</button>
        </div>
      </div>`;
  } else if (ck.step === 'success') {
    body = `
      <div style="text-align:center;padding:14px 0">
        <div style="width:64px;height:64px;border-radius:50%;background:#dcfce7;color:#16a34a;font-size:34px;font-weight:800;display:flex;align-items:center;justify-content:center;margin:0 auto 16px">✓</div>
        ${isMem
          ? `<h3 style="margin:0 0 8px;font-size:19px;color:#0f172a">支付成功，会员已开通！</h3>
             <p class="hint" style="line-height:1.8">「${esc(ck.order?.scope_name || ck.scopeName)}」会员等级已升级为 <b>${esc(ck.order?.level_name || productName)}</b>，对应会员权益已实时生效（不影响其他应用身份）。</p>`
          : `<h3 style="margin:0 0 8px;font-size:19px;color:#0f172a">支付成功，VIP 全功能已开通！</h3>
             <p class="hint" style="line-height:1.8">「${esc(productName)}」授权应用（${esc(rec.domain || '')}）的小说、影视、支付、下载等全部增值模块已解锁。<br>请回到软件后台「${esc((state.licenseProducts.find(p => p.product_code === rec.product_code)?.admin_entry) || '授权设置')}」点击同步用户中心权益。</p>`}
        <div style="margin-top:20px"><button class="btn" onclick="closeCheckoutModal();refreshAll()">完成</button></div>
      </div>`;
  }

  root.innerHTML = `
    <div style="position:fixed;inset:0;background:rgba(15,23,42,.48);backdrop-filter:blur(3px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px" onclick="if(event.target===this)closeCheckoutModal()">
      <div style="background:#fff;border-radius:16px;max-width:540px;width:100%;padding:22px 24px;box-shadow:0 20px 50px rgba(15,23,42,.25);max-height:92vh;overflow-y:auto">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
          <h3 style="margin:0;font-size:17px">${ck.step === 'select' ? (isMem ? '购买会员 · 选择正式支付方式' : '选择支付方式') : (ck.step === 'paying' ? '收银台付款（正式支付）' : '开通结果')}</h3>
          <button class="btn btn-ghost btn-sm" onclick="closeCheckoutModal()" aria-label="关闭">✕</button>
        </div>
        ${body}
      </div>
    </div>`;

  if (ck.step === 'paying' && ck.order) {
    if (ck.order.qr_code) {
      const box = document.getElementById('checkout-qr-box');
      if (box && typeof qrcode === 'function') {
        try {
          const qr = qrcode(0, 'M');
          qr.addData(ck.order.qr_code);
          qr.make();
          box.innerHTML = qr.createSvgTag(7, 10);
          const svg = box.querySelector('svg');
          if (svg) { svg.setAttribute('width', '218'); svg.setAttribute('height', '218'); svg.style.display = 'block'; }
        } catch {
          box.innerHTML = `<div style="font-size:12px;word-break:break-all;color:#64748b;padding:8px">${esc(ck.order.qr_code)}</div>`;
        }
      }
    }
    startCheckoutPolling();
  }
}

function productPriceOf(rec) {
  const p = (state.licenseProducts || []).find(x => x.product_code === (rec.product_code || 'hyblog'));
  return p ? p.price : 99;
}

function selectCheckoutChannel(ch) {
  if (!state.checkout) return;
  state.checkout.channel = ch;
  renderCheckoutModal();
}

async function submitCheckout() {
  const ck = state.checkout;
  if (!ck) return;
  const channel = ck.channel;
  if (!channel || channel === 'DEV_SIM') { toast('请选择正式支付通道', true); return; }
  const isMem = ck.bizType === 'membership';
  const btn = document.getElementById('btn-submit-checkout');
  if (btn) { btn.disabled = true; btn.textContent = '正在创建支付订单...'; }
  try {
    const res = isMem
      ? await api('POST', '/api/v1/payments/membership-checkout', { level_code: ck.levelCode, app_id: ck.scopeAppId, channel })
      : await api('POST', `/api/v1/licenses/${encodeURIComponent(ck.authId)}/checkout`, { channel });
    if (res.already_vip) {
      closeCheckoutModal();
      toast(res.message || '该应用已是 VIP');
      await refreshAll();
      return;
    }
    if (res.order?.status === 'PAID') {
      ck.step = 'success';
      renderCheckoutModal();
      await refreshAll();
      toast(isMem ? '会员开通成功！' : 'VIP 开通成功！');
      return;
    }
    ck.step = 'paying';
    ck.order = res.order;
    renderCheckoutModal();
  } catch (e) {
    toast(e.message || '创建支付订单失败', true);
    if (btn) { btn.disabled = false; btn.textContent = isMem ? '确认支付并开通会员' : '确认支付并开通 VIP'; }
  }
}

function startCheckoutPolling() {
  stopCheckoutTimer();
  if (!state.checkout) return;
  state.checkout.timer = setInterval(() => { syncCheckoutNow(true); }, 4000);
}

async function syncCheckoutNow(silent = true) {
  const ck = state.checkout;
  if (!ck || !ck.order || ck.step !== 'paying') return;
  try {
    const res = await api('POST', `/api/v1/payments/orders/${encodeURIComponent(ck.order.out_trade_no)}/sync`, {});
    ck.order = res.order;
    if (res.paid || ck.order.status === 'PAID') {
      stopCheckoutTimer();
      ck.step = 'success';
      renderCheckoutModal();
      toast(ck.bizType === 'membership' ? '已确认到账，会员等级与权益已生效！' : '已确认到账，VIP 全模块已解锁！');
      await refreshAll();
      return;
    }
    const line = document.getElementById('checkout-status-line');
    if (line) line.textContent = ck.order.last_message || '尚未检测到到账，付款后系统会自动确认';
    if (!silent && res.order) toast(ck.order.last_message || '暂未查询到支付成功，请稍后再试');
  } catch (e) {
    if (!silent) toast(e.message || '查询支付状态失败', true);
  }
}

function changeCheckoutMethod() {
  if (!state.checkout) return;
  stopCheckoutTimer();
  state.checkout.step = 'select';
  state.checkout.order = null;
  renderCheckoutModal();
}

async function continuePendingOrder(outTradeNo) {
  const o = (state.paymentOrders || []).find(x => x.out_trade_no === outTradeNo);
  if (!o) return;
  if (o.is_membership_order || o.product_code === 'MEMBERSHIP') {
    stopCheckoutTimer();
    state.checkout = {
      bizType: 'membership', levelCode: o.level_code || o.plan_code, scopeAppId: o.app_id,
      scopeName: o.scope_name || scopeAppName(o.app_id),
      plan: { name: o.level_name || o.level_code }, step: 'paying', channel: o.channel, order: o, timer: null
    };
    renderCheckoutModal();
    return;
  }
  const rec = (state.licenses || []).find(x => x.auth_id === o.auth_id);
  if (!rec) { toast('未找到该订单对应的授权应用', true); return; }
  state.checkout = { bizType: 'license', authId: o.auth_id, rec, step: 'paying', channel: o.channel, order: o, timer: null };
  renderCheckoutModal();
}

async function revokeLicenseApp(authId, domain) {
  if (!confirm(`确定解绑并注销绑定在「${domain}」上的授权应用吗？\n\n注销后使用该授权码的程序会立即失去 VIP/绑定权限，同时该域名在当前授权项目下将被释放可用于创建新授权。`)) return;
  try {
    await api('POST', `/api/v1/licenses/${encodeURIComponent(authId)}/revoke`, {});
    toast('授权已注销解绑');
    await refreshAll();
    switchView('licenses', false);
  } catch (e) {
    toast(e.message || '解绑失败', true);
  }
}

function toggleLicenseKey(authId) {
  const el = document.getElementById('lic-key-' + authId);
  if (!el) return;
  const k = el.getAttribute('data-key');
  el.textContent = el.textContent === k ? k.slice(0, 7) + '••••••••' + k.slice(-4) : k;
}

async function copyLicenseKey(key) {
  try {
    await navigator.clipboard.writeText(key);
    toast('授权码已复制到剪贴板');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = key; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('授权码已复制'); } catch { toast('复制失败，请手动选择复制：' + key, true); }
    document.body.removeChild(ta);
  }
}
