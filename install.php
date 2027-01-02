<?php
declare(strict_types=1);

/**
 * 用户中心 PHP 版一键安装向导
 * - 网页模式：访问 /install.php，检测环境、配置 MySQL 与初始超管，自动建库建表并写入安装锁
 * - CLI 模式：php install.php（Docker 容器启动自动调用；也可 --key=value 传参）
 */

define('INSTALL_ROOT', __DIR__);
const CONFIG_FILE = INSTALL_ROOT . '/config/config.php';
const LOCK_FILE = INSTALL_ROOT . '/storage/installed.lock';

function inst_env(string $key, string $default = ''): string
{
    $v = getenv($key);
    return ($v !== false && $v !== '') ? (string)$v : $default;
}

// 加密商业版前置预检：未加载私有 beast 解密扩展时给出引导（明文开发版不受影响）
$ucInstVerMeta = is_file(__DIR__ . '/version.json') ? json_decode((string)@file_get_contents(__DIR__ . '/version.json'), true) : null;
if (!extension_loaded('beast') && is_array($ucInstVerMeta) && ($ucInstVerMeta['edition'] ?? '') === 'encrypted') {
    require_once __DIR__ . '/beast-check.php';
    uc_render_beast_required('install');
    exit;
}
unset($ucInstVerMeta);

require_once __DIR__ . '/src/Support/AdminEntry.php';

function inst_defaults(): array
{
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
    return [
        'db_host' => inst_env('DB_HOST', '127.0.0.1'),
        'db_port' => (int)inst_env('DB_PORT', '3306'),
        'db_name' => inst_env('DB_NAME', 'user_center'),
        'db_user' => inst_env('DB_USER', 'root'),
        'db_pass' => inst_env('DB_PASSWORD', ''),
        'db_prefix' => inst_env('DB_PREFIX', 'uc_'),
        'admin_user' => inst_env('UC_ADMIN_LOGIN', 'admin'),
        'admin_pass' => '',
        'admin_path' => inst_env('UC_ADMIN_PATH', App\Support\AdminEntry::generateRandom()),
        'issuer' => inst_env('UC_ISSUER', ($https ? 'https://' : 'http://') . $host),
        'env' => inst_env('UC_ENV', 'DEV'),
    ];
}

function inst_check_env(): array
{
    $checks = [];
    $checks[] = ['name' => 'PHP 版本 >= 8.1', 'ok' => version_compare(PHP_VERSION, '8.1.0', '>='), 'detail' => '当前 ' . PHP_VERSION];
    foreach (['pdo' => 'PDO 扩展', 'pdo_mysql' => 'pdo_mysql 扩展', 'openssl' => 'openssl 扩展', 'mbstring' => 'mbstring 扩展', 'curl' => 'curl 扩展', 'json' => 'json 扩展'] as $ext => $label) {
        $ok = extension_loaded($ext);
        $checks[] = ['name' => $label, 'ok' => $ok, 'detail' => $ok ? '已启用' : '未启用（请在宝塔 PHP 扩展或 php.ini 中开启）'];
    }
    foreach (['config' => 'config 目录可写', 'storage' => 'storage 目录可写'] as $dir => $label) {
        $path = INSTALL_ROOT . '/' . $dir;
        if (!is_dir($path)) @mkdir($path, 0775, true);
        $ok = is_dir($path) && is_writable($path);
        $checks[] = ['name' => $label, 'ok' => $ok, 'detail' => $ok ? $path : ('请执行 chown -R www:www ' . $path . ' 或 chmod -R 775 ' . $path)];
    }
    $dbSchema = INSTALL_ROOT . '/database/schema.sql';
    $checks[] = ['name' => '数据库结构文件存在', 'ok' => is_file($dbSchema), 'detail' => is_file($dbSchema) ? 'database/schema.sql 正常' : '缺失 database/schema.sql'];
    return $checks;
}

