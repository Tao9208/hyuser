// 应用接入 API 文档（独立公开页，挂在登录页入口，不依赖登录态）
(function () {
  'use strict';
  const EPS = Array.isArray(window.API_ENDPOINTS) ? window.API_ENDPOINTS : [];
  const LABELS = window.AUTH_LABELS || {};
  const GUIDES = window.AUTH_GUIDES || {};
  const byId = new Map(EPS.map(function (e) { return [e.id, e]; }));
  const ORIGIN = window.location.origin;
  const copyStore = [];
  let toastTimer = null;

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function code(text) { return '<code>' + esc(text) + '</code>'; }

  function showToast(msg) {
    const el = document.getElementById('copy-toast');
    if (!el) return;
    el.textContent = msg || '已复制到剪贴板';
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }
  function copyText(text) {
    const val = String(text === null || text === undefined ? '' : text);
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast('已复制到剪贴板'); }
      catch (e) { showToast('复制失败，请手动选择文本'); }
      ta.remove();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).then(function () { showToast('已复制到剪贴板'); }).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ==================== 四大对接模块 ==================== */
  const SECTIONS = [
    {
      id: 'login',
      num: '01',
      title: '注册登录对接',
      short: '统一账号 · 单点登录 · 令牌管理',
      summary: '让您的软件应用直接复用用户中心的注册与登录能力。推荐使用 OIDC 授权码 + PKCE 单点登录：用户无需在应用内重复注册，登录后即可获取全局唯一 user_id（sub），并自动加入本应用会员体系；同时提供验证码 / 密码注册登录接口，方便自建登录表单的应用直接接入。',
      tags: ['OIDC 授权码 + PKCE', '全局唯一 user_id', 'RS256 JWT', '独立登录页 /login'],
      guide: function () {
        return '' +
          '<div class="guide">' +
            '<h3>方式一：OIDC 单点登录（推荐）</h3>' +
            '<ol class="steps">' +
              '<li><b>创建并审批应用。</b>管理员在后台「应用管理」创建应用并完成接入审核（状态为 ' + code('ACTIVE') + '），拿到 11 位 ' + code('app_id') + '、' + code('client_id') + '、' + code('client_secret') + '；在应用配置中登记精确回调地址 ' + code('redirect_uris') + '，并确保 ' + code('allowed_scopes') + ' 至少包含 ' + code('openid profile') + '。</li>' +
              '<li><b>生成 PKCE 参数。</b>应用前端生成随机 ' + code('state') + '（防 CSRF）与 ' + code('code_verifier') + '（43~128 位随机串），计算 ' + code('code_challenge = base64url(SHA-256(code_verifier))') + '（不含 = 填充）。</li>' +
              '<li><b>引导用户授权。</b>让用户浏览器访问 ' + code('GET /oauth/authorize') + '，携带 ' + code('client_id') + '、' + code('redirect_uri') + '、' + code('response_type=code') + '、' + code('scope=openid profile') + '、' + code('state') + '、' + code('code_challenge') + '、' + code('code_challenge_method=S256') + '。用户未登录时会自动 302 跳转到独立登录注册页 ' + code('/login?return_to=...') + '，登录或注册成功后自动回到授权端点继续下发授权码。</li>' +
              '<li><b>换取令牌。</b>回调地址收到 ' + code('?code=...&state=...') + ' 后，应用服务端调用 ' + code('POST /oauth/token') + '（' + code('grant_type=authorization_code') + '、' + code('code') + '、' + code('client_id') + '、' + code('redirect_uri') + '、' + code('code_verifier') + '），获取 ' + code('access_token') + '、' + code('id_token') + ' 与 ' + code('refresh_token') + '（access_token 有效期 3600 秒）。授权码 5 分钟有效且一次性使用。</li>' +
              '<li><b>获取用户身份。</b>使用 ' + code('Authorization: Bearer <access_token>') + ' 调用 ' + code('GET /oauth/userinfo') + '，将返回的 ' + code('sub') + ' 作为用户在本应用内的唯一标识；' + code('id_token') + ' 可配合 ' + code('GET /oauth/jwks') + ' 公钥离线验签。</li>' +
              '<li><b>刷新与退出。</b>令牌过期时用 ' + code('POST /oauth/token') + '（' + code('grant_type=refresh_token') + '）刷新，旧 refresh_token 立即作废并轮换；用户退出登录时调用 ' + code('POST /oauth/revoke') + ' 吊销令牌。</li>' +
            '</ol>' +
            '<div class="callout callout-info"><strong>自动纳入应用：</strong>用户首次通过 SSO 登录您的应用后会自动纳入该应用会员体系，初始等级为 ' + code('FREE') + ' 免费用户；如需由应用服务端主动开通，可调用 ' + code('POST /open/apps/{appId}/users:register') + '（见「权益对接」）。</div>' +
            '<h3>授权跳转链接示例</h3>' +
            codeBox('GET /oauth/authorize 示例', ORIGIN + '/oauth/authorize?client_id=<client_id>&redirect_uri=<redirect_uri>&response_type=code&scope=openid%20profile&state=<state>&code_challenge=<code_challenge>&code_challenge_method=S256') +
            '<h3>方式二：账号注册 / 登录接口（自建表单时使用）</h3>' +
            '<p>如果您的应用希望使用自己的登录界面，可直接对接以下公开接口，拿到用户中心的用户令牌（' + code('realm=USER') + ' 的 RS256 JWT）：</p>' +
            '<ul>' +
              '<li>发送验证码：' + code('POST /api/v1/auth/verification-codes') + '（' + code('scene=REGISTER / LOGIN') + '，通道 ' + code('SMS / EMAIL') + '）。未开启真实通道时会明确报错，<b>绝不会模拟发码或自动填码</b>。</li>' +
              '<li>注册新用户：' + code('POST /api/v1/users') + '（验证码 + 密码 ≥ 8 位，可携带 ' + code('app_id') + ' 同步加入该应用，直接返回 ' + code('user_id') + ' 与令牌）。</li>' +
              '<li>密码登录：' + code('POST /api/v1/auth/login') + '；验证码登录：' + code('POST /api/v1/auth/login/code') + '。</li>' +
              '<li>登录后查看当前用户：' + code('GET /api/v1/users/me') + '。</li>' +
            '</ul>' +
            '<div class="callout callout-warn"><strong>令牌使用：</strong>用户令牌有效期 1 小时，调用用户身份接口时放在请求头 ' + code('Authorization: Bearer <access_token>') + '；后台管理员令牌属于独立域，不能用于前台用户接口。</div>' +
          '</div>';
      },
      blocks: [
        {
          title: 'OIDC 单点登录',
          desc: '标准授权码 + PKCE 流程，应用无需接触用户密码。',
          endpoints: ['oauth-authorize', 'oauth-token', 'oauth-userinfo', 'oauth-jwks', 'oauth-revoke']
        },
        {
          title: '账号注册 / 登录接口（自建表单）',
          desc: '由您的应用自行呈现登录注册界面时直接调用。',
          endpoints: ['send-code', 'register', 'login-password', 'login-code', 'get-me']
        }
      ]
    },
    {
      id: 'entitlement',
      num: '02',
      title: '权益对接',
      short: '应用独立权益 · 等级绑定 · 最终权益合并',
      summary: '用户中心为每个应用单独维护会员等级与权益。接入应用只需在运行时查询用户在指定应用下的最终权益（是否解锁、配额、时长、折扣或自定义属性），即可完成功能鉴权；权益目录与等级绑定通过开发阶段上报、沙箱预校验、发布审核后生效。',
      tags: ['应用独立权益', '最终权益合并', 'HMAC-SHA256 应用签名', '沙箱预校验 → 发布审核'],
      guide: function () {
        const signatureExample = GUIDES.appSignature || '';
        return '' +
          '<div class="guide">' +
            '<h3>权益模型</h3>' +
            '<div class="kv-grid">' +
              '<div class="kv-item"><strong>权益编码 code</strong><span>小写字母开头，如 ' + code('feature.ai_assistant') + '、' + code('quota.storage_gb') + '；同一应用内全局唯一。</span></div>' +
              '<div class="kv-item"><strong>权益类型 type</strong><span>' + code('FEATURE_SWITCH') + ' 功能开关 / ' + code('QUOTA') + ' 配额 / ' + code('DURATION') + ' 时长 / ' + code('DISCOUNT') + ' 折扣 / ' + code('CUSTOM_ATTRIBUTE') + ' 自定义属性。</span></div>' +
              '<div class="kv-item"><strong>合并策略 merge_policy</strong><span>' + code('OVERRIDE') + ' 覆盖（默认）/ ' + code('ADDITIVE') + ' 数值累加 / ' + code('MAX') + ' 取最大值。</span></div>' +
              '<div class="kv-item"><strong>等级绑定 level_bindings</strong><span>按 ' + code('FREE / MONTHLY / YEARLY / LIFETIME') + ' 四档分别配置取值；功能开关为布尔值，配额 / 时长 / 折扣为非负数值。</span></div>' +
            '</div>' +
            '<p><b>最终权益合并优先级：</b>平台全局绑定 → 当前应用（app_id）等级绑定（按 priority 升序）→ 用户级单独授予（最高优先级）。' + code('GET /api/v1/apps/{appId}/entitlements/me') + ' 返回合并后的最终值与来源 ' + code('source') + '，应用直接按最终值鉴权即可。</p>' +
            '<h3>对接步骤</h3>' +
            '<ol class="steps">' +
              '<li><b>准备应用。</b>在后台创建并审批应用；在应用配置的 ' + code('allowed_scopes') + ' 中确保包含 ' + code('entitlement:report:dev') + '（上报权益需要），如使用服务端纳入用户还需包含 ' + code('openid') + '。</li>' +
              '<li><b>上报权益目录与等级绑定。</b>开发阶段调用 ' + code('POST /open/apps/{appId}/entitlements:report') + '（应用 HMAC 签名 + DEV 环境凭证），请求体必须包含 ' + code('env="DEV"') + '、' + code('schema_version="1.0.0"') + ' 与权益数组。同一 ' + code('report_id') + ' 相同内容幂等返回，内容不同返回 409。此操作仅写入草稿，不影响线上生效权益。</li>' +
              '<li><b>沙箱预校验。</b>调用 ' + code('POST /open/apps/{appId}/entitlements/drafts/{draftId}/validate') + ' 模拟草稿与正式版本合并结果，确认各等级各权益取值符合预期（可传入测试用户 ' + code('user_id') + '）。</li>' +
              '<li><b>提交发布。</b>调用 ' + code('POST /open/apps/{appId}/entitlements/drafts/{draftId}/submit-release') + ' 生成发布申请（PENDING）；平台管理员审核通过后权益正式生效。</li>' +
              '<li><b>运行时查询。</b>用户进入应用后，应用前端或服务端用用户令牌调用 ' + code('GET /api/v1/apps/{appId}/entitlements/me') + '，按返回的 ' + code('items[]') + ' 最终值控制功能与配额。</li>' +
            '</ol>' +
            '<h3>把用户纳入本应用会员体系</h3>' +
            '<p>以下任一方式均可让用户在您的应用下拥有独立会员记录（初始等级 ' + code('FREE') + '，重复调用幂等，不影响已开通的付费会员）：</p>' +
            '<ul>' +
              '<li>已登录用户调用 ' + code('POST /api/v1/apps/{appId}/join') + '（用户令牌）；</li>' +
              '<li>注册时在 ' + code('POST /api/v1/users') + ' 请求体中携带 ' + code('app_id') + '；</li>' +
              '<li>用户通过 SSO 首次登录您的应用时自动纳入；</li>' +
              '<li>应用服务端调用 ' + code('POST /open/apps/{appId}/users:register') + '（应用签名）主动纳入指定平台用户。</li>' +
            '</ul>' +
            '<h3>应用态 HMAC-SHA256 签名（所有 /open/ 应用服务端接口必须）</h3>' +
            '<p>请求头携带 ' + code('X-Client-Id') + '、' + code('X-Timestamp') + '（毫秒时间戳，与服务端偏差 ≤ 300 秒）、' + code('X-Nonce') + '（随机串防重放）、' + code('X-Signature') + '。规范串 5 段用换行符连接，PATH 不含 query，bodyHash 为原始请求体字节的 SHA-256 小写 hex：</p>' +
            codeBox('规范串', 'METHOD(大写)\\nPATH(不含 query)\\nX-Timestamp(毫秒)\\nX-Nonce\\nhex(SHA-256(rawBody))') +
            codeBox('JavaScript 签名示例', signatureExample) +
            '<div class="callout callout-warn"><strong>注意：</strong>签名使用的 ' + code('client_secret') + ' 仅保存在应用服务端，<b>严禁放入前端代码</b>；签名时 PATH 不包含查询字符串，bodyHash 必须与实际发送的字节完全一致。</div>' +
            '<div class="callout callout-info"><strong>站点授权应用：</strong>如果您的应用采用站点授权模式（用户绑定域名购买站点 VIP，模块权益以 ' + code('site.*') + ' 命名空间管理），可由应用服务端调用 ' + code('POST /open/apps/{appId}/license-entitlements/sync') + ' 将模块权益目录同步到用户中心，用户侧权益查询仍使用同一个最终权益接口。</div>' +
          '</div>';
      },
      blocks: [
        {
          title: '用户加入与运行时权益查询',
          desc: '应用接入后，用用户令牌查询最终权益并控制功能。',
          endpoints: ['public-app-catalog', 'join-app', 'my-registered-apps', 'app-provision-user', 'get-my-ent']
        },
        {
          title: '权益目录上报与发布（应用服务端签名）',
          desc: '定义权益项、按等级绑定取值，预校验后提交审核发布。',
          endpoints: ['report-ent', 'validate-draft', 'submit-release']
        },
        {
          title: '站点授权应用（模块权益同步）',
          desc: '站点授权 / 博客类应用把模块权益目录同步到用户中心。',
          endpoints: ['site-entitlement-sync']
        }
      ]
    },
    {
      id: 'membership',
      num: '03',
      title: '会员等级',
      short: '四档等级 · 各应用独立订阅 · 后台可手动调级',
      summary: '用户中心内置 FREE / MONTHLY / YEARLY / LIFETIME 四档会员等级。用户在每个应用（app_id）以及平台范围（PLATFORM）内的等级与有效期独立计算、互不影响；每个等级解锁哪些权益由「权益对接」中的等级绑定决定。',
      tags: ['FREE / MONTHLY / YEARLY / LIFETIME', 'PLATFORM 与应用 scope 独立', 'LIFETIME 永久有效', '支持管理员手动调级'],
      guide: function () {
        return '' +
          '<div class="guide">' +
            '<h3>等级字典</h3>' +
            '<div class="table-wrap"><table><thead><tr><th>等级 code</th><th>名称</th><th>优先级</th><th>时长</th><th>可购买</th><th>自动续费</th><th>说明</th></tr></thead><tbody>' +
              '<tr><td>' + code('FREE') + '</td><td>免费用户</td><td>0</td><td>永久有效（expires_at=null）</td><td class="req-no">否</td><td class="req-no">否</td><td>新用户默认等级，能力由应用等级绑定决定</td></tr>' +
              '<tr><td>' + code('MONTHLY') + '</td><td>月度订阅会员</td><td>10</td><td>1 个月</td><td class="req-yes">是</td><td class="req-yes">支持</td><td>按月订阅，到期后回到 FREE（或更低有效等级）</td></tr>' +
              '<tr><td>' + code('YEARLY') + '</td><td>年费订阅会员</td><td>20</td><td>1 年</td><td class="req-yes">是</td><td class="req-yes">支持</td><td>按年订阅</td></tr>' +
              '<tr><td>' + code('LIFETIME') + '</td><td>终身会员</td><td>30</td><td>永久有效（is_lifetime=true）</td><td class="req-yes">是</td><td class="req-no">否</td><td>一次购买长期有效</td></tr>' +
            '</tbody></table></div>' +
            '<h3>关键规则</h3>' +
            '<ul>' +
              '<li><b>作用域隔离：</b>订阅按 ' + code('app_id') + '（具体应用）与 ' + code('PLATFORM') + '（平台通用）分别存储。用户在同一时间可在 A 应用是 LIFETIME、在 B 应用是 FREE、平台范围是 YEARLY，互不影响。</li>' +
              '<li><b>查询当前等级：</b>' + code('GET /api/v1/subscriptions/me?app_id=<PLATFORM|应用ID>') + ' 返回该范围内当前有效（ACTIVE 且未过期）的最高优先级订阅与等级对象；缺省 ' + code('app_id=PLATFORM') + '。</li>' +
              '<li><b>等级生效方式：</b>① 用户通过模块 04 的正式支付下单并到账后自动开通 / 续期对应范围等级并同步权益；② 管理员在后台「前台普通用户 → 调整会员等级」或应用用户列表中手动调整（立即生效、支持指定有效期，接口 ' + code('POST /api/admin/users/{userId}/assign-level') + ' 与 ' + code('POST /api/admin/apps/{appId}/users/{userId}/assign-level') + '，管理员令牌）。</li>' +
              '<li><b>已停止免费开通：</b>' + code('POST /api/v1/subscriptions') + ' 不再允许直接开通或升级会员：仅传 ' + code('preview=true') + ' 时可预览等级变更（不扣费、不落库）；非预览请求一律返回 ' + code('403 PAYMENT_REQUIRED') + '。正式开通请走支付下单接口。</li>' +
              '<li><b>取消订阅：</b>' + code('POST /api/v1/subscriptions/cancel') + ' 可关闭对应范围的自动续费 / 取消订阅，已付费有效期不受影响。</li>' +
              '<li><b>站点授权应用：</b>站点授权类应用（SITE_LICENSE）的 ' + code('is_vip') + ' 由该应用作用域下全部模块权益是否解锁决定，用户通过站点 VIP 授权购买获得，详见模块 04。</li>' +
            '</ul>' +
            '<div class="callout callout-info"><strong>与权益的配合：</strong>等级本身只表示会员等级；某项具体功能是否可用、配额多少，请始终以「权益对接」的最终权益接口 ' + code('GET /api/v1/apps/{appId}/entitlements/me') + ' 为准。</div>' +
          '</div>';
      },
      blocks: [
        {
          title: '等级字典与订阅查询',
          desc: '查询等级定义、当前订阅状态以及取消订阅。',
          endpoints: ['list-levels', 'get-my-sub', 'cancel-sub']
        },
        {
          title: '订阅变更预览（不落库）',
          desc: '仅用于前台展示变更预览，真正开通必须走支付下单或管理员调整。',
          endpoints: ['create-sub']
        }
      ]
    },
    {
      id: 'payment',
      num: '04',
      title: '费用信息支付通道对接',
      short: '套餐价格 · 正式支付通道 · 下单与到账查询',
      summary: '查询指定范围（平台或当前应用）的会员套餐最终价格与可用支付通道，按用户选择发起正式支付，到账后系统自动开通对应范围的会员并同步权益。仅支持支付宝当面付（ALIPAY_F2F）、PayPal、Stripe Checkout 正式通道，模拟支付已永久停用；未启用通道时不能下单。',
      tags: ['ALIPAY_F2F（CNY）', 'PAYPAL', 'STRIPE_CHECKOUT', '模拟支付已永久停用'],
      guide: function () {
        return '' +
          '<div class="guide">' +
            '<h3>费用字段说明（重点）</h3>' +
            '<div class="kv-grid">' +
              '<div class="kv-item"><strong>三通道独立价格</strong><span>每个套餐档位分别配置 ' + code('price') + '（支付宝，CNY）、' + code('paypal_price') + '（PayPal 币种）、' + code('stripe_price') + '（Stripe 币种）；下单时按所选通道取对应金额。</span></div>' +
              '<div class="kv-item"><strong>全局价 + 按应用覆盖价</strong><span>后台「支付通道设置 → 会员套餐定价」维护全局三档价格 ' + code('membership_plans') + '，并可按应用单独覆盖 ' + code('app_plan_prices') + '（未覆盖字段自动回退全局价）。</span></div>' +
              '<div class="kv-item"><strong>可用性标识</strong><span>' + code('enabled') + ' 表示套餐是否开放购买；' + code('payment_ready') + ' 与 ' + code('available_channels') + ' 表示当前是否有可用正式支付通道；' + code('dev_sim_available') + ' 恒为 ' + code('false') + '。</span></div>' +
              '<div class="kv-item"><strong>站点授权应用</strong><span>若目标应用为站点授权类应用，' + code('GET /api/v1/membership-plans') + ' 会返回 ' + code('is_site_license:true') + ' 与 ' + code('site_license') + ' 对象（真实站点 VIP 价格、产品名、域名、my_auth_id），应引导走站点授权 VIP 收银台。</span></div>' +
            '</div>' +
            '<h3>会员套餐购买流程</h3>' +
            '<ol class="steps">' +
              '<li><b>查价格与通道。</b>用户令牌调用 ' + code('GET /api/v1/membership-plans?app_id=<PLATFORM|11位应用ID>') + ' 获取三档套餐最终价格、是否开放购买以及 ' + code('available_channels') + '；也可调用 ' + code('GET /api/v1/payments/channels') + ' 查看三通道启用与配置可用状态。</li>' +
              '<li><b>创建支付订单。</b>用户选择套餐与通道后，调用 ' + code('POST /api/v1/payments/membership-checkout') + '（' + code('level_code') + '、' + code('app_id') + '、' + code('channel') + '）：支付宝返回 ' + code('type=QR_CODE') + ' 与 ' + code('qr_code') + '（用二维码组件渲染供扫码，30 分钟内有效）；PayPal / Stripe 返回 ' + code('type=REDIRECT') + ' 与 ' + code('redirect_url') + '，引导用户跳转收银台付款。同一用户同范围同套餐同通道未过期的待支付订单会自动复用（' + code('reused:true') + '）。</li>' +
              '<li><b>支付回跳 / 查单确认。</b>支付完成后调用 ' + code('POST /api/v1/payments/orders/{outTradeNo}/sync') + ' 主动向支付网关核实并触发入账（支付宝无需公网回调也能查单到账；PayPal 回跳的 ' + code('token') + ' 作为 ' + code('paypal_order_id') + ' 传入；Stripe 回跳的 ' + code('session_id') + ' 传入）。也可随时通过 ' + code('GET /api/v1/payments/orders/{outTradeNo}') + ' 查询订单状态，' + code('status=PAID') + ' / ' + code('paid=true') + ' 表示已到账，会员已自动开通或续期。</li>' +
            '</ol>' +
            '<div class="callout callout-warn"><strong>支付安全：</strong>模拟支付通道 ' + code('DEV_SIM') + ' 已从前台与后端彻底移除（请求返回 ' + code('403 DEV_SIM_DISABLED') + '）；支付到账采用服务端验签 / 主动查单并严格核对金额与币种。若通道未启用或密钥不完整，下单返回 ' + code('400 PAYMENT_CHANNEL_DISABLED') + '，请管理员先在后台完成支付配置。</div>' +
            '<div class="callout callout-info"><strong>费用与开通范围：</strong>会员下单的 ' + code('app_id') + ' 决定开通范围（' + code('PLATFORM') + ' 为平台通用会员，11 位应用 ID 为该应用专属会员）；站点授权应用直接走会员下单会返回 ' + code('400 SITE_LICENSE_USE_VIP_CHECKOUT') + '，需改走站点授权收银台 ' + code('POST /api/v1/licenses/{authId}/checkout') + '。</div>' +
            '<h3>站点授权 VIP 购买（授权产品 / 站点授权应用）</h3>' +
            '<ol class="steps">' +
              '<li>通过 ' + code('GET /api/v1/license/products') + ' 获取已上架授权产品；通过 ' + code('GET /api/v1/license/plan') + ' 获取站点 VIP 套餐与纳入权益系统的模块目录。</li>' +
              '<li>用户通过 ' + code('GET /api/v1/licenses') + ' 查看自己的授权记录（含 ' + code('authId') + '）；如需新绑定域名/IP，先调用 ' + code('POST /api/v1/licenses') + ' 创建授权。</li>' +
              '<li>调用 ' + code('POST /api/v1/licenses/{authId}/checkout') + '（' + code('channel') + '）创建订单并拉起支付宝 / PayPal / Stripe，到账后自动解锁 VIP 与全部模块权益。</li>' +
            '</ol>' +
            '<h3>服务端支付回调（供支付平台调用，应用侧通常无需自行对接）</h3>' +
            '<p>支付宝 / PayPal / Stripe 的异步通知分别由 ' + code('POST /api/v1/payments/notify/alipay') + '、' + code('POST /api/v1/payments/notify/paypal') + '、' + code('POST /api/v1/payments/notify/stripe') + ' 接收并验签入账。若您使用通用自定义回调 ' + code('POST /api/v1/webhooks/payment') + '：该通道<b>默认关闭</b>，需管理员在后台开启并设置不少于 16 位的强随机 ' + code('webhook_secret') + '（弱密钥或默认密钥会被拒绝）；验签方式为 ' + code('X-Payment-Signature = hex(HMAC-SHA256(rawBody, webhook_secret))') + '，并使用 ' + code('event_id') + ' 做幂等去重。</p>' +
            '<div class="callout callout-ok"><strong>无需支付即可开通？</strong>可以通过管理员在后台「前台普通用户 → 调整会员等级」或应用用户列表「调整会员等级」手动开通 / 调整，立即生效并同步权益。</div>' +
          '</div>';
      },
      blocks: [
        {
          title: '套餐价格与支付通道',
          desc: '查询平台 / 指定应用的会员套餐最终价格、授权产品费用及可用支付通道。',
          endpoints: ['membership-plans', 'pay-channels', 'license-plan', 'license-products']
        },
        {
          title: '会员套餐下单与查单',
          desc: '用户购买会员套餐的正式下单、订单列表 / 详情与主动查单入账。',
          endpoints: ['membership-checkout', 'pay-orders-my', 'pay-order-get', 'pay-order-sync']
        },
        {
          title: '站点授权 VIP 购买',
          desc: '站点授权应用的授权列表、创建绑定与 VIP 收银台下单。',
          endpoints: ['license-list', 'license-create', 'pay-checkout']
        },
        {
          title: '支付回调通知（服务端）',
          desc: '接收支付平台异步通知并验签入账；通用回调默认关闭。',
          endpoints: ['pay-notify-alipay', 'pay-notify-paypal', 'pay-notify-stripe', 'payment-webhook']
        }
      ]
    }
  ];

  const RESPONSE_FALLBACK = {
    'pay-notify-alipay': 'success',
    'pay-notify-paypal': 'success',
    'pay-notify-stripe': 'success'
  };

  function codeBox(label, text) {
    const idx = copyStore.push(String(text === null || text === undefined ? '' : text)) - 1;
    return '<div class="code-box"><div class="code-box-top"><span>' + esc(label) + '</span>' +
      '<button type="button" class="copy-btn" data-copy-idx="' + idx + '">复制</button></div>' +
      '<pre>' + esc(text) + '</pre></div>';
  }

  function formatSample(val) {
    if (val === null || val === undefined) return '';
    if (typeof val === 'string') return val;
    try { return JSON.stringify(val, null, 2); } catch (e) { return String(val); }
  }

  function buildHeaders(ep) {
    const headers = [];
    if (ep.method !== 'GET' && ep.method !== 'HEAD') {
      headers.push({ name: 'Content-Type', required: '必填', example: 'application/json', desc: '请求体为 JSON 编码' });
    }
    if (ep.authType === 'user') {
      headers.push({ name: 'Authorization', required: '必填', example: 'Bearer eyJhbGciOiJSUzI1NiIs...', desc: '前台普通用户 access_token（OIDC 或登录接口签发，有效期 1 小时）' });
    } else if (ep.authType === 'browser') {
      headers.push({ name: 'Cookie', required: '视会话', example: 'uc_session=<用户 access_token>', desc: '已有用户中心登录会话时浏览器自动携带；未登录的浏览器导航会自动跳转 /login 完成登录' });
    } else if (ep.authType === 'app') {
      headers.unshift(
        { name: 'X-Client-Id', required: '必填', example: 'demo-dev', desc: '应用 DEV 环境 client_id' },
        { name: 'X-Timestamp', required: '必填', example: '1766726400000', desc: '毫秒时间戳，与服务器时间偏差不超过 300 秒' },
        { name: 'X-Nonce', required: '必填', example: '<随机 UUID>', desc: '防重放随机串，每次请求唯一' },
        { name: 'X-Signature', required: '必填', example: '<hmac-sha256 hex>', desc: '使用 client_secret 对 5 段规范串做 HMAC-SHA256' }
      );
    } else if (ep.authType === 'payment') {
      headers.unshift(
        { name: 'X-Payment-Signature', required: '必填', example: '<hex>', desc: 'hex(HMAC-SHA256(rawBody, webhook_secret))' }
      );
    }
    (ep.headers || []).forEach(function (h) { headers.push(h); });
    return headers;
  }

  function headersTable(ep) {
    const rows = buildHeaders(ep);
    if (!rows.length) return '';
    return '<h5>请求头（Headers）</h5><div class="table-wrap"><table><thead><tr><th>Header</th><th>必填</th><th>示例值</th><th>说明</th></tr></thead><tbody>' +
      rows.map(function (h) {
        return '<tr><td><code>' + esc(h.name) + '</code></td><td>' + esc(h.required || '-') + '</td><td class="mono">' + esc(h.example || '') + '</td><td>' + esc(h.desc || '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function simpleTable(rows, headers, rowFn) {
    if (!rows || !rows.length) return '';
    return '<div class="table-wrap"><table><thead><tr>' + headers.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + rowFn(r) + '</tr>'; }).join('') + '</tbody></table></div>';
  }

  function endpointCard(ep) {
    const authLabel = LABELS[ep.authType] || ep.authType || '';
    const sampleText = ep.method !== 'GET' && ep.sampleBody !== null && ep.sampleBody !== undefined ? formatSample(ep.sampleBody) : '';
    const responseText = formatSample(ep.responseSample !== undefined ? ep.responseSample : RESPONSE_FALLBACK[ep.id]);
    const errs = ep.errors || [];
    const body = [];
    const headersHtml = headersTable(ep);
    if (headersHtml) body.push(headersHtml);
    if (ep.pathParams && ep.pathParams.length) {
      body.push('<h5>路径参数（Path Parameters）</h5>' + simpleTable(ep.pathParams, ['参数', '必填', '说明'], function (p) {
        return '<td><code>' + esc(p.name) + '</code></td><td>' + esc(p.required || '-') + '</td><td>' + esc(p.desc) + '</td>';
      }));
    }
    if (ep.queryParams && ep.queryParams.length) {
      body.push('<h5>查询参数（Query Parameters）</h5>' + simpleTable(ep.queryParams, ['参数', '必填', '说明'], function (p) {
        return '<td><code>' + esc(p.name) + '</code></td><td>' + esc(p.required || '-') + '</td><td>' + esc(p.desc) + '</td>';
      }));
    }
    if (ep.bodyFields && ep.bodyFields.length) {
      body.push('<h5>请求体字段（Body JSON）</h5>' + simpleTable(ep.bodyFields, ['字段', '类型', '必填', '说明'], function (f) {
        return '<td><code>' + esc(f.name) + '</code></td><td><code>' + esc(f.type || '-') + '</code></td><td>' + esc(f.required || '-') + '</td><td>' + esc(f.desc || '') + '</td>';
      }));
    }
    if (ep.bodySubSchema && ep.bodySubSchema.length) {
      body.push('<h5>entitlements[] 子项字段约束</h5>' + simpleTable(ep.bodySubSchema, ['字段', '类型', '约束说明'], function (f) {
        return '<td><code>' + esc(f.name) + '</code></td><td><code>' + esc(f.type || '-') + '</code></td><td>' + esc(f.desc || '') + '</td>';
      }));
    }
    if (sampleText) body.push('<h5>请求示例</h5>' + codeBox('Request JSON', sampleText));
    if (responseText) body.push('<h5>成功响应示例（HTTP ' + esc(ep.responseStatus || 200) + '）</h5>' + codeBox('Response', responseText));
    if (errs.length) {
      body.push('<h5>常见业务错误码</h5>' + simpleTable(errs, ['HTTP', '错误码 code', '触发条件'], function (e) {
        return '<td><b>' + esc(e.status) + '</b></td><td><code>' + esc(e.code) + '</code></td><td>' + esc(e.desc) + '</td>';
      }));
    }
    const notesHtml = ep.notes && ep.notes.length
      ? '<div class="ep-notes"><b>说明：</b>' + ep.notes.map(esc).join('<br/>') + '</div>' : '';
    const detailsBody = body.length ? body.join('') : '<p class="toolbar-hint" style="margin:4px 0 0">该接口无额外请求参数，按路径即可调用。</p>';
    const searchText = [ep.title, ep.path, ep.method, ep.desc, ep.id].join(' ').toLowerCase();
    return '' +
      '<article class="ep-card" id="ep-' + esc(ep.id) + '" data-ep-id="' + esc(ep.id) + '" data-search="' + esc(searchText) + '">' +
        '<div class="ep-top">' +
          '<span class="method method-' + esc(ep.method) + '">' + esc(ep.method) + '</span>' +
          '<code class="ep-path">' + esc(ep.path) + '</code>' +
          '<button type="button" class="copy-btn" data-copy="' + esc(ep.path) + '">复制路径</button>' +
        '</div>' +
        '<div class="ep-title-row"><h4>' + esc(ep.title) + '</h4><span class="auth-badge">' + esc(authLabel) + '</span></div>' +
        '<p class="ep-desc">' + esc(ep.desc) + '</p>' +
        notesHtml +
        '<details class="ep-details"><summary>参数、请求与响应示例</summary><div class="ep-body">' + detailsBody + '</div></details>' +
      '</article>';
  }

  function renderSidebar() {
    const sidebar = document.getElementById('doc-sidebar');
    if (!sidebar) return;
    const parts = [];
    parts.push('<div class="sidebar-title">文档目录</div>');
    parts.push('<input class="sidebar-search" id="doc-search" type="search" placeholder="搜索接口路径、名称…" autocomplete="off" />');
    SECTIONS.forEach(function (sec) {
      parts.push('<a class="nav-sec" href="#sec-' + sec.id + '"><span class="nav-idx">' + esc(sec.num) + '</span><span>' + esc(sec.title) + '</span></a>');
      sec.blocks.forEach(function (block) {
        const epsInBlock = block.endpoints.map(function (id) { return byId.get(id); }).filter(Boolean);
        if (!epsInBlock.length) return;
        parts.push('<div class="nav-block-wrap" data-nav-block>' +
          '<div class="nav-block">' + esc(block.title) + '</div>' +
          epsInBlock.map(function (ep) {
            return '<a class="nav-ep" href="#ep-' + esc(ep.id) + '" data-nav-ep="' + esc(ep.id) + '">' +
              '<span class="method method-' + esc(ep.method) + '">' + esc(ep.method) + '</span>' +
              '<span class="nav-ep-txt">' + esc(ep.path) + '</span></a>';
          }).join('') + '</div>');
      });
    });
    parts.push('<div class="nav-no-result" id="nav-no-result">没有匹配的接口</div>');
    parts.push('<div class="sidebar-foot">需要全部接口（含内部管理与在线调试）？<br/><a href="/docs">前往完整接口文档 →</a><br/><a href="/openapi.yaml" target="_blank" rel="noopener">下载 OpenAPI 3.0 契约</a></div>');
    sidebar.innerHTML = parts.join('');
  }

  function renderModuleCards() {
    const wrap = document.getElementById('module-cards');
    if (!wrap) return;
    wrap.innerHTML = SECTIONS.map(function (sec) {
      let count = 0;
      sec.blocks.forEach(function (b) { count += b.endpoints.length; });
      return '<a class="module-card" href="#sec-' + sec.id + '">' +
        '<div class="mc-top"><span class="mc-num">MODULE ' + esc(sec.num) + '</span><span class="mc-count">' + count + ' 个接口</span></div>' +
        '<strong>' + esc(sec.title) + '</strong><small>' + esc(sec.short) + '</small></a>';
    }).join('');
  }

  function renderMain() {
    const wrap = document.getElementById('doc-main-content');
    if (!wrap) return;
    wrap.innerHTML = SECTIONS.map(function (sec) {
      const blocksHtml = sec.blocks.map(function (block) {
        const eps = block.endpoints.map(function (id) { return byId.get(id); }).filter(Boolean);
        if (!eps.length) return '';
        return '<div class="block" data-doc-block>' +
          '<h4 class="block-title">' + esc(block.title) + '</h4>' +
          '<p class="block-desc">' + esc(block.desc) + '</p>' +
          eps.map(endpointCard).join('') + '</div>';
      }).join('');
      return '<section class="doc-section" id="sec-' + esc(sec.id) + '" data-section="' + esc(sec.id) + '">' +
        '<div class="sec-head"><div class="sec-num">' + esc(sec.num) + '</div><div><h2>' + esc(sec.title) + '</h2><p class="sec-sub">' + esc(sec.summary) + '</p></div></div>' +
        '<div class="sec-tags">' + sec.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' +
        sec.guide() + blocksHtml +
        '</section>';
    }).join('');
    let total = 0;
    SECTIONS.forEach(function (sec) { sec.blocks.forEach(function (b) { total += b.endpoints.length; }); });
    const hint = document.getElementById('doc-count-hint');
    if (hint) hint.textContent = '共 4 大对接模块 · ' + total + ' 个接口 · 点击接口标题可展开参数、示例与错误码';
  }

  function applySearch(keyword) {
    const kw = String(keyword || '').trim().toLowerCase();
    const cards = Array.prototype.slice.call(document.querySelectorAll('.ep-card'));
    let visible = 0;
    cards.forEach(function (card) {
      const hit = !kw || (card.getAttribute('data-search') || '').indexOf(kw) !== -1;
      card.style.display = hit ? '' : 'none';
      if (hit) visible++;
    });
    document.querySelectorAll('[data-doc-block]').forEach(function (block) {
      const anyVisible = Array.prototype.some.call(block.querySelectorAll('.ep-card'), function (c) { return c.style.display !== 'none'; });
      block.style.display = anyVisible ? '' : 'none';
    });
    document.querySelectorAll('[data-section]').forEach(function (sec) {
      const anyVisible = Array.prototype.some.call(sec.querySelectorAll('.ep-card'), function (c) { return c.style.display !== 'none'; });
      sec.style.display = anyVisible ? '' : 'none';
    });
    document.querySelectorAll('.nav-block-wrap').forEach(function (wrap) {
      const links = Array.prototype.slice.call(wrap.querySelectorAll('[data-nav-ep]'));
      let shown = 0;
      links.forEach(function (link) {
        const hit = !kw || (link.textContent || '').toLowerCase().indexOf(kw) !== -1;
        link.style.display = hit ? '' : 'none';
        if (hit) shown++;
      });
      wrap.style.display = shown ? '' : 'none';
    });
    const secLinks = document.querySelectorAll('.nav-sec');
    secLinks.forEach(function (link) {
      const id = (link.getAttribute('href') || '').replace('#sec-', '');
      const secEl = document.querySelector('[data-section="' + id + '"]');
      link.style.display = (!kw || (secEl && secEl.style.display !== 'none')) ? '' : 'none';
    });
    const noResult = document.getElementById('nav-no-result');
    if (noResult) noResult.style.display = (kw && visible === 0) ? 'block' : 'none';
    const banner = document.getElementById('no-match-banner');
    if (banner) banner.style.display = (kw && visible === 0) ? 'block' : 'none';
    if (kw && kw.length >= 2) {
      cards.forEach(function (card) {
        if (card.style.display !== 'none') {
          const d = card.querySelector('.ep-details');
          if (d) d.open = true;
        }
      });
    }
  }

  function openEndpointFromHash() {
    const hash = (location.hash || '').replace(/^#/, '');
    if (!hash) return;
    let target = null;
    if (hash.indexOf('ep-') === 0) target = document.getElementById(hash);
    else target = document.getElementById(hash);
    if (!target) return;
    if (target.classList.contains('ep-card')) {
      const d = target.querySelector('.ep-details');
      if (d) d.open = true;
      target.classList.add('flash');
      setTimeout(function () { target.classList.remove('flash'); }, 1600);
      setTimeout(function () { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
    }
  }

  function bindEvents() {
    document.addEventListener('click', function (ev) {
      const t = ev.target;
      if (!(t instanceof Element)) return;
      const copyIdxBtn = t.closest('[data-copy-idx]');
      if (copyIdxBtn) {
        ev.preventDefault();
        const idx = Number(copyIdxBtn.getAttribute('data-copy-idx'));
        if (!Number.isNaN(idx) && copyStore[idx] !== undefined) copyText(copyStore[idx]);
        return;
      }
      const copyBtn = t.closest('[data-copy]');
      if (copyBtn) {
        ev.preventDefault();
        copyText(copyBtn.getAttribute('data-copy') || '');
        return;
      }
      const navEp = t.closest('[data-nav-ep]');
      if (navEp) {
        const id = 'ep-' + navEp.getAttribute('data-nav-ep');
        const card = document.getElementById(id);
        if (card) {
          const d = card.querySelector('.ep-details');
          if (d) d.open = true;
        }
        return;
      }
      const expand = t.closest('#btn-expand-all');
      if (expand) {
        document.querySelectorAll('.ep-details').forEach(function (d) { d.open = true; });
        return;
      }
      const collapse = t.closest('#btn-collapse-all');
      if (collapse) {
        document.querySelectorAll('.ep-details').forEach(function (d) { d.open = false; });
        return;
      }
    });

    document.addEventListener('input', function (ev) {
      const t = ev.target;
      if (t && t.id === 'doc-search') applySearch(t.value);
    });

    window.addEventListener('hashchange', openEndpointFromHash);
  }

  function init() {
    const baseEl = document.getElementById('doc-base-url');
    if (baseEl) baseEl.textContent = ORIGIN;
    renderModuleCards();
    renderSidebar();
    renderMain();
    bindEvents();
    openEndpointFromHash();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
