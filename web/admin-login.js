// 后台管理员独立登录页（动态加密入口 base，只写 uc_admin_token，与前台会话隔离）
(function () {
  const ADMIN_BASE = (window.__UC_BOOTSTRAP__ && window.__UC_BOOTSTRAP__.adminBase) || '/admin';
  const params = new URLSearchParams(location.search);
  const rawReturn = params.get('return_to') || '';
  const returnTo = (rawReturn.startsWith(ADMIN_BASE + '/') || rawReturn === ADMIN_BASE) && !rawReturn.startsWith(ADMIN_BASE + '/login') ? rawReturn : ADMIN_BASE;

  function setAdminToken(token) {
    if (token) localStorage.setItem('uc_admin_token', token);
    else localStorage.removeItem('uc_admin_token');
  }

  function showAlert(msg) {
    const el = document.getElementById('admin-alert');
    if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  document.getElementById('btn-adm-eye').addEventListener('click', function () {
    const input = document.getElementById('adm-password');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    this.textContent = show ? '隐藏' : '显示';
  });

  async function submitAdmin(e) {
    e.preventDefault();
    showAlert('');
    const login_name = document.getElementById('adm-login-name').value.trim();
    const password = document.getElementById('adm-password').value;
    if (!login_name || !password) { showAlert('请输入管理员账号与密码'); return; }
    const btn = document.getElementById('btn-admin-submit');
    btn.disabled = true;
    btn.textContent = '正在验证管理员身份…';
    try {
      const res = await fetch(`${ADMIN_BASE}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login_name, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error?.message || '登录失败');
      setAdminToken(data.access_token);
      btn.textContent = '验证通过，正在进入仪表盘…';
      location.replace(returnTo);
    } catch (err) {
      showAlert(err.message);
      btn.disabled = false;
      btn.textContent = '验证并进入控制台';
    }
  }

  document.getElementById('admin-login-form').addEventListener('submit', submitAdmin);

  (async function checkAdminSession() {
    const tk = localStorage.getItem('uc_admin_token');
    if (!tk) return;
    try {
      const res = await fetch(`${ADMIN_BASE}/api/admin/auth/me`, { headers: { Authorization: 'Bearer ' + tk } });
      if (!res.ok) throw new Error('expired');
      const me = await res.json();
      document.getElementById('existing-admin-name').textContent = `${me.display_name}（${me.role}）`;
      document.getElementById('existing-admin-link').href = returnTo;
      document.getElementById('existing-admin').classList.remove('hidden');
    } catch {
      setAdminToken('');
    }
  })();
})();