function inst_write_config(array $db, array $app): void
{
    if (!is_dir(dirname(CONFIG_FILE))) mkdir(dirname(CONFIG_FILE), 0755, true);
    $exportDb = var_export($db, true);
    $exportApp = var_export($app, true);
    $php = "<?php\n// 由 install.php 自动生成的配置文件（请勿提交到公开仓库）\nreturn [\n    'db' => {$exportDb},\n    'app' => {$exportApp},\n];\n";
    if (file_put_contents(CONFIG_FILE, $php, LOCK_EX) === false) throw new RuntimeException('无法写入 config/config.php，请检查目录权限');
    @chmod(CONFIG_FILE, 0644);
}

function inst_do_install(array $in): array
{
    if (is_file(LOCK_FILE)) throw new RuntimeException('系统已安装（storage/installed.lock 存在）。如需重新安装，请先备份并删除该安装锁文件。');

    $host = trim((string)($in['db_host'] ?? '127.0.0.1'));
    $port = (int)($in['db_port'] ?? 3306);
    $name = trim((string)($in['db_name'] ?? 'user_center'));
    $user = trim((string)($in['db_user'] ?? 'root'));
    $pass = (string)($in['db_pass'] ?? '');
    $prefix = trim((string)($in['db_prefix'] ?? 'uc_'));
    $adminUser = trim((string)($in['admin_user'] ?? 'admin'));
    $adminPass = (string)($in['admin_pass'] ?? '');
    $issuer = rtrim(trim((string)($in['issuer'] ?? '')), '/');
    $env = strtoupper((string)($in['env'] ?? 'DEV')) === 'PROD' ? 'PROD' : 'DEV';
    try {
        $adminPath = App\Support\AdminEntry::normalize((string)($in['admin_path'] ?? ''));
    } catch (Throwable $e) {
        throw new RuntimeException('后台专属入口配置无效：' . $e->getMessage());
    }

    if (!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,23}$/', $prefix)) throw new RuntimeException('表前缀须以字母开头，由字母、数字、下划线组成（不超过 24 位）');
    if (!preg_match('/^[a-zA-Z0-9_]{1,64}$/', $name)) throw new RuntimeException('数据库名仅支持字母、数字、下划线');
    if (!preg_match('/^[a-zA-Z0-9_]{4,32}$/', $adminUser)) throw new RuntimeException('初始超管登录名需为 4-32 位字母、数字或下划线');
    if (strlen($adminPass) < 8) throw new RuntimeException('初始超管密码长度至少 8 位');

    require_once INSTALL_ROOT . '/src/Support/Schema.php';
    require_once INSTALL_ROOT . '/src/functions.php';
    require_once INSTALL_ROOT . '/src/Support/Crypto.php';
    require_once INSTALL_ROOT . '/src/Support/Config.php';
    require_once INSTALL_ROOT . '/src/Support/Db.php';
    require_once INSTALL_ROOT . '/src/Support/HttpError.php';
    require_once INSTALL_ROOT . '/src/Services/EventService.php';
    require_once INSTALL_ROOT . '/src/Services/MessageService.php';
    require_once INSTALL_ROOT . '/src/Services/MembershipService.php';
    require_once INSTALL_ROOT . '/src/Services/EntitlementService.php';
    require_once INSTALL_ROOT . '/src/Services/IdentityService.php';
    require_once INSTALL_ROOT . '/src/Services/AppService.php';
    require_once INSTALL_ROOT . '/src/Services/LicenseService.php';
    require_once INSTALL_ROOT . '/src/Services/SeedService.php';
    require_once INSTALL_ROOT . '/src/Support/Auth.php';

    $serverDsn = "mysql:host={$host};port={$port};charset=utf8mb4";
    try {
        $pdoServer = new PDO($serverDsn, $user, $pass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 5]);
    } catch (Throwable $e) {
        throw new RuntimeException('无法连接 MySQL 服务器：' . $e->getMessage());
    }
    App\Services\SeedService::createDatabaseIfMissing($pdoServer, $name);

    // 先写配置文件以便 Config::pdo 能读取连接参数（用显式覆盖的变量写库更稳）
    $dbCfg = ['host' => $host, 'port' => $port, 'name' => $name, 'user' => $user, 'pass' => $pass, 'prefix' => $prefix, 'charset' => 'utf8mb4'];
    $appCfg = [
        'env' => $env,
        'issuer' => $issuer,
        'admin_token' => inst_env('UC_ADMIN_TOKEN', 'uc-admin-dev-token'),
        'payment_secret' => inst_env('UC_PAYMENT_SECRET', 'uc-dev-payment-secret-2026'),
        'site_vip_price' => (float)inst_env('UC_SITE_VIP_PRICE', '99'),
        'admin_path' => $adminPath,
    ];
    inst_write_config($dbCfg, $appCfg);

    try {
        $pdo = new PDO("mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4", $user, $pass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
        App\Support\Db::init($pdo, $prefix);
        $tableCount = App\Services\SeedService::runSchema($pdo, $prefix);
        App\Services\SeedService::seed(['admin_login' => $adminUser, 'admin_password' => $adminPass]);
        App\Support\Db::kvSet('admin_base_path', $adminPath);
        audit('SYSTEM', 'INSTALLER', 'SYSTEM_INSTALLED', 'System', 'PLATFORM', 'PLATFORM', 'install', ['table_count' => $tableCount, 'db_engine' => 'mysql', 'admin_login' => $adminUser]);
    } catch (Throwable $e) {
        throw new RuntimeException('建库建表或初始化失败：' . $e->getMessage(), 0, $e);
    }

    if (!is_dir(dirname(LOCK_FILE))) mkdir(dirname(LOCK_FILE), 0755, true);
    file_put_contents(LOCK_FILE, json_encode(['installed_at' => date('c'), 'php' => PHP_VERSION, 'db' => $name, 'prefix' => $prefix], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT), LOCK_EX);
    return ['ok' => true, 'table_count' => $tableCount ?? 31, 'admin_login' => $adminUser, 'admin_path' => $adminPath, 'db_name' => $name, 'prefix' => $prefix];
}

