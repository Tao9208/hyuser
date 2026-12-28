// 在线升级与版本管理界面（配合 SystemUpdater / UpdateService）
const updaterUi = {
  status: null,
  check: null,
  running: false,
  rendered: false
};

function upFmtSize(bytes) {
  const n = Number(bytes || 0);
  if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

async function upJsonPost(payload) {
  return adminApi('POST', '/api/admin/update/action', payload);
}

async function upUploadPost(formData) {
  const res = await fetch(ADMIN_BASE + '/api/admin/update/action', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + adminState.token },
    body: formData
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || data.message || ('HTTP ' + res.status));
  }
  return data;
}

function upLog(msg, color) {
  const el = document.getElementById('up-log');
  if (!el) return;
  const time = new Date().toTimeString().slice(0, 8);
  const line = document.createElement('div');
  if (color) line.style.color = color;
  line.textContent = '[' + time + '] ' + msg;
  el.appendChild(line);
  el.scrollTop = el.scrollHeight;
}

function upSetProgress(pct, label) {
  const box = document.getElementById('up-progress-box');
  if (box) box.style.display = 'block';
  const bar = document.getElementById('up-progress-bar');
  if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
  const pctEl = document.getElementById('up-progress-pct');
  if (pctEl) pctEl.textContent = Math.round(pct) + '%';
  const lbl = document.getElementById('up-progress-label');
  if (label && lbl) lbl.textContent = label;
}

function upSetRunning(on) {
  updaterUi.running = on;
  ['up-btn-check', 'up-btn-run', 'up-btn-upload', 'up-btn-save-cfg'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = on;
  });
}

function renderUpdaterView() {
  const root = document.getElementById('view-updater');
  if (!root) return;
  if (adminState.admin && adminState.admin.role !== 'SUPER_ADMIN') {
    root.innerHTML = '<div class="card"><h2>系统更新</h2><p class="hint">在线升级与版本回滚仅超级管理员可操作。</p></div>';
    return;
  }
  if (updaterUi.running && updaterUi.rendered) return; // 升级执行中不重建 DOM，保护日志与进度条
  upRenderShell();
  if (!updaterUi.status) loadUpdaterStatus();
}

