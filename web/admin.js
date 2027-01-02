// UserCenter 后台管理控制台前端（仅使用后台管理员令牌 uc_admin_token，与前台 uc_token 完全隔离）
let ADMIN_BASE = (window.__UC_BOOTSTRAP__ && window.__UC_BOOTSTRAP__.adminBase) || '/admin';
const adminState = {
  token: localStorage.getItem('uc_admin_token') || '',
  admin: null,
  dash: null,
  entryCfg: null,
  levels: [],
  summary: null,
  apps: [],
  admins: [],
  users: [],
  messages: [],
  events: [],
  audits: [],
  reports: [],
  releases: [],
  selectedAppId: '',
  matrix: null,
  appUsers: [],
  createdApp: null,
  rotatedResult: null,
  bindResult: null,
  reportResult: null,
  userEntResult: null,
  eventTab: 'events',
  currentView: 'dashboard',
  paymentConfig: null,
  paymentOrders: [],
  payOrderFilter: { status: '', channel: '' },
  licenseProducts: [],
  editingProductCode: '',
  showProductForm: false
};

const ADMIN_VIEWS = ['dashboard', 'overview', 'apps', 'appMember', 'report', 'users', 'admins', 'outbox', 'events', 'paymentSettings', 'paymentOrders', 'licenseProducts', 'messageChannels', 'settings', 'updater'];

function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtTime(s) { return s ? String(s).replace('T', ' ').replace(/\.\d+Z$/, ' UTC').slice(0, 19) : '-'; }
function levelLabel(code) {
  const l = adminState.levels.find(x => x.code === code);
  return l ? l.name : code;
}
function levelBadge(code) {
  const cls = code === 'LIFETIME' ? 'badge-warn' : code === 'YEARLY' ? 'badge-info' : code === 'MONTHLY' ? 'badge-ok' : 'badge-neutral';
  return `<span class="badge ${cls}">${esc(code)}</span>`;
}
function statusBadge(status) {
  const map = { DELIVERED: 'badge-ok', ACTIVE: 'badge-ok', APPROVED: 'badge-ok', ACCEPTED: 'badge-ok', PAID: 'badge-ok', CLOSED: 'badge-neutral', BLOCKED: 'badge-warn', SUSPENDED: 'badge-warn', PENDING: 'badge-warn', PARTIAL_ACCEPTED: 'badge-warn', REVIEW: 'badge-info', DRAFT: 'badge-info', DEV: 'badge-info', REJECTED: 'badge-danger', FAILED: 'badge-danger' };
  return `<span class="badge ${map[status] || 'badge-info'}">${esc(status)}</span>`;
}

function toast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.add('hidden'), 7000);
}

