// 在线接口开发文档数据：与实际后端路由（server.ts）严格保持一致
window.API_GROUPS = [
  { id: 'auth', name: '身份认证与账户 (M1)', desc: '验证码、密码/验证码登录、注册与资料管理' },
  { id: 'oidc', name: '统一认证 SSO (M2)', desc: 'OIDC 授权码 + PKCE、令牌签发/刷新/吊销、JWKS' },
  { id: 'apps', name: '应用接入管理 (M3)', desc: '应用创建、白名单、密钥轮换与接入审核' },
  { id: 'member', name: '会员与订阅 (M4)', desc: '等级字典、订阅开通/取消、支付回调与 DEV 工具' },
  { id: 'ent', name: '权益与开发上报 (M5)', desc: '最终权益查询、DEV 上报、沙箱预校验与审核发布' },
  { id: 'msg', name: '消息网关 (M6/M7)', desc: '应用代发消息、投递记录、偏好退订与到期扫描' },
  { id: 'ops', name: '平台观测与系统', desc: '健康检查、领域事件、审计日志与总览统计' }
];

const AUTH_LABELS = {
  public: '公开接口',
  user: '用户令牌 Bearer Token',
  admin: '管理员令牌',
  userOrAdmin: '用户令牌 或 管理员令牌',
  app: '应用签名 HMAC-SHA256',
  payment: '支付回调签名',
  browser: '会话 Cookie 或 Bearer Token'
};

window.AUTH_LABELS = AUTH_LABELS;

window.AUTH_GUIDES = {
  appSignature: `以 JavaScript (Node.js) 为例：
const crypto = require('node:crypto');
const bodyText = body ? JSON.stringify(body) : '';          // 必须与发送字节完全一致
const timestamp = String(Date.now());                        // 毫秒时间戳，偏差不超过 5 分钟
const nonce = crypto.randomUUID();                           // 每次请求唯一随机串
const bodyHash = crypto.createHash('sha256').update(bodyText).digest('hex');
// 规范串 5 段用 \\n 连接：METHOD、PATH（不含 query，如 /open/apps/app-demo/entitlements:report）、timestamp、nonce、bodyHash
const canonical = [method.toUpperCase(), path, timestamp, nonce, bodyHash].join('\\n');
const signature = crypto.createHmac('sha256', clientSecret).update(canonical).digest('hex');
// 请求头：X-Client-Id / X-Timestamp / X-Nonce / X-Signature`,
  paymentSignature: `X-Payment-Signature = lowercase_hex( SHA256( rawBodyText + ":" + paymentSecret ) )
DEV 默认 paymentSecret = uc-dev-payment-secret-2026`,
  commonHeaders: [
    { name: 'X-Trace-Id', required: '可选', example: 'tr_demo_001', desc: '链路追踪 ID，不传时服务端自动生成 tr_ 前缀 ID' }
  ]
};

window.COMMON_ERRORS = [
  { status: 400, code: 'INVALID_JSON', desc: '请求体不是合法 JSON 字符串' },
  { status: 400, code: 'INVALID_PARAM', desc: '参数缺失或类型不合法（具体见各接口错误码）' },
  { status: 401, code: 'UNAUTHORIZED', desc: '缺少 Authorization: Bearer <token> 请求头' },
  { status: 401, code: 'INVALID_TOKEN', desc: '访问令牌签名无效、格式错误或已过期' },
  { status: 401, code: 'INVALID_CREDENTIAL', desc: '应用鉴权头缺失、client_id 无效或应用密钥不可用' },
  { status: 401, code: 'INVALID_SIGNATURE', desc: '应用请求签名校验失败，请检查 path（不含 query）与原始 body 字节' },
  { status: 401, code: 'TIMESTAMP_EXPIRED', desc: 'X-Timestamp 与服务端时间偏差超过 300 秒（注意使用毫秒时间戳）' },
  { status: 403, code: 'ADMIN_REQUIRED', desc: '该接口需要管理员令牌，当前凭证权限不足' },
  { status: 403, code: 'SCOPE_DENIED', desc: '应用 allowed_scopes 未包含接口要求的 scope' },
  { status: 403, code: 'APP_SCOPE_MISMATCH', desc: '签名凭证所属 app_id 与 URL 路径中的 appId 不一致' },
  { status: 403, code: 'ENV_NOT_ALLOWED', desc: '环境隔离拦截：该接口仅允许指定环境（如 DEV）的应用凭证调用' },
  { status: 404, code: 'ROUTE_NOT_FOUND', desc: '接口路径或 HTTP 方法不存在' },
  { status: 413, code: 'PAYLOAD_TOO_LARGE', desc: '请求体超过 512KB，或权益单次上报超过 200 条' },
  { status: 429, code: 'RATE_LIMITED', desc: '触发频控（验证码 60 秒/5 次每小时；同场景消息 60 秒 1 条/每小时 20 条）' },
  { status: 500, code: 'INTERNAL_ERROR', desc: '服务端未捕获异常，响应 message 统一为“内部错误”' }
];

