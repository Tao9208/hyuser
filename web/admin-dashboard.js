// 管理后台：数据仪表盘 & 入口安全设置（依赖 admin.js 中的 adminState / adminApi / switchAdminView 等）

function fmtMoney(n, currency = 'CNY') {
  const sym = currency === 'CNY' ? '¥' : (currency === 'USD' ? '$' : '');
  const v = Number(n || 0);
  return sym + v.toLocaleString('zh-CN', { minimumFractionDigits: v % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}

function buildTrendSvg(points, canViewFinance) {
  const W = 720, H = 250, padL = 38, padR = 18, padT = 22, padB = 36;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const maxVal = Math.max(4, ...points.map(p => Math.max(p.new_users, p.paid_orders || 0)));
  const niceMax = Math.ceil(maxVal / 5) * 5 || 5;
  const xAt = i => padL + (points.length <= 1 ? plotW / 2 : i * (plotW / (points.length - 1)));
  const yAt = v => padT + plotH - (v / niceMax) * plotH;

  const ptsU = points.map((p, i) => [xAt(i), yAt(p.new_users)]);
  const ptsO = points.map((p, i) => [xAt(i), yAt(p.paid_orders || 0)]);

  function smooth(pts) {
    if (!pts.length) return '';
    if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`;
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  }
  const lineU = smooth(ptsU);
  const areaU = `${lineU} L ${ptsU[ptsU.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L ${ptsU[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  let grid = '';
  for (let g = 0; g <= 4; g++) {
    const val = Math.round(niceMax * (4 - g) / 4);
    const y = padT + plotH * g / 4;
    grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#eef2f7" stroke-dasharray="${g === 4 ? '' : '4 4'}"/>`;
    grid += `<text x="${padL - 10}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="#94a3b8">${val}</text>`;
  }
  let labels = '';
  points.forEach((p, i) => {
    if (i % 2 === 0 || i === points.length - 1) labels += `<text x="${xAt(i)}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="#94a3b8">${esc(p.date)}</text>`;
  });
  const dotsU = points.map((p, i) => `<circle cx="${xAt(i)}" cy="${yAt(p.new_users)}" r="3.5" fill="#fff" stroke="#4f46e5" stroke-width="2"><title>${p.full_date} 新增用户：${p.new_users} 人${canViewFinance ? `，付费订单：${p.paid_orders || 0} 单，金额 ¥${p.revenue || 0}` : ''}</title></circle>`).join('');
  const dotsO = canViewFinance ? ptsO.map((pt, i) => `<circle cx="${pt[0]}" cy="${pt[1]}" r="3" fill="#fff" stroke="#f59e0b" stroke-width="2"><title>${points[i].full_date} 付费订单：${points[i].paid_orders || 0} 单</title></circle>`).join('') : '';

  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;overflow:visible">
    <defs><linearGradient id="dashAreaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6366f1" stop-opacity="0.24"/><stop offset="100%" stop-color="#6366f1" stop-opacity="0.01"/></linearGradient></defs>
    ${grid}
    <path d="${areaU}" fill="url(#dashAreaGrad)"/>
    <path d="${lineU}" fill="none" stroke="#4f46e5" stroke-width="2.8" stroke-linecap="round"/>
    ${canViewFinance ? `<path d="${smooth(ptsO)}" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="5 4" stroke-linecap="round"/>` : ''}
    ${dotsO}${dotsU}${labels}
  </svg>`;
}

function renderAuditCard(d) {
  return `<div class="dash-card">
    <div class="dash-card-head"><div><h2>最新审计动态</h2><p>平台关键操作留痕</p></div><button class="btn btn-sm btn-ghost" onclick="switchAdminView('events')">全部审计</button></div>
    <div class="audit-feed">${(d.recent_audits || []).map(a => `<div class="audit-feed-item"><span class="audit-dot"></span><div><code>${esc(a.action)}</code><div class="audit-time">${esc(a.actor_type)} · ${fmtTime(a.created_at).slice(5, 16)}</div></div></div>`).join('') || '<p class="hint">暂无审计记录</p>'}</div>
  </div>`;
}

function buildDonutSvg(levelDist) {
  const items = [
    { code: 'FREE', label: '免费用户', color: '#60a5fa' },
    { code: 'MONTHLY', label: '月度会员', color: '#34d399' },
    { code: 'YEARLY', label: '年费会员', color: '#818cf8' },
    { code: 'LIFETIME', label: '终身会员', color: '#fbbf24' },
  ].map(x => ({ ...x, count: Number(levelDist?.[x.code] || 0) }));
  const total = items.reduce((s, x) => s + x.count, 0);
  const r = 64, C = 2 * Math.PI * r;
  let offset = 0;
  const circles = total === 0
    ? `<circle cx="88" cy="88" r="${r}" fill="none" stroke="#eef2f7" stroke-width="17"/>`
    : items.filter(x => x.count > 0).map(x => {
        const len = (x.count / total) * C;
        const el = `<circle cx="88" cy="88" r="${r}" fill="none" stroke="${x.color}" stroke-width="17" stroke-dasharray="${Math.max(0, len - 2).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 88 88)" stroke-linecap="butt"><title>${x.label}：${x.count}</title></circle>`;
        offset += len;
        return el;
      }).join('');
  const legend = items.map(x => `<div class="donut-leg-row"><span class="l"><i style="background:${x.color}"></i>${x.label}</span><span><b>${x.count}</b> <span style="color:#94a3b8;font-size:11px">(${total ? (x.count / total * 100).toFixed(1) : '0.0'}%)</span></span></div>`).join('');
  return `<div class="donut-wrap">
    <svg viewBox="0 0 176 176" width="176" height="176">
      ${circles}
      <text x="88" y="85" text-anchor="middle" font-size="26" font-weight="800" fill="#0f172a">${total}</text>
      <text x="88" y="105" text-anchor="middle" font-size="11" fill="#94a3b8">应用会员人次</text>
    </svg>
    <div class="donut-legend">${legend}</div>
  </div>`;
}

function renderDashboard() {
  const el = document.getElementById('view-dashboard');
  if (!el) return;
  const d = adminState.dash;
  if (!d) { el.innerHTML = '<div class="card"><p class="hint">正在加载仪表盘数据…</p></div>'; return; }
  const k = d.kpi || {};
  const cny = (k.revenue_by_currency || []).find(x => x.currency === 'CNY');
  const otherCur = (k.revenue_by_currency || []).filter(x => x.currency !== 'CNY');
  const growth = Number(k.users_growth || 0);
  const trendCls = growth > 0 ? 'trend-up' : 'trend-flat';
  const trendTxt = growth > 0 ? `+${growth}% 较昨日` : (growth === 0 ? '与昨日持平' : `${growth}% 较昨日`);

  const kpis = [
    `<div class="dash-kpi">
      <div class="dash-kpi-top"><span class="dash-kpi-title">累计注册用户</span><span class="dash-kpi-icon dki-blue">◉</span></div>
      <div class="dash-kpi-num">${k.users_total ?? 0}</div>
      <div class="dash-kpi-foot"><span>今日新增 <b style="color:#0f172a">+${k.users_today ?? 0}</b></span><span class="trend-chip ${trendCls}">${trendTxt}</span></div>
    </div>`,
    `<div class="dash-kpi">
      <div class="dash-kpi-top"><span class="dash-kpi-title">付费会员用户</span><span class="dash-kpi-icon dki-violet">♛</span></div>
      <div class="dash-kpi-num">${k.paid_users ?? 0}</div>
      <div class="mini-progress"><span style="width:${Math.min(100, Number(k.paid_conversion || 0))}%"></span></div>
      <div class="dash-kpi-foot"><span>付费转化率 <b style="color:#4f46e5">${k.paid_conversion ?? 0}%</b></span><span>活跃应用 ${k.apps_active ?? 0}/${k.apps_total ?? 0}</span></div>
    </div>`,
    `<div class="dash-kpi">
      <div class="dash-kpi-top"><span class="dash-kpi-title">应用生态规模</span><span class="dash-kpi-icon dki-teal">▦</span></div>
      <div class="dash-kpi-num">${k.apps_total ?? 0} <small style="font-size:13px;font-weight:600;color:#94a3b8">个业务应用</small></div>
      <div class="dash-kpi-foot"><span>应用纳入人次 <b style="color:#0f172a">${k.registrations_total ?? 0}</b></span><span>授权站点 <b style="color:#0f172a">${k.licenses_active ?? 0}</b> 有效</span></div>
    </div>`,
    d.can_view_finance
      ? `<div class="dash-kpi">
          <div class="dash-kpi-top"><span class="dash-kpi-title">累计支付营收</span><span class="dash-kpi-icon dki-amber">¥</span></div>
          <div class="dash-kpi-num">${fmtMoney(cny?.amount || 0, 'CNY')}</div>
          <div class="dash-kpi-foot"><span>今日营收 <b style="color:#0f172a">${fmtMoney(k.revenue_today_cny || 0)}</b></span>${otherCur.length ? `<span>${otherCur.map(x => fmtMoney(x.amount, x.currency)).join(' · ')}</span>` : `<span>已付订单 ${k.order_status_counts?.PAID || 0} 笔</span>`}</div>
        </div>`
      : `<div class="dash-kpi">
          <div class="dash-kpi-top"><span class="dash-kpi-title">今日活跃用户</span><span class="dash-kpi-icon dki-amber">✦</span></div>
          <div class="dash-kpi-num">${k.active_today ?? 0}</div>
          <div class="dash-kpi-foot"><span>授权记录 ${k.licenses_total ?? 0}</span><span>有效授权 ${k.licenses_active ?? 0}</span></div>
        </div>`
  ];

  const topAppsHtml = (d.top_apps || []).length ? `<div class="rank-list">${d.top_apps.map((a, i) => {
    const maxU = Math.max(...d.top_apps.map(x => x.user_count), 1);
    return `<div>
      <div class="rank-row-top"><div style="display:flex;align-items:center;gap:8px;min-width:0"><span class="hint" style="width:14px;color:#94a3b8">${i + 1}</span><strong style="font-size:13px;color:#1e293b">${esc(a.name)}</strong><span class="hint mono" style="font-size:11px">${esc(a.app_id)}</span></div><div><b style="color:#0f172a">${a.user_count}</b> <span class="hint">人</span> <span class="badge ${a.paid_user_count > 0 ? 'badge-ok' : 'badge-neutral'}" style="margin-left:6px">付费 ${a.paid_user_count}</span></div></div>
      <div class="rank-bar"><span style="width:${Math.max(a.user_count > 0 ? 4 : 0, a.user_count / maxU * 100)}%"></span></div>
    </div>`;
  }).join('')}</div>` : '<p class="hint" style="padding:14px 0">暂无应用数据</p>';

  const todosHtml = `<div class="todo-grid">${(d.todos || []).filter(t => t.count !== null).map(t => `
    <button class="todo-item" onclick="switchAdminView('${esc(t.view)}')">
      <span class="t-label">${esc(t.label)}</span><span class="todo-count ${t.count > 0 ? 'has' : 'zero'}">${t.count}</span>
    </button>`).join('')}</div>
    <div class="dash-quick-grid">
      <button class="dash-quick-btn" onclick="switchAdminView('apps')">+ 创建应用</button>
      <button class="dash-quick-btn" onclick="switchAdminView('users')">用户列表</button>
      ${d.can_view_finance ? `<button class="dash-quick-btn" onclick="switchAdminView('paymentSettings')">支付配置</button><button class="dash-quick-btn" onclick="switchAdminView('settings')">入口安全</button>` : `<button class="dash-quick-btn" onclick="switchAdminView('report')">权益审批</button>`}
    </div>`;

  const usersRows = (d.recent_users || []).map(u => `<tr>
    <td><strong>${esc(u.nickname || '新用户')}</strong><div class="hint mono" style="font-size:11px">${esc(u.identifier_masked)}</div></td>
    <td><span class="badge badge-info">${u.app_count}</span></td>
    <td class="mono hint">${fmtTime(u.registered_at).slice(5, 16)}</td>
  </tr>`).join('') || '<tr><td colspan="3">暂无用户</td></tr>';

  const bottomLeft = d.can_view_finance
    ? `<div class="dash-card">
        <div class="dash-card-head"><div><h2>最新支付订单</h2><p>最近创建的支付交易记录</p></div><button class="btn btn-sm btn-ghost" onclick="switchAdminView('paymentOrders')">订单管理</button></div>
        <div class="table-wrap"><table><thead><tr><th>商品 / 订单号</th><th>通道</th><th>金额</th><th>状态</th></tr></thead><tbody>
          ${(d.recent_orders || []).map(o => `<tr><td><strong style="font-size:12.5px">${esc(o.subject)}</strong><div class="hint mono" style="font-size:11px">${esc(o.out_trade_no)}</div></td><td><code style="font-size:11px">${esc(o.channel)}</code></td><td><b>${fmtMoney(o.amount, o.currency)}</b></td><td>${statusBadge(o.status)}</td></tr>`).join('') || '<tr><td colspan="4">暂无订单</td></tr>'}
        </tbody></table></div>
      </div>`
    : `<div class="dash-card">
        <div class="dash-card-head"><div><h2>实时操作动态</h2><p>最近的平台治理与认证动作</p></div></div>
        <div class="audit-feed">${(d.recent_audits || []).map(a => `<div class="audit-feed-item"><span class="audit-dot"></span><div><code>${esc(a.action)}</code><div class="audit-time">${esc(a.actor_type)} · ${fmtTime(a.created_at).slice(5, 16)}</div></div></div>`).join('') || '<p class="hint">暂无审计记录</p>'}</div>
      </div>`;

  const channelHtml = d.can_view_finance && (d.channel_stats || []).length ? `
    <div class="dash-card">
      <div class="dash-card-head"><div><h2>支付通道收入分布</h2><p>已成交订单按支付通道统计</p></div></div>
      <div class="rank-list">${d.channel_stats.map(c => {
        const maxAmt = Math.max(...d.channel_stats.map(x => x.amount), 1);
        return `<div><div class="rank-row-top"><strong style="font-size:12.5px"><code>${esc(c.channel)}</code></strong><span class="hint">${c.order_count} 笔 · <b style="color:#0f172a">${fmtMoney(c.amount)}</b></span></div><div class="rank-bar"><span style="width:${Math.max(4, c.amount / maxAmt * 100)}%"></span></div></div>`;
      }).join('')}</div>
    </div>` : `<div class="dash-card">
      <div class="dash-card-head"><div><h2>最新审计动态</h2><p>平台关键操作留痕</p></div><button class="btn btn-sm btn-ghost" onclick="switchAdminView('events')">全部审计</button></div>
      <div class="audit-feed">${(d.recent_audits || []).map(a => `<div class="audit-feed-item"><span class="audit-dot"></span><div><code>${esc(a.action)}</code><div class="audit-time">${esc(a.actor_type)} · ${fmtTime(a.created_at).slice(5, 16)}</div></div></div>`).join('') || '<p class="hint">暂无审计记录</p>'}</div>
    </div>`;

  el.innerHTML = `
    <div class="dash-head">
      <div><h1>数据仪表盘</h1><p class="sub">实时掌握用户增长、跨应用会员转化、应用生态与经营动态</p></div>
      <div class="form-inline">
        <span class="dash-live"><i></i>数据实时同步 · 更新于 ${fmtTime(d.server_time).slice(11, 19)}</span>
        <button class="btn btn-sm btn-outline" onclick="refreshAdminAll()">↻ 刷新看板</button>
      </div>
    </div>

    <div class="dash-kpis">${kpis.join('')}</div>

    <div class="dash-row-main">
      <div class="dash-card">
        <div class="dash-card-head">
          <div><h2>近 14 天增长趋势</h2><p>每日新增注册用户${d.can_view_finance ? '与付费订单走势' : ''}（UTC 日期）</p></div>
          <div class="dash-legend"><span><i style="background:#4f46e5"></i>新增用户</span>${d.can_view_finance ? '<span><i style="background:#f59e0b"></i>付费订单</span>' : ''}</div>
        </div>
        ${buildTrendSvg(d.trend_14d || [], d.can_view_finance)}
      </div>
      <div class="dash-card">
        <div class="dash-card-head"><div><h2>应用会员等级分布</h2><p>按各应用当前有效会员身份统计</p></div></div>
        ${buildDonutSvg(d.level_distribution)}
      </div>
    </div>

    <div class="dash-row-half">
      <div class="dash-card">
        <div class="dash-card-head"><div><h2>应用用户规模排行</h2><p>各应用已纳入用户及付费会员情况</p></div><button class="btn btn-sm btn-ghost" onclick="switchAdminView('apps')">全部应用</button></div>
        ${topAppsHtml}
      </div>
      <div class="dash-card">
        <div class="dash-card-head"><div><h2>待办事项与快捷入口</h2><p>需要关注与处理的运营事项</p></div></div>
        ${todosHtml}
      </div>
    </div>

    <div class="dash-row-half">
      <div class="dash-card">
        <div class="dash-card-head"><div><h2>最新注册用户</h2><p>最新加入平台的普通用户账号</p></div><button class="btn btn-sm btn-ghost" onclick="switchAdminView('users')">用户管理</button></div>
        <div class="table-wrap"><table><thead><tr><th>用户</th><th>已加入应用</th><th>注册时间</th></tr></thead><tbody>${usersRows}</tbody></table></div>
      </div>
      ${bottomLeft}
    </div>
    ${d.can_view_finance ? `<div class="dash-row-half">${channelHtml}${renderAuditCard(d)}</div>` : ''}
  `;
}

// ================= 入口安全设置 =================
async function renderEntrySettings() {
  const el = document.getElementById('view-settings');
  if (!el) return;
  el.innerHTML = '<div class="dash-head"><div><h1>入口安全设置</h1><p class="sub">管理后台专属加密访问路径</p></div></div><div class="card"><p class="hint">正在读取入口安全配置…</p></div>';
  let cfg;
  try { cfg = await adminApi('GET', '/api/admin/security/entry'); adminState.entryCfg = cfg; }
  catch (e) { el.innerHTML = `<div class="card"><p class="hint">加载失败：${esc(e.message)}</p></div>`; return; }

  const fullLoginUrl = location.origin + cfg.login_url_path;
  el.innerHTML = `
    <div class="dash-head">
      <div><h1>入口安全设置</h1><p class="sub">后台地址完全独立且不在前台展示；默认随机加密路径，支持自定义随时更换</p></div>
      <span class="badge badge-ok">前台零暴露 · 旧默认路径 404</span>
    </div>

    <div class="dash-card" style="margin-bottom:20px">
      <div class="dash-card-head"><div><h2>当前专属后台登录地址</h2><p>请妥善收藏以下地址；该地址不会出现在任何前台页面、HTML 或跳转中</p></div></div>
      <div class="url-box"><span id="entry-url-text">${esc(fullLoginUrl)}</span><button class="btn btn-sm" style="background:#334155" onclick="copyAdminText(document.getElementById('entry-url-text').textContent)">复制地址</button></div>
      <div class="form-inline">
        <button class="btn btn-sm btn-outline" onclick="window.open('${esc(cfg.login_url_path)}', '_blank')">新窗口打开后台登录页 ↗</button>
        <span class="hint">超级管理员修改路径后，旧路径立即失效（当前已登录会话不受影响）。</span>
      </div>
    </div>

    <div class="dash-row-half">
      <div class="dash-card">
        <div class="dash-card-head"><div><h2>自定义 / 随机更换后台路径</h2><p>修改后所有旧入口地址立即返回 404</p></div></div>
        ${cfg.env_locked ? `<div class="result-info">当前路径由环境变量 <code>UC_ADMIN_PATH</code> 固定。如需修改，请在 Docker Compose 或环境变量中修改 <code>UC_ADMIN_PATH</code> 后重启容器。</div>` : ''}
        <div class="form-row">
          <label>后台专属入口路径</label>
          <input id="entry-path-input" value="${esc(cfg.admin_base_path)}" ${cfg.env_locked ? 'disabled' : ''} placeholder="/console-xxxxxxxxxxxx" style="font-family:ui-monospace,monospace;font-size:14px" />
          <span class="hint">格式：以 <code>/</code> 和字母开头，6-64 位字母、数字、短横线或下划线。建议保留高随机后缀以防扫描猜测。</span>
        </div>
        <div class="form-inline" style="margin-top:14px">
          <button class="btn btn-sm btn-ghost" id="btn-gen-entry" ${cfg.env_locked ? 'disabled' : ''}>随机生成高强度路径</button>
          <button class="btn" id="btn-save-entry" ${cfg.env_locked ? 'disabled' : ''}>保存并立即生效</button>
        </div>
      </div>
      <div class="dash-card">
        <div class="dash-card-head"><div><h2>多层安全隔离机制</h2><p>入口隐蔽只是第一层，真实权限由服务端强校验保障</p></div></div>
        <div class="step-row"><span class="step-no">1</span><div class="step-body"><strong>前台页面与 JS 零后台地址</strong><span class="sub">访客只能看到登录与注册页；用户中心不展示任何管理后台链接或后台域名路径。</span></div></div>
        <div class="step-row"><span class="step-no">2</span><div class="step-body"><strong>默认路径 /admin、/admin/login 直接 404</strong><span class="sub">返回中性 404 页面，不跳转、不提示真实后台位置，防止脚本批量扫描。</span></div></div>
        <div class="step-row"><span class="step-no">3</span><div class="step-body"><strong>后台登录 API 同样走加密前缀</strong><span class="sub">管理后台登录请求发送至当前专属前缀下，令牌 realm=ADMIN 并由服务端会话表核验、支持吊销。</span></div></div>
        <div class="step-row"><span class="step-no">4</span><div class="step-body"><strong>暴力破解拦截</strong><span class="sub">同一 IP 10 分钟内连续 15 次密码错误自动临时锁定，操作全程写入审计日志。</span></div></div>
      </div>
    </div>
  `;

  document.getElementById('btn-gen-entry')?.addEventListener('click', () => {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(6))).map(b => b.toString(16).padStart(2, '0')).join('');
    document.getElementById('entry-path-input').value = '/console-' + hex;
  });
  document.getElementById('btn-save-entry')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-save-entry');
    const next = document.getElementById('entry-path-input').value.trim();
    if (!confirm(`确定将后台入口修改为「${next}」吗？\n保存后旧入口地址将立即失效（当前会话保持登录）。`)) return;
    btn.disabled = true; btn.textContent = '正在切换…';
    try {
      const res = await adminApi('PATCH', '/api/admin/security/entry', { admin_path: next });
      const newBase = res.admin_base_path;
      window.__UC_BOOTSTRAP__.adminBase = newBase;
      // 重新赋值模块级 ADMIN_BASE（let 声明在 admin.js）
      ADMIN_BASE = newBase;
      adminState.entryCfg = null;
      history.replaceState({}, '', newBase + '?view=settings');
      toast('后台专属入口已更新，旧路径已失效！新地址已自动应用到当前页面。');
      renderEntrySettings();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false; btn.textContent = '保存并立即生效';
    }
  });
}