function upRenderShell() {
  const root = document.getElementById('view-updater');
  root.innerHTML = `
    <div class="page-head">
      <div>
        <h1>系统更新与版本管理</h1>
        <p class="sub">支持从 GitHub 仓库一键检测并升级到最新版本，也支持上传官方签名加密升级包；全程自动备份、异常自动回滚、配置与数据永不覆盖。</p>
      </div>
      <div class="form-inline" style="gap:10px">
        <button class="btn btn-outline" id="up-btn-check" onclick="upDoCheck()">检查更新</button>
        <button class="btn btn-primary" id="up-btn-run" onclick="upStartOnline()" disabled>一键在线升级</button>
      </div>
    </div>

    <div id="up-env-alert" style="margin-bottom:18px"></div>

    <div class="dash-kpis">
      <div class="dash-kpi">
        <div class="dash-kpi-top"><span class="dash-kpi-title">当前程序版本</span><span class="dash-kpi-icon dki-blue">◈</span></div>
        <div class="dash-kpi-num" id="up-local-ver">v—</div>
        <div class="dash-kpi-foot" id="up-local-meta"><span>正在读取版本信息…</span></div>
      </div>
      <div class="dash-kpi">
        <div class="dash-kpi-top"><span class="dash-kpi-title">最新远端版本</span><span class="dash-kpi-icon dki-violet">↗</span></div>
        <div class="dash-kpi-num" id="up-remote-ver">未检查</div>
        <div class="dash-kpi-foot" id="up-remote-meta"><span>GitHub Releases</span></div>
      </div>
      <div class="dash-kpi">
        <div class="dash-kpi-top"><span class="dash-kpi-title">更新源策略</span><span class="dash-kpi-icon dki-teal">◎</span></div>
        <div class="dash-kpi-num" id="up-mode-text" style="font-size:20px">Release 正式版</div>
        <div class="dash-kpi-foot" id="up-mode-meta"><span>Tao9208/hyuser</span></div>
      </div>
      <div class="dash-kpi">
        <div class="dash-kpi-top"><span class="dash-kpi-title">运行环境自检</span><span class="dash-kpi-icon dki-amber">✓</span></div>
        <div class="dash-kpi-num" id="up-env-text" style="font-size:20px">检测中</div>
        <div class="dash-kpi-foot" id="up-env-meta"><span>ZipArchive / cURL / 写权限</span></div>
      </div>
    </div>

    <div class="up-main-grid">
      <div class="dash-card">
        <div class="dash-card-head">
          <div><h2>GitHub 在线升级</h2><p class="hint" style="margin:4px 0 0">自动匹配当前服务器 PHP 小版本的官方签名加密包下载并安装</p></div>
          <span class="badge badge-info">私有/加密包安全升级</span>
        </div>
        <div id="up-check-result" class="up-result-panel up-muted-box">点击右上角「检查更新」获取 GitHub 仓库最新版本信息。</div>
        <div class="form-inline" style="justify-content:space-between;margin-top:16px;flex-wrap:wrap;gap:10px">
          <label style="display:flex;align-items:center;gap:7px;font-size:13px;color:#475569;cursor:pointer">
            <input type="checkbox" id="up-opt-backup-db" checked style="width:auto;margin:0" /> 升级前自动备份 MySQL 数据库（推荐）
          </label>
          <span class="hint">更新前请确认已妥善保存您的加密后台入口地址</span>
        </div>
        <div id="up-progress-box" style="display:none;margin-top:18px;padding-top:18px;border-top:1px solid #f1f5f9">
          <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;color:#334155;margin-bottom:8px">
            <span id="up-progress-label">准备中…</span><span id="up-progress-pct">0%</span>
          </div>
          <div class="up-progress-track"><div id="up-progress-bar" class="up-progress-bar"></div></div>
          <div id="up-log" class="up-log-console"></div>
        </div>
        <div id="up-final-banner" style="margin-top:16px"></div>
      </div>

      <div style="display:flex;flex-direction:column;gap:20px">
        <div class="dash-card">
          <div class="dash-card-head"><h2>上传官方加密升级包</h2></div>
          <p class="hint" style="line-height:1.8;margin-top:0">适用于离线环境或指定版本升级。系统强制校验 RSA-3072 官方签名、全量文件 SHA-256 清单以及 PHP 小版本一致性，验证通过后才允许写入。</p>
          <input type="file" id="up-pkg-file" accept=".zip,application/zip" class="up-file-input" />
          <button class="btn btn-primary btn-block" id="up-btn-upload" style="margin-top:14px" onclick="upStartUpload()">上传并验证升级</button>
        </div>

        <div class="dash-card">
          <div class="dash-card-head"><h2>安全防护机制</h2></div>
          <ul class="up-safe-list">
            <li><b>配置与数据零覆盖</b><span>config/、storage/、安装锁与 beast-loader/ 受保护跳过</span></li>
            <li><b>原子写入 + SHA-1 复核</b><span>分批替换文件，写入失败立即自动恢复原文件</span></li>
            <li><b>历史快照保留 5 份</b><span>每次升级自动留存旧文件与可选 SQL 备份，可随时回滚</span></li>
          </ul>
        </div>
      </div>
    </div>

    <div class="dash-card" style="margin-bottom:20px">
      <div class="dash-card-head">
        <div><h2>更新源设置</h2><p class="hint" style="margin:4px 0 0">默认连接 GitHub 仓库 <code>Tao9208/hyuser</code>；公开仓库免 Token，私有仓库请填写具备 repo 权限的访问令牌</p></div>
        <button class="btn btn-outline btn-sm" onclick="document.getElementById('up-cfg-body').classList.toggle('hidden')">展开 / 收起</button>
      </div>
      <div id="up-cfg-body" class="hidden">
        <div class="up-form-grid">
          <div><label>GitHub 仓库（owner/repo）</label><input id="up-cfg-repo" placeholder="Tao9208/hyuser" /></div>
          <div><label>更新方式</label><select id="up-cfg-mode"><option value="release">Release 正式版（推荐）</option><option value="branch">跟踪分支最新提交</option></select></div>
          <div><label>跟踪分支（选 branch 时生效）</label><input id="up-cfg-branch" placeholder="auto（PHP 8.3 用 main，其他用 php-X.Y）" /></div>
          <div><label>指定 Release 附件名（可选）</label><input id="up-cfg-asset" placeholder="留空自动匹配当前 PHP 版本签名升级包" /></div>
          <div><label>GitHub Token（私有仓库必填）</label><input id="up-cfg-token" type="password" placeholder="未设置（公开仓库无需填写）" autocomplete="new-password" /><div class="form-inline" style="margin-top:6px"><label style="font-size:12px;color:#64748b;font-weight:400;display:flex;align-items:center;gap:5px"><input type="checkbox" id="up-cfg-clear-token" style="width:auto;margin:0" /> 清除已保存的 Token</label></div></div>
          <div><label>GitHub API 地址</label><input id="up-cfg-api" placeholder="https://api.github.com" /></div>
          <div><label>下载加速镜像前缀（可选）</label><input id="up-cfg-mirror" placeholder="留空直连 GitHub；非 Release 附件包可填加速前缀" /></div>
          <div><label>下载超时时间（秒）</label><input id="up-cfg-timeout" type="number" min="15" max="300" value="120" /></div>
        </div>
        <div class="form-inline" style="margin-top:16px;gap:24px">
          <label style="font-size:13px;font-weight:400;color:#475569;display:flex;align-items:center;gap:6px"><input type="checkbox" id="up-cfg-prerelease" style="width:auto;margin:0" /> 包含预发布版本（Prerelease）</label>
          <label style="font-size:13px;font-weight:400;color:#475569;display:flex;align-items:center;gap:6px"><input type="checkbox" id="up-cfg-ssl" checked style="width:auto;margin:0" /> 校验 HTTPS SSL 证书（建议开启）</label>
          <button class="btn btn-primary" id="up-btn-save-cfg" onclick="upSaveConfig()">保存更新源设置</button>
        </div>
      </div>
    </div>

    <div class="dash-card">
      <div class="dash-card-head">
        <div><h2>历史备份与一键回滚</h2><p class="hint" style="margin:4px 0 0">存储于 storage/update_backups/，回滚会恢复该次升级前的原文件并移除该次新增的文件</p></div>
        <button class="btn btn-ghost btn-sm" onclick="refreshUpdaterBackups()">刷新列表</button>
      </div>
      <div id="up-backups-box"><p class="hint">正在加载备份列表…</p></div>
    </div>`;
  updaterUi.rendered = true;
}