window.API_ENDPOINTS = [
  // ================= M1 身份认证 =================
  {
    id: 'send-code', group: 'auth', method: 'POST', path: '/api/v1/auth/verification-codes',
    title: '发送验证码', authType: 'public', responseStatus: 200,
    desc: '向手机号或邮箱发送 6 位数字验证码，有效期 5 分钟，一次性消费。仅经消息网关投递。DEV 环境响应额外返回 dev_code 供自动填入调试；设置 UC_ENV=PROD 后不返回该字段。',
    bodyFields: [
      { name: 'target', type: 'string', required: '是', desc: '手机号（/^1[3-9]\\d{9}$/）或邮箱（含 @ 的合法邮箱）' },
      { name: 'scene', type: 'string', required: '是', desc: '场景枚举：REGISTER / LOGIN / RESET_PASSWORD / VERIFY_IDENTITY' },
      { name: 'channel', type: 'string', required: '是', desc: '投递通道：SMS（target 必须为手机号）/ EMAIL（target 必须为邮箱）' }
    ],
    sampleBody: { target: '13800000000', scene: 'LOGIN', channel: 'SMS' },
    responseSample: { code_id: 'vc_8f3c...', expires_at: '2026-12-26T09:10:00.000Z', channel: 'SMS', scene: 'LOGIN', dev_code: '482910' },
    errors: [
      { status: 400, code: 'INVALID_SCENE / INVALID_CHANNEL / CHANNEL_MISMATCH', desc: '场景或通道不在白名单，或手机号/邮箱与通道不匹配' },
      { status: 404, code: 'USER_NOT_FOUND', desc: 'LOGIN / RESET_PASSWORD 场景下目标标识尚未注册' },
      { status: 409, code: 'USER_EXISTS', desc: 'REGISTER 场景下该标识已注册' },
      { status: 429, code: 'RATE_LIMITED', desc: '同目标 60 秒内重复发送，或 1 小时内超过 5 次' }
    ],
    notes: ['密码或验证码登录失败不会消耗验证码，验证码仅在 verify 或 loginCode/register 成功消费时标记 consumed_at。', '错误尝试累计 5 次后该验证码自动作废。']
  },
  {
    id: 'verify-code', group: 'auth', method: 'POST', path: '/api/v1/auth/verification-codes/verify',
    title: '校验验证码', authType: 'public', responseStatus: 200,
    desc: '预校验验证码有效性。注意：调用本接口校验通过后验证码即被消费（consumed_at 写入），不可再用于注册或验证码登录；如需业务办理请直接使用对应业务接口一并提交验证码。',
    bodyFields: [
      { name: 'target', type: 'string', required: '是', desc: '手机号或邮箱' },
      { name: 'scene', type: 'string', required: '是', desc: 'REGISTER / LOGIN / RESET_PASSWORD / VERIFY_IDENTITY' },
      { name: 'code', type: 'string', required: '是', desc: '6 位数字验证码' }
    ],
    sampleBody: { target: '13800000000', scene: 'VERIFY_IDENTITY', code: '482910' },
    responseSample: { verified: true },
    errors: [{ status: 400, code: 'INVALID_CODE', desc: '验证码错误、已消费或已过期' }]
  },
  {
    id: 'register', group: 'auth', method: 'POST', path: '/api/v1/users',
    title: '注册新用户', authType: 'public', responseStatus: 201,
    desc: '使用注册验证码创建全局账号。注册成功自动创建 scrypt 密码凭证、默认昵称、协议同意记录（v1.0）与 FREE 免费订阅，并签发 RS256 用户令牌；随后发布 user.registered 领域事件触发欢迎通知编排。',
    bodyFields: [
      { name: 'target', type: 'string', required: '是', desc: '未注册过的手机号或邮箱，作为全局主标识' },
      { name: 'code', type: 'string', required: '是', desc: 'scene=REGISTER 签发的 6 位验证码' },
      { name: 'password', type: 'string', required: '是', desc: '登录密码，长度至少 8 位' },
      { name: 'nickname', type: 'string', required: '否', desc: '昵称，缺省为「用户 + 标识后 4 位」' }
    ],
    sampleBody: { target: '13900001234', code: '482910', password: 'Passw0rd@2026', nickname: '产品体验官' },
    responseSample: { user_id: 'usr_9a1b...', identifier_masked: '139****1234', access_token: 'eyJhbGciOiJSUzI1NiIs...', refresh_token: 'ucs_...', expires_in: 3600 },
    errors: [
      { status: 400, code: 'INVALID_CODE / WEAK_PASSWORD', desc: '验证码无效，或密码少于 8 位' },
      { status: 409, code: 'USER_EXISTS', desc: '该手机号或邮箱已注册' }
    ]
  },
  {
    id: 'login-password', group: 'auth', method: 'POST', path: '/api/v1/auth/login',
    title: '密码登录', authType: 'public', responseStatus: 200,
    desc: '通过手机号/邮箱 + 密码登录。连续输错密码 5 次后账号锁定 15 分钟（ACCOUNT_LOCKED）；登录成功重置失败计数并签发有效期 1 小时的 RS256 JWT。',
    bodyFields: [
      { name: 'target', type: 'string', required: '是', desc: '已注册的手机号或邮箱' },
      { name: 'password', type: 'string', required: '是', desc: '登录密码' }
    ],
    sampleBody: { target: '13800000000', password: 'Demo@2026' },
    responseSample: { user_id: 'usr_demo_0001', access_token: 'eyJhbGciOiJSUzI1NiIs...', refresh_token: 'ucs_...', expires_in: 3600 },
    errors: [
      { status: 401, code: 'INVALID_CREDENTIALS', desc: '账号、密码错误或账号非 ACTIVE 状态' },
      { status: 429, code: 'ACCOUNT_LOCKED', desc: '连续失败次数过多，账号临时锁定 15 分钟' }
    ],
    notes: ['JWT Claims 包含 iss、sub(user_id)、aud("user-center-web")、typ("access")、scope("openid profile entitlements:read")、iat、exp。']
  },
  {
    id: 'login-code', group: 'auth', method: 'POST', path: '/api/v1/auth/login/code',
    title: '验证码登录', authType: 'public', responseStatus: 200,
    desc: '使用 scene=LOGIN 发送的短信/邮件验证码免密登录。验证码校验通过后立即一次性消费。',
    bodyFields: [
      { name: 'target', type: 'string', required: '是', desc: '已注册的手机号或邮箱' },
      { name: 'code', type: 'string', required: '是', desc: 'scene=LOGIN 的 6 位验证码' }
    ],
    sampleBody: { target: '13800000000', code: '482910' },
    responseSample: { user_id: 'usr_demo_0001', access_token: 'eyJhbGciOiJSUzI1NiIs...', refresh_token: 'ucs_...', expires_in: 3600 },
    errors: [
      { status: 401, code: 'INVALID_CREDENTIALS', desc: '用户不存在或已停用' },
      { status: 400, code: 'INVALID_CODE', desc: '验证码错误、已过期或已被消费' }
    ]
  },
  {
    id: 'get-me', group: 'auth', method: 'GET', path: '/api/v1/users/me',
    title: '获取当前登录用户', authType: 'user', responseStatus: 200,
    desc: '返回当前 Bearer 令牌对应用户的基础资料与当前最高优先级有效会员等级摘要（不返回主标识明文，仅返回脱敏串 identifier_masked）。',
    sampleBody: null,
    responseSample: {
      user_id: 'usr_demo_0001', identifier_masked: '138****0000', identifier_type: 'PHONE', status: 'ACTIVE',
      nickname: '演示用户', registered_at: '2026-12-26T08:00:00.000Z',
      membership: { level_code: 'FREE', level_name: '免费用户', expires_at: null, status: 'ACTIVE' }
    },
    errors: [{ status: 401, code: 'UNAUTHORIZED / INVALID_TOKEN / USER_INACTIVE', desc: '令牌缺失、无效或用户已停用' }]
  },
  {
    id: 'update-me', group: 'auth', method: 'PATCH', path: '/api/v1/users/me',
    title: '更新个人资料', authType: 'user', responseStatus: 200,
    desc: '更新当前用户昵称。仅白名单字段 nickname 生效（最长 40 字符截断），主标识与会员等级不可通过本接口修改。',
    bodyFields: [{ name: 'nickname', type: 'string', required: '是', desc: '新昵称，服务端截断至 40 字符' }],
    sampleBody: { nickname: '新昵称' },
    responseSample: { user_id: 'usr_demo_0001', identifier_masked: '138****0000', nickname: '新昵称', membership: { level_code: 'FREE' } }
  },

  // ================= M2 OIDC / SSO =================
  {
    id: 'oauth-authorize', group: 'oidc', method: 'GET', path: '/oauth/authorize',
    title: 'OIDC 授权请求（授权码模式）', authType: 'browser', responseStatus: 302,
    desc: 'OAuth 2.0 / OIDC 授权端点。仅支持 response_type=code，强制 PKCE S256 与精确回调地址白名单。未登录时：浏览器导航请求（Accept 含 text/html）302 跳转至独立登录页 /login?return_to=...，登录完成后自动回到本端点并继续签发授权码；纯 API 请求返回 401 LOGIN_REQUIRED。',
    queryParams: [
      { name: 'client_id', required: '是', desc: '应用凭证 client_id（仅状态为 ACTIVE 的应用允许授权）' },
      { name: 'redirect_uri', required: '是', desc: '必须与该应用登记的 redirect_uris 完全一致' },
      { name: 'response_type', required: '是', desc: '固定值 code' },
      { name: 'scope', required: '否', desc: '空格分隔，默认 openid profile；仅保留应用 allowed_scopes 范围内的项' },
      { name: 'state', required: '强烈建议', desc: '防 CSRF 随机串，回调时原样带回' },
      { name: 'code_challenge', required: '是', desc: 'base64url(SHA256(code_verifier))，不含填充 =' },
      { name: 'code_challenge_method', required: '是', desc: '固定值 S256' }
    ],
    sampleBody: null,
    responseSample: 'HTTP/1.1 302 Found\nLocation: http://127.0.0.1:3000/demo-app?code=ucs_...&state=random_state',
    errors: [
      { status: 400, code: 'INVALID_CLIENT / INVALID_REDIRECT_URI / UNSUPPORTED_RESPONSE_TYPE / PKCE_REQUIRED', desc: 'client 无效、回调非白名单、response_type 非 code 或未使用 S256 PKCE' },
      { status: 401, code: 'LOGIN_REQUIRED', desc: '无有效会话 Cookie/Bearer（非浏览器请求时返回 JSON 401）' }
    ],
    notes: ['授权码有效期 5 分钟，且一次性使用；成功换取令牌时 consumed_at 写入，再次使用返回 INVALID_GRANT。']
  },
  {
    id: 'oauth-token', group: 'oidc', method: 'POST', path: '/oauth/token',
    title: '令牌签发与刷新', authType: 'public', responseStatus: 200,
    desc: '支持两种 grant_type：1) authorization_code：用授权码 + code_verifier 换取 access_token（RS256 JWT）、id_token（RS256 JWT，aud=client_id）与 refresh_token；2) refresh_token：刷新并轮换 refresh_token（旧 refresh_token 立即置为 REVOKED）。当前 token 接口以 JSON Body 传参。',
    bodyFields: [
      { name: 'grant_type', type: 'string', required: '是', desc: 'authorization_code 或 refresh_token' },
      { name: 'code', type: 'string', required: '条件必填', desc: 'grant_type=authorization_code 时必填的授权码' },
      { name: 'client_id', type: 'string', required: '条件必填', desc: 'grant_type=authorization_code 时必填' },
      { name: 'redirect_uri', type: 'string', required: '条件必填', desc: '必须与授权请求中的 redirect_uri 完全一致' },
      { name: 'code_verifier', type: 'string', required: '条件必填', desc: 'PKCE 原始 verifier，服务端校验 SHA256 base64url' },
      { name: 'refresh_token', type: 'string', required: '条件必填', desc: 'grant_type=refresh_token 时必填' }
    ],
    sampleBody: { grant_type: 'authorization_code', code: 'ucs_xxx', client_id: 'demo-dev', redirect_uri: 'http://127.0.0.1:3000/demo-app', code_verifier: '原始verifier字符串' },
    responseSample: { token_type: 'Bearer', access_token: 'eyJ...', id_token: 'eyJ...', refresh_token: 'ucs_...', expires_in: 3600, scope: 'openid profile' },
    errors: [
      { status: 400, code: 'INVALID_GRANT / PKCE_FAILED / UNSUPPORTED_GRANT', desc: '授权码无效/过期/已使用、redirect_uri 不符、PKCE 不匹配、不支持的 grant_type' }
    ]
  },
  {
    id: 'oauth-jwks', group: 'oidc', method: 'GET', path: '/oauth/jwks',
    title: 'JWKS 公钥集', authType: 'public', responseStatus: 200,
    desc: '返回签发令牌的 RSA 公钥 JSON Web Key Set，接入应用可用其离线验证 ID Token / Access Token 签名。kid 与 JWT Header 中的 kid 对应。',
    sampleBody: null,
    responseSample: { keys: [{ kty: 'RSA', n: '...', e: 'AQAB', kid: 'key_xxx', alg: 'RS256', use: 'sig' }] }
  },
  {
    id: 'oauth-userinfo', group: 'oidc', method: 'GET', path: '/oauth/userinfo',
    title: '获取 OIDC UserInfo', authType: 'user', responseStatus: 200,
    desc: '使用 OIDC 签发的 access_token（或用户中心登录 access_token）获取用户身份断言，sub 即全局统一 user_id。',
    sampleBody: null,
    responseSample: { sub: 'usr_demo_0001', nickname: '演示用户', identifier_masked: '138****0000', locale: 'zh-CN' },
    errors: [{ status: 401, code: 'UNAUTHORIZED / INVALID_TOKEN', desc: '缺少或无效的访问令牌' }]
  },
  {
    id: 'oauth-revoke', group: 'oidc', method: 'POST', path: '/oauth/revoke',
    title: '吊销令牌', authType: 'public', responseStatus: 200,
    desc: '传入 access_token 或 refresh_token，将其对应的 token 记录标记为 REVOKED。未知 token 同样返回 {revoked:true}，不泄露令牌是否存在。',
    bodyFields: [{ name: 'token', type: 'string', required: '是', desc: '需要吊销的 access_token 或 refresh_token' }],
    sampleBody: { token: 'ucs_xxx' },
    responseSample: { revoked: true },
    notes: ['注意：requireUser 当前仅校验 JWT 签名与 exp 时间，未逐请求查询吊销表；被吊销的 refresh_token 立即不可再用于刷新。']
  },

  // ================= M3 应用接入 =================
  {
    id: 'list-apps', group: 'apps', method: 'GET', path: '/open/apps',
    title: '查询应用列表', authType: 'userOrAdmin', responseStatus: 200,
    desc: '管理员令牌返回全部应用；普通用户令牌仅返回 owner_user_id 等于该用户的应用。返回内嵌 credentials 摘要（含 DEV 明文调试密钥字段，仅 DEV 环境存在）。',
    sampleBody: null,
    responseSample: [{ app_id: 'app-demo', name: '示例业务应用', status: 'ACTIVE', redirect_uris: ['http://127.0.0.1:3000/demo-app'], credentials: [{ client_id: 'demo-dev', env: 'DEV', dev_secret_plain: 'uc-demo-dev-secret-2026' }] }]
  },
  {
    id: 'create-app', group: 'apps', method: 'POST', path: '/open/apps',
    title: '创建接入应用', authType: 'user', responseStatus: 201,
    desc: '登录用户创建应用（成为 owner_user_id），初始状态 DRAFT，自动生成全局 app_id 并签发一套 DEV 环境凭证。dev_client_secret 仅在本次响应返回，请妥善保存。',
    bodyFields: [
      { name: 'name', type: 'string', required: '是', desc: '应用名称，最长 80 字符' },
      { name: 'category', type: 'string', required: '否', desc: '应用分类，默认 BUSINESS' },
      { name: 'redirect_uris', type: 'string[]', required: '是', desc: '至少 1 个 http:// 或 https:// 开头的精确回调地址' },
      { name: 'allowed_scopes', type: 'string[]', required: '否', desc: '默认 ["openid","profile","entitlements:read","messages:send","entitlement:report:dev"]' }
    ],
    sampleBody: { name: '内容社区 App', category: 'BUSINESS', redirect_uris: ['http://127.0.0.1:3000/demo-app'], allowed_scopes: ['openid', 'profile', 'entitlements:read', 'messages:send', 'entitlement:report:dev'] },
    responseSample: { app_id: 'app_3d9e...', name: '内容社区 App', status: 'DRAFT', dev_client_id: 'app_3d9e..._dev_c12345', dev_client_secret: 'ucs_...', warning: '请妥善保存 DEV 密钥，仅 DEV/STAGING 展示明文' },
    errors: [
      { status: 400, code: 'INVALID_NAME / INVALID_REDIRECT_URIS', desc: '应用名为空或回调地址为空/非法' },
      { status: 401, code: 'UNAUTHORIZED', desc: '未携带用户令牌' }
    ]
  },
  {
    id: 'get-app', group: 'apps', method: 'GET', path: '/open/apps/{appId}',
    title: '查询应用详情', authType: 'userOrAdmin', responseStatus: 200,
    desc: '查询指定应用详情及全部未吊销凭证。仅应用所有者或管理员可查看，否则返回 403 NOT_APP_OWNER。',
    pathParams: [{ name: 'appId', required: '是', desc: '应用 ID，例如 app-demo' }],
    sampleBody: null,
    responseSample: { app_id: 'app-demo', name: '示例业务应用', status: 'ACTIVE', credentials: [{ client_id: 'demo-dev', env: 'DEV' }] },
    errors: [{ status: 403, code: 'NOT_APP_OWNER', desc: '无权查看他人应用' }]
  },
  {
    id: 'update-app', group: 'apps', method: 'PATCH', path: '/open/apps/{appId}',
    title: '更新应用配置', authType: 'userOrAdmin', responseStatus: 200,
    desc: '修改应用名称、回调白名单或 scope 列表。仅所有者可调用（或管理员）；已处于 ACTIVE 状态的应用锁定元数据，需先经审核流程。',
    pathParams: [{ name: 'appId', required: '是', desc: '应用 ID' }],
    bodyFields: [
      { name: 'name', type: 'string', required: '否', desc: '新名称' },
      { name: 'redirect_uris', type: 'string[]', required: '否', desc: '新的回调白名单（仅接受 http/https URL）' },
      { name: 'allowed_scopes', type: 'string[]', required: '否', desc: '新的授权 scope 列表' }
    ],
    sampleBody: { name: '示例业务应用（新）', redirect_uris: ['http://127.0.0.1:3000/demo-app'] },
    responseSample: { app_id: 'app_xxx', name: '示例业务应用（新）', status: 'DRAFT' },
    errors: [{ status: 400, code: 'APP_ACTIVE_LOCKED', desc: '已激活应用暂不支持直接修改' }]
  },
  {
    id: 'rotate-credential', group: 'apps', method: 'POST', path: '/open/apps/{appId}/credentials/rotate',
    title: '轮换环境密钥', authType: 'userOrAdmin', responseStatus: 200,
    desc: '吊销指定环境（DEV 或 PROD）的现有凭证并签发新凭证。旧 client_id 立即不可用。注意：当前实现仅 DEV 环境在响应中返回 client_secret 明文，PROD 返回 client_secret 为 undefined（生产应由 KMS 托管密钥分发）。',
    pathParams: [{ name: 'appId', required: '是', desc: '应用 ID' }],
    bodyFields: [{ name: 'env', type: 'string', required: '否', desc: 'DEV（默认）或 PROD' }],
    sampleBody: { env: 'DEV' },
    responseSample: { client_id: 'app-demo_dev_c9x2ab', client_secret: 'ucs_new_secret...', env: 'DEV', created_at: '2026-12-26T09:00:00.000Z' }
  },
  {
    id: 'submit-app-review', group: 'apps', method: 'POST', path: '/open/apps/{appId}/submit-review',
    title: '提交应用接入审核', authType: 'userOrAdmin', responseStatus: 200,
    desc: '将 DRAFT 或 DEV 状态的应用推进到 REVIEW（审核中），发布 app.status.changed 领域事件。REVIEW/ACTIVE 状态再次提交返回 400 INVALID_STATUS。',
    pathParams: [{ name: 'appId', required: '是', desc: '应用 ID' }],
    sampleBody: {},
    responseSample: { app_id: 'app_xxx', status: 'REVIEW' },
    errors: [{ status: 400, code: 'INVALID_STATUS', desc: '当前状态不可提交审核（仅 DRAFT/DEV 可提交）' }]
  },
  {
    id: 'review-app', group: 'apps', method: 'POST', path: '/open/apps/{appId}/review',
    title: '审批应用接入（管理员）', authType: 'admin', responseStatus: 200,
    desc: '管理员审批 REVIEW 状态应用：approve=true（默认）变为 ACTIVE；approve=false 退回 DEV 状态。非 REVIEW 状态调用报错。',
    pathParams: [{ name: 'appId', required: '是', desc: '应用 ID' }],
    bodyFields: [{ name: 'approve', type: 'boolean', required: '否', desc: '是否通过，默认 true' }],
    sampleBody: { approve: true },
    responseSample: { app_id: 'app_xxx', status: 'ACTIVE' },
    errors: [{ status: 400, code: 'INVALID_STATUS', desc: '仅审核中（REVIEW）应用可审批' }]
  },

  // ================= M4 会员订阅 =================
  {
    id: 'list-levels', group: 'member', method: 'GET', path: '/api/v1/membership-levels',
    title: '查询会员等级字典', authType: 'public', responseStatus: 200,
    desc: '返回全部等级定义：FREE、MONTHLY、YEARLY、LIFETIME。字段含 priority（等级优先级）、duration_unit/value、is_lifetime、is_purchasable、is_auto_renewable。',
    sampleBody: null,
    responseSample: [
      { code: 'FREE', name: '免费用户', priority: 0, duration_unit: 'NONE', duration_value: 0, is_lifetime: false, is_purchasable: false, is_auto_renewable: false },
      { code: 'YEARLY', name: '年费订阅会员', priority: 20, duration_unit: 'YEAR', duration_value: 1, is_lifetime: false, is_purchasable: true, is_auto_renewable: true }
    ]
  },
  {
    id: 'get-my-sub', group: 'member', method: 'GET', path: '/api/v1/subscriptions/me',
    title: '查询我的当前订阅', authType: 'user', responseStatus: 200,
    desc: '返回当前有效（ACTIVE 且未过期）的最高优先级订阅与等级对象。FREE 兜底订阅 status=ACTIVE、expires_at=null。',
    sampleBody: null,
    responseSample: { subscription: { subscription_id: 'sub_xxx', level_code: 'YEARLY', status: 'ACTIVE', expires_at: '2027-12-26T09:00:00.000Z', auto_renew: true }, level: { code: 'YEARLY', name: '年费订阅会员' } }
  },
  {
    id: 'create-sub', group: 'member', method: 'POST', path: '/api/v1/subscriptions',
    title: '预览订阅变更（正式开通请走支付下单接口）', authType: 'user', responseStatus: 200,
    desc: '安全说明（v1.1.3 起）：本接口不再直接免费/模拟开通会员。传 preview=true 时仅计算并返回等级变更预览（不扣费、不落库）；非预览请求一律返回 403 PAYMENT_REQUIRED。正式购买请调用 POST /api/v1/payments/membership-checkout 走支付宝当面付 / PayPal / Stripe Checkout 正式付款到账后自动开通，或由管理员在后台「前台普通用户 → 调整会员等级」手动开通。',
    bodyFields: [
      { name: 'level_code', type: 'string', required: '是', desc: 'MONTHLY / YEARLY / LIFETIME（FREE 不可购买）' },
      { name: 'app_id', type: 'string', required: '否', desc: '目标作用域：PLATFORM 或 11 位应用 ID' },
      { name: 'preview', type: 'boolean', required: '否', desc: '必须为 true 才允许预览；false 或省略时返回 403 PAYMENT_REQUIRED' }
    ],
    sampleBody: { level_code: 'YEARLY', app_id: 'PLATFORM', preview: true },
    responseSample: { preview: { current_level: 'FREE', target_level: 'YEARLY', target_level_name: '年费订阅会员', mode: 'NEW' } },
    errors: [{ status: 403, code: 'PAYMENT_REQUIRED', desc: '非预览直接开通已禁用，需通过正式支付通道付款或后台管理员手动调级' }]
  },
  {
    id: 'cancel-sub', group: 'member', method: 'POST', path: '/api/v1/subscriptions/cancel',
    title: '取消订阅 / 关闭自动续费', authType: 'user', responseStatus: 200,
    desc: 'immediately=false（默认）仅关闭自动续费（auto_renew=false），当前权益保留至周期结束；immediately=true 立即将订阅置为 CANCELLED 并发布 subscription.expired 事件（权益回落 FREE）。若当前没有有效订阅返回 404。',
    bodyFields: [{ name: 'immediately', type: 'boolean', required: '否', desc: '默认 false（到期不续）' }],
    sampleBody: { immediately: false },
    responseSample: { subscription: { level_code: 'MONTHLY', auto_renew: false, status: 'ACTIVE' }, mode: 'AT_PERIOD_END' },
    errors: [{ status: 404, code: 'SUBSCRIPTION_NOT_FOUND', desc: '当前没有有效订阅' }]
  },
  {
    id: 'simulate-expiry', group: 'member', method: 'POST', path: '/api/v1/subscriptions/simulate-expiry',
    title: '调整指定用户订阅到期时间（仅超级管理员）', authType: 'admin', responseStatus: 200,
    desc: 'v1.1.3 起仅超级管理员可用（普通前台用户调用返回 403）。将指定前台用户在指定范围内有效的定期订阅到期时间改为 N 天后（用于联调 7/3/1 天到期提醒窗口）。仅对存在 expires_at 的定期订阅生效；LIFETIME 终身会员返回 400 NOT_APPLICABLE。',
    bodyFields: [
      { name: 'user_id', type: 'string', required: '是', desc: '目标前台用户全局 user_id' },
      { name: 'app_id', type: 'string', required: '否', desc: '订阅作用域：PLATFORM（默认）或 11 位应用 ID' },
      { name: 'days', type: 'number', required: '否', desc: '距离当前的小时折算天数，默认 7' }
    ],
    sampleBody: { user_id: 'usr_demo_0001', app_id: 'PLATFORM', days: 7 },
    responseSample: { subscription: { level_code: 'MONTHLY', expires_at: '2027-01-02T08:59:59.000Z' } },
    errors: [{ status: 403, code: 'SUPER_ADMIN_REQUIRED / ADMIN_REQUIRED', desc: '非超级管理员调用被拒绝' }, { status: 400, code: 'NOT_APPLICABLE', desc: '目标用户在当前范围内无有效定期订阅' }]
  },
  {
    id: 'payment-webhook', group: 'member', method: 'POST', path: '/api/v1/webhooks/payment',
    title: '自定义通用支付回调（默认关闭）', authType: 'payment', responseStatus: 200,
    desc: '安全说明（v1.1.3 起）：本通用回调默认关闭（webhook_enabled=false），只有超管在支付设置中显式开启并配置长度 ≥16 位且非默认值的 webhook_secret 后才可用。请求头 X-Payment-Signature 必须为 HMAC-SHA256(rawBody, webhook_secret) 的十六进制字符串。event_id（至少 8 位）幂等去重。仅处理 status="SUCCEEDED"。日常收款请优先使用支付宝 /pay/notify/alipay、PayPal、Stripe 各自的官方验签回调。',
    headers: [{ name: 'X-Payment-Signature', required: '是', example: 'hmac_sha256 hex', desc: 'HMAC-SHA256(原始请求体, webhook_secret) 的十六进制字符串' }],
    bodyFields: [
      { name: 'event_id', type: 'string', required: '是', desc: '支付事件唯一 ID（≥8 位），幂等键 payment:{event_id}' },
      { name: 'order_ref', type: 'string', required: '是', desc: '外部订单号' },
      { name: 'user_id', type: 'string', required: '是', desc: '开通会员的全局 user_id' },
      { name: 'level_code', type: 'string', required: '是', desc: 'MONTHLY / YEARLY / LIFETIME' },
      { name: 'app_id', type: 'string', required: '否', desc: '会员范围：PLATFORM（默认）或 11 位应用 ID' },
      { name: 'status', type: 'string', required: '是', desc: '固定 SUCCEEDED，其余返回 400 UNSUPPORTED_STATUS' }
    ],
    sampleBody: { event_id: 'pay_evt_20261226001', order_ref: 'ord_external_001', user_id: 'usr_demo_0001', level_code: 'MONTHLY', app_id: 'PLATFORM', status: 'SUCCEEDED' },
    responseSample: { accepted: true, subscription: { level_code: 'MONTHLY', status: 'ACTIVE' }, event_type: 'subscription.activated' },
    errors: [
      { status: 403, code: 'WEBHOOK_DISABLED', desc: '通用支付回调未开启或密钥不符合安全要求' },
      { status: 401, code: 'INVALID_PAYMENT_SIGNATURE', desc: 'X-Payment-Signature 验签失败' },
      { status: 400, code: 'UNSUPPORTED_STATUS / INVALID_LEVEL', desc: '支付状态非成功或等级非法' }
    ]
  },

  // ================= M5 权益 =================
  {
    id: 'get-my-ent', group: 'ent', method: 'GET', path: '/api/v1/apps/{appId}/entitlements/me',
    title: '查询用户在指定应用的最终权益', authType: 'user', responseStatus: 200,
    desc: '核心运行时权益接口。合并顺序：平台全局等级绑定（app_id=null）→ 指定应用等级绑定（按 priority 升序，后写入覆盖/合并）→ 用户级授予 UserEntitlementGrant（最高优先级）。返回合并策略计算后的最终值与来源 source。',
    pathParams: [{ name: 'appId', required: '是', desc: '应用 ID，如 app-demo' }],
    sampleBody: null,
    responseSample: {
      user_id: 'usr_demo_0001', app_id: 'app-demo', level_code: 'FREE', level_name: '免费用户',
      items: [
        { code: 'core.profile', name: '基础个人资料', type: 'FEATURE_SWITCH', unit: null, value: true, source: 'PLATFORM:FREE' },
        { code: 'quota.api_calls', name: 'API 调用配额', type: 'QUOTA', unit: '次/天', value: 100, source: 'APP:app-demo:FREE' }
      ]
    },
    errors: [{ status: 404, code: 'APP_NOT_FOUND', desc: '指定 appId 不存在' }]
  },
  {
    id: 'report-ent', group: 'ent', method: 'POST', path: '/open/apps/{appId}/entitlements:report',
    title: '开发阶段权益数据上报（核心）', authType: 'app', responseStatus: 202,
    desc: '接入应用在开发阶段上报权益目录与等级绑定草稿。强制要求：应用 HMAC 签名 + DEV 环境凭证 + allowed_scopes 包含 entitlement:report:dev + path appId 与凭证归属一致 + body.env="DEV"。仅写入 DRAFT 定义与绑定，绝不修改线上生效权益或用户授予记录。',
    pathParams: [{ name: 'appId', required: '是', desc: '必须与签名凭证所属应用 app_id 一致' }],
    bodyFields: [
      { name: 'report_id', type: 'string', required: '是', desc: '上报幂等 ID。同 app_id + report_id 且载荷 hash 相同则幂等返回（idempotent_hit:true）；载荷不同返回 409' },
      { name: 'env', type: 'string', required: '是', desc: '固定 "DEV"，其他值返回 403 ENV_NOT_ALLOWED' },
      { name: 'schema_version', type: 'string', required: '是', desc: '当前固定 "1.0.0"' },
      { name: 'submitted_by', type: 'string', required: '否', desc: '提交人/工具标识，默认使用 client_id' },
      { name: 'entitlements', type: 'array', required: '是', desc: '权益项数组，最多 200 条；字段见下方说明' }
    ],
    bodySubSchema: [
      { name: 'code', type: 'string', desc: '权益编码，正则 ^[a-z][a-z0-9_.]{2,63}$，同批次内不可重复' },
      { name: 'name', type: 'string', desc: '权益显示名称（默认取 code，最长 80 字符）' },
      { name: 'type', type: 'string', desc: 'FEATURE_SWITCH | QUOTA | DURATION | DISCOUNT | CUSTOM_ATTRIBUTE' },
      { name: 'unit', type: 'string', desc: '单位（如 GB、次/天），可空' },
      { name: 'merge_policy', type: 'string', desc: 'OVERRIDE（默认）| ADDITIVE（数值累加）| MAX（取最大值）' },
      { name: 'rule_expression', type: 'string', desc: '可选白名单表达式，禁止 eval/process/require 等关键字' },
      { name: 'level_bindings', type: 'object', desc: '键必须是 FREE/MONTHLY/YEARLY/LIFETIME 的子集。FEATURE_SWITCH 值须为布尔；QUOTA/DURATION/DISCOUNT 值须为非负数值' }
    ],
    sampleBody: {
      report_id: 'rep_dev_001',
      env: 'DEV', schema_version: '1.0.0', submitted_by: 'api-doc',
      entitlements: [
        { code: 'feature.ai_assistant', name: 'AI 助手', type: 'FEATURE_SWITCH', merge_policy: 'OVERRIDE', level_bindings: { FREE: false, MONTHLY: true, YEARLY: true, LIFETIME: true } },
        { code: 'quota.storage_gb', name: '云存储空间', type: 'QUOTA', unit: 'GB', merge_policy: 'MAX', level_bindings: { FREE: 1, MONTHLY: 50, YEARLY: 200, LIFETIME: 1024 } }
      ]
    },
    responseSample: {
      report_id: 'rep_dev_001', app_id: 'app-demo', env: 'DEV', schema_version: '1.0.0',
      validation_status: 'ACCEPTED', accepted_count: 2, rejected: [], draft_version_id: 'draft_xxx',
      next_steps: ['使用沙箱预校验验证权益计算', '提交发布申请并经平台审核后生效']
    },
    errors: [
      { status: 400, code: 'UNSUPPORTED_SCHEMA / INVALID_SCHEMA / INVALID_REPORT_ID', desc: 'schema_version 非 1.0.0、entitlements 非数组或 report_id 缺失' },
      { status: 409, code: 'IDEMPOTENCY_CONFLICT', desc: '相同 report_id 但请求体内容不一致' },
      { status: 403, code: 'ENV_NOT_ALLOWED / APP_SCOPE_MISMATCH / SCOPE_DENIED', desc: '非 DEV 环境、跨应用越权或缺少上报 scope' },
      { status: 413, code: 'PAYLOAD_TOO_LARGE', desc: '单次超过 200 条权益' }
    ],
    notes: ['部分校验失败时仍返回 202，validation_status=PARTIAL_ACCEPTED，rejected 数组给出逐条 index/field/reason_code/message；全部失败为 REJECTED（draft_version_id=null）。']
  },
  {
    id: 'get-report', group: 'ent', method: 'GET', path: '/open/apps/{appId}/entitlements/reports/{reportId}',
    title: '查询单条上报结果', authType: 'app', responseStatus: 200,
    desc: '应用签名鉴权查询自身上报记录与逐条校验报告，强制 pathAppId 与签名应用一致，不可跨应用查询。',
    pathParams: [
      { name: 'appId', required: '是', desc: '应用 ID' },
      { name: 'reportId', required: '是', desc: '上报 report_id' }
    ],
    sampleBody: null,
    responseSample: { report_id: 'rep_dev_001', app_id: 'app-demo', validation_status: 'ACCEPTED', accepted_count: 2, draft_version_id: 'draft_xxx' }
  },
  {
    id: 'validate-draft', group: 'ent', method: 'POST', path: '/open/apps/{appId}/entitlements/drafts/{draftId}/validate',
    title: '沙箱预校验草稿权益', authType: 'app', responseStatus: 200,
    desc: '模拟草稿版本（draft_version_id）与正式版本合并后的权益计算结果，返回 sandbox:true 及 items 列表，但不改变任何线上绑定。可通过 body.user_id 指定沙箱测试用户（默认 usr_demo_0001）。',
    pathParams: [
      { name: 'appId', required: '是', desc: '应用 ID' },
      { name: 'draftId', required: '是', desc: '上报返回的 draft_version_id' }
    ],
    bodyFields: [{ name: 'user_id', type: 'string', required: '否', desc: '用于沙箱计算的测试用户 ID（其当前会员等级决定 level_code）' }],
    sampleBody: { user_id: 'usr_demo_0001' },
    responseSample: { sandbox: true, user_id: 'usr_demo_0001', app_id: 'app-demo', level_code: 'FREE', items: [{ code: 'feature.ai_assistant', value: false, source: 'APP:app-demo:FREE' }] },
    errors: [{ status: 404, code: 'DRAFT_NOT_FOUND', desc: '该应用下不存在对应草稿版本' }]
  },
  {
    id: 'submit-release', group: 'ent', method: 'POST', path: '/open/apps/{appId}/entitlements/drafts/{draftId}/submit-release',
    title: '提交权益发布申请', authType: 'app', responseStatus: 202,
    desc: '将已上报的草稿版本提交进入发布审核流，生成 release_id，初始 release_status=PENDING，target_env=STAGING。此时线上正式权益仍未改变。',
    pathParams: [
      { name: 'appId', required: '是', desc: '应用 ID' },
      { name: 'draftId', required: '是', desc: '草稿版本 ID' }
    ],
    bodyFields: [{ name: 'draft_version_id', type: 'string', required: '是', desc: '需与路径中的 draftId 对应的草稿 ID' }],
    sampleBody: { draft_version_id: 'draft_xxx' },
    responseSample: { release_id: 'rel_xxx', app_id: 'app-demo', draft_version_id: 'draft_xxx', release_status: 'PENDING', target_env: 'STAGING' }
  },
  {
    id: 'list-reports', group: 'ent', method: 'GET', path: '/open/entitlement-reports',
    title: '查询上报记录列表', authType: 'userOrAdmin', responseStatus: 200,
    desc: '管理员令牌返回全部上报记录；普通用户令牌仅返回该用户名下应用（owner_user_id）的上报记录。用于控制台展示草稿列表。',
    sampleBody: null,
    responseSample: [{ report_id: 'rep_dev_001', app_id: 'app-demo', validation_status: 'ACCEPTED', draft_version_id: 'draft_xxx' }]
  },
  {
    id: 'list-releases', group: 'ent', method: 'GET', path: '/open/entitlement-releases',
    title: '查询发布申请列表（管理员）', authType: 'admin', responseStatus: 200,
    desc: '返回所有权益发布申请及当前审核状态。',
    sampleBody: null,
    responseSample: [{ release_id: 'rel_xxx', app_id: 'app-demo', draft_version_id: 'draft_xxx', release_status: 'PENDING', target_env: 'STAGING' }]
  },
  {
    id: 'approve-release', group: 'ent', method: 'POST', path: '/open/entitlement-releases/{releaseId}/review',
    title: '审核权益发布（管理员）', authType: 'admin', responseStatus: 200,
    desc: 'approve=true（默认）：草稿定义与绑定转为正式 PUBLISHED（旧同 code 正式定义置为 ARCHIVED），发布 entitlement.changed 事件，用户下次查询立即生效。approve=false：状态置为 REJECTED，不影响线上权益。已处理过的申请再次审核报 400。',
    pathParams: [{ name: 'releaseId', required: '是', desc: '发布申请 release_id' }],
    bodyFields: [{ name: 'approve', type: 'boolean', required: '否', desc: '默认 true 批准发布' }],
    sampleBody: { approve: true },
    responseSample: { release_id: 'rel_xxx', release_status: 'APPROVED', reviewer_id: 'ADMIN_DEV', released_at: '2026-12-26T09:05:00.000Z' },
    errors: [{ status: 400, code: 'INVALID_RELEASE_STATUS', desc: '发布申请已处理，非 PENDING 状态' }]
  },

  // ================= M6/M7 消息网关 =================
  {
    id: 'send-message', group: 'msg', method: 'POST', path: '/api/v1/messages/send',
    title: '应用端代发消息', authType: 'app', responseStatus: 200,
    desc: '接入应用通过统一消息网关发送业务通知，强制经过：已审核模板匹配 → 变量白名单与 HTML 转义 → 偏好校验（必要类不可退订，营销类默认未订阅需显式同意）→ 频控与幂等 → 模拟通道投递落 Outbox。应用需具备 messages:send scope。当前已审核应用可用模板见注意事项。',
    headers: [{ name: 'Idempotency-Key（或在 body.idempotency_key 中传）', required: '建议', example: 'biz_order_123_email', desc: '相同幂等键重复请求直接返回原投递记录，不重复发送' }],
    bodyFields: [
      { name: 'scene', type: 'string', required: '是', desc: '消息场景编码，须匹配已审核模板' },
      { name: 'channel', type: 'string', required: '是', desc: 'SMS 或 EMAIL' },
      { name: 'recipient', type: 'string', required: '条件必填', desc: '接收手机号或邮箱；不传时需传 user_id 且能解析到联系地址' },
      { name: 'user_id', type: 'string', required: '否', desc: '关联用户 ID；传了 user_id 时营销类模板会检查该用户退订偏好' },
      { name: 'params', type: 'object', required: '否', desc: '模板变量键值，只允许模板声明的变量，否则报 INVALID_TEMPLATE_VARIABLE' },
      { name: 'idempotency_key', type: 'string', required: '否', desc: '幂等键；不传则服务端自动生成（无法防重）' }
    ],
    sampleBody: { scene: 'SECURITY_ALERT', channel: 'EMAIL', recipient: 'security@example.com', params: { content: '检测到新设备异地登录，如非本人操作请及时修改密码。' }, idempotency_key: 'sec_alert_demo_001' },
    responseSample: {
      message_id: 'msg_xxx', app_id: 'app-demo', scene: 'SECURITY_ALERT', channel: 'EMAIL', template_code: 'SECURITY_ALERT_EMAIL',
      recipient_masked: 's***@example.com', status: 'DELIVERED', content: '安全提醒：检测到新设备异地登录，如非本人操作请及时修改密码。',
      provider_ref: 'mock_email_xxx', failure_reason: null, sent_at: '2026-12-26T09:06:00.000Z', delivered_at: '2026-12-26T09:06:00.000Z'
    },
    errors: [
      { status: 400, code: 'INVALID_CHANNEL / TEMPLATE_NOT_FOUND / INVALID_TEMPLATE_VARIABLE / RECIPIENT_REQUIRED', desc: '通道非法、模板未配置、传入多余模板变量或缺少收件人' },
      { status: 403, code: 'SCOPE_DENIED', desc: '应用未开通 messages:send scope' },
      { status: 429, code: 'RATE_LIMITED', desc: '同一 user_id 同场景 60 秒内重复发送，或每小时超 20 条' }
    ],
    notes: [
      '预置模板：SECURITY_ALERT(EMAIL, 必要类, 变量 content)；APP_BUSINESS_NOTIFY(EMAIL, 营销类, 变量 app_name/content)；ENTITLEMENT_CHANGED(EMAIL, 变量 app_name/summary)；AUTH_CODE(SMS/EMAIL, 变量 code)；SUBSCRIPTION_ACTIVATED / RENEWED / EXPIRING / EXPIRED；REGISTER_WELCOME(SMS/EMAIL, 营销类)；REFUND_COMPLETED(EMAIL)。',
      '当模板为 MARKETING 且传入的 user_id 未订阅该场景时，记录状态为 BLOCKED（failure_reason="用户已退订该营销场景"），接口仍返回 200。'
    ]
  },
  {
    id: 'list-messages', group: 'msg', method: 'GET', path: '/api/v1/messages',
    title: '查询消息投递记录（Outbox）', authType: 'userOrAdmin', responseStatus: 200,
    desc: '返回最近 100 条消息记录（按 sent_at 倒序）。管理员令牌可查看全平台 outbox；普通用户令牌仅返回其 user_id 对应的消息。',
    sampleBody: null,
    responseSample: [{ message_id: 'msg_xxx', scene: 'SUBSCRIPTION_ACTIVATED', channel: 'SMS', recipient_masked: '138****0000', status: 'DELIVERED', content: '【用户中心】会员开通成功：月度订阅会员，有效期至 ...' }]
  },
  {
    id: 'get-message', group: 'msg', method: 'GET', path: '/api/v1/messages/{messageId}',
    title: '查询单条消息详情', authType: 'userOrAdmin', responseStatus: 200,
    desc: '按 message_id 查询投递状态与内容。普通用户只能查看归属自己的消息，否则 403 FORBIDDEN。',
    pathParams: [{ name: 'messageId', required: '是', desc: '消息 ID（msg_ 前缀）' }],
    sampleBody: null,
    responseSample: { message_id: 'msg_xxx', status: 'DELIVERED', provider_ref: 'mock_sms_xxx', content: '...' },
    errors: [{ status: 403, code: 'FORBIDDEN', desc: '非本人消息且非管理员' }, { status: 404, code: 'MESSAGE_NOT_FOUND', desc: '消息不存在' }]
  },
  {
    id: 'get-preferences', group: 'msg', method: 'GET', path: '/api/v1/messages/preferences',
    title: '查询我的消息偏好', authType: 'user', responseStatus: 200,
    desc: '返回当前用户已初始化的偏好项列表（新用户注册时自动为所有平台级 MARKETING 模板初始化 subscribed=false 记录）。',
    sampleBody: null,
    responseSample: [{ user_id: 'usr_demo_0001', scene: 'REGISTER_WELCOME', channel: 'EMAIL', subscribed: false, category: 'MARKETING', updated_at: '2026-12-26T08:00:00.000Z' }]
  },
  {
    id: 'update-preferences', group: 'msg', method: 'PATCH', path: '/api/v1/messages/preferences',
    title: '更新消息偏好 / 订阅退订', authType: 'user', responseStatus: 200,
    desc: '设置指定 scene + channel 的订阅状态。营销类（MARKETING）可自由开关；必要类（NECESSARY，如验证码、会员开通）不允许 subscribed=false，否则返回 400 NECESSARY_NOT_OPT_OUT。',
    bodyFields: [
      { name: 'scene', type: 'string', required: '是', desc: '场景编码（须已存在对应 PLATFORM 模板）' },
      { name: 'channel', type: 'string', required: '是', desc: 'SMS 或 EMAIL' },
      { name: 'subscribed', type: 'boolean', required: '是', desc: 'true 订阅 / false 退订' }
    ],
    sampleBody: { scene: 'APP_BUSINESS_NOTIFY', channel: 'EMAIL', subscribed: true },
    responseSample: [{ user_id: 'usr_demo_0001', scene: 'APP_BUSINESS_NOTIFY', channel: 'EMAIL', subscribed: true, category: 'MARKETING' }],
    errors: [{ status: 400, code: 'NECESSARY_NOT_OPT_OUT / TEMPLATE_NOT_FOUND / INVALID_SUBSCRIBED', desc: '退订必要通知、模板不存在或 subscribed 非布尔值' }]
  },
  {
    id: 'scan-expirations', group: 'msg', method: 'POST', path: '/api/v1/messages/scan-expirations',
    title: '手动触发到期提醒扫描（管理员）', authType: 'admin', responseStatus: 200,
    desc: '立即执行一次定期订阅到期窗口扫描：剩余 7、3、1、0 天（含已过期不足 1 天窗口）分别触发 SUBSCRIPTION_EXPIRING / SUBSCRIPTION_EXPIRED 通知。幂等键 sub_remind:{subscription_id}:{window} 保证每个订阅在每个窗口只发一次。服务后台每分钟也会自动执行一次。',
    sampleBody: {},
    responseSample: { scanned: true, sent: 1 }
  },

  // ================= 系统与观测 =================
  {
    id: 'health', group: 'ops', method: 'GET', path: '/health',
    title: '服务健康检查', authType: 'public', responseStatus: 200,
    desc: '用于容器健康检查与负载探活，无需鉴权，返回服务名、环境标识与服务器 UTC 时间。',
    sampleBody: null,
    responseSample: { status: 'ok', service: 'user-center', env: 'DEV', time: '2026-12-26T08:30:00.000Z' }
  },
  {
    id: 'summary', group: 'ops', method: 'GET', path: '/api/v1/summary',
    title: '平台运行总览统计（管理员）', authType: 'admin', responseStatus: 200,
    desc: '控制台概览页数据源，聚合用户数、应用数、有效订阅数、累计消息数、上报数与发布申请数，并附带最近 20 条 outbox 与 10 条事件及 DEV 凭证摘要。',
    sampleBody: null,
    responseSample: { users: 1, apps: 1, subscriptions: 1, messages: 0, reports: 0, releases: 0, demo_credentials: { client_id: 'demo-dev' } }
  },
  {
    id: 'events', group: 'ops', method: 'GET', path: '/api/v1/events',
    title: '查询领域事件流（管理员）', authType: 'admin', responseStatus: 200,
    desc: '返回最近 100 条领域事件（倒序）。事件类型包括 user.registered、app.status.changed、subscription.activated、subscription.renewed、subscription.expiring_soon、subscription.expired、entitlement.report.validated、entitlement.changed、message.delivered。',
    sampleBody: null,
    responseSample: [{ event_id: 'evt_xxx', event_type: 'user.registered', occurred_at: '2026-12-26T08:00:00.000Z', schema_version: '1.0.0', trace_id: 'tr_xxx', user_id: 'usr_xxx', app_id: null, payload: { identifier_type: 'PHONE' } }]
  },
  {
    id: 'audits', group: 'ops', method: 'GET', path: '/api/v1/audit-logs',
    title: '查询审计日志（管理员）', authType: 'admin', responseStatus: 200,
    desc: '返回最近 100 条只追加审计日志（倒序），记录操作主体类型（USER/APP/ADMIN/SYSTEM）、动作、目标资源、app_id、trace_id 与脱敏 detail。',
    sampleBody: null,
    responseSample: [{ id: 'aud_xxx', actor_type: 'USER', actor_id: 'usr_demo_0001', action: 'USER_LOGIN', target_type: 'User', app_id: 'PLATFORM', trace_id: 'tr_xxx', created_at: '2026-12-26T08:01:00.000Z' }]
  }
];