async function adminApi(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (adminState.token) headers['Authorization'] = 'Bearer ' + adminState.token;
  const url = path.startsWith('/api/admin/') ? (ADMIN_BASE + path) : path;
  const res = await fetch(url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || `HTTP ${res.status}`);
    err.code = data.error?.code;
    err.status = res.status;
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
async function signedAppFetch(clientId, secret, method, pathWithQuery, body) {
  const pathOnly = pathWithQuery.split('?')[0];
  const timestamp = String(Date.now());
  const nonce = crypto.randomUUID();
  const bodyText = body !== undefined ? JSON.stringify(body) : '';
  const canonical = [method.toUpperCase(), pathOnly, timestamp, nonce, await sha256Hex(bodyText)].join('\n');
  const signature = await hmacHex(secret, canonical);
  const res = await fetch(pathWithQuery, {
    method, body: body !== undefined ? bodyText : undefined,
    headers: { 'Content-Type': 'application/json', 'X-Client-Id': clientId, 'X-Timestamp': timestamp, 'X-Nonce': nonce, 'X-Signature': signature }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  return data;
}

async function copyAdminText(text) {
  try { await navigator.clipboard.writeText(text); toast('已复制：' + text); }
  catch { toast('请手动复制：' + text); }
}

async function adminLogout() {
  try { await adminApi('POST', '/api/admin/auth/logout', {}); } catch {}
  adminState.token = ''; adminState.admin = null;
  localStorage.removeItem('uc_admin_token');
  location.href = ADMIN_BASE + '/login';
}

function renderAdminHeader() {
  const a = adminState.admin;
  if (!a) return;
  document.getElementById('admin-user-area').innerHTML = `
    <div class="user-chip" style="cursor:default">
      <span class="avatar" style="background:linear-gradient(135deg,#4f46e5,#7c3aed)">${esc(a.display_name.slice(0, 1))}</span>
      <div>
        <div class="user-chip-name">${esc(a.display_name)}</div>
        <div style="font-size:10px;color:#64748b" class="mono">${esc(a.admin_id)} · ${esc(a.role)}</div>
      </div>
    </div>`;
  document.getElementById('sidebar-admin-info').innerHTML = `后台管理 ID：<b class="mono" style="color:#fff">${esc(a.admin_id)}</b><br/>角色：<span class="role-pill role-${esc(a.role)}" style="margin-left:4px">${esc(a.role)}</span>`;
  const isSuper = a.role === 'SUPER_ADMIN';
  document.querySelectorAll('[data-super-only]').forEach(el => { el.style.display = isSuper ? '' : 'none'; });
  document.querySelectorAll('[data-super-group]').forEach(el => { el.style.display = isSuper ? '' : 'none'; });
}

function switchAdminView(name, updateUrl = true) {
  if (!ADMIN_VIEWS.includes(name)) name = 'dashboard';
  adminState.currentView = name;
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + name));
  if (updateUrl) history.replaceState({}, '', name === 'dashboard' ? ADMIN_BASE : (ADMIN_BASE + '?view=' + encodeURIComponent(name)));
  renderAdminView(name);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderAdminView(name) {
  ({
    dashboard: renderDashboard, overview: renderOverview, apps: renderApps, appMember: renderAppMember, report: renderReport,
    users: renderUsers, admins: renderAdmins, outbox: renderOutbox, events: renderEvents,
    paymentSettings: renderAdminPaymentSettings, paymentOrders: renderAdminPaymentOrders, licenseProducts: renderAdminLicenseProducts,
    settings: renderEntrySettings, updater: renderUpdaterView, messageChannels: renderMessageChannels
  }[name] || renderDashboard)();
}

async function loadSelectedAppDetails() {
  adminState.matrix = null; adminState.appUsers = [];
  if (!adminState.selectedAppId) return;
  try {
    const [matrix, users] = await Promise.all([
      adminApi('GET', `/api/admin/apps/${adminState.selectedAppId}/entitlement-matrix`),
      adminApi('GET', `/api/admin/apps/${adminState.selectedAppId}/users`)
    ]);
    adminState.matrix = matrix;
    adminState.appUsers = users;
  } catch (e) { toast(e.message, true); }
}

async function refreshAdminAll() {
  try {
    const results = await Promise.all([
      adminApi('GET', '/api/v1/summary'),
      adminApi('GET', '/api/v1/membership-levels'),
      adminApi('GET', '/api/admin/apps'),
      adminApi('GET', '/api/admin/admins'),
      adminApi('GET', '/api/admin/users'),
      adminApi('GET', '/api/v1/messages'),
      adminApi('GET', '/api/v1/events'),
      adminApi('GET', '/api/v1/audit-logs'),
      adminApi('GET', '/open/entitlement-reports'),
      adminApi('GET', '/open/entitlement-releases')
    ]);
    adminState.dash = await adminApi('GET', '/api/admin/dashboard').catch(() => null);
    [adminState.summary, adminState.levels, adminState.apps, adminState.admins, adminState.users,
      adminState.messages, adminState.events, adminState.audits, adminState.reports, adminState.releases] = results;

    if (!adminState.selectedAppId || !adminState.apps.some(a => a.app_id === adminState.selectedAppId)) {
      adminState.selectedAppId = adminState.apps[0]?.app_id || '';
    }
    await loadSelectedAppDetails();
    renderAdminHeader();
    if (adminState.admin?.role === 'SUPER_ADMIN' || ['paymentSettings', 'paymentOrders', 'licenseProducts'].includes(adminState.currentView)) {
      await loadPaymentAdminData();
    }
    renderAdminView(adminState.currentView);
  } catch (e) {
    if (e.status === 401) {
      localStorage.removeItem('uc_admin_token');
      location.href = ADMIN_BASE + '/login?return_to=' + encodeURIComponent(ADMIN_BASE);
      return;
    }
    toast('刷新失败：' + e.message, true);
  }
}

// ================= 后台总览 =================
function renderOverview() {
  const el = document.getElementById('view-overview');
  const s = adminState.summary || {};
  el.innerHTML = `
    <div class="hero-banner admin-hero">
      <div class="hero-meta">后台管理控制台 · realm=ADMIN · 会话校验与服务端吊销</div>
      <h1>应用、会员与权限治理后台</h1>
      <p>管理员创建应用时自动生成唯一 11 位数字应用 ID 并绑定后台管理 ID。应用 ID 不绑定会员等级：新用户注册、加入应用或 SSO 首次登录时自动纳入该应用会员体系，初始身份固定为免费用户（FREE）；付费会员身份按 (用户, 应用) 严格隔离。前台普通用户无法访问本后台的任何管理接口。</p>
      <div class="form-inline">
        <button class="btn btn-hero-light" onclick="switchAdminView('apps')">创建 / 管理应用</button>
        <button class="btn btn-hero-outline" onclick="switchAdminView('appMember')">配置应用会员与权益</button>
      </div>
    </div>
    <div class="grid grid-4" style="margin-bottom:20px">
      <div class="kpi-card"><div class="kpi-icon kpi-blue">▣</div><div><div class="kpi-num">${s.apps ?? 0}</div><div class="kpi-label">我可管理的应用</div></div></div>
      <div class="kpi-card"><div class="kpi-icon kpi-teal">◉</div><div><div class="kpi-num">${s.users ?? 0}</div><div class="kpi-label">前台普通用户总数</div></div></div>
      <div class="kpi-card"><div class="kpi-icon kpi-purple">⇄</div><div><div class="kpi-num">${s.app_registrations ?? 0}</div><div class="kpi-label">应用注册自动分配记录</div></div></div>
      <div class="kpi-card"><div class="kpi-icon kpi-amber">◎</div><div><div class="kpi-num">${s.pending_releases ?? 0}</div><div class="kpi-label">待审批权益发布申请</div></div></div>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-header"><h2>权限隔离与绑定规则</h2><span class="badge badge-ok">已启用</span></div>
        <div class="step-row"><span class="step-no">1</span><div class="step-body"><strong>双账号库与双登录入口</strong><span class="sub">普通用户存于 users，管理员存于 admins（后台管理 ID 形如 adm_...），密码与令牌互不通用</span></div></div>
        <div class="step-row"><span class="step-no">2</span><div class="step-body"><strong>11 位应用 ID + 绑定后台管理 ID</strong><span class="sub">创建应用生成 11 位数字 app_id，写入 owner_admin_id；普通管理员只能看到和管理绑定给自己的应用</span></div></div>
        <div class="step-row"><span class="step-no">3</span><div class="step-body"><strong>注册即分配应用会员与权益</strong><span class="sub">新用户注册该应用时自动创建该应用专属订阅（初始固定免费 FREE）并计算该应用权益，不影响其他应用</span></div></div>
      </div>
      <div class="card">
        <div class="card-header"><h2>最新领域事件</h2><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="switchAdminView('events')">全部事件</button></div>
        <div class="table-wrap"><table><thead><tr><th>事件</th><th>应用</th><th>时间</th></tr></thead><tbody>
          ${adminState.events.slice(0, 6).map(e => `<tr><td><code>${esc(e.event_type)}</code></td><td class="mono">${esc(e.app_id || '-')}</td><td class="mono">${fmtTime(e.occurred_at).slice(5, 16)}</td></tr>`).join('') || '<tr><td colspan="3">暂无事件</td></tr>'}
        </tbody></table></div>
      </div>
    </div>`;
}

// ================= 应用管理 =================
function renderApps() {
  const el = document.getElementById('view-apps');
  const isSuper = adminState.admin?.role === 'SUPER_ADMIN';
  el.innerHTML = `
    <div class="page-head"><div><h1>应用管理（11 位应用 ID 与后台管理 ID 绑定）</h1><p class="sub">仅后台管理员可创建应用；系统为每个应用生成唯一 11 位数字标识，并绑定负责管理的后台管理员（owner_admin_id）</p></div></div>

    ${adminState.createdApp ? `<div class="result-ok">
      <div class="card-header"><h2 style="color:#166534">✓ 应用创建成功（已初始化默认权益模板）</h2><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="adminState.createdApp=null;renderApps()">关闭</button></div>
      <div class="grid grid-2" style="margin-bottom:10px">
        <div>11 位应用 ID：<span class="app-id-badge">${esc(adminState.createdApp.app_id)}</span></div>
        <div>绑定后台管理 ID：<span class="admin-tag">${esc(adminState.createdApp.owner_admin_id)}</span></div>
        <div>DEV client_id：<code>${esc(adminState.createdApp.dev_client_id)}</code></div>
        <div>DEV client_secret：<code>${esc(adminState.createdApp.dev_client_secret)}</code></div>
      </div>
      <div class="hint">${esc(adminState.createdApp.warning)}</div>
      <div style="margin-top:10px" class="form-inline">
        <button class="btn" style="white-space:nowrap;padding:8px 14px;font-size:13px" onclick="submitAppReview('${esc(adminState.createdApp.app_id)}')">提交接入审核</button>
        <button class="btn btn-sm btn-outline" onclick="openAppMember('${esc(adminState.createdApp.app_id)}')">查看该应用会员与权益矩阵</button>
      </div>
    </div>` : ''}
    ${adminState.rotatedResult ? `<div class="result-info">
      <div class="card-header"><h2>密钥轮换完成（旧 client_id 已立即吊销）</h2><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="adminState.rotatedResult=null;renderApps()">关闭</button></div>
      <pre>${esc(JSON.stringify(adminState.rotatedResult, null, 2))}</pre>
    </div>` : ''}

    <div class="card">
      <div class="card-header"><h2>创建新应用</h2><span class="badge badge-info">仅管理员可创建 · 自动生成 11 位 ID</span></div>
      <div class="grid grid-3">
        <div class="form-row"><label>应用名称 *</label><input id="new-app-name" placeholder="例如：智能设计协作平台" /></div>
        <div class="form-row"><label>应用分类</label><input id="new-app-category" value="BUSINESS" /></div>
        <div class="form-row"><label>新用户初始会员身份（应用不绑定等级）</label>
          <input value="免费用户（FREE）· 付费会员在该应用内单独开通" disabled style="background:#f8fafc;color:#475569;cursor:default" />
        </div>
      </div>
      <div class="grid grid-2">
        <div class="form-row"><label>绑定后台管理 ID（owner_admin_id）${!isSuper ? '· 普通管理员固定绑定自己' : '· 超管可指定其他管理员'}</label>
          <select id="new-app-owner-admin" ${!isSuper ? 'disabled' : ''}>
            ${adminState.admins.map(a => `<option value="${esc(a.admin_id)}" ${a.admin_id === adminState.admin.admin_id ? 'selected' : ''}>${esc(a.display_name)} · ${esc(a.admin_id)}（${esc(a.login_name)} / ${esc(a.role)}）</option>`).join('')}
          </select>
        </div>
        <div class="form-row"><label>OIDC 回调白名单（英文逗号分隔多个精确 URL）</label><input id="new-app-uris" value="http://127.0.0.1:3000/demo-app" /></div>
      </div>
      <div class="form-row"><label>申请的授权 Scopes（空格分隔）</label><input id="new-app-scopes" value="openid profile entitlements:read messages:send entitlement:report:dev" /></div>
      <button class="btn" onclick="createAdminApp()">创建应用（生成 11 位 ID 并绑定管理员）</button>
    </div>

    <div class="card">
      <div class="card-header"><h2>我可管理的应用列表（${adminState.apps.length}）</h2><span class="hint">超级管理员见全部；普通后台管理员仅见 owner_admin_id 为自己的应用</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>应用与 11 位应用 ID</th><th>绑定后台管理 ID</th><th>新用户初始身份 / 人数</th><th>状态与凭证</th><th>管理操作</th></tr></thead>
        <tbody>${adminState.apps.map(a => {
          const devCred = (a.credentials || []).find(c => c.env === 'DEV');
          return `<tr>
            <td><strong style="font-size:14px">${esc(a.name)}</strong><br/>
              <span class="app-id-badge" style="margin-top:6px;font-size:14px">${esc(a.app_id)}</span>
              <button class="copy-btn" title="复制应用ID" onclick="copyAdminText('${esc(a.app_id)}')">复制</button>
            </td>
            <td><span class="admin-tag">${esc(a.owner_admin_id || '无主（仅超管）')}</span><br/>
              <span class="hint">${esc(a.owner_admin ? `${a.owner_admin.display_name}（${a.owner_admin.login_name}）` : (a.owner_admin_id ? '-' : '尚未绑定负责人'))}</span>
              ${(a.manager_admin_ids && a.manager_admin_ids.length) ? `<div class="hint" style="margin-top:3px">协同管理员：${a.manager_admin_ids.length} 人</div>` : ''}
              ${isSuper ? `<div class="form-inline" style="gap:4px;margin-top:6px"><select id="rebind-${esc(a.app_id)}" style="width:130px;padding:4px;font-size:11px">${adminState.admins.map(x => `<option value="${esc(x.admin_id)}" ${x.admin_id === a.owner_admin_id ? 'selected' : ''}>${esc(x.login_name)} (${esc(x.admin_id.slice(-4))})</option>`).join('')}</select><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="rebindAppAdmin('${esc(a.app_id)}')">改绑</button></div>` : ''}
            </td>
            <td>${levelBadge('FREE')}<br/><span class="hint">免费用户 · ${a.registered_user_count} 人已注册</span></td>
            <td>${statusBadge(a.status)}<br/><code style="font-size:11px">${esc(devCred?.client_id || '-')}</code><br/><span class="hint mono" style="font-size:10px">${esc(devCred?.dev_secret_plain || '(无明文)')}</span></td>
            <td><div class="form-inline" style="gap:6px;flex-wrap:wrap;max-width:360px">
              <button class="btn btn-sm btn-outline" onclick="openAppMember('${esc(a.app_id)}')">会员与权益</button>
              ${['DRAFT', 'DEV'].includes(a.status) ? `<button class="btn btn-sm btn-outline" onclick="submitAppReview('${esc(a.app_id)}')">提交审核</button>` : ''}
              ${a.status === 'REVIEW' ? `<button class="btn btn-sm" onclick="reviewAdminApp('${esc(a.app_id)}',true)">批准</button><button class="btn btn-sm btn-danger" onclick="reviewAdminApp('${esc(a.app_id)}',false)">驳回</button>` : ''}
              ${a.status === 'SUSPENDED'
                ? `<button class="btn btn-sm btn-outline" onclick="toggleAppStatus('${esc(a.app_id)}','ACTIVE')">启用上架</button>`
                : (a.status === 'ACTIVE' ? `<button class="btn btn-sm btn-outline" onclick="toggleAppStatus('${esc(a.app_id)}','SUSPENDED')">停用下架</button>` : '')}
              <button class="btn btn-sm btn-outline" style="color:#b45309;border-color:#fcd34d" onclick="${isSuper ? `openAppUnbindModal('${esc(a.app_id)}')` : `unbindSelfFromApp('${esc(a.app_id)}')`}">${isSuper ? '解除绑定' : '解除我的绑定'}</button>
              <button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="rotateAdminKey('${esc(a.app_id)}')">轮换 DEV 密钥</button>
              ${isSuper ? `<button class="btn btn-sm btn-danger" onclick="openAppDeleteModal('${esc(a.app_id)}')">删除应用</button>` : ''}
            </div></td></tr>`;
        }).join('') || '<tr><td colspan="5">暂无您名下绑定的应用（可在上方创建，或由超管改绑分配给您）</td></tr>'}</tbody>
      </table></div>
    </div>`;
}

async function createAdminApp() {
  try {
    const name = document.getElementById('new-app-name').value.trim();
    if (!name) { toast('请输入应用名称', true); return; }
    const uris = document.getElementById('new-app-uris').value.split(',').map(s => s.trim()).filter(Boolean);
    const scopes = document.getElementById('new-app-scopes').value.split(/\s+/).filter(Boolean);
    const body = {
      name, category: document.getElementById('new-app-category').value.trim() || 'BUSINESS',
      redirect_uris: uris, allowed_scopes: scopes,
      owner_admin_id: document.getElementById('new-app-owner-admin').value || adminState.admin.admin_id
    };
    const d = await adminApi('POST', '/api/admin/apps', body);
    adminState.createdApp = d;
    adminState.selectedAppId = d.app_id;
    toast(`应用创建成功！11 位应用 ID：${d.app_id}`);
    await refreshAdminAll();
    switchAdminView('apps');
  } catch (e) { toast(e.message, true); }
}

async function rebindAppAdmin(appId) {
  try {
    const owner = document.getElementById('rebind-' + appId).value;
    await adminApi('POST', `/api/admin/apps/${appId}/bind-admin`, { owner_admin_id: owner });
    toast('应用绑定的后台管理 ID 已更新'); await refreshAdminAll();
  } catch (e) { toast(e.message, true); }
}
async function submitAppReview(appId) {
  try { await adminApi('POST', `/api/admin/apps/${appId}/submit-review`, {}); toast('已提交接入审核'); await refreshAdminAll(); switchAdminView('apps'); }
  catch (e) { toast(e.message, true); }
}
async function reviewAdminApp(appId, approve) {
  try { await adminApi('POST', `/api/admin/apps/${appId}/review`, { approve }); toast(approve ? '审核通过，应用已激活 ACTIVE' : '已驳回至 DEV'); await refreshAdminAll(); switchAdminView('apps'); }
  catch (e) { toast(e.message, true); }
}
async function rotateAdminKey(appId) {
  try {
    const d = await adminApi('POST', `/api/admin/apps/${appId}/credentials/rotate`, { env: 'DEV' });
    adminState.rotatedResult = { app_id: appId, ...d };
    await refreshAdminAll(); renderApps();
  } catch (e) { toast(e.message, true); }
}

function closeAppActionModal() {
  document.getElementById('app-action-modal-root')?.remove();
}
function mountAppActionModal(innerHtml) {
  closeAppActionModal();
  const root = document.createElement('div');
  root.id = 'app-action-modal-root';
  root.innerHTML = `<div class="uc-modal-mask" onclick="if(event.target===this)closeAppActionModal()">
    <div class="uc-modal-card" style="max-width:560px">${innerHtml}</div>
  </div>`;
  document.body.appendChild(root);
}

window.toggleAppStatus = async function (appId, status) {
  const label = status === 'ACTIVE' ? '启用上架' : '停用下架';
  if (status !== 'ACTIVE' && !confirm(`确定${label}该应用（${appId}）吗？\n\n停用后前台公开目录不再展示该应用，普通用户不能新开通会员或授权；数据全部保留，可随时重新启用。`)) return;
  try {
    await adminApi('POST', `/api/admin/apps/${appId}/status`, { status });
    toast(`应用已${label}`);
    await refreshAdminAll();
    renderApps();
  } catch (e) { toast('操作失败：' + e.message, true); }
};

window.unbindSelfFromApp = async function (appId) {
  if (!confirm('确定解除您本人与该应用的绑定关系吗？\n\n解除后您将不再是该应用的管理员（超级管理员仍可管理并重新改绑），应用与用户数据不会被删除。')) return;
  try {
    await adminApi('POST', `/api/admin/apps/${appId}/unbind-admin`, {});
    toast('已解除您与该应用的绑定');
    await refreshAdminAll();
    renderApps();
  } catch (e) { toast('解除失败：' + e.message, true); }
};

window.openAppUnbindModal = function (appId) {
  const a = adminState.apps.find(x => x.app_id === appId);
  if (!a) return;
  const candidates = [];
  if (a.owner_admin_id) candidates.push({ id: a.owner_admin_id, label: `负责人（owner）：${a.owner_admin?.display_name || ''}（${a.owner_admin_id}）` });
  for (const mid of (a.manager_admin_ids || [])) {
    const adm = adminState.admins.find(x => x.admin_id === mid);
    candidates.push({ id: mid, label: `协同管理员（manager）：${adm?.display_name || ''}（${mid}）` });
  }
  mountAppActionModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
      <h2 style="margin:0;font-size:18px">解除应用管理员绑定</h2>
      <button class="btn btn-outline btn-sm" onclick="closeAppActionModal()">关闭 ✕</button>
    </div>
    <div style="padding:10px 12px;background:#f8fafc;border-radius:8px;margin-bottom:14px;font-size:13px">应用：<b>${esc(a.name)}</b> <span class="app-id-badge">${esc(a.app_id)}</span></div>
    ${candidates.length ? `<div style="display:flex;flex-direction:column;gap:8px;margin-bottom:14px">
      ${candidates.map((c, i) => `<label style="display:flex;align-items:center;gap:8px;padding:10px;border:1px solid #e2e8f0;border-radius:8px;cursor:pointer;font-size:13px"><input type="radio" name="unbind-admin-target" value="${esc(c.id)}" ${i === 0 ? 'checked' : ''}/> ${esc(c.label)}</label>`).join('')}
    </div>` : '<p class="hint">当前应用尚未绑定任何管理员。</p>'}
    <p class="hint" style="margin-bottom:14px">解除负责人绑定后，应用负责人将变为「无主托管」，超级管理员仍可正常管理并随时改绑；不会删除任何用户或业务数据。若需从应用移除某个普通用户的会员身份，请到左侧「应用会员与权益」用户列表点击「解除绑定」。</p>
    <div style="display:flex;justify-content:flex-end;gap:10px">
      <button class="btn btn-outline" onclick="closeAppActionModal()">取消</button>
      <button class="btn" ${!candidates.length ? 'disabled' : ''} onclick="submitUnbindAdmin('${esc(a.app_id)}')">确认解除绑定</button>
    </div>`);
};

window.submitUnbindAdmin = async function (appId) {
  const sel = document.querySelector('input[name="unbind-admin-target"]:checked');
  if (!sel) { toast('请选择要解除绑定的管理员', true); return; }
  try {
    await adminApi('POST', `/api/admin/apps/${appId}/unbind-admin`, { admin_id: sel.value });
    closeAppActionModal();
    toast('已解除该管理员与应用的绑定');
    await refreshAdminAll();
    renderApps();
  } catch (e) { toast('解除失败：' + e.message, true); }
};

window.openAppDeleteModal = function (appId) {
  const a = adminState.apps.find(x => x.app_id === appId);
  if (!a) return;
  mountAppActionModal(`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
      <h2 style="margin:0;font-size:18px;color:#dc2626">删除应用</h2>
      <button class="btn btn-outline btn-sm" onclick="closeAppActionModal()">关闭 ✕</button>
    </div>
    <div style="padding:12px;background:#fef2f2;border:1px solid #fecaca;border-radius:10px;color:#991b1b;font-size:13px;line-height:1.8;margin-bottom:14px">
      <b>警告：彻底删除不可恢复！</b><br/>
      应用「${esc(a.name)}」（${esc(a.app_id)}）当前有 <b>${a.registered_user_count}</b> 个注册用户记录。<br/>
      彻底删除将同时清除：应用接入密钥、用户加入关系、本应用范围内的会员订阅与事件、应用专属权益定义与绑定、站点授权码记录、OAuth 令牌。历史支付订单账目会保留用于对账。
    </div>
    <div class="form-row" style="margin-bottom:14px">
      <label style="font-weight:600;font-size:13px">请输入 11 位应用 ID <code class="mono">${esc(a.app_id)}</code> 确认删除：</label>
      <input id="del-app-confirm-input" class="mono" placeholder="输入完整的 11 位数字应用 ID" style="width:100%" />
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <button class="btn btn-outline" onclick="softDeleteApp('${esc(a.app_id)}')" title="仅停用下架并保留全部数据">仅停用下架（保留数据）</button>
      <div style="display:flex;gap:10px">
        <button class="btn btn-outline" onclick="closeAppActionModal()">取消</button>
        <button class="btn btn-danger" id="btn-hard-del-app" onclick="hardDeleteApp('${esc(a.app_id)}')">彻底删除应用</button>
      </div>
    </div>`);
  setTimeout(() => document.getElementById('del-app-confirm-input')?.focus(), 50);
};

window.softDeleteApp = async function (appId) {
  try {
    await adminApi('POST', `/api/admin/apps/${appId}/delete`, { mode: 'soft' });
    closeAppActionModal();
    toast('已执行软删除：应用已停用下架，数据全部保留');
    await refreshAdminAll(); renderApps();
  } catch (e) { toast('操作失败：' + e.message, true); }
};

window.hardDeleteApp = async function (appId) {
  const input = document.getElementById('del-app-confirm-input');
  const v = (input?.value || '').trim();
  if (v !== appId) { toast('输入的应用 ID 不一致，请核对后重新输入', true); input?.focus(); return; }
  const btn = document.getElementById('btn-hard-del-app');
  if (btn) { btn.disabled = true; btn.textContent = '正在删除…'; }
  try {
    const res = await adminApi('POST', `/api/admin/apps/${appId}/delete`, { mode: 'hard', confirm_app_id: v });
    closeAppActionModal();
    if (adminState.selectedAppId === appId) adminState.selectedAppId = adminState.apps.find(x => x.app_id !== appId)?.app_id || '';
    toast(res.message || '应用已彻底删除');
    await refreshAdminAll(); renderApps();
  } catch (e) {
    toast('删除失败：' + e.message, true);
    if (btn) { btn.disabled = false; btn.textContent = '彻底删除应用'; }
  }
};

window.unbindAppUserByAdmin = async function (appId, userId) {
  if (!confirm('确定解除该前台用户与本应用的绑定吗？\n\n将移除该用户在本应用下的成员记录并终止其在本应用的会员身份；不会影响该用户在其他应用或平台通用的会员。')) return;
  try {
    await adminApi('POST', `/api/admin/apps/${appId}/users/${encodeURIComponent(userId)}/unbind`, {});
    toast('已解除该用户与本应用的绑定');
    await refreshAdminAll();
    renderAppMember();
  } catch (e) { toast('解除失败：' + e.message, true); }
};

// ================= 应用会员与权益 =================
function openAppMember(appId) {
  adminState.selectedAppId = appId;
  switchAdminView('appMember');
}

function renderAppMember() {
  const el = document.getElementById('view-appMember');
  const app = adminState.apps.find(a => a.app_id === adminState.selectedAppId);
  const appOptions = adminState.apps.map(a => `<option value="${esc(a.app_id)}" ${a.app_id === adminState.selectedAppId ? 'selected' : ''}>${esc(a.name)} (${esc(a.app_id)})</option>`).join('');
  el.innerHTML = `
    <div class="page-head">
      <div><h1>应用会员与权益配置</h1><p class="sub">统一四档等级字典（免费 / 月度 / 年费 / 终身），应用不绑定等级；在此查看本应用权益矩阵并独立管理本应用下用户的付费与免费身份</p></div>
      <select onchange="openAppMember(this.value)" style="min-width:260px">${appOptions || '<option value="">暂无应用</option>'}</select>
    </div>
    ${!app ? '<div class="card"><p class="hint">请先在「应用管理」中创建应用。</p></div>' : `
      <div class="card" style="background:linear-gradient(135deg,#eef2ff,#f0fdfa);border-color:#c7d2fe">
        <div class="card-header"><h2>${esc(app.name)} · 应用会员隔离规则</h2><span class="app-id-badge">${esc(app.app_id)}</span></div>
        <div class="grid grid-2" style="align-items:center">
          <div>
            <p class="sub" style="margin-bottom:10px">绑定后台管理 ID：<span class="admin-tag">${esc(app.owner_admin_id)}</span> · 当前已纳入本应用用户数：<b>${adminState.appUsers.length}</b></p>
            <p class="sub">纳入触发时机：用户注册携带 <code>app_id</code>、前台「一键注册加入」、SSO 首次登录、应用侧 <code>/users:register</code> 或在本应用内直接开通会员。</p>
          </div>
          <div>
            <p style="margin:0 0 6px;font-weight:600;color:#1e293b">新用户初始身份：<span class="badge badge-neutral">免费用户 FREE</span>（固定，不可配置默认付费等级）</p>
            <p class="sub" style="margin:0">同一账号在本应用付费即为本应用付费会员；在其他未付费应用始终是免费用户，互不影响、不回退平台通用订阅。</p>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2>该应用的「等级 × 权益项」矩阵</h2><span class="hint">平台全局绑定 + 该应用专属绑定合并后的结果</span></div>
        <div class="table-wrap"><table>
          <thead><tr><th>权益编码 / 名称</th>${(adminState.matrix?.levels || adminState.levels).map(l => `<th>${esc(l.name)}<br/><code>${l.code}</code></th>`).join('')}</tr></thead>
          <tbody>${(adminState.matrix?.rows || []).map(r => `<tr>
            <td><code>${esc(r.code)}</code><br/><span class="hint">${esc(r.name)}${r.unit ? '（' + esc(r.unit) + '）' : ''}</span></td>
            ${adminState.levels.map(l => {
              const v = r.values[l.code];
              return `<td class="${v === true ? 'matrix-true' : v === false ? 'matrix-false' : ''}">${typeof v === 'boolean' ? (v ? '✓ 开启' : '— 关闭') : (v === null ? '-' : esc(v) + (r.unit ? ' ' + esc(r.unit) : ''))}</td>`;
            }).join('')}
          </tr>`).join('') || '<tr><td colspan="5">暂无权益配置</td></tr>'}</tbody>
        </table></div>
      </div>

      ${adminState.userEntResult ? `<div class="result-info">
        <div class="card-header"><h2>用户最终权益 · ${esc(adminState.userEntResult.user_id)}（等级 ${esc(adminState.userEntResult.level_name)}）</h2><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="adminState.userEntResult=null;renderAppMember()">关闭</button></div>
        <pre>${esc(JSON.stringify(adminState.userEntResult.items, null, 2))}</pre>
      </div>` : ''}

      <div class="card">
        <div class="card-header"><h2>已注册该应用的用户与会员分配（${adminState.appUsers.length}）</h2><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="refreshAdminAll()">刷新</button></div>
        <div class="table-wrap"><table>
          <thead><tr><th>用户</th><th>来源</th><th>首次自动分配</th><th>当前在该应用等级</th><th>有效期</th><th>调整等级（仅作用于本应用）</th><th>操作</th></tr></thead>
          <tbody>${adminState.appUsers.map(u => `<tr>
            <td><strong>${esc(u.nickname || '-')}</strong><br/><span class="hint mono">${esc(u.user_id)} · ${esc(u.identifier_masked)}</span></td>
            <td><span class="badge badge-neutral">${esc(u.source)}</span></td>
            <td>${levelBadge(u.assigned_level_code)}</td>
            <td><strong>${esc(u.current_level_name)}</strong></td>
            <td class="mono">${u.expires_at ? fmtTime(u.expires_at).slice(0, 10) : '长期'}</td>
            <td><div class="form-inline" style="gap:4px">
              <select id="assign-${esc(u.user_id)}" style="width:110px;padding:5px;font-size:12px">
                ${adminState.levels.map(l => `<option value="${l.code}" ${l.code === u.current_level_code ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}
              </select>
              <button class="btn" style="white-space:nowrap;padding:8px 14px;font-size:13px" onclick="assignUserLevel('${esc(app.app_id)}','${esc(u.user_id)}')">分配/调整</button>
            </div></td>
            <td><div class="form-inline" style="gap:6px;flex-wrap:nowrap"><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="viewUserEnt('${esc(app.app_id)}','${esc(u.user_id)}')">查看权益</button><button class="btn btn-outline" style="padding:4px 10px;font-size:12px;color:#dc2626;border-color:#fca5a5" onclick="unbindAppUserByAdmin('${esc(app.app_id)}','${esc(u.user_id)}')">解除绑定</button></div></td>
          </tr>`).join('') || '<tr><td colspan="7">暂无用户注册到该应用。新用户注册携带此 app_id 或 SSO 进入应用后会自动出现在这里。</td></tr>'}</tbody>
        </table></div>
      </div>`}`;
}

async function assignUserLevel(appId, userId) {
  try {
    const level = document.getElementById('assign-' + userId).value;
    const d = await adminApi('POST', `/api/admin/apps/${appId}/users/${userId}/assign-level`, { level_code: level });
    adminState.userEntResult = d.entitlements;
    toast(`已为该用户在应用 ${appId} 分配等级 ${level}（其他应用不受影响）`);
    await refreshAdminAll();
    renderAppMember();
  } catch (e) { toast(e.message, true); }
}
async function viewUserEnt(appId, userId) {
  try {
    adminState.userEntResult = await adminApi('GET', `/api/admin/apps/${appId}/users/${userId}/entitlements`);
    renderAppMember();
  } catch (e) { toast(e.message, true); }
}

// ================= 权益上报与发布 =================
function sampleReportJson() {
  const suffix = Date.now().toString(36).slice(-6);
  return JSON.stringify({
    env: 'DEV', schema_version: '1.0.0', submitted_by: adminState.admin?.admin_id || 'admin',
    entitlements: [
      { code: `feature.custom_${suffix}`, name: '自定义扩展功能', type: 'FEATURE_SWITCH', merge_policy: 'OVERRIDE', level_bindings: { FREE: false, MONTHLY: true, YEARLY: true, LIFETIME: true } }
    ]
  }, null, 2);
}
function renderReport() {
  const el = document.getElementById('view-report');
  const app = adminState.apps.find(a => a.app_id === adminState.selectedAppId) || adminState.apps[0];
  const devCred = app ? (app.credentials || []).find(c => c.env === 'DEV') : null;
  el.innerHTML = `
    <div class="page-head"><div><h1>开发阶段权益上报与发布审核</h1><p class="sub">应用签名上报 → 仅写 DRAFT → 沙箱预校验 → 提交发布 → 管理员审批生效</p></div></div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-header"><h2>DEV 权益配置上报</h2><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="document.getElementById('admin-report-json').value=sampleReportJson()">换一批示例编码</button></div>
        <div class="form-row"><label>目标应用（自动使用其 DEV 凭证签名）</label>
          <select onchange="adminState.selectedAppId=this.value;renderReport()">${adminState.apps.map(a => `<option value="${esc(a.app_id)}" ${app && a.app_id === app.app_id ? 'selected' : ''}>${esc(a.name)} (${esc(a.app_id)})</option>`).join('')}</select>
        </div>
        <div class="grid grid-2">
          <div class="form-row"><label>DEV client_id</label><input id="report-client-id" value="${esc(devCred?.client_id || '')}" /></div>
          <div class="form-row"><label>DEV client_secret</label><input id="report-client-secret" value="${esc(devCred?.dev_secret_plain || '')}" /></div>
        </div>
        <div class="form-row"><label>上报载荷 JSON</label><textarea id="admin-report-json" rows="12" class="mono">${esc(sampleReportJson())}</textarea></div>
        <button class="btn" onclick="submitAdminReport('${esc(app?.app_id || '')}')">签名并上报（仅 DEV）</button>
        ${adminState.reportResult ? `<h3 style="margin-top:16px">最近响应</h3><pre>${esc(JSON.stringify(adminState.reportResult, null, 2))}</pre>` : ''}
      </div>
      <div>
        <div class="card">
          <div class="card-header"><h2>草稿上报记录（${adminState.reports.length}）</h2></div>
          <div class="table-wrap"><table><thead><tr><th>report_id / draft</th><th>应用</th><th>结果与操作</th></tr></thead><tbody>
            ${adminState.reports.slice().reverse().map(r => `<tr>
              <td class="mono" style="font-size:11px">${esc(r.report_id)}<br/>${esc(r.draft_version_id || '-')}</td>
              <td><code>${esc(r.app_id)}</code></td>
              <td>${statusBadge(r.validation_status)} ${r.draft_version_id ? `<button class="btn" style="white-space:nowrap;padding:8px 14px;font-size:13px" onclick="submitAdminRelease('${esc(r.app_id)}','${esc(r.draft_version_id)}')">提交发布</button>` : ''}</td>
            </tr>`).join('') || '<tr><td colspan="3">暂无上报记录</td></tr>'}
          </tbody></table></div>
        </div>
        <div class="card">
          <div class="card-header"><h2>发布审核队列（${adminState.releases.length}）</h2></div>
          <div class="table-wrap"><table><thead><tr><th>release_id</th><th>应用</th><th>状态</th><th>审批</th></tr></thead><tbody>
            ${adminState.releases.slice().reverse().map(r => `<tr>
              <td class="mono" style="font-size:11px">${esc(r.release_id)}</td><td><code>${esc(r.app_id)}</code></td><td>${statusBadge(r.release_status)}</td>
              <td>${r.release_status === 'PENDING' ? `<button class="btn" style="white-space:nowrap;padding:8px 14px;font-size:13px" onclick="reviewAdminRelease('${esc(r.release_id)}',true)">批准</button><button class="btn btn-sm btn-danger" onclick="reviewAdminRelease('${esc(r.release_id)}',false)">驳回</button>` : '<span class="hint">已办结</span>'}</td>
            </tr>`).join('') || '<tr><td colspan="4">暂无发布申请</td></tr>'}
          </tbody></table></div>
        </div>
      </div>
    </div>`;
}
async function submitAdminReport(appId) {
  try {
    const body = JSON.parse(document.getElementById('admin-report-json').value);
    body.report_id = body.report_id || 'rep_' + Date.now().toString(36);
    const cid = document.getElementById('report-client-id').value.trim();
    const sec = document.getElementById('report-client-secret').value.trim();
    const d = await signedAppFetch(cid, sec, 'POST', `/open/apps/${appId}/entitlements:report`, body);
    adminState.reportResult = d;
    toast(`上报成功：${d.validation_status}，草稿 ${d.draft_version_id || '无'}`);
    await refreshAdminAll(); renderReport();
  } catch (e) { toast('上报失败：' + e.message, true); }
}
async function submitAdminRelease(appId, draftId) {
  try {
    const cid = document.getElementById('report-client-id').value.trim();
    const sec = document.getElementById('report-client-secret').value.trim();
    await signedAppFetch(cid, sec, 'POST', `/open/apps/${appId}/entitlements/drafts/${draftId}/submit-release`, { draft_version_id: draftId });
    toast('已提交发布申请'); await refreshAdminAll(); renderReport();
  } catch (e) { toast(e.message, true); }
}
async function reviewAdminRelease(id, approve) {
  try { await adminApi('POST', `/open/entitlement-releases/${id}/review`, { approve }); toast(approve ? '已批准，权益已发布生效' : '已驳回'); await refreshAdminAll(); renderReport(); }
  catch (e) { toast(e.message, true); }
}

// ================= 前台普通用户（含手动调整会员等级与权益） =================
window.__userSearchKw = '';
window.__ulState = { userId: null, detail: null, requestId: '', busy: false };

function renderUsers() {
  const el = document.getElementById('view-users');
  el.innerHTML = `
    <div class="page-head">
      <div><h1>前台普通用户列表（${adminState.users.length}）</h1><p class="sub">支持手动调整普通用户的「平台通用会员」或任意「应用独立会员」等级，保存后立即发放该等级对应的全部权益（默认仅改所选范围，各应用会员隔离互不影响）</p></div>
      <div style="display:flex;gap:10px;align-items:center">
        <input id="u-search-kw" placeholder="搜索昵称 / 标识 / 用户ID" value="${esc(window.__userSearchKw)}" oninput="window.__userSearchKw=this.value;renderUsersTable()" style="width:230px;padding:8px 12px" />
        <button class="btn btn-outline" style="padding:8px 14px;font-size:13px" onclick="refreshAdminAll().then(()=>renderUsers())">刷新</button>
      </div>
    </div>
    <div class="card"><div id="users-table-wrap"></div></div>`;
  renderUsersTable();
}

function renderUsersTable() {
  const wrap = document.getElementById('users-table-wrap');
  if (!wrap) return;
  const kw = String(window.__userSearchKw || '').trim().toLowerCase();
  const list = (adminState.users || []).filter(u => !kw || [u.nickname, u.identifier_masked, u.user_id].some(x => String(x || '').toLowerCase().includes(kw)));
  wrap.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>用户</th><th>平台通用会员</th><th>在各应用的独立会员</th><th>注册时间</th><th>操作</th></tr></thead>
    <tbody>${list.map(u => `<tr>
      <td><strong>${esc(u.nickname || '-')}</strong> <span class="badge badge-neutral">${esc(u.identifier_type)}</span><br/>
        <span class="mono" style="font-size:12px;color:#475569">${esc(u.identifier_masked)}</span><br/>
        <span class="mono hint" style="font-size:11px">${esc(u.user_id)}</span></td>
      <td><div>${levelBadge(u.platform_level_code || 'FREE')} <b>${esc(u.platform_level_name || '免费用户')}</b></div>
        <div class="hint" style="font-size:11px;margin-top:4px">${u.platform_expires_at ? '至 ' + fmtTime(u.platform_expires_at) : '长期有效'}</div></td>
      <td>${u.app_memberships.length ? u.app_memberships.map(m => `<div style="display:flex;align-items:center;gap:6px;margin-bottom:5px;flex-wrap:wrap">
          <code style="font-size:11px">${esc(m.app_id)}</code> ${esc(m.app_name)}：${levelBadge(m.level_code)} <b style="font-size:12px">${esc(m.level_name || levelLabel(m.level_code))}</b>
          <button type="button" class="btn btn-outline" style="padding:2px 8px;font-size:11px" onclick="openUserLevelModal('${esc(u.user_id)}','${esc(m.app_id)}')">调级</button>
        </div>`).join('') : '<span class="hint">未加入具体应用</span>'}</td>
      <td class="mono" style="font-size:12px">${fmtTime(u.registered_at)}</td>
      <td><button type="button" class="btn" style="white-space:nowrap;padding:8px 13px;font-size:12px" onclick="openUserLevelModal('${esc(u.user_id)}')">调整会员等级</button></td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;padding:28px;color:#64748b">没有匹配的普通用户</td></tr>'}</tbody>
  </table></div>`;
}

window.closeUserLevelModal = function () {
  document.getElementById('user-level-modal-root')?.remove();
};

window.openUserLevelModal = async function (userId, presetScope) {
  closeUserLevelModal();
  window.__ulState = { userId, detail: null, requestId: 'ul_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10), busy: false };
  const root = document.createElement('div');
  root.id = 'user-level-modal-root';
  root.className = 'uc-modal-mask';
  root.onclick = (ev) => { if (ev.target === root) closeUserLevelModal(); };
  root.innerHTML = `<div class="uc-modal-card"><p class="hint" style="padding:20px 0">正在加载用户会员与权益信息...</p></div>`;
  document.body.appendChild(root);
  try {
    const d = await adminApi('GET', '/api/admin/users/' + encodeURIComponent(userId) + '/membership');
    window.__ulState.detail = d;
    drawUserLevelModal(d, presetScope || null, '');
  } catch (e) {
    root.querySelector('.uc-modal-card').innerHTML = `<div class="card-header"><h2>加载失败</h2><button class="btn btn-outline" onclick="closeUserLevelModal()">关闭</button></div><p style="color:#dc2626">${esc(e.message)}</p>`;
  }
};

function ulLevelDurationText(l) {
  if (l.is_lifetime) return '终身永久';
  if (l.code === 'FREE') return '长期免费';
  const unit = l.duration_unit === 'YEAR' ? '年' : (l.duration_unit === 'MONTH' ? '个月' : '天');
  return l.duration_value + ' ' + unit;
}

function drawUserLevelModal(d, presetScope, noticeHtml, isErr) {
  const root = document.getElementById('user-level-modal-root');
  if (!root) return;
  const curScopeSel = presetScope || root.querySelector('#ul-scope')?.value || (d.scopes[0]?.app_id || 'PLATFORM');
  const curScope = d.scopes.find(s => s.app_id === curScopeSel) || d.scopes[0];
  const scopeOptions = d.scopes.map(s => `<option value="${esc(s.app_id)}" ${curScope && s.app_id === curScope.app_id ? 'selected' : ''}>${esc(s.name)}${s.is_platform ? '' : '（' + esc(s.app_id) + '）'}</option>`).join('');
  const defaultLevel = curScope ? curScope.level_code : 'FREE';
  const levelOptions = d.levels.map(l => `<option value="${esc(l.code)}" ${l.code === defaultLevel ? 'selected' : ''}>${esc(l.name)}（${esc(l.code)} · 默认${ulLevelDurationText(l)}）</option>`).join('');

  root.querySelector('.uc-modal-card').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px">
      <div><h2 style="margin:0">手动调整用户会员等级</h2><p class="sub" style="margin:4px 0 0">调整后立即发放该等级对应的全部权益，与正常购买开通享有相同权益</p></div>
      <button type="button" class="btn btn-outline" style="padding:5px 12px" onclick="closeUserLevelModal()">关闭 ✕</button>
    </div>
    <div style="padding:12px 14px;background:#f8fafc;border-radius:10px;margin-bottom:16px;font-size:13px">
      <b>${esc(d.user.nickname || '未设置昵称')}</b> <span class="badge badge-neutral">${esc(d.user.identifier_type)}</span> ${esc(d.user.identifier_masked)}
      <div class="mono hint" style="margin-top:4px;font-size:11px">${esc(d.user.user_id)}</div>
    </div>
    <div style="display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:20px;align-items:start">
      <div>
        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">1. 调整范围（平台通用 或 指定应用）</label>
        <select id="ul-scope" style="width:100%" onchange="onUlScopeChange()">${scopeOptions}</select>
        <div class="hint" style="margin-top:4px;font-size:12px">应用会员相互隔离：只改所选应用等级不会改变该用户在其他应用的身份。</div>

        <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#475569;margin:10px 0 14px;cursor:pointer">
          <input type="checkbox" id="ul-apply-all" style="width:auto;margin:0" /> 同时应用到该用户已加入的其他可管理应用（批量调整）
        </label>

        <label style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">2. 目标会员等级</label>
        <select id="ul-level" style="width:100%">${levelOptions}</select>

        <label style="display:block;font-size:13px;font-weight:600;margin:14px 0 6px">3. 有效期方式</label>
        <select id="ul-validity" style="width:100%" onchange="onUlValidityChange()">
          <option value="level_default">按等级默认有效期（月度 1 个月 / 年费 1 年 / 终身永久 / 免费长期）</option>
          <option value="days">自定义有效天数</option>
          <option value="custom">指定到期日期时间</option>
          <option value="lifetime">永久有效（不设到期时间）</option>
        </select>
        <div id="ul-days-wrap" style="display:none;margin-top:8px">
          <input type="number" id="ul-days" min="1" max="36500" value="30" style="width:100%" placeholder="输入有效天数，如 30 或 365" />
        </div>
        <div id="ul-expiry-wrap" style="display:none;margin-top:8px">
          <input type="datetime-local" id="ul-expiry" style="width:100%" />
        </div>

        <label style="display:block;font-size:13px;font-weight:600;margin:14px 0 6px">4. 调整备注原因（选填，记入审计日志）</label>
        <input id="ul-reason" style="width:100%" placeholder="例如：客户线下转账开通年费 / 运营活动赠送" />

        <div id="ul-result" style="margin-top:14px">${noticeHtml || ''}</div>
        <div style="display:flex;gap:10px;margin-top:16px">
          <button type="button" class="btn" id="ul-submit-btn" style="flex:1;padding:11px" onclick="submitUserLevelAdjust()">确认调整并发放权益</button>
          <button type="button" class="btn btn-outline" style="padding:11px 18px" onclick="closeUserLevelModal()">完成关闭</button>
        </div>
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <b style="font-size:14px">当前生效权益明细</b>
          <span id="ul-ent-scope-tag" class="badge badge-info"></span>
        </div>
        <div id="ul-current-meta" style="font-size:12px;color:#475569;margin-bottom:8px"></div>
        <div id="ul-ent-box"></div>
      </div>
    </div>`;
  if (noticeHtml && !isErr) {
    // 保存成功后同步刷新后台底层列表数据
    refreshAdminAll().then(() => renderUsers()).catch(() => {});
  }
  onUlScopeChange();
}

window.onUlValidityChange = function () {
  const v = document.getElementById('ul-validity')?.value || 'level_default';
  const dw = document.getElementById('ul-days-wrap');
  const ew = document.getElementById('ul-expiry-wrap');
  if (dw) dw.style.display = v === 'days' ? '' : 'none';
  if (ew) ew.style.display = v === 'custom' ? '' : 'none';
};

function renderUlEntItems(items) {
  if (!items || !items.length) return '<div class="card" style="padding:18px;color:#64748b;font-size:13px;text-align:center">该范围下暂无权益项绑定</div>';
  return `<div style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
    ${items.map(it => {
      let valHtml;
      if (it.value === true) valHtml = '<span class="badge badge-ok">已开启</span>';
      else if (it.value === false) valHtml = '<span class="badge badge-neutral">未开启</span>';
      else valHtml = `<b>${esc(String(it.value))}</b> <span class="hint" style="font-size:11px">${esc(it.unit || '')}</span>`;
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 12px;border-bottom:1px solid #f1f5f9;font-size:12px">
        <div><b style="color:#1e293b">${esc(it.name)}</b><br/><code style="font-size:11px;color:#64748b">${esc(it.code)}</code></div>
        <div style="text-align:right">${valHtml}</div>
      </div>`;
    }).join('')}
  </div>`;
}

window.onUlScopeChange = function () {
  const st = window.__ulState;
  if (!st.detail) return;
  const scopeId = document.getElementById('ul-scope').value;
  const sc = st.detail.scopes.find(s => s.app_id === scopeId);
  if (!sc) return;
  const lvSel = document.getElementById('ul-level');
  if (lvSel && !st.busy) lvSel.value = sc.level_code;
  const tag = document.getElementById('ul-ent-scope-tag');
  if (tag) tag.textContent = sc.level_name;
  const meta = document.getElementById('ul-current-meta');
  if (meta) meta.innerHTML = `当前等级：<b>${esc(sc.level_name)}</b> · 有效期：${sc.expires_at ? fmtTime(sc.expires_at) : '长期有效 / 永久'}`;
  const box = document.getElementById('ul-ent-box');
  if (box) box.innerHTML = renderUlEntItems(sc.entitlements);
};

window.submitUserLevelAdjust = async function () {
  const st = window.__ulState;
  if (!st || st.busy || !st.detail) return;
  const scopeId = document.getElementById('ul-scope').value;
  const levelCode = document.getElementById('ul-level').value;
  const mode = document.getElementById('ul-validity').value;
  const resBox = document.getElementById('ul-result');
  const btn = document.getElementById('ul-submit-btn');
  const body = {
    scope_app_id: scopeId,
    level_code: levelCode,
    validity_mode: mode,
    duration_days: Number(document.getElementById('ul-days').value || 30),
    expires_at: document.getElementById('ul-expiry').value || '',
    apply_all_registered: document.getElementById('ul-apply-all').checked,
    reason: document.getElementById('ul-reason').value.trim(),
    request_id: st.requestId
  };
  if (mode === 'custom' && !body.expires_at) {
    resBox.innerHTML = '<p style="color:#dc2626;font-size:13px">请选择具体的到期日期时间</p>';
    return;
  }
  st.busy = true;
  btn.disabled = true;
  btn.textContent = '正在调整并同步权益...';
  try {
    const res = await adminApi('POST', '/api/admin/users/' + encodeURIComponent(st.userId) + '/assign-level', body);
    st.detail = res.membership;
    st.requestId = 'ul_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    const okColor = res.duplicate ? '#b45309' : '#166534';
    const okBg = res.duplicate ? '#fffbeb' : '#f0fdf4';
    const okBorder = res.duplicate ? '#fde68a' : '#bbf7d0';
    const extra = (res.changes && res.changes.length > 1)
      ? `<div style="margin-top:6px;font-size:12px">已同步调整范围：${res.changes.map(c => esc(c.scope_name) + ' → ' + esc(c.level_name)).join('；')}</div>` : '';
    const notice = `<div style="padding:11px 13px;border-radius:10px;background:${okBg};border:1px solid ${okBorder};color:${okColor};font-size:13px;font-weight:600">
      ${esc(res.message)}${extra}
    </div>`;
    drawUserLevelModal(st.detail, scopeId, notice, false);
    toast('会员等级与对应权益已更新');
  } catch (e) {
    resBox.innerHTML = `<div style="padding:11px 13px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;font-size:13px"><b>调整失败：</b>${esc(e.message)}</div>`;
    toast('调整失败：' + e.message, true);
  } finally {
    st.busy = false;
    if (btn) { btn.disabled = false; btn.textContent = '确认调整并发放权益'; }
  }
};

// ================= 后台管理员管理 =================
function renderAdmins() {
  const el = document.getElementById('view-admins');
  const isSuper = adminState.admin?.role === 'SUPER_ADMIN';
  el.innerHTML = `
    <div class="page-head"><div><h1>后台管理员管理（admins 表）</h1><p class="sub">每个管理员拥有唯一的后台管理 ID（admin_id），应用通过 owner_admin_id 绑定后台管理 ID；超级管理员可创建新的后台管理员账号</p></div></div>
    <div class="grid grid-2">
      <div class="card">
        <div class="card-header"><h2>管理员列表（${adminState.admins.length}）</h2></div>
        <div class="table-wrap"><table>
          <thead><tr><th>后台管理 ID（admin_id）</th><th>账号 / 姓名</th><th>角色</th><th>最近登录</th></tr></thead>
          <tbody>${adminState.admins.map(a => `<tr>
            <td><span class="admin-tag">${esc(a.admin_id)}</span><button class="copy-btn" onclick="copyAdminText('${esc(a.admin_id)}')">复制</button></td>
            <td><strong>${esc(a.display_name)}</strong><br/><code>${esc(a.login_name)}</code></td>
            <td><span class="role-pill role-${esc(a.role)}">${esc(a.role)}</span></td>
            <td class="mono">${fmtTime(a.last_login_at)}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-header"><h2>新建后台管理员账号</h2>${isSuper ? '<span class="badge badge-ok">超级管理员权限</span>' : '<span class="badge badge-warn">需超级管理员</span>'}</div>
        <div class="grid grid-2">
          <div class="form-row"><label>登录账号（4-32位字母数字下划线）</label><input id="new-adm-login" placeholder="例如：ops_zhangsan" /></div>
          <div class="form-row"><label>显示姓名</label><input id="new-adm-display" placeholder="例如：运营张三" /></div>
        </div>
        <div class="grid grid-2">
          <div class="form-row"><label>初始密码（至少 8 位）</label><input id="new-adm-pwd" type="password" placeholder="至少 8 位" /></div>
          <div class="form-row"><label>角色</label><select id="new-adm-role"><option value="APP_ADMIN">APP_ADMIN（普通应用管理员）</option><option value="SUPER_ADMIN">SUPER_ADMIN（超级管理员）</option></select></div>
        </div>
        <p class="hint" style="margin-bottom:12px">普通后台管理员（APP_ADMIN）登录后只能查看和管理绑定给自己（owner_admin_id = 其 admin_id）的应用，且创建应用时只能绑定自己的后台管理 ID。</p>
        <button class="btn" onclick="createAdminAccount()" ${!isSuper ? 'disabled' : ''}>创建后台管理员</button>
      </div>
    </div>`;
}
async function createAdminAccount() {
  try {
    const body = {
      login_name: document.getElementById('new-adm-login').value.trim(),
      display_name: document.getElementById('new-adm-display').value.trim(),
      password: document.getElementById('new-adm-pwd').value,
      role: document.getElementById('new-adm-role').value
    };
    const d = await adminApi('POST', '/api/admin/admins', body);
    toast(`后台管理员已创建，其后台管理 ID 为：${d.admin_id}`);
    await refreshAdminAll(); renderAdmins();
  } catch (e) { toast(e.message, true); }
}

// ================= 全局消息与审计 =================
function renderOutbox() {
  const el = document.getElementById('view-outbox');
  el.innerHTML = `
    <div class="page-head"><div><h1>全局消息 Outbox（管理员视角）</h1><p class="sub">仅后台管理员可查看全平台消息投递流水；普通用户在前台只能看到本人的消息</p></div><button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="refreshAdminAll()">刷新</button></div>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>时间</th><th>场景 / 通道</th><th>收件人</th><th>正文</th><th>状态</th><th>归属应用</th></tr></thead>
      <tbody>${adminState.messages.map(m => `<tr>
        <td class="mono">${fmtTime(m.sent_at)}</td><td><code>${esc(m.scene)}</code><br/><span class="badge badge-neutral">${esc(m.channel)}</span></td>
        <td class="mono">${esc(m.recipient_masked)}</td><td>${esc(m.content.slice(0, 60))}</td><td>${statusBadge(m.status)}</td><td><code>${esc(m.app_id)}</code></td>
      </tr>`).join('') || '<tr><td colspan="6">暂无消息</td></tr>'}</tbody>
    </table></div></div>`;
}
function renderEvents() {
  const el = document.getElementById('view-events');
  el.innerHTML = `
    <div class="page-head"><div><h1>领域事件与审计日志（仅后台可见）</h1><p class="sub">注意审计日志中的 actor_type 区分：ADMIN（后台管理员）与 USER（前台普通用户）</p></div></div>
    <div class="card">
      <div class="tabs">
        <button class="tab ${adminState.eventTab === 'events' ? 'active' : ''}" onclick="adminState.eventTab='events';renderEvents()">领域事件 (${adminState.events.length})</button>
        <button class="tab ${adminState.eventTab === 'audit' ? 'active' : ''}" onclick="adminState.eventTab='audit';renderEvents()">审计日志 (${adminState.audits.length})</button>
      </div>
      ${adminState.eventTab === 'events' ? `<div class="table-wrap"><table><thead><tr><th>事件类型</th><th>时间</th><th>应用 / 用户</th><th>载荷</th></tr></thead><tbody>
        ${adminState.events.map(e => `<tr><td><code>${esc(e.event_type)}</code></td><td class="mono">${fmtTime(e.occurred_at)}</td><td class="mono">${esc(e.app_id || '-')}<br/>${esc(e.user_id || '-')}</td><td><pre style="max-height:90px;font-size:11px;padding:6px">${esc(JSON.stringify(e.payload).slice(0, 240))}</pre></td></tr>`).join('') || '<tr><td colspan="4">暂无</td></tr>'}</tbody></table></div>`
        : `<div class="table-wrap"><table><thead><tr><th>动作</th><th>执行主体</th><th>目标</th><th>归属应用</th><th>时间</th></tr></thead><tbody>
          ${adminState.audits.map(a => `<tr><td><code>${esc(a.action)}</code></td><td><span class="badge ${a.actor_type === 'ADMIN' ? 'badge-warn' : 'badge-info'}">${esc(a.actor_type)}</span> <code>${esc(a.actor_id)}</code></td><td class="mono" style="font-size:11px">${esc(a.target_type)}<br/>${esc(a.target_id)}</td><td class="mono">${esc(a.app_id)}</td><td class="mono">${fmtTime(a.created_at)}</td></tr>`).join('') || '<tr><td colspan="5">暂无</td></tr>'}</tbody></table></div>`}
    </div>`;
}

/* ==================== 支付通道设置、支付订单与授权产品目录（后台管理端） ==================== */

async function loadPaymentAdminData() {
  try { adminState.paymentConfig = await adminApi('GET', '/api/admin/payments/config'); }
  catch { adminState.paymentConfig = null; }
  try { adminState.paymentOrders = await adminApi('GET', '/api/admin/payments/orders'); }
  catch { adminState.paymentOrders = []; }
  try { adminState.licenseProducts = await adminApi('GET', '/api/admin/license-products'); }
  catch { adminState.licenseProducts = []; }
}

function copyTextBtn(text, label = '复制') {
  return `<button type="button" class="btn btn-xs btn-outline" style="padding:2px 8px;font-size:11px" onclick='copyAdminText(${JSON.stringify(text)})'>${label}</button>`;
}

function secretPlaceholder(state, label) {
  return state && state.configured ? `${label}已配置（留空保持不变）：${state.mask}` : `请填写${label}`;
}

function renderAdminPaymentSettings() {
  const el = document.getElementById('view-paymentSettings');
  if (!el) return;
  if (!adminState.paymentConfig) {
    el.innerHTML = `<div class="page-head"><div><h1>支付通道设置</h1><p class="sub">配置支付宝当面付、PayPal、Stripe Checkout 支付参数</p></div></div>
      <div class="card"><p class="hint">支付配置仅超级管理员（SUPER_ADMIN）可查看和修改，请使用超级管理员账号登录后台。</p></div>`;
    return;
  }
  const c = adminState.paymentConfig;
  const a = c.alipay_f2f, p = c.paypal, s = c.stripe_checkout;
  const mp = c.membership_plans || {};
  window.__planOvDraft = JSON.parse(JSON.stringify(c.app_plan_prices || {}));
  window.__planOvCurrent = '';
  const planRow = (code, label, defUnit, hint) => {
    const m = mp[code] || {};
    return `<div style="border:1px solid #e2e8f0;border-radius:12px;padding:16px;background:#fff">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
        <b style="font-size:14px">${label} <code style="font-size:11px;color:#64748b">${code}</code></b>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#334155;cursor:pointer"><input type="checkbox" id="plan-${code}-enabled" ${m.enabled !== false ? 'checked' : ''}/> 开放购买</label>
      </div>
      <label style="${lstyle}">支付宝金额（CNY）<span style="color:#dc2626">*</span></label>
      <input id="plan-${code}-price" type="number" step="0.01" min="0.01" value="${esc(m.price ?? '')}" style="margin-bottom:10px" />
      <label style="${lstyle}">PayPal 金额（按 PayPal 币种 ${esc(p.currency || 'USD')}）</label>
      <input id="plan-${code}-paypal_price" type="number" step="0.01" min="0.01" value="${esc(m.paypal_price ?? '')}" style="margin-bottom:10px" />
      <label style="${lstyle}">Stripe 金额（按 Stripe 币种 ${esc(s.currency || 'usd')}）</label>
      <input id="plan-${code}-stripe_price" type="number" step="0.01" min="0.01" value="${esc(m.stripe_price ?? '')}" />
      <div class="hint" style="margin-top:8px">${hint}</div>
    </div>`;
  };
  const fstyle = 'margin-bottom:10px';
  const lstyle = 'display:block;font-size:12.5px;font-weight:600;margin-bottom:5px;color:#334155';
  el.innerHTML = `
    <div class="page-head">
      <div><h1>支付通道设置</h1><p class="sub">为前台会员套餐购买与「授权管理 → 开通 VIP」收银台提供支付宝当面付、PayPal、Stripe Checkout 正式收款；密钥只存服务端，不回传明文</p></div>
      <button class="btn" onclick="saveAdminPaymentConfig()">保存全部支付配置</button>
    </div>

    <div class="card">
      <div class="card-header"><h2>回调与回跳基础设置</h2><span class="badge ${c.dev_env ? 'badge-info' : 'badge-warn'}">当前运行环境：${c.dev_env ? 'DEV' : 'PROD'}</span></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px">
        <div>
          <label style="${lstyle}">用户中心对外可达地址（public_base_url）</label>
          <input id="pay-public_base_url" value="${esc(c.public_base_url || '')}" placeholder="留空按访问请求自动推断，如 https://uc.example.com" />
          <div class="hint" style="margin-top:4px">用于自动拼接异步通知 notify_url 与支付成功回跳地址；公网部署请务必填写外网可访问域名</div>
        </div>
        <div>
          <label style="${lstyle}">支付开通方式</label>
          <div style="font-size:12.5px;color:#166534;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:9px 11px">仅正式支付通道 + 管理员后台手动开通（模拟测试支付已永久停用）</div>
        </div>
      </div>
      <div style="margin-top:12px;display:grid;grid-template-columns:1fr;gap:6px;font-size:12px;color:#475569">
        <div>支付宝异步通知地址（notify_url）：<code class="mono">${esc(a.notify_url_effective)}</code> ${copyTextBtn(a.notify_url_effective)}</div>
        <div>PayPal Webhook 地址：<code class="mono">${esc(p.notify_url_effective)}</code> ${copyTextBtn(p.notify_url_effective)}</div>
        <div>Stripe Webhook 地址：<code class="mono">${esc(s.notify_url_effective)}</code> ${copyTextBtn(s.notify_url_effective)}</div>
      </div>
    </div>

    <div class="card" style="border-left:4px solid #4f46e5">
      <div class="card-header">
        <h2>会员套餐定价（前台「会员与权益」购买页）</h2>
        <span class="hint">修改保存后，前台各应用套餐金额实时读取此处配置，不再写死价格</span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px;margin-bottom:18px">
        ${planRow('MONTHLY', '月度订阅会员', '/ 月', '默认有效期 1 个月')}
        ${planRow('YEARLY', '年费订阅会员', '/ 年', '默认有效期 1 年')}
        ${planRow('LIFETIME', '终身会员', '一次买断', '永久有效（不设到期时间）')}
      </div>
      <div style="border-top:1px dashed #cbd5e1;padding-top:14px">
        <div class="form-inline" style="margin-bottom:10px;gap:10px">
          <b style="font-size:13.5px">按应用单独覆盖价格（可选）：</b>
          <select id="plan-ov-app" onchange="switchPlanOvApp(this.value)" style="min-width:280px;padding:7px 10px">
            <option value="">选择应用以单独设置价格（默认全部跟随上方全局价）</option>
            ${(adminState.apps || []).map(x => `<option value="${esc(x.app_id)}">${esc(x.name)}（${esc(x.app_id)}）${window.__planOvDraft?.[x.app_id] ? ' · 已覆盖' : ''}</option>`).join('')}
          </select>
          <span class="hint">留空的输入框表示跟随上方全局价格</span>
        </div>
        <div id="plan-ov-editor" style="display:none;padding:14px 16px;background:#f8fafc;border-radius:10px">
          <div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
            <span style="font-weight:600;font-size:13px;color:#1e293b" id="ov-current-label"></span>
            <button type="button" class="btn btn-sm btn-outline" onclick="clearPlanOvForCurrent()">清除该应用全部价格覆盖</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${['MONTHLY', 'YEARLY', 'LIFETIME'].map(code => `<div style="background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px">
              <div style="font-weight:600;font-size:12.5px;color:#334155;margin-bottom:8px">${code === 'MONTHLY' ? '月度订阅（MONTHLY）' : code === 'YEARLY' ? '年费订阅（YEARLY）' : '终身会员（LIFETIME）'} <span class="hint" style="font-weight:400">留空的项自动跟随上方全局价格</span></div>
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px">
                <div><label style="${lstyle}">支付宝价（CNY）</label><input id="ov-${code}-price" type="number" step="0.01" min="0.01" placeholder="跟随全局" oninput="stashPlanOvInputs()" /></div>
                <div><label style="${lstyle}">PayPal 价</label><input id="ov-${code}-paypal_price" type="number" step="0.01" min="0.01" placeholder="跟随全局" oninput="stashPlanOvInputs()" /></div>
                <div><label style="${lstyle}">Stripe 价</label><input id="ov-${code}-stripe_price" type="number" step="0.01" min="0.01" placeholder="跟随全局" oninput="stashPlanOvInputs()" /></div>
              </div>
            </div>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="card" style="border-left:4px solid #1677ff">
      <div class="card-header">
        <h2>支付宝当面付 <span class="badge badge-ok" style="margin-left:6px">扫码支付</span></h2>
        <div class="form-inline">
          <span class="badge ${a.configured ? 'badge-ok' : 'badge-warn'}">${a.configured ? '已启用且配置完整' : '未启用或未配齐'}</span>
          <button class="btn btn-sm btn-outline" onclick="testAdminPaymentChannel('ALIPAY_F2F')">连接与签名自检</button>
        </div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px;margin-bottom:12px"><input type="checkbox" id="ali-enabled" ${a.enabled ? 'checked' : ''} /> 启用支付宝当面付通道</label>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px">
        <div><label style="${lstyle}">支付宝 AppID <span style="color:#dc2626">*</span></label><input id="ali-app_id" value="${esc(a.app_id || '')}" placeholder="例如 2021000000000000" /></div>
        <div><label style="${lstyle}">网关地址 gateway</label><input id="ali-gateway" value="${esc(a.gateway || '')}" placeholder="https://openapi.alipay.com/gateway.do" /><div class="hint" style="margin-top:3px">正式：https://openapi.alipay.com/gateway.do ｜ 沙箱：https://openapi-sandbox.dl.alipaydev.com/gateway.do</div></div>
      </div>
      <div style="margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px">
        <div><label style="${lstyle}">应用私钥（商户 RSA2 私钥）<span style="color:#dc2626">*</span></label><textarea id="ali-private_key" rows="4" placeholder="${esc(secretPlaceholder(a.private_key_state, '应用私钥'))}" style="font-family:monospace;font-size:11px"></textarea><div class="hint">支持 PKCS8 / PKCS1 PEM 或纯 base64 字符串</div></div>
        <div><label style="${lstyle}">支付宝公钥（验签公钥，非应用公钥）<span style="color:#dc2626">*</span></label><textarea id="ali-public_key" rows="4" placeholder="${esc(secretPlaceholder(a.public_key_state, '支付宝公钥'))}" style="font-family:monospace;font-size:11px"></textarea><div class="hint">用于验证支付宝异步通知签名，请从开放平台获取「支付宝公钥」</div></div>
      </div>
      <div style="margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px">
        <div><label style="${lstyle}">异步通知地址覆盖（可选）</label><input id="ali-notify_url" value="${esc(a.notify_url || '')}" placeholder="默认自动使用 ${esc(a.notify_url_effective)}" /></div>
        <div><label style="${lstyle}">订单超时时间 timeout_express</label><input id="ali-timeout_express" value="${esc(a.timeout_express || '30m')}" placeholder="30m" /></div>
      </div>
      <div id="test-msg-ALIPAY_F2F" style="margin-top:8px"></div>
    </div>

    <div class="card" style="border-left:4px solid #003087">
      <div class="card-header">
        <h2>PayPal（Orders v2 收银台）</h2>
        <div class="form-inline">
          <span class="badge ${p.configured ? 'badge-ok' : 'badge-warn'}">${p.configured ? '已启用且配置完整' : '未启用或未配齐'}</span>
          <button class="btn btn-sm btn-outline" onclick="testAdminPaymentChannel('PAYPAL')">OAuth 认证测试</button>
        </div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px;margin-bottom:12px"><input type="checkbox" id="pp-enabled" ${p.enabled ? 'checked' : ''} /> 启用 PayPal 支付通道</label>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px">
        <div><label style="${lstyle}">运行模式 environment</label><select id="pp-environment"><option value="sandbox" ${p.environment === 'sandbox' ? 'selected' : ''}>sandbox 沙箱环境</option><option value="live" ${p.environment === 'live' ? 'selected' : ''}>live 正式环境</option></select></div>
        <div><label style="${lstyle}">Client ID <span style="color:#dc2626">*</span></label><input id="pp-client_id" value="${esc(p.client_id || '')}" placeholder="PayPal REST App Client ID" /></div>
        <div><label style="${lstyle}">Client Secret <span style="color:#dc2626">*</span></label><input id="pp-client_secret" type="password" autocomplete="new-password" value="" placeholder="${esc(secretPlaceholder(p.client_secret_state, 'Client Secret'))}" /></div>
      </div>
      <div style="margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px">
        <div><label style="${lstyle}">收款币种 currency</label><input id="pp-currency" value="${esc(p.currency || 'USD')}" placeholder="USD" /></div>
        <div><label style="${lstyle}">收款金额 price</label><input id="pp-price" type="number" step="0.01" min="0.5" value="${esc(p.price ?? 15)}" /><div class="hint">独立币种定价（如 99 CNY 对应 15 USD）</div></div>
        <div><label style="${lstyle}">Webhook ID（回调验签用）</label><input id="pp-webhook_id" value="${esc(p.webhook_id || '')}" placeholder="在 PayPal 开发者后台订阅 Webhook 后获取" /></div>
        <div><label style="${lstyle}">API Base 覆盖（可选）</label><input id="pp-base_url" value="${esc(p.base_url || '')}" placeholder="默认自动：${esc(p.base_url_effective)}" /></div>
      </div>
      <div id="test-msg-PAYPAL" style="margin-top:8px"></div>
    </div>

    <div class="card" style="border-left:4px solid #635bff">
      <div class="card-header">
        <h2>Stripe Checkout（托管收银台）</h2>
        <div class="form-inline">
          <span class="badge ${s.configured ? 'badge-ok' : 'badge-warn'}">${s.configured ? '已启用且配置完整' : '未启用或未配齐'}</span>
          <button class="btn btn-sm btn-outline" onclick="testAdminPaymentChannel('STRIPE_CHECKOUT')">API Key 连接测试</button>
        </div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px;margin-bottom:12px"><input type="checkbox" id="st-enabled" ${s.enabled ? 'checked' : ''} /> 启用 Stripe Checkout 支付通道</label>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px">
        <div><label style="${lstyle}">Secret Key <span style="color:#dc2626">*</span></label><input id="st-secret_key" type="password" autocomplete="new-password" value="" placeholder="${esc(secretPlaceholder(s.secret_key_state, 'Secret Key'))}" /></div>
        <div><label style="${lstyle}">Publishable Key（可选）</label><input id="st-publishable_key" value="${esc(s.publishable_key || '')}" placeholder="pk_test_... / pk_live_..." /></div>
        <div><label style="${lstyle}">Webhook Signing Secret <span style="color:#dc2626">*</span></label><input id="st-webhook_secret" type="password" autocomplete="new-password" value="" placeholder="${esc(secretPlaceholder(s.webhook_secret_state, 'whsec_ 密钥'))}" /></div>
      </div>
      <div style="margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px">
        <div><label style="${lstyle}">收款币种 currency</label><input id="st-currency" value="${esc(s.currency || 'usd')}" placeholder="usd" /></div>
        <div><label style="${lstyle}">收款金额 price</label><input id="st-price" type="number" step="0.01" min="0.5" value="${esc(s.price ?? 15)}" /></div>
        <div><label style="${lstyle}">API Base 覆盖（可选）</label><input id="st-api_base" value="${esc(s.api_base || '')}" placeholder="https://api.stripe.com" /></div>
      </div>
      <div class="hint" style="margin-top:8px">Stripe Webhook 订阅事件请勾选 <code>checkout.session.completed</code>（回调地址见上方回调列表）。</div>
      <div id="test-msg-STRIPE_CHECKOUT" style="margin-top:8px"></div>
    </div>

    <div style="display:flex;justify-content:flex-end;margin-bottom:30px"><button class="btn btn-lg" onclick="saveAdminPaymentConfig()">保存全部支付配置</button></div>`;
}

function val(id) { return document.getElementById(id)?.value ?? ''; }
function chk(id) { return Boolean(document.getElementById(id)?.checked); }

window.stashPlanOvInputs = function () {
  const cur = window.__planOvCurrent || '';
  if (!cur) return;
  const draft = window.__planOvDraft || (window.__planOvDraft = {});
  const rowOut = {};
  for (const code of ['MONTHLY', 'YEARLY', 'LIFETIME']) {
    const cell = {};
    for (const pk of ['price', 'paypal_price', 'stripe_price']) {
      const el = document.getElementById(`ov-${code}-${pk}`);
      const v = el ? el.value.trim() : '';
      if (v !== '') cell[pk] = Number(v);
    }
    if (Object.keys(cell).length) rowOut[code] = cell;
  }
  if (Object.keys(rowOut).length) draft[cur] = rowOut;
  else delete draft[cur];
};

window.switchPlanOvApp = function (appId) {
  window.stashPlanOvInputs();
  window.__planOvCurrent = appId || '';
  const box = document.getElementById('plan-ov-editor');
  if (!box) return;
  if (!appId) { box.style.display = 'none'; return; }
  box.style.display = '';
  const row = (window.__planOvDraft || {})[appId] || {};
  for (const code of ['MONTHLY', 'YEARLY', 'LIFETIME']) {
    const cell = row[code] || {};
    for (const pk of ['price', 'paypal_price', 'stripe_price']) {
      const el = document.getElementById(`ov-${code}-${pk}`);
      if (el) el.value = cell[pk] ?? '';
    }
  }
  const appName = (adminState.apps || []).find(a => a.app_id === appId)?.name || appId;
  document.getElementById('ov-current-label').textContent = `正在为「${appName}」（${appId}）单独定价`;
};

window.clearPlanOvForCurrent = function () {
  const cur = window.__planOvCurrent || '';
  if (!cur) return;
  if (window.__planOvDraft) delete window.__planOvDraft[cur];
  for (const code of ['MONTHLY', 'YEARLY', 'LIFETIME']) {
    for (const pk of ['price', 'paypal_price', 'stripe_price']) {
      const el = document.getElementById(`ov-${code}-${pk}`);
      if (el) el.value = '';
    }
  }
  toast('已清除该应用全部价格覆盖（点击「保存全部支付配置」后生效）');
};

async function saveAdminPaymentConfig() {
  window.stashPlanOvInputs();
  const payload = {
    public_base_url: val('pay-public_base_url').trim(),
    membership_plans: {
      MONTHLY: { enabled: chk('plan-MONTHLY-enabled'), price: Number(val('plan-MONTHLY-price')), paypal_price: Number(val('plan-MONTHLY-paypal_price')), stripe_price: Number(val('plan-MONTHLY-stripe_price')) },
      YEARLY: { enabled: chk('plan-YEARLY-enabled'), price: Number(val('plan-YEARLY-price')), paypal_price: Number(val('plan-YEARLY-paypal_price')), stripe_price: Number(val('plan-YEARLY-stripe_price')) },
      LIFETIME: { enabled: chk('plan-LIFETIME-enabled'), price: Number(val('plan-LIFETIME-price')), paypal_price: Number(val('plan-LIFETIME-paypal_price')), stripe_price: Number(val('plan-LIFETIME-stripe_price')) }
    },
    app_plan_prices: window.__planOvDraft || {},
    alipay_f2f: {
      enabled: chk('ali-enabled'), app_id: val('ali-app_id').trim(),
      private_key: val('ali-private_key').trim(), public_key: val('ali-public_key').trim(),
      gateway: val('ali-gateway').trim(), notify_url: val('ali-notify_url').trim(),
      timeout_express: val('ali-timeout_express').trim() || '30m'
    },
    paypal: {
      enabled: chk('pp-enabled'), environment: val('pp-environment') || 'sandbox',
      client_id: val('pp-client_id').trim(), client_secret: val('pp-client_secret').trim(),
      currency: val('pp-currency').trim() || 'USD', price: Number(val('pp-price') || 15),
      webhook_id: val('pp-webhook_id').trim(), base_url: val('pp-base_url').trim()
    },
    stripe_checkout: {
      enabled: chk('st-enabled'), publishable_key: val('st-publishable_key').trim(),
      secret_key: val('st-secret_key').trim(), webhook_secret: val('st-webhook_secret').trim(),
      currency: val('st-currency').trim() || 'usd', price: Number(val('st-price') || 15),
      api_base: val('st-api_base').trim()
    }
  };
  try {
    adminState.paymentConfig = await adminApi('PATCH', '/api/admin/payments/config', payload);
    toast('支付配置已保存（密钥留空项保持原值不变）');
    renderAdminPaymentSettings();
  } catch (e) {
    toast('保存支付配置失败：' + e.message, true);
  }
}

async function testAdminPaymentChannel(channel) {
  // 先保存当前表单（saveAdminPaymentConfig 会重绘表单 DOM，因此之后再重新获取结果容器）
  await saveAdminPaymentConfig();
  let box = document.getElementById('test-msg-' + channel);
  if (box) box.innerHTML = '<div class="hint">正在请求支付网关测试连接...</div>';
  try {
    const res = await adminApi('POST', '/api/admin/payments/test-connection', { channel });
    box = document.getElementById('test-msg-' + channel);
    if (box) box.innerHTML = `<div style="padding:10px 12px;border-radius:8px;font-size:12.5px;background:${res.ok ? '#f0fdf4' : '#fef2f2'};color:${res.ok ? '#166534' : '#b91c1c'};border:1px solid ${res.ok ? '#bbf7d0' : '#fecaca'}">${res.ok ? '✓ ' : '✕ '}${esc(res.message)}</div>`;
    if (!res.ok) toast(res.message, true);
  } catch (e) {
    box = document.getElementById('test-msg-' + channel);
    if (box) box.innerHTML = `<div style="padding:10px 12px;border-radius:8px;font-size:12.5px;background:#fef2f2;color:#b91c1c;border:1px solid #fecaca">✕ ${esc(e.message)}</div>`;
    toast(e.message, true);
  }
}

async function reloadAdminPaymentOrders() {
  const qs = new URLSearchParams();
  if (adminState.payOrderFilter.status) qs.set('status', adminState.payOrderFilter.status);
  if (adminState.payOrderFilter.channel) qs.set('channel', adminState.payOrderFilter.channel);
  adminState.paymentOrders = await adminApi('GET', '/api/admin/payments/orders' + (qs.toString() ? '?' + qs.toString() : ''));
  renderAdminPaymentOrders();
}

function adminPayStatusBadge(st) {
  const map = { PAID: ['badge-ok', '已支付'], PENDING: ['badge-warn', '待支付'], CLOSED: ['badge-neutral', '已关闭'], FAILED: ['badge-danger', '支付失败'] };
  const [cls, label] = map[st] || ['badge-neutral', st];
  return `<span class="badge ${cls}">${label}</span>`;
}

function renderAdminPaymentOrders() {
  const el = document.getElementById('view-paymentOrders');
  if (!el) return;
  if (!adminState.paymentConfig) {
    el.innerHTML = `<div class="page-head"><div><h1>支付订单管理</h1></div></div><div class="card"><p class="hint">仅超级管理员（SUPER_ADMIN）可查看全站支付订单。</p></div>`;
    return;
  }
  const list = adminState.paymentOrders || [];
  const paidByCur = {};
  for (const o of list) {
    if (o.status === 'PAID') paidByCur[o.currency] = (paidByCur[o.currency] || 0) + Number(o.amount);
  }
  const f = adminState.payOrderFilter;
  el.innerHTML = `
    <div class="page-head">
      <div><h1>支付订单管理</h1><p class="sub">查看前台用户通过支付宝当面付、PayPal、Stripe Checkout 创建的 VIP 授权订单与支付回调状态</p></div>
      <button class="btn btn-outline btn-sm" onclick="reloadAdminPaymentOrders()">刷新订单</button>
    </div>
    <div class="card">
      <div class="form-inline" style="margin-bottom:14px">
        <label style="font-size:13px;font-weight:600">订单状态：</label>
        <select id="po-f-status" onchange="adminState.payOrderFilter.status=this.value;reloadAdminPaymentOrders()">
          <option value="" ${!f.status ? 'selected' : ''}>全部状态</option>
          ${['PAID', 'PENDING', 'CLOSED'].map(s => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
        <label style="font-size:13px;font-weight:600;margin-left:8px">支付通道：</label>
        <select id="po-f-channel" onchange="adminState.payOrderFilter.channel=this.value;reloadAdminPaymentOrders()">
          <option value="" ${!f.channel ? 'selected' : ''}>全部通道</option>
          ${['ALIPAY_F2F', 'PAYPAL', 'STRIPE_CHECKOUT'].map(c => `<option value="${c}" ${f.channel === c ? 'selected' : ''}>${c}</option>`).join('')}
          ${f.channel === 'DEV_SIM' ? '<option value="DEV_SIM" selected>DEV_SIM（历史模拟单）</option>' : ''}
        </select>
        <span class="badge badge-info">筛选结果 ${list.length} 笔</span>
        <span class="badge badge-ok">已收款合计：${Object.entries(paidByCur).map(([c, v]) => `${v.toFixed(2)} ${c}`).join(' ＋ ') || '0'}</span>
      </div>
      <div class="table-wrap" style="overflow-x:auto"><table style="min-width:1080px">
        <thead><tr><th>商户订单号</th><th>用户 / 项目</th><th>绑定域名 / 应用ID</th><th>支付通道</th><th>金额</th><th>状态</th><th>第三方流水号</th><th>时间</th><th>操作</th></tr></thead>
        <tbody>
          ${list.map(o => `<tr>
            <td><code class="mono">${esc(o.out_trade_no)}</code><br/><span class="hint">${esc(o.subject.slice(0, 24))}</span></td>
            <td><div style="font-weight:600">${esc(o.user_label || o.user_id)}</div><span class="badge badge-info" style="font-size:10px">${esc(o.product_name || o.product_code)}</span></td>
            <td><code class="mono">${esc(o.domain || '-')}</code><br/><span class="mono hint">${esc(o.app_id)}</span></td>
            <td>${esc(o.channel_name || o.channel)}</td>
            <td style="font-weight:700">${esc(o.amount)} ${esc(o.currency)}</td>
            <td>${adminPayStatusBadge(o.status)}${o.last_message ? `<br/><span class="hint" style="font-size:10.5px">${esc(o.last_message.slice(0, 24))}</span>` : ''}</td>
            <td><code class="mono" style="font-size:11px">${esc(o.provider_trade_no || '-')}</code></td>
            <td style="font-size:11px;color:#64748b">创建：${fmtTime(o.created_at)}${o.paid_at ? '<br/>支付：' + fmtTime(o.paid_at) : ''}</td>
            <td>
              ${o.status === 'PENDING' ? `<button class="btn btn-xs btn-outline" onclick="adminSyncOrder('${esc(o.out_trade_no)}')">同步网关</button> <button class="btn btn-xs btn-ghost" style="color:#dc2626" onclick="adminCloseOrder('${esc(o.out_trade_no)}')">关闭</button>` : '-'}
            </td>
          </tr>`).join('') || '<tr><td colspan="9" style="text-align:center;color:#64748b;padding:26px">暂无支付订单记录</td></tr>'}
        </tbody>
      </table></div>
    </div>`;
}

async function adminSyncOrder(outTradeNo) {
  try {
    const res = await adminApi('POST', `/api/v1/payments/orders/${encodeURIComponent(outTradeNo)}/sync`, {});
    toast(res.paid ? '订单已确认支付成功并入账' : (res.order?.last_message || '已同步，订单仍为待支付状态'), !res.paid);
    await loadPaymentAdminData();
    renderAdminPaymentOrders();
  } catch (e) { toast('同步失败：' + e.message, true); }
}

async function adminCloseOrder(outTradeNo) {
  if (!confirm(`确认关闭待支付订单 ${outTradeNo} 吗？（关闭后不再对该本地单自动入账，第三方真实已扣款除外）`)) return;
  try {
    await adminApi('POST', `/api/admin/payments/orders/${encodeURIComponent(outTradeNo)}/close`, {});
    toast('订单已关闭');
    await loadPaymentAdminData();
    renderAdminPaymentOrders();
  } catch (e) { toast('关闭失败：' + e.message, true); }
}

function openProductForm(code) {
  adminState.editingProductCode = code || '';
  adminState.showProductForm = true;
  renderAdminLicenseProducts();
  setTimeout(() => document.getElementById('lp-name')?.focus(), 50);
}

function modulesToText(mods) {
  return (mods || []).map(m => `${m.key}:${m.name}`).join('\n');
}
function linesToList(s) {
  return String(s || '').split(/[\n,，、]/).map(x => x.trim()).filter(Boolean);
}

function renderAdminLicenseProducts() {
  const el = document.getElementById('view-licenseProducts');
  if (!el) return;
  if (!adminState.paymentConfig) {
    el.innerHTML = `<div class="page-head"><div><h1>授权产品目录</h1></div></div><div class="card"><p class="hint">仅超级管理员（SUPER_ADMIN）可管理授权产品目录。</p></div>`;
    return;
  }
  const list = adminState.licenseProducts || [];
  const editing = adminState.editingProductCode ? list.find(p => p.product_code === adminState.editingProductCode) : null;
  const p = editing || {
    product_code: '', name: '', en_name: '', logo_text: '', accent: '#0ea5e9', price: 99, currency: 'CNY',
    tagline: '', description: '', site_noun: '站点', plan_name: 'VIP 全功能授权套餐', module_desc: '',
    admin_entry: '授权设置', modules: [{ key: 'pro', code: '', name: '专业版功能' }], basic_features: ['基础功能'],
    guide_steps: [], enabled: true
  };

  const formHtml = adminState.showProductForm ? `
    <div class="card" style="border:1.5px solid #4f46e5;background:#fcfcff">
      <div class="card-header">
        <h2>${editing ? `编辑授权产品：${esc(editing.name)}（${esc(editing.product_code)}）` : '新增授权产品（后续新项目）'}</h2>
        <button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="adminState.showProductForm=false;renderAdminLicenseProducts()">收起表单</button>
      </div>
      <div class="hint" style="margin-bottom:12px">保存并启用后，该产品会自动出现在前台用户中心「授权管理 → 授权程序选择」中；用户选择该项目后才显示此处的套餐与模块说明。</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">产品代号 product_code（英文，唯一）*</label><input id="lp-code" value="${esc(p.product_code)}" ${editing ? 'disabled' : ''} placeholder="如 forumpro / shopcms" /></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">中文名称 *</label><input id="lp-name" value="${esc(p.name)}" placeholder="如 混元社区 / 混元商城" /></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">英文标识 en_name</label><input id="lp-en" value="${esc(p.en_name)}" placeholder="如 forumpro" /></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">徽标字 logo_text / 颜色</label><div style="display:flex;gap:6px"><input id="lp-logo" value="${esc(p.logo_text)}" maxlength="4" style="width:70px" /><input id="lp-accent" value="${esc(p.accent)}" placeholder="#0ea5e9" /></div></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">VIP 买断价格 price</label><input id="lp-price" type="number" min="0" step="0.01" value="${esc(p.price)}" /></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">套餐币种 currency</label><input id="lp-currency" value="${esc(p.currency || 'CNY')}" placeholder="CNY" /></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">站点称呼 site_noun</label><input id="lp-sitenoun" value="${esc(p.site_noun)}" placeholder="如 博客站点 / 论坛站点" /></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">套餐名称 plan_name</label><input id="lp-planname" value="${esc(p.plan_name)}" /></div>
        <div><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">排序 sort（数字小排前）</label><input id="lp-sort" type="number" value="${esc(p.sort ?? 99)}" /></div>
      </div>
      <div style="margin-top:10px"><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">一句话简介 tagline</label><input id="lp-tagline" value="${esc(p.tagline)}" style="width:100%" /></div>
      <div style="margin-top:10px"><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">选择该项目后显示的详细介绍 description</label><textarea id="lp-desc" rows="2" style="width:100%">${esc(p.description)}</textarea></div>
      <div style="margin-top:10px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px">
        <div>
          <label class="hint" style="font-weight:600;display:block;margin-bottom:4px">VIP 模块列表（每行一个：key:模块名称）</label>
          <textarea id="lp-modules" rows="5" style="width:100%;font-family:monospace;font-size:12px">${esc(modulesToText(p.modules))}</textarea>
          <div class="hint">key 用英文小写/数字/下划线，如 novel:小说模块、forum:论坛模块；权益编码自动按产品前缀生成（hyblog 保留 site.*）</div>
        </div>
        <div>
          <label class="hint" style="font-weight:600;display:block;margin-bottom:4px">基础功能说明（逗号或换行分隔）</label>
          <textarea id="lp-basic" rows="2" style="width:100%">${esc((p.basic_features || []).join('，'))}</textarea>
          <label class="hint" style="font-weight:600;display:block;margin:8px 0 4px">后台绑定入口名称 admin_entry</label>
          <input id="lp-entry" value="${esc(p.admin_entry)}" style="width:100%" />
        </div>
      </div>
      <div style="margin-top:10px"><label class="hint" style="font-weight:600;display:block;margin-bottom:4px">绑定教程步骤（每行一步）</label><textarea id="lp-guide" rows="4" style="width:100%">${esc((p.guide_steps || []).join('\n'))}</textarea></div>
      <div class="form-inline" style="margin-top:14px">
        <label style="font-size:13px;font-weight:600"><input type="checkbox" id="lp-enabled" ${p.enabled ? 'checked' : ''} /> 上架开放（在前台授权程序选择中可见）</label>
        <button class="btn" onclick="saveLicenseProduct('${editing ? esc(editing.product_code) : ''}')">${editing ? '保存修改' : '创建并加入产品目录'}</button>
      </div>
    </div>` : '';

  el.innerHTML = `
    <div class="page-head">
      <div><h1>授权产品目录</h1><p class="sub">管理用户中心支持的所有可授权软件项目（内置「混元博客 hyblog」）；新增项目自动进入前台授权程序选择器</p></div>
      <button class="btn" onclick="openProductForm('')">+ 新增授权项目</button>
    </div>
    ${formHtml}
    <div class="card">
      <div class="card-header"><h2>已登记产品（${list.length}）</h2><span class="hint">前台「授权管理」只展示状态为「已上架」的项目</span></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px">
        ${list.map(x => `<div class="card" style="margin:0;box-shadow:none;border-color:${x.enabled ? '#c7d2fe' : '#e2e8f0'};opacity:${x.enabled ? 1 : 0.78}">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
            <div style="width:36px;height:36px;border-radius:8px;background:${esc(x.accent || '#4f46e5')};color:#fff;font-weight:800;display:flex;align-items:center;justify-content:center">${esc(x.logo_text || x.name.slice(0, 1))}</div>
            <div>
              <div style="font-weight:700;font-size:15px">${esc(x.name)} <code class="mono" style="font-size:12px;color:#64748b">${esc(x.product_code)}</code></div>
              <div>${x.enabled ? '<span class="badge badge-ok">已上架</span>' : '<span class="badge badge-neutral">已下架</span>'} ${x.builtin ? '<span class="badge badge-info">内置</span>' : '<span class="badge badge-warn">自定义</span>'}</div>
            </div>
          </div>
          <div class="hint" style="line-height:1.6;min-height:38px">${esc(x.tagline || '')}</div>
          <div style="margin-top:8px;font-size:12.5px">VIP 价格：<strong style="color:#4f46e5">${esc(x.price)} ${esc(x.currency)}</strong> · 模块 ${(x.modules || []).length} 个 · 有效授权 ${x.stats?.active || 0} 个</div>
          <div class="form-inline" style="margin-top:12px">
            <button class="btn btn-sm btn-outline" onclick="openProductForm('${esc(x.product_code)}')">编辑</button>
            <button class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="toggleProductEnabled('${esc(x.product_code)}', ${x.enabled ? 'false' : 'true'})">${x.enabled ? '下架' : '上架'}</button>
          </div>
        </div>`).join('')}
      </div>
    </div>`;
}

async function saveLicenseProduct(existingCode) {
  const code = val('lp-code').trim().toLowerCase();
  const rawMods = String(val('lp-modules') || '').split('\n').map(l => l.trim()).filter(Boolean);
  const modules = [];
  for (const line of rawMods) {
    const sep = line.includes(':') ? ':' : (line.includes('：') ? '：' : null);
    const [k, n] = sep ? [line.slice(0, line.indexOf(sep)).trim(), line.slice(line.indexOf(sep) + 1).trim()] : [line.trim(), line.trim()];
    if (k && n) modules.push({ key: k.toLowerCase(), name: n });
  }
  const body = {
    name: val('lp-name').trim(), en_name: val('lp-en').trim(), logo_text: val('lp-logo').trim(), accent: val('lp-accent').trim(),
    price: Number(val('lp-price') || 0), currency: val('lp-currency').trim() || 'CNY',
    tagline: val('lp-tagline').trim(), description: val('lp-desc').trim(), site_noun: val('lp-sitenoun').trim() || '站点',
    plan_name: val('lp-planname').trim(), sort: Number(val('lp-sort') || 99), module_desc: '全部增值模块',
    admin_entry: val('lp-entry').trim(), modules, basic_features: linesToList(val('lp-basic')),
    guide_steps: String(val('lp-guide') || '').split('\n').map(s => s.trim()).filter(Boolean), enabled: chk('lp-enabled')
  };
  try {
    if (existingCode) {
      await adminApi('PATCH', `/api/admin/license-products/${encodeURIComponent(existingCode)}`, body);
      toast('授权产品已更新');
    } else {
      await adminApi('POST', '/api/admin/license-products', { ...body, product_code: code });
      toast(`授权项目「${body.name}」已创建并加入前台选择列表`);
    }
    adminState.showProductForm = false;
    adminState.editingProductCode = '';
    await loadPaymentAdminData();
    renderAdminLicenseProducts();
  } catch (e) { toast('保存失败：' + e.message, true); }
}

async function toggleProductEnabled(code, enabled) {
  try {
    await adminApi('PATCH', `/api/admin/license-products/${encodeURIComponent(code)}`, { enabled });
    toast(enabled ? '产品已上架' : '产品已下架（前台选择器隐藏，已有授权可继续心跳验证）');
    await loadPaymentAdminData();
    renderAdminLicenseProducts();
  } catch (e) { toast(e.message, true); }
}


// ================= 初始化 =================
document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', () => switchAdminView(btn.dataset.view)));
document.getElementById('btn-admin-refresh').addEventListener('click', async () => { await refreshAdminAll(); toast('后台数据已刷新'); });
window.addEventListener('popstate', () => switchAdminView(new URLSearchParams(location.search).get('view') || 'dashboard', false));

(async function initAdmin() {
  if (!adminState.token) { location.replace(ADMIN_BASE + '/login'); return; }
  try {
    adminState.admin = await adminApi('GET', '/api/admin/auth/me');
  } catch {
    localStorage.removeItem('uc_admin_token');
    location.replace(ADMIN_BASE + '/login');
    return;
  }
  document.getElementById('admin-boot-gate')?.remove();
  const initial = new URLSearchParams(location.search).get('view') || 'dashboard';
  switchAdminView(ADMIN_VIEWS.includes(initial) ? initial : 'dashboard', false);
  await refreshAdminAll();
})();

/* ==================== 消息通道设置（短信验证码 / 邮件 SMTP，真实投递） ==================== */
window.__mcState = { data: null, busy: false };

async function renderMessageChannels() {
  const el = document.getElementById('view-messageChannels');
  if (!el) return;
  const isSuper = !!(adminState.me && (adminState.me.role === 'SUPER_ADMIN' || adminState.me.admin_role === 'SUPER_ADMIN'));
  if (!isSuper && window.__mcState.forbid !== false) {
    // 仍以接口权限校验为准，非超管接口会返回 403
  }
  el.innerHTML = `<div class="page-head"><div><h1>消息通道设置</h1><p class="sub">配置短信（阿里云 / 腾讯云 / 自定义网关）与邮件 SMTP 通道，用于前台用户注册、验证码登录与系统通知的真实投递</p></div>
    <button class="btn" onclick="saveMessageChannels()">保存全部消息配置</button></div>
    <div class="card"><p class="hint">正在加载消息通道配置...</p></div>`;
  try {
    window.__mcState.data = await adminApi('GET', '/api/admin/message-channels');
    drawMessageChannels();
  } catch (e) {
    el.innerHTML = `<div class="page-head"><div><h1>消息通道设置</h1><p class="sub">配置短信与邮件验证码投递通道</p></div></div>
      <div class="card"><p class="hint" style="color:#dc2626">${esc(e.message)}</p></div>`;
  }
}

function mcSecretPh(st, label) {
  return st && st.configured ? (st.mask || '••••••••') + '（已配置，留空保持不变）' : '请输入' + label;
}

function drawMessageChannels() {
  const el = document.getElementById('view-messageChannels');
  const d = window.__mcState.data;
  if (!el || !d) return;
  const c = d.config;
  const s = c.sms;
  const m = c.email;
  const lstyle = 'display:block;font-size:13px;font-weight:600;margin:12px 0 5px';
  const inp = (id, val, ph = '', type = 'text') => `<input type="${type}" id="${id}" value="${esc(val)}" placeholder="${esc(ph)}" />`;
  const allowMock = !!(c.allow_mock || d.allow_mock);
  const envBadge = d.is_prod
    ? '<span class="badge badge-warn">PROD 正式环境</span> <span class="hint">正式环境将隐藏内部报错详情，验证码发送规则与下方开关一致。</span>'
    : '<span class="badge badge-neutral">DEV 开发环境</span> <span class="hint">注意：DEV 环境不再自动发送模拟验证码，是否模拟完全由下方「模拟调试模式」开关决定。</span>';

  el.innerHTML = `
    <div class="page-head">
      <div><h1>消息通道设置</h1><p class="sub">为用户注册、验证码登录、找回密码与系统通知提供真实的短信和邮件发送能力；密钥仅存储服务端，不明文回传</p></div>
      <button class="btn" onclick="saveMessageChannels()">保存全部消息配置</button>
    </div>
    <div class="card" style="margin-bottom:16px;background:${d.email_ready ? '#f0fdf4' : '#fffbeb'};border-color:${d.email_ready ? '#bbf7d0' : '#fde68a'}">
      <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
        ${envBadge}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:18px;margin-top:10px;font-size:13px;align-items:center">
        <div>邮件真实发送：${d.email_ready ? '<span class="badge badge-ok">已启用并就绪（真实发邮件）</span>' : '<span class="badge badge-danger">未真实发送（不会收到邮件）</span>'}</div>
        <div>短信真实发送：${d.sms_ready ? '<span class="badge badge-ok">已启用并就绪（真实发短信）</span>' : '<span class="badge badge-neutral">未启用真实短信</span>'}</div>
      </div>
      <div style="margin-top:12px;padding:12px 14px;border-radius:10px;background:#fff;border:1px solid ${allowMock ? '#fdba74' : '#e2e8f0'}">
        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:13px;color:#1e293b">
          <input type="checkbox" id="mc-allow-mock" style="width:auto;margin-top:2px" ${allowMock ? 'checked' : ''} onchange="toggleMessageMock(this.checked)" />
          <span><b>模拟调试模式（点击立即保存生效，当前：${allowMock ? '<span style="color:#ea580c">已开启</span>' : '<span style="color:#16a34a">已关闭 · 正式推荐</span>'}）</b><br/>
          <span style="color:#64748b;font-size:12px">开启后：若邮件/短信通道未启用，前台点获取验证码不发真实邮件/短信，而是显示橙色“模拟调试”提示并自动填入测试码。关闭后（默认）：通道未启用时前台直接报错提示未配置，绝不自动填入验证码。</span></span>
        </label>
      </div>
      ${!d.email_ready ? '<div style="margin-top:10px;font-size:12px;color:#b45309">当前邮件不会发出：请在下方右侧「邮件通道」填好 SMTP 地址、账号、授权码，<b>勾选右上角「启用邮件通道」</b>，然后点击顶部或底部「保存全部消息配置」，并先点「发送测试邮件」验证。</div>' : ''}
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(440px,1fr));gap:18px;align-items:start">
      <!-- 短信通道 -->
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <h2 style="margin:0">短信通道（SMS 验证码）</h2>
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;cursor:pointer">
            <input type="checkbox" id="mc-sms-enabled" ${s.enabled ? 'checked' : ''} onchange="onSmsDriverChange()" /> 启用短信通道
          </label>
        </div>
        <div class="hint">阿里云短信模板中变量请使用 <code>\${code}</code>；腾讯云模板变量对应第一个参数 <code>{1}</code>。模板与签名需在服务商控制台审核通过。</div>

        <label style="${lstyle}">短信服务商</label>
        <select id="mc-sms-driver" onchange="onSmsDriverChange()" style="width:100%">
          <option value="aliyun" ${s.driver === 'aliyun' ? 'selected' : ''}>阿里云短信服务（Dysmsapi）</option>
          <option value="tencent" ${s.driver === 'tencent' ? 'selected' : ''}>腾讯云短信服务（SMS v2021）</option>
          <option value="custom" ${s.driver === 'custom' ? 'selected' : ''}>自定义 HTTP 接口网关（Webhook）</option>
          <option value="mock" ${s.driver === 'mock' ? 'selected' : ''}>模拟通道（不真实发送，仅限开发调试）</option>
        </select>

        <div id="mc-sms-aliyun" class="mc-sms-panel">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div><label style="${lstyle}">AccessKey ID <span style="color:#dc2626">*</span></label>${inp('mc-ak-id', s.access_key_id, 'LTAI...')}</div>
            <div><label style="${lstyle}">AccessKey Secret</label>${inp('mc-ak-secret', '', mcSecretPh(s.access_key_secret_state, 'AccessKey Secret'), 'password')}</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div><label style="${lstyle}">短信签名 SignName <span style="color:#dc2626">*</span></label>${inp('mc-sms-sign', s.sign_name, '例如：用户中心')}</div>
            <div><label style="${lstyle}">模板 CODE <span style="color:#dc2626">*</span></label>${inp('mc-sms-tpl', s.template_code, '例如：SMS_123456789')}</div>
          </div>
          <label style="${lstyle}">模板参数 JSON（一般保持默认即可）</label>
          ${inp('mc-sms-param', s.template_param, '{"code":"{{code}}"}')}
          <div class="hint">默认自动把验证码填入 <code>code</code> 变量。若阿里云模板含其他变量，可在 JSON 中补齐。</div>
        </div>

        <div id="mc-sms-tencent" class="mc-sms-panel">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div><label style="${lstyle}">SecretId <span style="color:#dc2626">*</span></label>${inp('mc-tx-secret-id', s.secret_id, 'AKID...')}</div>
            <div><label style="${lstyle}">SecretKey</label>${inp('mc-tx-secret-key', '', mcSecretPh(s.secret_key_state, 'SecretKey'), 'password')}</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div><label style="${lstyle}">短信应用 SDK AppId <span style="color:#dc2626">*</span></label>${inp('mc-tx-sdk', s.sdk_app_id, '例如：1400xxxxxx')}</div>
            <div><label style="${lstyle}">模板 ID <span style="color:#dc2626">*</span></label>${inp('mc-tx-tpl', s.tencent_template_id, '例如：1234567')}</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div><label style="${lstyle}">短信签名内容（非签名ID，可选）</label>${inp('mc-tx-sign', s.tencent_sign_name, '例如：用户中心（须与控制台签名完全一致）')}</div>
            <div><label style="${lstyle}">地域 Region</label>${inp('mc-tx-region', s.tencent_region, 'ap-guangzhou')}</div>
          </div>
          <div class="hint">验证码将作为模板第 1 个参数发送；签名内容留空则使用模板默认签名。</div>
        </div>

        <div id="mc-sms-custom" class="mc-sms-panel">
          <label style="${lstyle}">接口请求地址 URL（支持占位符 <code>{phone}</code>、<code>{content}</code>、<code>{code}</code>）<span style="color:#dc2626">*</span></label>
          ${inp('mc-cu-url', s.custom_url, 'https://your-gateway.com/sms/send?phone={phone}&code={code}')}
          <div style="display:grid;grid-template-columns:120px 1fr;gap:10px">
            <div><label style="${lstyle}">请求方法</label>
              <select id="mc-cu-method" style="width:100%"><option value="POST" ${s.custom_method === 'POST' ? 'selected' : ''}>POST</option><option value="GET" ${s.custom_method === 'GET' ? 'selected' : ''}>GET</option></select>
            </div>
            <div><label style="${lstyle}">鉴权头（可选，如 Bearer xxx 或 Header: value）</label>${inp('mc-cu-auth', '', mcSecretPh(s.custom_auth_state, '鉴权信息'), 'password')}</div>
          </div>
          <label style="${lstyle}">POST 请求体模板（可选，支持 JSON，占位符自动转义）</label>
          <textarea id="mc-cu-body" rows="2" placeholder='留空默认发送 JSON：{"phone":"...","content":"...","code":"..."}'>${esc(s.custom_body)}</textarea>
          <label style="${lstyle}">响应成功关键字校验（可选，如 OK 或 success，留空则 HTTP 2xx 即视为成功）</label>
          ${inp('mc-cu-kw', s.custom_success_keyword, '例如：OK')}
        </div>

        <div id="mc-sms-mock" class="mc-sms-panel" style="padding:12px;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;margin-top:12px;font-size:12px;color:#9a3412">
          模拟通道不会真实外发短信。仅当顶部「模拟调试模式」同步开启时，前台才会自动填入测试码并显示醒目“未发送真实短信”提示；否则一律报错提示未配置真实短信通道。
        </div>

        <div style="margin-top:16px;padding-top:14px;border-top:1px dashed #e2e8f0">
          <label style="${lstyle};margin-top:0">测试发送短信（直接按上方当前填写的参数发送，无需先保存）</label>
          <div style="display:flex;gap:8px">
            <input id="mc-sms-test-to" placeholder="输入接收测试短信的手机号" />
            <button class="btn" style="white-space:nowrap;padding:8px 14px;font-size:13px" id="mc-sms-test-btn" onclick="testMessageChannel('SMS')">发送测试短信</button>
          </div>
          <div id="mc-sms-test-out" class="hint" style="margin-top:8px"></div>
        </div>
      </div>

      <!-- 邮件通道 -->
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <h2 style="margin:0">邮件通道（SMTP 发信）</h2>
          <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;cursor:pointer">
            <input type="checkbox" id="mc-email-enabled" ${m.enabled ? 'checked' : ''} /> 启用邮件通道
          </label>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">
          <span class="hint" style="align-self:center">快速填入：</span>
          <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="fillSmtpPreset('qq')">QQ邮箱</button>
          <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="fillSmtpPreset('163')">163邮箱</button>
          <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="fillSmtpPreset('gmail')">Gmail</button>
          <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="fillSmtpPreset('ali')">阿里云企业邮</button>
        </div>
        <div class="hint">密码栏请填邮箱服务商提供的「SMTP 授权码 / 应用专用密码」（在邮箱网页版设置 → 账户 → POP3/SMTP 服务里开启生成），不是邮箱登录密码。</div>

        <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px">
          <div><label style="${lstyle}">SMTP 服务器地址 <span style="color:#dc2626">*</span></label>${inp('mc-smtp-host', m.host, 'smtp.qq.com')}</div>
          <div><label style="${lstyle}">端口 <span style="color:#dc2626">*</span></label>${inp('mc-smtp-port', m.port, '465', 'number')}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 2fr;gap:10px">
          <div><label style="${lstyle}">加密方式</label>
            <select id="mc-smtp-enc" style="width:100%">
              <option value="ssl" ${m.encryption === 'ssl' ? 'selected' : ''}>SSL（端口 465，推荐）</option>
              <option value="tls" ${m.encryption === 'tls' ? 'selected' : ''}>STARTTLS（端口 587）</option>
              <option value="none" ${m.encryption === 'none' ? 'selected' : ''}>不加密（端口 25，不推荐公网）</option>
            </select>
          </div>
          <div><label style="${lstyle}">SMTP 登录账号（邮箱地址）<span style="color:#dc2626">*</span></label>${inp('mc-smtp-user', m.username, 'yourname@qq.com')}</div>
        </div>
        <label style="${lstyle}">SMTP 授权码 / 密码</label>
        ${inp('mc-smtp-pass', '', mcSecretPh(m.password_state, 'SMTP 授权码'), 'password')}
        <div style="display:grid;grid-template-columns:1.2fr 1fr;gap:10px">
          <div><label style="${lstyle}">发件人邮箱 From（留空默认同登录账号）</label>${inp('mc-smtp-from', m.from_email, 'yourname@qq.com')}</div>
          <div><label style="${lstyle}">发件人显示名称</label>${inp('mc-smtp-name', m.from_name, '用户中心')}</div>
        </div>

        <div style="margin-top:16px;padding-top:14px;border-top:1px dashed #e2e8f0">
          <label style="${lstyle};margin-top:0">测试发送邮件（留空则默认发到发件邮箱自己）</label>
          <div style="display:flex;gap:8px">
            <input id="mc-email-test-to" placeholder="输入测试收件邮箱（可留空发给自己）" />
            <button class="btn" style="white-space:nowrap;padding:8px 14px;font-size:13px" id="mc-email-test-btn" onclick="testMessageChannel('EMAIL')">发送测试邮件</button>
          </div>
          <div id="mc-email-test-out" class="hint" style="margin-top:8px"></div>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:18px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <h2 style="margin:0">最近消息投递记录</h2>
        <button type="button" class="btn btn-outline" style="padding:4px 10px;font-size:12px" onclick="renderMessageChannels()">刷新</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>时间</th><th>通道</th><th>场景</th><th>收件方</th><th>状态</th><th>服务商回执 / 模拟标识</th></tr></thead>
          <tbody>
            ${(d.recent_messages || []).map(r => `<tr>
              <td style="font-size:12px;color:#64748b">${esc(String(r.sent_at || '').slice(0, 19).replace('T', ' '))}</td>
              <td>${r.channel === 'SMS' ? '短信' : '邮件'}</td>
              <td>${esc(r.scene)}</td>
              <td class="mono">${esc(r.recipient_masked)}</td>
              <td>${String(r.provider_ref || '').startsWith('mock_') ? '<span class="badge badge-warn">模拟未发送</span>' : (r.status === 'DELIVERED' ? '<span class="badge badge-ok">已投递</span>' : esc(r.status))}</td>
              <td class="mono" style="font-size:11px;color:#64748b">${esc(r.provider_ref || '-')}</td>
            </tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:18px">暂无消息投递记录</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;margin:18px 0 30px"><button class="btn btn-lg" onclick="saveMessageChannels()">保存全部消息配置</button></div>`;
  onSmsDriverChange();
}

function onSmsDriverChange() {
  const sel = document.getElementById('mc-sms-driver');
  if (!sel) return;
  const map = { aliyun: 'mc-sms-aliyun', tencent: 'mc-sms-tencent', custom: 'mc-sms-custom', mock: 'mc-sms-mock' };
  Object.entries(map).forEach(([k, id]) => {
    const box = document.getElementById(id);
    if (box) box.style.display = (k === sel.value) ? '' : 'none';
  });
}

window.fillSmtpPreset = function (key) {
  const presets = {
    qq: { host: 'smtp.qq.com', port: 465, enc: 'ssl' },
    '163': { host: 'smtp.163.com', port: 465, enc: 'ssl' },
    gmail: { host: 'smtp.gmail.com', port: 587, enc: 'tls' },
    ali: { host: 'smtp.mxhichina.com', port: 465, enc: 'ssl' },
  };
  const p = presets[key];
  if (!p) return;
  document.getElementById('mc-smtp-host').value = p.host;
  document.getElementById('mc-smtp-port').value = p.port;
  document.getElementById('mc-smtp-enc').value = p.enc;
  toast('已填入 SMTP 地址参数，请继续填写邮箱账号与授权码并保存');
};

function collectSmsForm() {
  const driver = document.getElementById('mc-sms-driver').value;
  return {
    enabled: document.getElementById('mc-sms-enabled').checked,
    driver,
    access_key_id: document.getElementById('mc-ak-id').value.trim(),
    access_key_secret: document.getElementById('mc-ak-secret').value.trim(),
    sign_name: document.getElementById('mc-sms-sign').value.trim(),
    template_code: document.getElementById('mc-sms-tpl').value.trim(),
    template_param: document.getElementById('mc-sms-param').value.trim(),
    secret_id: document.getElementById('mc-tx-secret-id').value.trim(),
    secret_key: document.getElementById('mc-tx-secret-key').value.trim(),
    sdk_app_id: document.getElementById('mc-tx-sdk').value.trim(),
    tencent_sign_name: document.getElementById('mc-tx-sign').value.trim(),
    tencent_template_id: document.getElementById('mc-tx-tpl').value.trim(),
    tencent_region: document.getElementById('mc-tx-region').value.trim(),
    custom_url: document.getElementById('mc-cu-url').value.trim(),
    custom_method: document.getElementById('mc-cu-method').value,
    custom_body: document.getElementById('mc-cu-body').value,
    custom_auth: document.getElementById('mc-cu-auth').value.trim(),
    custom_success_keyword: document.getElementById('mc-cu-kw').value.trim(),
  };
}

function collectEmailForm() {
  return {
    enabled: document.getElementById('mc-email-enabled').checked,
    host: document.getElementById('mc-smtp-host').value.trim(),
    port: Number(document.getElementById('mc-smtp-port').value || 465),
    encryption: document.getElementById('mc-smtp-enc').value,
    username: document.getElementById('mc-smtp-user').value.trim(),
    password: document.getElementById('mc-smtp-pass').value,
    from_email: document.getElementById('mc-smtp-from').value.trim(),
    from_name: document.getElementById('mc-smtp-name').value.trim(),
    timeout: 15,
  };
}

window.saveMessageChannels = async function () {
  const btn = (typeof window !== 'undefined' && window.event && window.event.target) ? window.event.target : null;
  const allowMock = document.getElementById('mc-allow-mock')?.checked || false;
  const emailForm = collectEmailForm();
  const smsForm = collectSmsForm();
  if (btn) btn.disabled = true;
  try {
    window.__mcState.data = await adminApi('PATCH', '/api/admin/message-channels', { allow_mock: allowMock, sms: smsForm, email: emailForm });
    const passFilled = !!emailForm.password || !!window.__mcState.data.config.email.password_state?.configured;
    if (!emailForm.enabled && emailForm.host && emailForm.username && passFilled) {
      toast('已保存，但注意：您未勾选「启用邮件通道」，前台仍不会发送邮件！请勾选右上角开关后再次保存', true);
    } else if (emailForm.enabled && !window.__mcState.data.email_ready) {
      toast('已保存，但邮件通道参数不完整（缺 SMTP 主机或正确发件邮箱），请检查标红提示', true);
    } else {
      toast('消息通道配置已保存（未填写的密钥保持原值不变）');
    }
    drawMessageChannels();
  } catch (e) {
    toast('保存失败：' + e.message, true);
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.toggleMessageMock = async function (checked) {
  try {
    window.__mcState.data = await adminApi('PATCH', '/api/admin/message-channels', { allow_mock: !!checked });
    toast(checked ? '已开启模拟调试模式：通道未启用时前台将自动填入测试码（不发真实邮件）' : '已关闭模拟调试模式：必须启用真实通道才能发送验证码');
    drawMessageChannels();
  } catch (e) {
    toast('切换失败：' + e.message, true);
    const cb = document.getElementById('mc-allow-mock');
    if (cb) cb.checked = !checked;
  }
};

window.testMessageChannel = async function (channel) {
  const isSms = channel === 'SMS';
  const out = document.getElementById(isSms ? 'mc-sms-test-out' : 'mc-email-test-out');
  const btn = document.getElementById(isSms ? 'mc-sms-test-btn' : 'mc-email-test-btn');
  const target = document.getElementById(isSms ? 'mc-sms-test-to' : 'mc-email-test-to').value.trim();
  out.style.color = '#64748b';
  out.textContent = '正在连接服务商网关进行真实发送，请稍候（约 2-10 秒）...';
  if (btn) btn.disabled = true;
  try {
    const res = await adminApi('POST', '/api/admin/message-channels/test', {
      channel,
      target,
      override: isSms ? collectSmsForm() : collectEmailForm(),
    });
    out.style.color = '#16a34a';
    out.innerHTML = '<b>发送成功：</b>' + esc(res.message);
    toast('测试发送成功');
  } catch (e) {
    out.style.color = '#dc2626';
    out.innerHTML = '<b>发送失败：</b>' + esc(e.message);
  } finally {
    if (btn) btn.disabled = false;
  }
};