async function loadUpdaterStatus() {
  try {
    const s = await adminApi('GET', '/api/admin/update/status');
    updaterUi.status = s;
    upApplyStatusToUi(s);
  } catch (e) {
    toast('读取更新状态失败：' + e.message, true);
    const box = document.getElementById('up-check-result');
    if (box) box.textContent = '读取状态失败：' + e.message;
  }
}

function upApplyStatusToUi(s) {
  if (!s) return;
  const lv = document.getElementById('up-local-ver');
  if (!lv) return;
  lv.textContent = 'v' + (s.local_version?.version || '未知');
  document.getElementById('up-local-meta').innerHTML =
    '<span>' + (s.is_encrypted ? '<span class="badge badge-ok">加密商业版</span>' : '<span class="badge badge-neutral">明文开发版</span>') +
    '</span><span>PHP ' + esc(s.php_version) + '</span>' +
    '<span>' + (s.has_beast ? '<span class="badge badge-ok">beast 扩展已加载</span>' : '<span class="badge badge-warn">未加载 beast 扩展</span>') + '</span>';
  const lc = s.state?.last_check;
  if (lc && lc.remote_version && !updaterUi.check) {
    document.getElementById('up-remote-ver').textContent = 'v' + lc.remote_version;
    document.getElementById('up-remote-meta').innerHTML = '<span>上次检查：' + esc(lc.checked_at || '') + '</span>';
  }
  document.getElementById('up-mode-text').textContent = s.config.source_mode === 'branch' ? '分支跟踪' : 'Release 正式版';
  document.getElementById('up-mode-meta').innerHTML = '<span>' + esc(s.config.repo) + ' · ' + esc(s.config.resolved_branch) + '</span>';

  const envOk = !(s.env_issues || []).length;
  document.getElementById('up-env-text').innerHTML = envOk ? '<span style="color:#059669">环境就绪</span>' : '<span style="color:#dc2626">需处理</span>';
  document.getElementById('up-env-meta').innerHTML = '<span>ZipArchive · cURL · 目录可写</span>';

  const alertBox = document.getElementById('up-env-alert');
  alertBox.innerHTML = envOk ? '' : `<div class="card" style="border-color:#fecaca;background:#fef2f2;color:#991b1b;padding:14px 18px;margin:0">
    <div style="font-weight:700;margin-bottom:6px">当前环境存在影响在线升级的问题：</div>
    <ul style="margin:0;padding-left:20px;font-size:13px;line-height:1.8">${s.env_issues.map(x => '<li>' + esc(x) + '</li>').join('')}</ul></div>`;

  // 回填表单（未聚焦时）
  const setIfBlur = (id, val, isChk = false) => {
    const el = document.getElementById(id);
    if (!el || document.activeElement === el) return;
    if (isChk) el.checked = !!val; else el.value = val ?? '';
  };
  setIfBlur('up-cfg-repo', s.config.repo);
  setIfBlur('up-cfg-mode', s.config.source_mode);
  setIfBlur('up-cfg-branch', s.config.branch);
  setIfBlur('up-cfg-asset', s.config.asset_name);
  const tok = document.getElementById('up-cfg-token');
  if (tok && document.activeElement !== tok) tok.placeholder = s.config.has_token ? '已保存 Token（留空保持不变）' : '未设置（公开仓库无需填写）';
  setIfBlur('up-cfg-api', s.config.api_base);
  setIfBlur('up-cfg-mirror', s.config.mirror_prefix);
  setIfBlur('up-cfg-timeout', s.config.timeout);
  setIfBlur('up-cfg-prerelease', s.config.allow_prerelease, true);
  setIfBlur('up-cfg-ssl', s.config.verify_ssl, true);

  upRenderBackups(s.backups || []);
}