/* ==================== CLI 无人值守模式（Docker entrypoint 调用） ==================== */
if (PHP_SAPI === 'cli') {
    if (is_file(LOCK_FILE)) {
        echo "[INSTALL] installed.lock 已存在，跳过重复安装。\n";
        exit(0);
    }
    $opts = getopt('', ['host::', 'port::', 'name::', 'user::', 'pass::', 'prefix::', 'admin-user::', 'admin-pass::', 'admin-path::', 'issuer::', 'env::']);
    $def = inst_defaults();
    $in = [
        'db_host' => $opts['host'] ?? $def['db_host'],
        'db_port' => $opts['port'] ?? $def['db_port'],
        'db_name' => $opts['name'] ?? $def['db_name'],
        'db_user' => $opts['user'] ?? $def['db_user'],
        'db_pass' => $opts['pass'] ?? $def['db_pass'],
        'db_prefix' => $opts['prefix'] ?? $def['db_prefix'],
        'admin_user' => $opts['admin-user'] ?? $def['admin_user'],
        'admin_pass' => $opts['admin-pass'] ?? inst_env('UC_ADMIN_PASSWORD', 'Admin@2026'),
        'admin_path' => $opts['admin-path'] ?? $def['admin_path'],
        'issuer' => $opts['issuer'] ?? $def['issuer'],
        'env' => $opts['env'] ?? $def['env'],
    ];
    try {
        $res = inst_do_install($in);
        echo "[INSTALL] 安装成功：" . json_encode($res, JSON_UNESCAPED_UNICODE) . "\n";
        exit(0);
    } catch (Throwable $e) {
        fwrite(STDERR, "[INSTALL_ERROR] " . $e->getMessage() . "\n");
        exit(1);
    }
}

