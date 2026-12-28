// 独立用户登录 / 注册门户（仅处理普通用户身份，不含任何后台入口信息）
(function () {
  const params = new URLSearchParams(location.search);
  const rawReturnTo = params.get('return_to') || '';
  const targetAppId = params.get('app_id') || '';
  const bootEnv = (window.__UC_BOOTSTRAP__ && window.__UC_BOOTSTRAP__.env) || 'DEV';
  const state = { mode: 'password', lastLoginMode: 'password', countdownTimer: null, busy: false };

  function safeReturnTo(raw) {
    if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '';
    try {
      const u = new URL(raw, location.origin);
      if (u.origin !== location.origin || u.pathname === '/login' || u.pathname.startsWith('/admin')) return '';
      return u.pathname + u.search + u.hash;
    } catch { return ''; }
  }
  const returnTo = safeReturnTo(rawReturnTo);

  function setCookieToken(token) {
    if (token) {
      localStorage.setItem('uc_token', token);
      document.cookie = `uc_session=${encodeURIComponent(token)}; path=/; SameSite=Lax; max-age=3600`;
    } else {
      localStorage.removeItem('uc_token');
      document.cookie = 'uc_session=; path=/; max-age=0';
    }
  }

  async function request(method, path, body, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = data.error || {};
      throw new Error(err.message || ('请求失败（HTTP ' + res.status + '）'));
    }
    return data;
  }

  function showAlert(msg) {
    const el = document.getElementById('form-alert');
    if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function showDevCode(msgHtml) {
    const el = document.getElementById('dev-code-banner');
    if (!msgHtml) { el.classList.add('hidden'); el.innerHTML = ''; return; }
    el.innerHTML = msgHtml;
    el.classList.remove('hidden');
  }

  function renderMode() {
    const m = state.mode;
    document.querySelectorAll('.primary-tab').forEach(b => b.classList.toggle('active', b.dataset.top === (m === 'register' ? 'register' : 'login')));
    document.querySelectorAll('.method-tab').forEach(b => b.classList.toggle('active', b.dataset.method === m));
    document.getElementById('login-methods').classList.toggle('hidden', m === 'register');
    document.getElementById('code-fields').classList.toggle('hidden', m === 'password');
    document.getElementById('channel-row').classList.toggle('hidden', m === 'password');
    document.getElementById('password-fields').classList.toggle('hidden', m === 'code');
    document.getElementById('nickname-field').classList.toggle('hidden', m !== 'register');
    document.getElementById('password-tip').style.display = m === 'register' ? '' : 'none';

    const meta = {
      password: ['欢迎回来', '登录您的账号，继续畅享应用与会员服务', '登 录', 'current-password'],
      code: ['验证码登录', '使用短信或邮件验证码安全快捷登录', '登录 / 验证', 'off'],
      register: ['创建您的账号', '注册即享免费会员身份，按应用独立累积权益', '注册并登录', 'new-password']
    }[m];
    document.getElementById('form-title').textContent = meta[0];
    document.getElementById('form-subtitle').textContent = meta[1];
    document.getElementById('btn-submit').textContent = meta[2];
    document.getElementById('password-label').textContent = m === 'register' ? '设置登录密码' : '登录密码';
    document.getElementById('f-password').setAttribute('autocomplete', meta[3]);
    showAlert('');
    showDevCode('');
  }

  window.setMode = function (mode) {
    state.mode = mode;
    if (mode === 'password' || mode === 'code') state.lastLoginMode = mode;
    renderMode();
  };

  document.querySelectorAll('.primary-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.top === 'register') window.setMode('register');
      else window.setMode(state.lastLoginMode || 'password');
    });
  });
  document.querySelectorAll('.method-tab').forEach(btn => {
    btn.addEventListener('click', () => window.setMode(btn.dataset.method));
  });

  document.querySelectorAll('input[name="channel"]').forEach(r => {
    r.addEventListener('change', () => showDevCode(''));
  });

  window.togglePassword = function () {
    const input = document.getElementById('f-password');
    input.type = input.type === 'password' ? 'text' : 'password';
  };

  window.showPolicy = function (kind) {
    alert(kind === 'terms'
      ? '用户服务协议（演示文本）：请合法合规使用统一用户中心服务，妥善保管账号凭证，严禁盗用他人身份。正式运营时可接入您的正式协议页面。'
      : '隐私政策（演示文本）：平台仅收集提供身份认证与会员服务所必需的信息，密码经不可逆散列存储，敏感标识加密保护。');
  };

  function startCountdown(seconds) {
    const btn = document.getElementById('btn-send-code');
    let left = seconds;
    clearInterval(state.countdownTimer);
    btn.disabled = true;
    btn.textContent = `${left}s 后重发`;
    state.countdownTimer = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(state.countdownTimer);
        btn.disabled = false;
        btn.textContent = '重新获取';
      } else {
        btn.textContent = `${left}s 后重发`;
      }
    }, 1000);
  }

  window.sendCode = async function () {
    showAlert('');
    const target = document.getElementById('f-target').value.trim();
    const channel = document.querySelector('input[name="channel"]:checked').value;
    if (!target) { showAlert('请先输入手机号或邮箱'); return; }
    const btn = document.getElementById('btn-send-code');
    btn.disabled = true;
    btn.textContent = '发送中…';
    try {
      const d = await request('POST', '/api/v1/auth/verification-codes', {
        target, channel, scene: state.mode === 'register' ? 'REGISTER' : 'LOGIN'
      });
      const codeInput = document.getElementById('f-code');
      const banner = document.getElementById('dev-code-banner');
      if (d.delivery_mode === 'mock' && d.dev_code) {
        codeInput.value = d.dev_code;
        showDevCode(`<b style="color:#c2410c">【模拟调试模式 · 未发送真实${channel === 'EMAIL' ? '邮件' : '短信'}】</b><br/>管理员当前开启了模拟调试开关，测试验证码 <b style="font-size:16px">${d.dev_code}</b> 已自动填入。如需真实收信，请管理员到后台「消息通道」关闭模拟调试并启用真实通道。`);
        if (banner) { banner.style.background = '#fff7ed'; banner.style.borderColor = '#fdba74'; banner.style.color = '#9a3412'; }
      } else {
        codeInput.value = '';
        showDevCode(`验证码已发送至您的${channel === 'EMAIL' ? '邮箱' : '手机'} <b>${target.replace(/</g, '&lt;')}</b>，请查收${channel === 'EMAIL' ? '邮件（如未收到请查看垃圾邮件箱）' : '短信'}，5 分钟内有效。`);
        if (banner) { banner.style.background = '#f0fdf4'; banner.style.borderColor = '#86efac'; banner.style.color = '#166534'; }
      }
      startCountdown(60);
    } catch (e) {
      showAlert(e.message);
      btn.disabled = false;
      btn.textContent = '获取验证码';
    }
  };
  document.getElementById('btn-send-code').addEventListener('click', window.sendCode);

  function finishLogin(d) {
    setCookieToken(d.access_token);
    const submitBtn = document.getElementById('btn-submit');
    submitBtn.textContent = '验证成功，正在进入…';
    location.replace(returnTo || '/');
  }

  async function submitAuth(e) {
    e.preventDefault();
    if (state.busy) return;
    showAlert('');
    const target = document.getElementById('f-target').value.trim();
    const password = document.getElementById('f-password').value;
    const code = document.getElementById('f-code').value.trim();
    const nickname = document.getElementById('f-nickname').value.trim();

    if (!document.getElementById('f-agree').checked) { showAlert('请先勾选并同意用户协议与隐私政策'); return; }
    if (!target) { showAlert('请输入手机号或邮箱'); return; }

    state.busy = true;
    const btn = document.getElementById('btn-submit');
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '正在安全验证…';
    try {
      if (state.mode === 'password') {
        if (!password) throw new Error('请输入登录密码');
        const d = await request('POST', '/api/v1/auth/login', { target, password, ...(targetAppId ? { app_id: targetAppId } : {}) });
        finishLogin(d);
      } else if (state.mode === 'code') {
        if (!code) throw new Error('请输入 6 位验证码');
        const d = await request('POST', '/api/v1/auth/login/code', { target, code, ...(targetAppId ? { app_id: targetAppId } : {}) });
        finishLogin(d);
      } else {
        if (!code) throw new Error('请先获取并填写验证码');
        if (password.length < 8) throw new Error('密码长度至少 8 位');
        const d = await request('POST', '/api/v1/users', { target, code, password, nickname, ...(targetAppId ? { app_id: targetAppId } : {}) });
        finishLogin(d);
      }
    } catch (err) {
      showAlert(err.message);
      btn.disabled = false;
      btn.textContent = oldText;
      state.busy = false;
    }
  }

  window.fillDemoAccount = function () {
    document.getElementById('f-target').value = '13800000000';
    document.getElementById('f-password').value = 'Demo@2026';
    window.setMode('password');
  };

  document.getElementById('auth-form').addEventListener('submit', submitAuth);

  if (bootEnv !== 'PROD') document.getElementById('dev-quick-fill').classList.remove('hidden');

  if (targetAppId && /^\d{11}$/.test(targetAppId)) {
    document.getElementById('sso-banner').classList.remove('hidden');
    document.getElementById('sso-banner-text').textContent = `正在登录到应用（应用 ID：${targetAppId}），首次加入自动获得该应用免费会员身份。`;
  }
  if (returnTo && returnTo.startsWith('/oauth/authorize')) {
    document.getElementById('sso-banner').classList.remove('hidden');
    try {
      const u = new URL(returnTo, location.origin);
      document.getElementById('sso-banner-text').textContent = `应用 ${u.searchParams.get('client_id') || ''} 正在请求单点登录授权，登录后将安全返回应用。`;
    } catch { /* ignore */ }
  }

  renderMode();

  (async function checkExisting() {
    const token = localStorage.getItem('uc_token') || '';
    if (!token) return;
    try {
      const me = await request('GET', '/api/v1/users/me', undefined, token);
      setCookieToken(token);
      if (returnTo) { location.replace(returnTo); return; }
      // 在根路径打开且本地会话仍有效时，自动携带 Cookie 进入个人中心（仅刷新一次）
      if (location.pathname === '/' && params.get('stay') !== '1') {
        location.replace('/');
        return;
      }
      document.getElementById('existing-name').textContent = `${me.nickname || me.identifier_masked}（${me.membership.level_name}）`;
      document.getElementById('existing-session').classList.remove('hidden');
    } catch {
      setCookieToken('');
    }
  })();
})();