// ================= 前后台权限隔离与按应用会员体系补丁（与实际路由一致） =================
(function () {
  const appsGroup = window.API_GROUPS.find(g => g.id === 'apps');
  if (appsGroup) {
    appsGroup.name = '应用接入管理 (M3 · 后台管理员专属)';
    appsGroup.desc = '应用创建/密钥/审核均要求后台管理员令牌；应用 ID 为唯一 11 位数字，绑定 owner_admin_id';
  }
  const memberGroup = window.API_GROUPS.find(g => g.id === 'member');
  if (memberGroup) {
    memberGroup.desc = '会员等级字典、平台通用与应用独立作用域订阅、取消与支付回调';
  }
  const patch = (id, obj) => {
    const ep = window.API_ENDPOINTS.find(e => e.id === id);
    if (ep) Object.assign(ep, obj);
  };
  patch('register', {
    desc: '创建前台普通用户（realm=USER），与后台管理员表完全隔离。若携带 app_id（11 位数字应用 ID），用户会自动纳入该应用会员体系：应用不绑定等级，初始身份固定为免费用户（FREE），并返回该应用免费等级对应的初始权益矩阵。',
    bodyFields: [
      { name: 'target', type: 'string', required: '是', desc: '未注册过的手机号或邮箱' },
      { name: 'code', type: 'string', required: '是', desc: 'scene=REGISTER 的 6 位验证码' },
      { name: 'password', type: 'string', required: '是', desc: '登录密码，至少 8 位' },
      { name: 'nickname', type: 'string', required: '否', desc: '昵称，缺省自动生成' },
      { name: 'app_id', type: 'string', required: '否', desc: '目标 11 位数字应用 ID（正则 ^[1-9]\\d{10}$）。传入后自动纳入该应用会员体系（初始 FREE，付费等级在该应用内单独开通）' }
    ],
    sampleBody: { target: '13900001234', code: '482910', password: 'Passw0rd@2026', nickname: '产品体验官', app_id: '10000000001' },
    notes: ['平台通用订阅（app_id=PLATFORM，默认 FREE）始终会创建；若同时传入有效 app_id，还会额外创建该应用专属订阅并写入 app_user_registrations。', '后台管理员账号不存在于 users 表，不能使用本接口或前台登录接口登录后台。']
  });
  patch('login-password', {
    bodyFields: [
      { name: 'target', type: 'string', required: '是', desc: '已注册普通用户的手机号或邮箱（不支持后台管理员账号）' },
      { name: 'password', type: 'string', required: '是', desc: '登录密码' },
      { name: 'app_id', type: 'string', required: '否', desc: '可选 11 位应用 ID，传入后自动将该用户纳入该应用会员体系' }
    ],
    notes: ['返回的 JWT 包含 realm=USER；后台管理员令牌调用本接口对应的用户资源会被拒绝。']
  });
  patch('get-me', {
    queryParams: [{ name: 'app_id', type: 'string', required: '否', desc: '可选，查询用户在该应用作用域下的会员等级（返回 scope_app_id 与 membership）' }],
    notes: ['响应额外包含 platform_membership（平台通用会员）与 app_memberships（用户在各已注册应用中的会员等级列表）。']
  });
  patch('list-apps', { path: '/api/admin/apps', authType: 'admin', desc: '后台应用列表：超级管理员返回全部应用，普通后台管理员仅返回 owner_admin_id 等于自己 admin_id（或列于 manager_admin_ids）的应用。' });
  patch('create-app', {
    path: '/api/admin/apps', authType: 'admin', responseStatus: 201,
    desc: '【仅后台管理员】创建接入应用。服务端自动生成唯一的 11 位数字应用 ID（app_id，正则 ^[1-9]\\d{10}$），绑定后台管理 ID（owner_admin_id），并自动初始化一套默认应用权益矩阵（feature.premium_access、quota.daily_calls、feature.priority_service）。',
    bodyFields: [
      { name: 'name', type: 'string', required: '是', desc: '应用名称（最长 80 字符）' },
      { name: 'category', type: 'string', required: '否', desc: '应用分类，默认 BUSINESS' },
      { name: 'redirect_uris', type: 'string[]', required: '是', desc: 'OIDC 回调地址精确白名单，至少 1 个 http(s) URL' },
      { name: 'allowed_scopes', type: 'string[]', required: '否', desc: '授权 scopes 列表，缺省使用默认 scopes' },
      { name: 'owner_admin_id', type: 'string', required: '否', desc: '绑定的后台管理 ID。缺省为当前登录管理员的 admin_id；普通管理员只能绑定自己，超级管理员可指定其他有效管理员' },
      { name: 'default_level_code', type: 'string', required: '否', desc: '已废弃保留字段：应用不绑定会员等级，服务端强制固定为 FREE，传入其他值也会被忽略' }
    ],
    sampleBody: { name: '智能设计协作平台', category: 'BUSINESS', redirect_uris: ['http://127.0.0.1:3000/demo-app'], owner_admin_id: 'adm_100001' },
    errors: [
      { status: 403, code: 'ADMIN_REQUIRED / SUPER_ADMIN_REQUIRED', desc: '普通用户令牌调用返回 ADMIN_REQUIRED；普通管理员尝试绑定他人 admin_id 返回 SUPER_ADMIN_REQUIRED' },
      { status: 400, code: 'INVALID_BIND_ADMIN / INVALID_REDIRECT_URIS', desc: '绑定的后台管理 ID 不存在，或回调白名单为空/非法' }
    ],
    notes: ['新应用初始状态为 DRAFT，需调用 submit-review 再经管理员 review 批准后进入 ACTIVE，之后才能对外开放注册与自动分配。']
  });
  for (const id of ['get-app', 'update-app', 'rotate-credential', 'submit-app-review', 'review-app']) {
    patch(id, {
      authType: 'admin',
      path: ({ 'get-app': '/api/admin/apps/{appId}', 'update-app': '/api/admin/apps/{appId}', 'rotate-credential': '/api/admin/apps/{appId}/credentials/rotate', 'submit-app-review': '/api/admin/apps/{appId}/submit-review', 'review-app': '/api/admin/apps/{appId}/review' })[id],
      notes: ['必须使用后台管理员令牌；未绑定该应用的普通后台管理员（非 owner_admin_id）返回 403 NOT_BOUND_ADMIN。']
    });
  }
  patch('update-app', {
    bodyFields: [
      { name: 'name', type: 'string', required: '否', desc: '应用名称' },
      { name: 'redirect_uris', type: 'string[]', required: '否', desc: '回调白名单' },
      { name: 'allowed_scopes', type: 'string[]', required: '否', desc: '授权 scopes' },
      { name: 'default_level_code', type: 'string', required: '否', desc: '已废弃：应用不绑定默认会员等级，修改无效，恒为 FREE' },
      { name: 'owner_admin_id', type: 'string', required: '否', desc: '变更绑定后台管理 ID（仅超级管理员可操作）' }
    ],
    sampleBody: { name: '智能设计协作平台-改名' }
  });
  patch('get-my-sub', { queryParams: [{ name: 'app_id', type: 'string', required: '否', desc: '查询范围：PLATFORM（默认）或 11 位应用 ID' }] });
  patch('create-sub', {
    bodyFields: [
      { name: 'level_code', type: 'string', required: '是', desc: '目标等级：MONTHLY / YEARLY / LIFETIME' },
      { name: 'app_id', type: 'string', required: '否', desc: '订阅作用域：不传或 PLATFORM 为平台通用；传 11 位应用 ID 则仅在该应用内生效，不影响其他应用' },
      { name: 'preview', type: 'boolean', required: '否', desc: 'true 时仅返回试算结果不实际扣费开通' }
    ],
    sampleBody: { level_code: 'MONTHLY', app_id: '10000000001' }
  });
  patch('cancel-sub', { bodyFields: [{ name: 'immediately', type: 'boolean', required: '否', desc: 'true 立即失效；false 到期失效（关闭自动续费）' }, { name: 'app_id', type: 'string', required: '否', desc: '订阅作用域（PLATFORM 或 11 位应用 ID）' }] });
  patch('list-reports', { authType: 'admin', desc: '查看权益上报草稿记录（后台管理员视角，按可管理应用范围过滤；普通用户令牌不可调用）。' });
  patch('list-releases', { authType: 'admin', desc: '查看权益发布审核队列（需后台管理员令牌）。' });
  patch('approve-release', { authType: 'admin', desc: '管理员审批权益发布（reviewer_id 记录真实后台管理 ID admin_id）。' });
  patch('scan-expirations', { authType: 'admin' });

  window.AUTH_LABELS.admin = '后台管理员 JWT (realm=ADMIN)';
  window.COMMON_ERRORS = [
    { status: 400, code: 'INVALID_APP_ID', desc: 'app_id 格式非法：必须为首位非 0 的 11 位数字字符串' },
    { status: 403, code: 'ADMIN_REQUIRED', desc: '普通前台用户令牌（realm=USER）访问后台接口被拒绝；后台需管理员 JWT' },
    { status: 403, code: 'REALM_FORBIDDEN', desc: '后台管理员令牌（realm=ADMIN）尝试访问前台普通用户接口被拒绝' },
    { status: 403, code: 'NOT_BOUND_ADMIN', desc: '当前后台管理员未绑定该应用（owner_admin_id 不匹配且非超管），无权操作' },
    { status: 403, code: 'SUPER_ADMIN_REQUIRED', desc: '该操作仅超级管理员可执行（如创建管理员、改绑 owner_admin_id）' },
    { status: 401, code: 'ADMIN_UNAUTHORIZED / ADMIN_SESSION_EXPIRED', desc: '后台管理员未登录、令牌过期或会话已在服务端退出' },
    ...window.COMMON_ERRORS.filter(e => !['ADMIN_REQUIRED'].includes(e.code))
  ];

  window.API_GROUPS.splice(3, 0, { id: 'admin', name: '后台管理员与权限治理 (Admin Realm)', desc: '独立管理员登录/会话、后台管理账号 CRUD、绑定管理 ID、应用内用户会员分配' });

  window.API_ENDPOINTS.push(
    {
      id: 'admin-login', group: 'admin', method: 'POST', path: '/api/admin/auth/login',
      title: '后台管理员登录（独立后台域）', authType: 'public', responseStatus: 200,
      desc: '仅查询 admins 管理员表（不查询普通用户 users 表）验证 login_name + password。签发 aud=user-center-admin、realm=ADMIN 的 RS256 JWT 并写入 admin_sessions 会话表（支持服务端退出吊销）。返回的令牌不能用于前台用户接口，也不能用于 SSO 登录第三方应用。',
      bodyFields: [
        { name: 'login_name', type: 'string', required: '是', desc: '后台管理员登录名（如 admin，注意不是手机号/邮箱）' },
        { name: 'password', type: 'string', required: '是', desc: '管理员密码（种子超管 DEV 密码为 Admin@2026）' }
      ],
      sampleBody: { login_name: 'admin', password: 'Admin@2026' },
      responseSample: { token_type: 'Bearer', access_token: 'eyJhbGciOiJSUzI1NiIs...', expires_in: 3600, admin: { admin_id: 'adm_100001', login_name: 'admin', display_name: '平台超级管理员', role: 'SUPER_ADMIN' } },
      errors: [{ status: 401, code: 'ADMIN_INVALID_CREDENTIALS', desc: '管理员账号或密码错误，或账号已停用（普通用户账号在此返回 401）' }]
    },
    {
      id: 'admin-me', group: 'admin', method: 'GET', path: '/api/admin/auth/me',
      title: '获取当前后台管理员信息', authType: 'admin', responseStatus: 200,
      desc: '校验后台管理员 JWT 与服务端 admin_sessions 会话有效性，返回 admin_id（后台管理 ID）、login_name、display_name、role（SUPER_ADMIN / APP_ADMIN）。',
      responseSample: { admin_id: 'adm_100001', login_name: 'admin', display_name: '平台超级管理员', role: 'SUPER_ADMIN', status: 'ACTIVE' }
    },
    {
      id: 'admin-logout', group: 'admin', method: 'POST', path: '/api/admin/auth/logout',
      title: '后台管理员退出登录', authType: 'admin', responseStatus: 200,
      desc: '将当前后台管理员令牌对应的 admin_sessions 会话标记为 REVOKED，退出后该令牌立即失效（不影响同浏览器的前台用户登录状态）。',
      responseSample: { logged_out: true }
    },
    {
      id: 'admin-list-admins', group: 'admin', method: 'GET', path: '/api/admin/admins',
      title: '查询后台管理员目录', authType: 'admin', responseStatus: 200,
      desc: '列出所有后台管理员的 admin_id、login_name、display_name、role、status（不返回密码哈希），供创建应用或改绑时选择绑定的后台管理 ID。',
      responseSample: [{ admin_id: 'adm_100001', login_name: 'admin', display_name: '平台超级管理员', role: 'SUPER_ADMIN', status: 'ACTIVE' }]
    },
    {
      id: 'admin-create-admin', group: 'admin', method: 'POST', path: '/api/admin/admins',
      title: '创建后台管理员账号（仅超管）', authType: 'admin', responseStatus: 201,
      desc: '仅超级管理员（role=SUPER_ADMIN）可创建。生成新的后台管理 ID（adm_ 前缀），角色可选 APP_ADMIN（仅管理绑定自己的应用）或 SUPER_ADMIN。',
      bodyFields: [
        { name: 'login_name', type: 'string', required: '是', desc: '4-32 位字母、数字或下划线，全局唯一' },
        { name: 'password', type: 'string', required: '是', desc: '至少 8 位，scrypt 加盐哈希存储' },
        { name: 'display_name', type: 'string', required: '否', desc: '显示名称' },
        { name: 'role', type: 'string', required: '否', desc: 'SUPER_ADMIN 或 APP_ADMIN（默认 SUPER_ADMIN，传 APP_ADMIN 则为普通应用管理员）' }
      ],
      sampleBody: { login_name: 'ops_zhangsan', password: 'Ops@202612', display_name: '运营张三', role: 'APP_ADMIN' },
      responseSample: { admin_id: 'adm_8f12a...', login_name: 'ops_zhangsan', display_name: '运营张三', role: 'APP_ADMIN', status: 'ACTIVE' },
      errors: [{ status: 403, code: 'SUPER_ADMIN_REQUIRED', desc: '非超级管理员尝试创建管理员账号' }, { status: 409, code: 'ADMIN_EXISTS', desc: '登录名已存在' }]
    },
    {
      id: 'admin-list-front-users', group: 'admin', method: 'GET', path: '/api/admin/users',
      title: '查看前台普通用户及所属应用会员', authType: 'admin', responseStatus: 200,
      desc: '列出 users 表中的普通用户（脱敏标识、昵称、registration_source），以及每个用户在已注册应用下的会员等级。',
      responseSample: [{ user_id: 'usr_xxx', identifier_masked: '139****1234', registration_source: 'APP:58291304762', app_memberships: [{ app_id: '58291304762', app_name: '智能设计', level_code: 'MONTHLY' }] }]
    },
    {
      id: 'admin-bind-app-admin', group: 'admin', method: 'POST', path: '/api/admin/apps/{appId}/bind-admin',
      title: '变更应用绑定的后台管理 ID（仅超管）', authType: 'admin', responseStatus: 200,
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }],
      bodyFields: [
        { name: 'owner_admin_id', type: 'string', required: '是', desc: '新的主绑定后台管理 ID（必须存在于 admins 表且状态 ACTIVE）' },
        { name: 'manager_admin_ids', type: 'string[]', required: '否', desc: '可选协管后台管理 ID 列表，协管员也可管理该应用' }
      ],
      sampleBody: { owner_admin_id: 'adm_100001' },
      responseSample: { app_id: '58291304762', owner_admin_id: 'adm_100001', status: 'DRAFT' }
    },
    {
      id: 'admin-unbind-app-admin', group: 'admin', method: 'POST', path: '/api/admin/apps/{appId}/unbind-admin',
      title: '解除后台管理员与应用的绑定', authType: 'admin', responseStatus: 200,
      desc: '普通后台管理员只能解除自己与该应用的绑定（不传 admin_id 或传自己）；超管可传任意 admin_id 解除负责人（owner_admin_id 置空为「无主托管」，仅超管可继续管理）或协同管理员（manager_admin_ids）。解除后该普通管理员的应用列表不再包含此应用。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }],
      bodyFields: [{ name: 'admin_id', type: 'string', required: '否', desc: '要解除绑定的后台管理 ID（普通管理员仅可省略或传自己）' }],
      sampleBody: {},
      responseSample: { app_id: '58291304762', owner_admin_id: '' },
      errors: [{ status: 403, code: 'SUPER_ADMIN_REQUIRED', desc: '普通管理员尝试解除他人绑定' }, { status: 400, code: 'NOT_BOUND_ADMIN', desc: '目标管理员未绑定此应用' }]
    },
    {
      id: 'admin-update-app-status', group: 'admin', method: 'POST', path: '/api/admin/apps/{appId}/status',
      title: '启用或停用下架应用', authType: 'admin', responseStatus: 200,
      desc: '绑定管理员或超管可操作。status=SUSPENDED 将应用停用下架（前台公开目录隐藏、新会员购买与 SSO 受限，已有数据保留）；status=ACTIVE 重新启用上架。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }],
      bodyFields: [{ name: 'status', type: 'string', required: '是', desc: 'ACTIVE 或 SUSPENDED' }],
      sampleBody: { status: 'SUSPENDED' },
      responseSample: { app_id: '58291304762', status: 'SUSPENDED' },
      errors: [{ status: 400, code: 'INVALID_STATUS', desc: 'status 非法' }]
    },
    {
      id: 'admin-delete-app', group: 'admin', method: 'POST', path: '/api/admin/apps/{appId}/delete',
      title: '删除应用（仅超管，支持软删除与彻底删除）', authType: 'admin', responseStatus: 200,
      desc: '仅 SUPER_ADMIN。mode=soft 等同于停用下架（SUSPENDED，保留全部数据）；mode=hard（默认）必须同时传入 confirm_app_id 且与应用 ID 完全一致，事务内级联清理应用、凭证、用户注册关系、该范围订阅与事件、授权记录、权益定义与绑定、用户权益授予、OAuth 令牌，但保留历史支付订单 payment_orders 与审计日志供对账。也支持 DELETE /api/admin/apps/{appId}（JSON 请求体传 mode 与 confirm_app_id）。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }],
      bodyFields: [
        { name: 'mode', type: 'string', required: '否', desc: 'soft（软删除/停用，默认 hard）' },
        { name: 'confirm_app_id', type: 'string', required: '条件', desc: 'mode=hard 时必填且必须等于路径 appId' }
      ],
      sampleBody: { mode: 'hard', confirm_app_id: '58291304762' },
      responseSample: { deleted: true, app_id: '58291304762', removed: { registrations: 3, subscriptions: 2 }, message: '应用及其关联数据已彻底删除（历史支付账目保留）' },
      errors: [{ status: 403, code: 'SUPER_ADMIN_REQUIRED', desc: '非超管尝试删除应用' }, { status: 400, code: 'CONFIRM_APP_ID_REQUIRED', desc: '未传 confirm_app_id 或与应用 ID 不一致' }]
    },
    {
      id: 'admin-unbind-app-user', group: 'admin', method: 'POST', path: '/api/admin/apps/{appId}/users/{userId}/unbind',
      title: '解除前台用户与应用绑定', authType: 'admin', responseStatus: 200,
      desc: '绑定管理员或超管可操作。删除该用户在此应用的 app_user_registrations 成员记录，将该用户在此应用范围内 ACTIVE 的订阅置为 CANCELLED，并清除该应用下的用户级权益授予 user_grants；不影响该用户在其他应用或平台通用会员的权益。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }, { name: 'userId', required: '是', desc: '目标前台用户 user_id' }],
      responseSample: { unbound: true, app_id: '58291304762', user_id: 'usr_xxx', cancelled_subscriptions: 1 }
    },
    {
      id: 'admin-ent-matrix', group: 'admin', method: 'GET', path: '/api/admin/apps/{appId}/entitlement-matrix',
      title: '查看应用的「等级 × 权益项」矩阵', authType: 'admin', responseStatus: 200,
      desc: '返回指定应用的统一四档等级（FREE/MONTHLY/YEARLY/LIFETIME）下所有生效权益的合并值矩阵（平台全局 + 应用专属），以及固定为 FREE 的初始身份字段 default_level_code。需为该应用的绑定管理员或超管。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }],
      responseSample: { app_id: '10000000001', app_name: '示例业务应用', default_level_code: 'FREE', rows: [{ code: 'feature.premium_access', values: { FREE: false, MONTHLY: true, YEARLY: true, LIFETIME: true } }] }
    },
    {
      id: 'admin-list-app-users', group: 'admin', method: 'GET', path: '/api/admin/apps/{appId}/users',
      title: '查询某应用下已注册用户与会员等级', authType: 'admin', responseStatus: 200,
      desc: '列出注册/加入该应用的所有前台用户、首次自动分配等级（assigned_level_code）与当前在该应用生效的会员等级、有效期。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }],
      responseSample: [{ user_id: 'usr_xxx', assigned_level_code: 'MONTHLY', current_level_code: 'MONTHLY', source: 'REGISTER' }]
    },
    {
      id: 'admin-assign-app-level', group: 'admin', method: 'POST', path: '/api/admin/apps/{appId}/users/{userId}/assign-level',
      title: '后台为用户在某应用内分配会员等级', authType: 'admin', responseStatus: 200,
      desc: '后台管理员为指定普通用户在指定应用内分配/调整会员等级。只将该用户在「本应用」作用域的订阅置为新等级，绝不修改平台通用订阅或其他应用的订阅；自动触发会员开通通知与审计日志。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }, { name: 'userId', required: '是', desc: '前台普通用户 user_id（usr_...）' }],
      bodyFields: [{ name: 'level_code', type: 'string', required: '是', desc: 'FREE / MONTHLY / YEARLY / LIFETIME' }],
      sampleBody: { level_code: 'YEARLY' },
      responseSample: { subscription: { app_id: '58291304762', level_code: 'YEARLY', status: 'ACTIVE' }, entitlements: { level_code: 'YEARLY', items: [] } }
    },
    {
      id: 'admin-user-app-ent', group: 'admin', method: 'GET', path: '/api/admin/apps/{appId}/users/{userId}/entitlements',
      title: '后台查看指定用户在某应用的最终权益', authType: 'admin', responseStatus: 200,
      desc: '后台管理员查看某个普通用户在指定应用下合并计算后的最终权益（使用管理端鉴权，不借用前台用户令牌）。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }, { name: 'userId', required: '是', desc: '前台普通用户 user_id' }],
      responseSample: { user_id: 'usr_xxx', app_id: '58291304762', level_code: 'YEARLY', items: [{ code: 'feature.premium_access', value: true }] }
    },
    {
      id: 'public-app-catalog', group: 'apps', method: 'GET', path: '/api/v1/apps',
      title: '前台公开应用目录（11 位应用 ID）', authType: 'public', responseStatus: 200,
      desc: '公开接口，返回所有已激活（ACTIVE）上架应用的公开信息：11 位 app_id、名称、分类、初始身份标识 default_level_code（固定 FREE，不含密钥、回调配置或内部凭证）。',
      responseSample: [{ app_id: '10000000001', name: '示例业务应用', category: 'DEMO', default_level_code: 'FREE' }]
    },
    {
      id: 'join-app', group: 'apps', method: 'POST', path: '/api/v1/apps/{appId}/join',
      title: '前台用户注册加入指定应用（自动分配）', authType: 'user', responseStatus: 200,
      desc: '已登录普通用户通过 11 位应用 ID 主动注册/加入应用。首次加入以免费用户 FREE 创建该应用专属订阅并初始化该应用的免费权益（应用不绑定默认等级）；重复调用幂等返回当前订阅，绝不把已付费用户降级。需后台管理员令牌则返回 403。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID（如 10000000001）' }],
      responseSample: { app_id: '10000000001', app_name: '示例业务应用', created: true, subscription: { app_id: '10000000001', level_code: 'FREE' }, entitlements: { level_code: 'FREE', items: [] } },
      errors: [{ status: 400, code: 'INVALID_APP_ID / APP_INACTIVE', desc: '非 11 位数字格式，或应用未激活上架' }, { status: 404, code: 'APP_NOT_FOUND', desc: '应用 ID 不存在' }]
    },
    {
      id: 'my-registered-apps', group: 'apps', method: 'GET', path: '/api/v1/my/apps',
      title: '查询我注册加入的应用列表', authType: 'user', responseStatus: 200,
      desc: '返回当前普通用户已注册加入的应用列表，包含每个应用的 11 位 app_id、首次自动分配等级、当前在该应用的会员等级与有效期。',
      responseSample: [{ app_id: '10000000001', app_name: '示例业务应用', assigned_level_code: 'FREE', level_code: 'MONTHLY', level_name: '月度订阅会员' }]
    },
    {
      id: 'app-provision-user', group: 'apps', method: 'POST', path: '/open/apps/{appId}/users:register',
      title: '应用服务端为用户开通本应用会员体系', authType: 'app', responseStatus: 200,
      desc: '应用后端使用签名凭证（scope 需含 openid）将指定的平台用户 user_id 纳入本应用会员体系：首次初始身份固定为免费用户 FREE 并返回该应用免费权益；重复调用幂等，不影响该用户已在本应用开通的付费会员。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID，必须与签名凭证所属 app_id 一致' }],
      bodyFields: [{ name: 'user_id', type: 'string', required: '是', desc: '已在用户中心注册的前台普通用户 user_id' }],
      sampleBody: { user_id: 'usr_demo_0001' },
      responseSample: { user_id: 'usr_demo_0001', app_id: '10000000001', created: true, subscription: { level_code: 'FREE' } }
    }
  );
})();