async function refreshUpdaterBackups() {
  try {
    const s = await adminApi('GET', '/api/admin/update/status');
    updaterUi.status = s;
    upRenderBackups(s.backups || []);
  } catch (e) { toast('刷新备份列表失败：' + e.message, true); }
}

function upRenderBackups(list) {
  const box = document.getElementById('up-backups-box');
  if (!box) return;
  if (!list.length) {
    box.innerHTML = '<p class="hint" style="margin:6px 0">暂无历史备份。每次在线升级或上传升级都会自动生成快照（最多保留最近 5 份）。</p>';
    return;
  }
  box.innerHTML = `<div style="overflow-x:auto"><table class="tbl">
    <thead><tr><th>备份时间</th><th>目标版本</th><th>备份文件</th><th>占用空间</th><th>数据库备份</th><th>操作</th></tr></thead>
    <tbody>${list.map(b => `<tr>
      <td><div style="font-weight:600">${esc(b.created_at || '-')}</div><div class="mono hint" style="font-size:11px">${esc(b.backup_id)}</div></td>
      <td>${esc(b.version_label || ('v' + (b.remote_version || '')))}</td>
      <td>${Number(b.file_count || (b.backed_files || []).length || 0)} 个原文件</td>
      <td>${upFmtSize(b.size_bytes)}</td>
      <td>${b.db_backup ? '<span class="badge badge-ok">已备份 SQL</span>' : '<span class="badge badge-neutral">未备份</span>'}</td>
      <td><div class="form-inline" style="gap:6px;flex-wrap:nowrap">
        <button class="btn btn-sm btn-outline" onclick="upRollback('${esc(b.backup_id)}')">一键回滚</button>
        ${b.db_backup ? `<button class="btn btn-sm btn-ghost" onclick="upDownloadDb('${esc(b.backup_id)}')">下载SQL</button>` : ''}
        <button class="btn btn-sm btn-ghost" style="color:#dc2626" onclick="upDeleteBackup('${esc(b.backup_id)}')">删除</button>
      </div></td>
    </tr>`).join('')}</tbody></table></div>`;
}