/* ==================== Web 模式 ==================== */
header('Content-Type: text/html; charset=utf-8');
$isAjax = (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST');
$installed = is_file(LOCK_FILE);

if ($installed) {
    http_response_code(200);
    echo '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>系统已安装 - 用户中心</title><style>body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#f5f7fb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}.card{background:#fff;border-radius:20px;padding:48px;max-width:520px;box-shadow:0 20px 60px rgba(15,23,42,.08);text-align:center}h1{color:#0f172a;font-size:24px;margin:0 0 16px}p{color:#64748b;line-height:1.8}.btns a{display:inline-block;margin:8px;padding:12px 22px;background:#4f46e5;color:#fff;text-decoration:none;border-radius:10px;font-size:14px}.warn{margin-top:24px;font-size:12px;color:#94a3b8}</style></head><body><div class="card"><h1>用户中心已安装完成</h1><p>系统处于正常运行状态，安装向导已被安装锁保护。<br>如需进入管理后台，请使用安装时保存的专属加密入口地址。</p><div class="btns"><a href="/">返回用户登录首页</a></div><p class="warn">如需重新安装，请先备份数据库并手动删除 storage/installed.lock 后重试。</p></div></body></html>';
    exit;
}

if ($isAjax) {
    header('Content-Type: application/json; charset=utf-8');
    $action = $_POST['action'] ?? '';
    try {
        if ($action === 'test_db') {
            $host = trim((string)$_POST['db_host']);
            $port = (int)$_POST['db_port'];
            $name = trim((string)$_POST['db_name']);
            $pdo = new PDO("mysql:host={$host};port={$port};charset=utf8mb4", (string)$_POST['db_user'], (string)$_POST['db_pass'], [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 5]);
            $stmt = $pdo->query('SELECT VERSION()');
            $ver = $stmt->fetchColumn();
            echo json_encode(['ok' => true, 'message' => "MySQL 连接成功（版本 {$ver}），可自动建库「{$name}」"], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $res = inst_do_install($_POST);
        echo json_encode(['ok' => true, 'message' => '安装成功', 'data' => $res], JSON_UNESCAPED_UNICODE);
    } catch (Throwable $e) {
        http_response_code(200);
        echo json_encode(['ok' => false, 'message' => $e->getMessage()], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

$checks = inst_check_env();
$allOk = !in_array(false, array_column($checks, 'ok'), true);
$def = inst_defaults();
$esc = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
?>
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>一键安装向导 - WEB 用户中心（PHP 版）</title>
<style>
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:linear-gradient(135deg,#eef2ff 0%,#f8fafc 45%,#ecfeff 100%);min-height:100vh;padding:36px 16px;color:#0f172a}
.wrap{max-width:880px;margin:0 auto}
.hero{background:linear-gradient(135deg,#4f46e5,#0ea5e9);border-radius:24px 24px 0 0;padding:32px 38px;color:#fff}
.hero h1{margin:0 0 8px;font-size:26px;letter-spacing:.5px}
.hero p{margin:0;opacity:.9;font-size:14px}
.card{background:#fff;border-radius:0 0 24px 24px;padding:32px 38px 38px;box-shadow:0 24px 70px rgba(79,70,229,.12)}
.sec-title{font-size:16px;font-weight:700;margin:26px 0 14px;display:flex;align-items:center;gap:8px}
.sec-title:first-of-type{margin-top:0}
.badge{display:inline-block;width:22px;height:22px;border-radius:50%;background:#4f46e5;color:#fff;text-align:center;line-height:22px;font-size:12px}
.check-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px}
.chk{padding:10px 14px;border-radius:10px;font-size:13px;background:#f8fafc;border:1px solid #e2e8f0}
.chk.ok{border-color:#bbf7d0;background:#f0fdf4;color:#166534}
.chk.no{border-color:#fecaca;background:#fef2f2;color:#991b1b}
.chk small{display:block;font-size:11px;opacity:.8;margin-top:3px;word-break:break-all}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px 20px}
label{display:block;font-size:13px;font-weight:600;color:#334155;margin-bottom:6px}
input,select{width:100%;padding:11px 13px;border:1px solid #cbd5e1;border-radius:10px;font-size:14px;outline:none;transition:.15s}
input:focus{border-color:#4f46e5;box-shadow:0 0 0 3px rgba(79,70,229,.12)}
.hint{font-size:12px;color:#94a3b8;margin-top:4px}
.actions{margin-top:28px;display:flex;gap:14px;align-items:center;flex-wrap:wrap}
button{padding:13px 28px;border:0;border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;transition:.15s}
.btn-test{background:#e0f2fe;color:#0369a1}
.btn-main{background:linear-gradient(135deg,#4f46e5,#2563eb);color:#fff;box-shadow:0 10px 24px rgba(79,70,229,.28)}
button:disabled{opacity:.6;cursor:not-allowed}
#msg{width:100%;margin-top:6px;padding:14px 18px;border-radius:12px;font-size:14px;display:none;line-height:1.7}
#msg.ok{display:block;background:#f0fdf4;color:#166534;border:1px solid #bbf7d0}
#msg.err{display:block;background:#fef2f2;color:#991b1b;border-color:#fecaca}
.links{margin-top:10px;display:none;gap:10px}
.links a{padding:10px 20px;background:#4f46e5;color:#fff;border-radius:10px;text-decoration:none;font-size:14px}
.links a.alt{background:#0ea5e9}
@media(max-width:640px){.grid{grid-template-columns:1fr}}
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <h1>WEB 用户中心 · PHP + MySQL 一键安装</h1>
    <p>原生 PHP 8 + PDO / MySQL 8.0 &nbsp;|&nbsp; 前台用户域与后台管理员域严格隔离 &nbsp;|&nbsp; 11 位应用 ID 与跨应用会员隔离</p>
  </div>
  <div class="card">
    <div class="sec-title"><span class="badge">1</span>运行环境自动检测</div>
    <div class="check-grid">
      <?php foreach ($checks as $c): ?>
      <div class="chk <?= $c['ok'] ? 'ok' : 'no' ?>"><?= $esc($c['name']) ?> <?= $c['ok'] ? '✓' : '✗' ?><small><?= $esc($c['detail']) ?></small></div>
      <?php endforeach; ?>
    </div>

    <div class="sec-title"><span class="badge">2</span>MySQL 数据库配置（支持自动建库建表）</div>
    <form id="installForm">
    <div class="grid">
      <div><label>数据库主机 *</label><input name="db_host" value="<?= $esc($def['db_host']) ?>" required></div>
      <div><label>数据库端口 *</label><input name="db_port" type="number" value="<?= (int)$def['db_port'] ?>" required></div>
      <div><label>数据库名称 *</label><input name="db_name" value="<?= $esc($def['db_name']) ?>" required><div class="hint">若不存在将自动 CREATE DATABASE</div></div>
      <div><label>数据表前缀</label><input name="db_prefix" value="<?= $esc($def['db_prefix']) ?>" required><div class="hint">宝塔共享数据库场景便于区分，默认 uc_</div></div>
      <div><label>数据库用户名 *</label><input name="db_user" value="<?= $esc($def['db_user']) ?>" required></div>
      <div><label>数据库密码</label><input name="db_pass" type="password" value="<?= $esc($def['db_pass']) ?>" autocomplete="off"></div>
    </div>

    <div class="sec-title"><span class="badge">3</span>初始超级管理员与站点设置</div>
    <div class="grid">
      <div><label>超管登录名 *</label><input name="admin_user" value="<?= $esc($def['admin_user']) ?>" required><div class="hint">4-32 位字母、数字或下划线，独立后台管理员域</div></div>
      <div><label>超管登录密码（至少 8 位）*</label><input name="admin_pass" type="password" placeholder="请设置强密码" required minlength="8" autocomplete="new-password"></div>
      <div style="grid-column:1/-1"><label>后台专属加密入口路径（前台不展示，默认随机生成）</label><div style="display:flex;gap:10px"><input id="adminPathInput" name="admin_path" value="<?= $esc($def['admin_path']) ?>" required style="font-family:monospace"><button type="button" class="btn-test" style="padding:8px 16px;white-space:nowrap" onclick="document.getElementById('adminPathInput').value='/console-'+Array.from(crypto.getRandomValues(new Uint8Array(6))).map(b=>b.toString(16).padStart(2,'0')).join('')">随机换一个</button></div><div class="hint">格式：/ 开头 + 6-64 位字母、数字、短横线或下划线。安装成功后请妥善收藏；旧的 /admin/login 不再开放。</div></div>
      <div><label>站点对外 URL（Issuer）</label><input name="issuer" value="<?= $esc($def['issuer']) ?>"><div class="hint">用于签发令牌 iss 与支付回调默认地址</div></div>
      <div><label>运行环境模式</label><select name="env"><option value="DEV" selected>DEV（报错显示详细原因，支持开发模拟支付）</option><option value="PROD">PROD（隐藏内部错误详情，推荐正式站点选择）</option></select><div class="hint">验证码是否真实发邮件/短信由后台「消息通道」控制：默认不发模拟码，需启用 SMTP 并勾选「启用邮件通道」</div></div>
    </div>
    </form>

    <div class="actions">
      <button type="button" class="btn-test" id="btnTest" <?= $allOk ? '' : 'disabled' ?>>测试数据库连接</button>
      <button type="button" class="btn-main" id="btnInstall" <?= $allOk ? '' : 'disabled' ?>>一键安装并初始化</button>
      <div id="msg"></div>
      <div class="links" id="okLinks"><a href="/">进入前台首页</a><a id="admin-entry-link" href="#" class="alt">进入专属加密后台</a></div>
    </div>
  </div>
</div>
<script>
const msg = document.getElementById('msg');
const okLinks = document.getElementById('okLinks');
function formData(action){
  const fd = new FormData(document.getElementById('installForm'));
  if (action) fd.append('action', action);
  return fd;
}
document.getElementById('btnTest').addEventListener('click', async () => {
  msg.className = ''; msg.style.display = 'block'; msg.textContent = '正在连接数据库...';
  try {
    const r = await fetch(location.pathname, { method: 'POST', body: formData('test_db') });
    const j = await r.json();
    msg.className = j.ok ? 'ok' : 'err'; msg.textContent = (j.ok ? '✓ ' : '✗ ') + j.message;
  } catch (e) { msg.className = 'err'; msg.textContent = '请求失败：' + e.message; }
});
document.getElementById('btnInstall').addEventListener('click', async (e) => {
  const fd = formData('');
  if (!fd.get('admin_pass') || String(fd.get('admin_pass')).length < 8) { msg.className='err'; msg.textContent='请填写至少 8 位的超管密码'; return; }
  const btn = e.target; btn.disabled = true; msg.className = ''; msg.style.display = 'block'; msg.textContent = '正在建库建表并写入初始数据，请稍候...';
  try {
    const r = await fetch(location.pathname, { method: 'POST', body: fd });
    const j = await r.json();
    if (j.ok) {
      msg.className = 'ok';
      const fullAdminUrl = location.origin + j.data.admin_path + '/login';
      msg.innerHTML = '✓ 安装成功！已创建 ' + j.data.table_count + ' 张数据表（前缀 ' + j.data.prefix + '）。<br>超管账号：<b>' + j.data.admin_login + '</b>（密码为您刚才设置的密码）。<br>专属加密后台登录地址（请立即收藏，前台不会显示）：<br><code style="display:inline-block;margin-top:6px;padding:8px 14px;background:#fff;border:1px solid #bbf7d0;border-radius:8px;font-size:15px;color:#1d4ed8;user-select:all">' + fullAdminUrl + '</code><br><span style="font-size:12px;color:#64748b">安装锁已生成，install.php 已被保护；后续也可在后台「入口安全设置」中修改路径。</span>';
      document.getElementById('admin-entry-link').href = j.data.admin_path + '/login';
      okLinks.style.display = 'flex';
    } else {
      msg.className = 'err'; msg.textContent = '✗ 安装失败：' + j.message; btn.disabled = false;
    }
  } catch (err) { msg.className = 'err'; msg.textContent = '请求失败：' + err.message; btn.disabled = false; }
});
</script>
</body>
</html>