// ---------- 站点授权中心（绑定域名/IP 唯一应用 ID 与 99 元 VIP 解锁） ----------
(function () {
  if (!window.API_GROUPS.some(g => g.id === 'license')) {
    window.API_GROUPS.push({ id: 'license', name: '站点授权中心 (Site License)', desc: '多授权产品选择（默认混元博客 hyblog）、按产品绑定域名/IP 唯一应用 ID、VIP 权益托管与 RS256 令牌签发' });
  }
  window.API_ENDPOINTS.push(
    {
      id: 'license-plan', group: 'license', method: 'GET', path: '/api/v1/license/plan',
      title: '查询站点 VIP 套餐与模块权益目录', authType: 'public', responseStatus: 200,
      desc: '公开返回 99 元解锁全部功能的 VIP 套餐定义（映射 LIFETIME 档位）与纳入用户中心权益系统的全部模块编码。',
      responseSample: { plan_code: 'SITE_VIP_ALL', level_code: 'LIFETIME', price: 99, currency: 'CNY', modules: [{ key: 'novel', code: 'site.novel', name: '小说模块' }] }
    },
    {
      id: 'license-list', group: 'license', method: 'GET', path: '/api/v1/licenses',
      title: '查询我创建的授权应用列表', authType: 'user', responseStatus: 200,
      desc: '普通前台用户查看自己创建的全部站点授权（含 app_id、绑定域名/IP、授权码、当前等级、各模块解锁状态与 VIP 价格）。',
      responseSample: [{ app_id: '58291304762', domain: 'blog.example.com', license_key: 'LIC-XXXX-XXXX-XXXX-XXXX', level_code: 'FREE', is_vip: false, vip_price: 99 }]
    },
    {
      id: 'license-create', group: 'license', method: 'POST', path: '/api/v1/licenses',
      title: '普通用户创建授权应用（绑定域名/IP）', authType: 'user', responseStatus: 201,
      desc: '生成全局唯一 11 位数字 app_id 与 LIC 授权码。创建时必须填写绑定域名或 IP；app_id 与该域名/IP 双向唯一绑定，同一域名/IP 不能重复绑定到其他应用；用户可创建多个应用分别绑定不同域名/IP。同时自动在用户中心注册全部模块权益定义与等级绑定。',
      bodyFields: [
        { name: 'name', type: 'string', required: '否', desc: '应用/站点名称（默认使用绑定域名）' },
        { name: 'product_code', type: 'string', required: '否', desc: '授权产品代号（默认 hyblog 混元博客，可选其它已上架产品）' },
        { name: 'domain', type: 'string', required: '是', desc: '绑定的域名或 IP（如 blog.example.com 或 1.2.3.4，支持粘贴 https:// 地址自动规范化）' }
      ],
      sampleBody: { name: '我的博客站', domain: 'https://blog.example.com' },
      responseSample: { auth_id: 'auth_x1', app_id: '58291304762', domain: 'blog.example.com', target_type: 'DOMAIN', license_key: 'LIC-XXXX-XXXX-XXXX-XXXX', status: 'ACTIVE', level_code: 'FREE', is_vip: false, modules: { novel: false, cinema: false } },
      errors: [{ status: 400, code: 'DOMAIN_REQUIRED / INVALID_DOMAIN', desc: '未填写或格式错误的域名/IP' }, { status: 409, code: 'DOMAIN_ALREADY_BOUND', desc: '该域名/IP 已绑定唯一应用 ID' }]
    },
    {
      id: 'license-revoke', group: 'license', method: 'POST', path: '/api/v1/licenses/{authId}/revoke',
      title: '注销/解绑我的授权应用', authType: 'user', responseStatus: 200,
      desc: '将指定授权记录置为 REVOKED，对应应用暂停；域名/IP 随之释放可绑定新应用，已绑定该授权码的博客将失效锁定。',
      pathParams: [{ name: 'authId', required: '是', desc: '授权记录 ID（auth_...）' }],
      responseSample: { auth_id: 'auth_x1', status: 'REVOKED' }
    },
    {
      id: 'license-upgrade-vip', group: 'license', method: 'POST', path: '/api/v1/licenses/{authId}/upgrade-vip',
      title: '旧版直接升级 VIP 入口（已停用）', authType: 'user', responseStatus: 403,
      desc: '安全说明（v1.1.3 起）：该入口原先在 DEV 下免费模拟升级 VIP，现已永久停用，固定返回 403 SIMULATED_PAYMENT_DISABLED。购买 VIP 请调用 POST /api/v1/licenses/{authId}/checkout 走正式支付通道付款；或由超管/绑定管理员在后台手动调整该应用范围内会员等级。',
      pathParams: [{ name: 'authId', required: '是', desc: '授权记录 ID（auth_...）' }],
      responseSample: { error: { code: 'SIMULATED_PAYMENT_DISABLED', message: '模拟升级 VIP 已停用' } },
      errors: [{ status: 403, code: 'SIMULATED_PAYMENT_DISABLED', desc: '免费模拟升级 VIP 已停用' }]
    },
    {
      id: 'site-license-activate', group: 'license', method: 'POST', path: '/api/v1/site-license/activate',
      title: '博客站点使用授权码激活绑定', authType: 'public', responseStatus: 200,
      desc: '博客服务端提交授权码与当前站点域名/IP。严格校验授权码有效、绑定域名一致后签发 RS256 JWT 授权令牌与 JWK 公钥（可离线验签）；未开 VIP 仅基础功能可用，开通 VIP 后 modules 全部解锁。',
      bodyFields: [
        { name: 'license_key', type: 'string', required: '是', desc: 'LIC 授权码' },
        { name: 'product_code', type: 'string', required: '否', desc: '产品代号（混元博客传 hyblog；若传入须与授权码所属项目一致，否则 403 PRODUCT_MISMATCH）' },
        { name: 'app_id', type: 'string', required: '否', desc: '可选校验的 11 位应用 ID' },
        { name: 'domain', type: 'string', required: '是', desc: '当前站点域名或 IP（必须与绑定时一致）' },
        { name: 'machine_id', type: 'string', required: '否', desc: '服务器指纹标识' }
      ],
      sampleBody: { license_key: 'LIC-XXXX-XXXX-XXXX-XXXX', domain: 'blog.example.com', machine_id: 'srv_fingerprint' },
      responseSample: { ok: true, token: 'eyJhbGciOiJSUzI1NiIs...', license: { app_id: '58291304762', is_vip: true, modules: { novel: true, cinema: true } } },
      errors: [{ status: 403, code: 'DOMAIN_MISMATCH / LICENSE_REVOKED', desc: '域名与授权绑定不一致，或授权已被注销' }]
    },
    {
      id: 'site-license-verify', group: 'license', method: 'POST', path: '/api/v1/site-license/verify',
      title: '博客站点心跳核验授权与同步最新权益', authType: 'public', responseStatus: 200,
      desc: '与激活共用严格校验，返回最新会员等级、VIP 状态与各模块解锁布尔值的签名令牌。用户在用户中心开通 99 元 VIP 后，博客调用本接口即可同步解锁。',
      sampleBody: { license_key: 'LIC-XXXX-XXXX-XXXX-XXXX', domain: 'blog.example.com' },
      responseSample: { ok: true, token: 'eyJhbGciOi...', license: { level_code: 'LIFETIME', is_vip: true } }
    },
    {
      id: 'site-license-deactivate', group: 'license', method: 'POST', path: '/api/v1/site-license/deactivate',
      title: '博客站点解除本机绑定记录', authType: 'public', responseStatus: 200,
      desc: '博客后台解除本地绑定时通知用户中心记录解绑事件并清理机器指纹（不注销整个授权码）。',
      sampleBody: { license_key: 'LIC-XXXX-XXXX-XXXX-XXXX', domain: 'blog.example.com' },
      responseSample: { ok: true }
    },
    {
      id: 'site-entitlement-sync', group: 'license', method: 'POST', path: '/open/apps/{appId}/license-entitlements/sync',
      title: '应用签名同步模块权益目录到用户中心', authType: 'app', responseStatus: 200,
      desc: '使用应用 HMAC 签名调用，将博客模块权益项（site.* 命名空间）写入用户中心 entitlement_definitions 与 level_bindings 权益表，供用户中心统一管理与扩展。',
      pathParams: [{ name: 'appId', required: '是', desc: '11 位数字应用 ID' }],
      sampleBody: { modules: [{ key: 'novel', name: '小说模块' }] },
      responseSample: { ok: true, app_id: '58291304762', synced: 1 }
    }
  );
})();