function upRenderCheckResult(c) {
  const box = document.getElementById('up-check-result');
  if (!box) return;
  box.classList.remove('up-muted-box');
  const badge = c.has_update
    ? '<span class="badge badge-warn" style="font-size:12px;padding:4px 10px">发现新版本</span>'
    : '<span class="badge badge-ok" style="font-size:12px;padding:4px 10px">当前已是最新</span>';
  const pkgBadge = c.package_kind === 'signed_update'
    ? '<span class="badge badge-info">官方签名加密包</span>'
    : '<span class="badge badge-neutral">代码归档包</span>';
  const commitsHtml = (c.commits && c.commits.length)
    ? `<div style="margin-top:10px">${c.commits.slice(0, 5).map(cm => `<div class="hint" style="font-size:12px;padding:3px 0"><code>${esc(cm.sha)}</code> ${esc(cm.message || '')}</div>`).join('')}</div>` : '';
  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px">
      <div style="font-size:16px;font-weight:750;color:#0f172a">
        v${esc(c.local_version)} <span style="color:#94a3b8;margin:0 6px">→</span> <span style="color:#4f46e5">v${esc(c.remote_version)}</span>
        <span style="margin-left:8px">${badge}</span>
      </div>
      <a href="${esc(c.compare_url)}" target="_blank" rel="noopener" class="hint" style="color:#4f46e5;text-decoration:none">在 GitHub 查看 ↗</a>
    </div>
    <div style="font-size:13.5px;color:#1e293b;font-weight:600;margin-bottom:6px">${esc(c.title || c.ref_label)}</div>
    <div class="hint" style="margin-bottom:8px">发布时间：${esc(c.published_at || '-')} · 更新包：${esc(c.asset_name || '')} ${pkgBadge}</div>
    <pre class="up-changelog">${esc(c.changelog || '')}</pre>
    ${commitsHtml}`;
}

async function upDoCheck() {
  if (updaterUi.running) return;
  const btn = document.getElementById('up-btn-check');
  if (btn) { btn.disabled = true; btn.textContent = '正在检查…'; }
  try {
    const c = await upJsonPost({ action: 'check' });
    updaterUi.check = c;
    upRenderCheckResult(c);
    document.getElementById('up-remote-ver').textContent = 'v' + c.remote_version;
    document.getElementById('up-remote-meta').innerHTML = '<span>' + (c.has_update ? '有新版本可升级' : '与本地版本一致') + '</span>';
    const runBtn = document.getElementById('up-btn-run');
    if (runBtn) { runBtn.disabled = false; runBtn.textContent = c.has_update ? ('一键升级到 v' + c.remote_version) : '重新同步最新版本'; }
    const tag = document.getElementById('updater-nav-badge');
    if (tag) tag.style.display = c.has_update ? '' : 'none';
    toast(c.has_update ? ('发现新版本 v' + c.remote_version + '，可点击一键在线升级') : '当前程序已是最新版本');
  } catch (e) {
    toast('检查更新失败：' + e.message, true);
    const box = document.getElementById('up-check-result');
    if (box) { box.classList.add('up-muted-box'); box.innerHTML = '<span style="color:#dc2626">检查失败：' + esc(e.message) + '</span>'; }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '检查更新'; }
  }
}

async function upStartOnline() {
  if (updaterUi.running) return;
  const c = updaterUi.check;
  if (!c) { toast('请先点击「检查更新」', true); return; }
  const msg = c.has_update
    ? `即将从 GitHub 下载并升级到 v${c.remote_version}。\n\n系统会严格校验官方签名/加密特征并自动备份原文件${document.getElementById('up-opt-backup-db')?.checked ? '与数据库' : ''}。确定开始吗？`
    : `远端最新版本为 v${c.remote_version}，与本地版本相同。\n\n确定重新同步安装一次最新代码吗？`;
  if (!confirm(msg)) return;

  upSetRunning(true);
  const fb = document.getElementById('up-final-banner');
  if (fb) fb.innerHTML = '';
  const logEl = document.getElementById('up-log');
  if (logEl) logEl.innerHTML = '';
  try {
    upSetProgress(4, '正在下载更新包并校验安全性…');
    upLog('开始从 GitHub 拉取：' + (c.asset_name || c.remote_ref));
    const prep = await upJsonPost({
      action: 'prepare',
      download_url: c.download_url,
      is_api_asset: c.is_api_asset ? '1' : '0',
      version_label: c.ref_label || c.title,
      remote_ref: c.remote_ref,
      remote_version: c.remote_version,
      mode: c.mode,
      commit: c.mode === 'branch' ? c.remote_ref : '',
      backup_db: document.getElementById('up-opt-backup-db')?.checked ? '1' : '0'
    });
    await upRunBackupApplyFinalize(prep);
  } catch (e) {
    upHandleFailure(e);
  } finally {
    upSetRunning(false);
    refreshUpdaterBackups();
  }
}

async function upStartUpload() {
  if (updaterUi.running) return;
  const f = document.getElementById('up-pkg-file')?.files[0];
  if (!f) { toast('请先选择要上传的官方加密升级包 ZIP 文件', true); return; }
  if (!confirm(`即将上传加密升级包并覆盖程序文件。\n文件：${f.name}（${upFmtSize(f.size)}）\n\n系统会严格校验官方 RSA 签名与文件清单，并先自动备份原文件。确定继续吗？`)) return;

  upSetRunning(true);
  const fb = document.getElementById('up-final-banner');
  if (fb) fb.innerHTML = '';
  const logEl = document.getElementById('up-log');
  if (logEl) logEl.innerHTML = '';
  try {
    upSetProgress(4, '正在上传并验证官方签名…');
    upLog('开始上传本地加密包：' + f.name);
    const fd = new FormData();
    fd.append('action', 'prepare_upload');
    fd.append('backup_db', document.getElementById('up-opt-backup-db')?.checked ? '1' : '0');
    fd.append('version_label', f.name.replace(/\.zip$/i, ''));
    fd.append('package', f);
    const prep = await upUploadPost(fd);
    await upRunBackupApplyFinalize(prep);
  } catch (e) {
    upHandleFailure(e);
  } finally {
    upSetRunning(false);
    refreshUpdaterBackups();
  }
}

async function upRunBackupApplyFinalize(prep) {
  const s = prep.stats || {};
  upLog((prep.signature_verified ? '官方 RSA 签名与全量 SHA-256 哈希校验通过！' : '包结构与加密特征校验通过。') +
    ` 文件总数 ${s.total}（覆盖 ${s.overwrite}、新增 ${s.new}、保护跳过 ${s.protected_skipped}）`, '#4ade80');
  const runId = prep.run_id;

  let cur = 0;
  while (true) {
    const b = await upJsonPost({ action: 'backup', run_id: runId, cursor: cur });
    cur = b.next_cursor;
    upSetProgress(12 + (b.total ? (b.processed / b.total) * 28 : 28), `正在备份原文件 (${b.processed}/${b.total})`);
    if (b.done) {
      upLog('原文件备份完成，快照编号：' + runId, '#4ade80');
      if (b.db_note) upLog(b.db_note, '#facc15');
      break;
    }
  }

  cur = 0;
  while (true) {
    const a = await upJsonPost({ action: 'apply', run_id: runId, cursor: cur });
    cur = a.next_cursor;
    upSetProgress(40 + (a.total ? (a.processed / a.total) * 50 : 50), `正在原子写入新文件 (${a.processed}/${a.total})`);
    if (a.done) { upLog('全部文件写入完成，SHA-1 校验一致', '#4ade80'); break; }
  }

  upSetProgress(94, '正在执行数据库结构同步与缓存刷新…');
  const fin = await upJsonPost({ action: 'finalize', run_id: runId });
  upSetProgress(100, '系统升级完成！');
  upLog('系统升级成功，当前版本 v' + fin.version, '#4ade80');
  (fin.notes || []).forEach(n => upLog(n, '#94a3b8'));

  const lv = document.getElementById('up-local-ver');
  if (lv) lv.textContent = 'v' + fin.version;
  const runBtn = document.getElementById('up-btn-run');
  if (runBtn) { runBtn.disabled = true; runBtn.textContent = '已升级至 v' + fin.version; }
  const rMeta = document.getElementById('up-remote-meta');
  if (rMeta) rMeta.innerHTML = '<span>升级完成</span>';
  updaterUi.check = null;
  const tag = document.getElementById('updater-nav-badge');
  if (tag) tag.style.display = 'none';
  const fb = document.getElementById('up-final-banner');
  if (fb) {
    fb.innerHTML = `<div class="card" style="margin:0;background:#f0fdf4;border-color:#bbf7d0;color:#166534;padding:14px 18px">
      <div style="font-weight:750;font-size:15px;margin-bottom:8px">升级成功！当前已运行 v${esc(fin.version)}</div>
      <div class="form-inline" style="gap:10px">
        <button class="btn btn-sm btn-primary" onclick="location.reload()">刷新后台页面</button>
        <button class="btn btn-sm btn-outline" onclick="upRollback('${esc(fin.backup_id)}')">不满意？一键回滚本次更新</button>
      </div></div>`;
  }
}

function upHandleFailure(e) {
  upLog('升级中止：' + e.message, '#f87171');
  upSetProgress(100, '升级未完成（若已写入异常已自动回滚）');
  const fb = document.getElementById('up-final-banner');
  if (fb) {
    fb.innerHTML = `<div class="card" style="margin:0;background:#fef2f2;border-color:#fecaca;color:#b91c1c;padding:14px 18px">
      <div style="font-weight:750;margin-bottom:4px">本次升级未完成</div>
      <div style="font-size:13px;line-height:1.7">${esc(e.message)}</div>
      <div class="hint" style="margin-top:6px">您可以在下方「历史备份」中选择升级前的快照随时一键回滚。</div>
    </div>`;
  }
}

async function upRollback(backupId) {
  if (!confirm('确定回滚到备份 ' + backupId + ' 吗？\n\n系统将恢复该备份中的所有原文件，并删除该次更新新增的文件。')) return;
  try {
    const r = await upJsonPost({ action: 'rollback', backup_id: backupId });
    toast(r.message || '回滚完成');
    setTimeout(() => location.reload(), 700);
  } catch (e) { toast('回滚失败：' + e.message, true); }
}

async function upDeleteBackup(backupId) {
  if (!confirm('确定删除备份 ' + backupId + '？删除后将无法使用该备份进行回滚。')) return;
  try {
    await upJsonPost({ action: 'delete_backup', backup_id: backupId });
    toast('备份已删除');
    refreshUpdaterBackups();
  } catch (e) { toast('删除失败：' + e.message, true); }
}

async function upDownloadDb(backupId) {
  try {
    const res = await fetch(ADMIN_BASE + '/api/admin/update/db-backup?id=' + encodeURIComponent(backupId), {
      headers: { Authorization: 'Bearer ' + adminState.token }
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error?.message || ('HTTP ' + res.status));
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hyuser-db-' + backupId + '.sql';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('数据库备份 SQL 已开始下载');
  } catch (e) { toast('下载失败：' + e.message, true); }
}

async function upSaveConfig() {
  if (updaterUi.running) return;
  try {
    await upJsonPost({
      action: 'save_cfg',
      repo: document.getElementById('up-cfg-repo').value.trim(),
      source_mode: document.getElementById('up-cfg-mode').value,
      branch: document.getElementById('up-cfg-branch').value.trim() || 'auto',
      asset_name: document.getElementById('up-cfg-asset').value.trim(),
      github_token: document.getElementById('up-cfg-token').value.trim(),
      clear_token: document.getElementById('up-cfg-clear-token').checked,
      api_base: document.getElementById('up-cfg-api').value.trim() || 'https://api.github.com',
      mirror_prefix: document.getElementById('up-cfg-mirror').value.trim(),
      timeout: Number(document.getElementById('up-cfg-timeout').value || 120),
      allow_prerelease: document.getElementById('up-cfg-prerelease').checked ? 1 : 0,
      verify_ssl: document.getElementById('up-cfg-ssl').checked ? 1 : 0
    });
    toast('更新源设置已保存');
    updaterUi.check = null;
    const btn = document.getElementById('up-btn-run');
    if (btn) btn.disabled = true;
    loadUpdaterStatus();
  } catch (e) { toast('保存失败：' + e.message, true); }
}