// ---------- 多产品授权选择与三通道支付（Payment） ----------
(function () {
  if (!window.API_GROUPS.some(g => g.id === 'payment')) {
    window.API_GROUPS.push({ id: 'payment', name: '支付通道与授权产品 (Payment)', desc: '支付宝当面付、PayPal、Stripe Checkout 三通道收银台、异步回调、查单同步与授权产品目录' });
  }
  window.API_ENDPOINTS.push(
    {
      id: 'license-products', group: 'payment', method: 'GET', path: '/api/v1/license/products',
      title: '获取已上架授权产品目录（授权程序选择数据源）', authType: 'public', responseStatus: 200,
      desc: '返回当前已上架的全部软件授权项目（内置混元博客 hyblog，后台可新增后续项目）。前台用户选择某个项目后，仅展示并创建该项目的套餐与授权数据。',
      responseSample: [{ product_code: 'hyblog', name: '混元博客', en_name: 'hyblog', price: 99, currency: 'CNY', enabled: true }]
    },
    {
      id: 'admin-license-products-list', group: 'payment', method: 'GET', path: '/api/admin/license-products',
      title: '后台查看全部授权产品', authType: 'admin', responseStatus: 200,
      desc: '含已下架产品与授权应用统计，需管理员令牌。',
      responseSample: [{ product_code: 'hyblog', name: '混元博客', enabled: true, builtin: true }]
    },
    {
      id: 'admin-license-products-create', group: 'payment', method: 'POST', path: '/api/admin/license-products',
      title: '后台新增授权产品（上架后续新项目）', authType: 'admin', responseStatus: 201,
      desc: '仅 SUPER_ADMIN 可操作。创建并启用后自动出现在前台「授权管理 → 授权程序选择」下拉与卡片中，拥有独立的套餐价格、模块权益编码前缀与绑定教程。',
      bodyFields: [
        { name: 'product_code', type: 'string', required: '是', desc: '唯一英文产品代号，如 hyblog / forumpro（^[a-z][a-z0-9_-]{1,31}$）' },
        { name: 'name', type: 'string', required: '是', desc: '产品中文名称，如 混元博客' },
        { name: 'price', type: 'number', required: '是', desc: 'VIP 买断价格' },
        { name: 'currency', type: 'string', required: '否', desc: '币种，默认 CNY' },
        { name: 'modules', type: 'array', required: '是', desc: 'VIP 模块数组 [{key:"forum", name:"论坛社区模块"}]' },
        { name: 'enabled', type: 'boolean', required: '否', desc: '是否上架，默认 true' }
      ],
      sampleBody: { product_code: 'forumpro', name: '混元论坛', price: 199, currency: 'CNY', modules: [{ key: 'forum', name: '论坛社区模块' }] },
      responseSample: { product_code: 'forumpro', name: '混元论坛', price: 199, enabled: true }
    },
    {
      id: 'admin-license-products-patch', group: 'payment', method: 'PATCH', path: '/api/admin/license-products/{productCode}',
      title: '后台编辑或上下架授权产品', authType: 'admin', responseStatus: 200,
      desc: '仅 SUPER_ADMIN。修改名称、价格、模块、教程文案或 enabled 上下架状态。',
      pathParams: [{ name: 'productCode', required: '是', desc: '产品代号，如 hyblog' }],
      sampleBody: { price: 129, enabled: true }
    },
    {
      id: 'pay-channels', group: 'payment', method: 'GET', path: '/api/v1/payments/channels',
      title: '查询当前可用支付通道', authType: 'user', responseStatus: 200,
      desc: '返回支付宝当面付、PayPal、Stripe Checkout 三通道的启用/配置可用状态与币种价格。dev_sim_available 恒为 false（模拟支付已永久停用）。授权 VIP 的支付宝价格取产品定价（CNY），PayPal / Stripe 价格取后台独立设置的收款金额；会员套餐三档各有独立的 price / paypal_price / stripe_price。',
      responseSample: { channels: [{ channel: 'ALIPAY_F2F', name: '支付宝当面付', available: true, price_is_product: true }, { channel: 'PAYPAL', available: true, price: 15, currency: 'USD' }, { channel: 'STRIPE_CHECKOUT', available: true, price: 15, currency: 'USD' }], dev_sim_available: false }
    },
    {
      id: 'pay-checkout', group: 'payment', method: 'POST', path: '/api/v1/licenses/{authId}/checkout',
      title: '授权 VIP 收银台下单（支付宝当面付 / PayPal / Stripe Checkout）', authType: 'user', responseStatus: 200,
      desc: '为指定授权应用创建 VIP 购买订单并请求第三方支付网关预下单。ALIPAY_F2F 返回 type=QR_CODE（qr_code 供本地渲染二维码，30 分钟有效）；PAYPAL 与 STRIPE_CHECKOUT 返回 type=REDIRECT 与 redirect_url（跳转支付后回跳 /payment-return）。已彻底移除 DEV_SIM 模拟支付，传 DEV_SIM 返回 403 DEV_SIM_DISABLED。已是 VIP 返回 already_vip=true。',
      pathParams: [{ name: 'authId', required: '是', desc: '授权记录 ID' }],
      bodyFields: [{ name: 'channel', type: 'string', required: '是', desc: 'ALIPAY_F2F（支付宝当面付）/ PAYPAL / STRIPE_CHECKOUT（不支持 DEV_SIM）' }],
      sampleBody: { channel: 'ALIPAY_F2F' },
      responseSample: { type: 'QR_CODE', qr_code: 'https://qr.alipay.com/bax...', order: { out_trade_no: 'HY20261227120000123456', status: 'PENDING', amount: 99, currency: 'CNY' } },
      errors: [{ status: 400, code: 'PAYMENT_CHANNEL_DISABLED', desc: '所选通道未启用或未配置完整密钥' }, { status: 403, code: 'DEV_SIM_DISABLED', desc: '传 DEV_SIM 时拒绝模拟支付' }, { status: 502, code: 'ALIPAY_PRECREATE_FAILED / PAYPAL_CREATE_FAILED / STRIPE_CREATE_FAILED', desc: '第三方支付网关预下单失败' }]
    },
    {
      id: 'membership-plans', group: 'payment', method: 'GET', path: '/api/v1/membership-plans',
      title: '查询指定应用/平台范围的会员套餐与价格（前台会员页数据源）', authType: 'user', responseStatus: 200,
      desc: '按 scope app_id 返回三档会员套餐（MONTHLY / YEARLY / LIFETIME）最终生效的价格（后台全局 membership_plans 与按应用覆盖 app_plan_prices 合并）、可用正式支付通道 available_channels 与 payment_ready。若目标应用是站点授权类应用（SITE_LICENSE），额外返回 site_license 对象（真实 VIP 授权套餐价格 price/plan_name/product_name/domain/my_auth_id），前台应展示该站点 VIP 授权价格而非普通月/年/终身订阅价。',
      queryParams: [{ name: 'app_id', required: '否', desc: 'PLATFORM（默认）或 11 位应用 ID（含用户名下站点授权应用）' }],
      responseSample: { scope_app_id: '10000000001', scope_name: '示例业务应用', is_site_license: false, plans: [{ level_code: 'MONTHLY', price: 29, paypal_price: 5, stripe_price: 5, enabled: true }], payment_ready: true, available_channels: ['ALIPAY_F2F'] },
      errors: [{ status: 404, code: 'APP_NOT_FOUND', desc: '应用不存在' }]
    },
    {
      id: 'membership-checkout', group: 'payment', method: 'POST', path: '/api/v1/payments/membership-checkout',
      title: '购买会员套餐正式下单（唯一用户自助开通会员入口）', authType: 'user', responseStatus: 200,
      desc: '仅支持 ALIPAY_F2F / PAYPAL / STRIPE_CHECKOUT 正式支付通道，下单后通过官方异步回调或 POST /api/v1/payments/orders/{outTradeNo}/sync 主动查单确认到账，自动为对应 scope（PLATFORM 或 app_id）开通/续费会员并同步权益。支付金额按通道取 price（支付宝 CNY）/ paypal_price / stripe_price。支持复用本人同范围同套餐未过期 PENDING 订单。SITE_LICENSE 站点授权应用返回 400 SITE_LICENSE_USE_VIP_CHECKOUT 引导走授权 VIP 收银台。',
      bodyFields: [
        { name: 'level_code', type: 'string', required: '是', desc: 'MONTHLY / YEARLY / LIFETIME' },
        { name: 'app_id', type: 'string', required: '否', desc: '购买范围：PLATFORM（默认）或 11 位业务应用 ID' },
        { name: 'channel', type: 'string', required: '是', desc: 'ALIPAY_F2F / PAYPAL / STRIPE_CHECKOUT' }
      ],
      sampleBody: { level_code: 'YEARLY', app_id: '10000000001', channel: 'ALIPAY_F2F' },
      responseSample: { type: 'QR_CODE', qr_code: 'https://qr.alipay.com/bax...', order: { out_trade_no: 'HY20261228...', product_code: 'MEMBERSHIP', is_membership_order: true, level_code: 'YEARLY', scope_app_id: '10000000001', amount: 288, currency: 'CNY', status: 'PENDING' } },
      errors: [
        { status: 403, code: 'DEV_SIM_DISABLED', desc: '选择模拟支付被拒绝' },
        { status: 400, code: 'PAYMENT_CHANNEL_DISABLED / PLAN_DISABLED / SITE_LICENSE_USE_VIP_CHECKOUT', desc: '通道未开启、套餐停用或站点授权应用走错入口' }
      ]
    },
    {
      id: 'pay-orders-my', group: 'payment', method: 'GET', path: '/api/v1/payments/orders',
      title: '查询我的支付订单', authType: 'user', responseStatus: 200,
      desc: '返回当前登录用户的支付订单列表（支持 ?product=hyblog 过滤），含金额币种、状态、商户订单号与第三方流水号。'
    },
    {
      id: 'pay-order-get', group: 'payment', method: 'GET', path: '/api/v1/payments/orders/{outTradeNo}',
      title: '查询单笔支付订单', authType: 'user', responseStatus: 200,
      desc: '查询本人指定订单详情（含最新 license 状态）；非本人订单返回 403。',
      pathParams: [{ name: 'outTradeNo', required: '是', desc: '商户订单号（HY 开头）' }]
    },
    {
      id: 'pay-order-sync', group: 'payment', method: 'POST', path: '/api/v1/payments/orders/{outTradeNo}/sync',
      title: '主动查单/回跳确认入账（轮询兜底）', authType: 'user', responseStatus: 200,
      desc: '向第三方支付网关主动核实并触发入账：支付宝调用 alipay.trade.query（无需公网回调也能到账）；PayPal 对 APPROVED 订单执行 Capture 扣款；Stripe 查询 Checkout Session payment_status。入账前严格核对金额与币种，防少付。',
      pathParams: [{ name: 'outTradeNo', required: '是', desc: '商户订单号' }],
      bodyFields: [
        { name: 'session_id', type: 'string', required: '否', desc: 'Stripe 回跳携带的 session_id（必须与本地订单一致）' },
        { name: 'paypal_order_id', type: 'string', required: '否', desc: 'PayPal 回跳携带的 token（PayPal order id，须与本地订单一致）' }
      ],
      sampleBody: {},
      responseSample: { paid: true, order: { out_trade_no: 'HY...', status: 'PAID', provider_trade_no: '2026...' } }
    },
    {
      id: 'pay-notify-alipay', group: 'payment', method: 'POST', path: '/api/v1/payments/notify/alipay',
      title: '支付宝当面付异步通知（RSA2 验签）', authType: 'public', responseStatus: 200,
      desc: '接收 Content-Type: application/x-www-form-urlencoded 回调。剔除 sign 与 sign_type 后按 key 排序用支付宝公钥 RSA-SHA256 验签，核对 app_id、trade_status（TRADE_SUCCESS/TRADE_FINISHED）与 total_amount 后幂等入账。返回纯文本 success 或 fail。'
    },
    {
      id: 'pay-notify-paypal', group: 'payment', method: 'POST', path: '/api/v1/payments/notify/paypal',
      title: 'PayPal Webhook（官方验签接口验证）', authType: 'public', responseStatus: 200,
      desc: '调用 PayPal /v1/notifications/verify-webhook-signature（结合后台配置的 Webhook ID 与请求头 transmission 参数）验证来源真实性，处理 PAYMENT.CAPTURE.COMPLETED 并按金额币种校验幂等入账。需在 PayPal 后台配置 Webhook ID。'
    },
    {
      id: 'pay-notify-stripe', group: 'payment', method: 'POST', path: '/api/v1/payments/notify/stripe',
      title: 'Stripe Webhook（Stripe-Signature HMAC 验签）', authType: 'public', responseStatus: 200,
      desc: '校验 Stripe-Signature 请求头 t/v1（HMAC-SHA256(t.rawBody, webhook_secret)）且时间戳偏差不超过 300 秒。处理 checkout.session.completed（payment_status=paid），核对 amount_total 与币种后幂等入账。'
    },
    {
      id: 'admin-pay-config-get', group: 'payment', method: 'GET', path: '/api/admin/payments/config',
      title: '后台获取支付配置（脱敏）', authType: 'admin', responseStatus: 200,
      desc: '仅 SUPER_ADMIN。返回三通道非敏感参数与密钥配置状态（configured / mask 尾四位），绝不回传私钥、Secret 明文；附生效 notify_url / Webhook 地址。'
    },
    {
      id: 'admin-pay-config-patch', group: 'payment', method: 'PATCH', path: '/api/admin/payments/config',
      title: '后台保存支付配置与会员套餐定价', authType: 'admin', responseStatus: 200,
      desc: '仅 SUPER_ADMIN。更新 public_base_url、alipay_f2f / paypal / stripe_checkout 三通道密钥与开关、membership_plans（全局三档 price/paypal_price/stripe_price/enabled）、app_plan_prices（按应用覆盖价格，字段留空则回退全局）与 webhook_enabled / webhook_secret（长度≥16且非默认密钥）。密钥字段留空或传掩码占位字符串时保持原密钥不变；dev_sim_enabled 恒被强制为 false。',
      sampleBody: { public_base_url: 'https://uc.example.com', membership_plans: { MONTHLY: { price: 29, paypal_price: 5, stripe_price: 5, enabled: true } }, app_plan_prices: { '10000000001': { MONTHLY: { price: 39 } } }, alipay_f2f: { enabled: true, app_id: '2021...' } }
    },
    {
      id: 'admin-pay-test', group: 'payment', method: 'POST', path: '/api/admin/payments/test-connection',
      title: '后台支付通道连接与密钥自检', authType: 'admin', responseStatus: 200,
      desc: '支付宝通过 alipay.trade.query 探测单号验证网关连通与 RSA2 签名（返回 ACQ.TRADE_NOT_EXIST 视为通过）；PayPal 测试 OAuth token；Stripe 请求 /v1/balance 验证 API Key。',
      bodyFields: [{ name: 'channel', type: 'string', required: '是', desc: 'ALIPAY_F2F / PAYPAL / STRIPE_CHECKOUT' }],
      sampleBody: { channel: 'ALIPAY_F2F' },
      responseSample: { ok: true, channel: 'ALIPAY_F2F', message: '支付宝网关连接与 RSA2 签名验证通过' }
    },
    {
      id: 'admin-pay-orders', group: 'payment', method: 'GET', path: '/api/admin/payments/orders',
      title: '后台支付订单列表', authType: 'admin', responseStatus: 200,
      desc: '仅 SUPER_ADMIN。支持 ?status=PAID/PENDING 与 ?channel=ALIPAY_F2F 过滤，展示订单关联的用户、产品、域名、金额币种与第三方流水号。'
    },
    {
      id: 'admin-pay-order-close', group: 'payment', method: 'POST', path: '/api/admin/payments/orders/{outTradeNo}/close',
      title: '后台关闭待支付订单', authType: 'admin', responseStatus: 200,
      desc: '仅 SUPER_ADMIN。将 PENDING 订单置为 CLOSED（PAID 订单不可关闭）。',
      pathParams: [{ name: 'outTradeNo', required: '是', desc: '商户订单号' }]
    }
  );
})();
