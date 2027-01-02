<?php
declare(strict_types=1);

use App\Router;
use App\Services\SeedService;
use App\Support\AdminEntry;
use App\Support\Auth;
use App\Support\Config;
use App\Support\Context;
use App\Support\Crypto;
use App\Support\Db;
use App\Support\HttpError;

// 加密商业版前置预检：未加载私有 beast 解密扩展时展示中文安装引导（明文开发版不受影响）
$ucVersionMeta = is_file(__DIR__ . '/version.json') ? json_decode((string)@file_get_contents(__DIR__ . '/version.json'), true) : null;
if (!extension_loaded('beast') && is_array($ucVersionMeta) && ($ucVersionMeta['edition'] ?? '') === 'encrypted') {
    require_once __DIR__ . '/beast-check.php';
    uc_render_beast_required('index');
    exit;
}
unset($ucVersionMeta);

require_once __DIR__ . '/src/bootstrap.php';

function serveAsset(string $pathname): bool
{
    $webDir = __DIR__ . '/web';
    $map = [
        '/vendor/qrcode.js' => $webDir . '/vendor/qrcode.js',
        '/styles.css' => $webDir . '/styles.css',
        '/app.js' => $webDir . '/app.js',
        '/login.css' => $webDir . '/portal-login.css',
        '/login.js' => $webDir . '/login.js',
        '/api-docs-data.js' => $webDir . '/api-docs-data.js',
        '/integration-docs.css' => $webDir . '/integration-docs.css',
        '/integration-docs.js' => $webDir . '/integration-docs.js',
        '/admin.css' => $webDir . '/admin.css',
        '/admin.js' => $webDir . '/admin.js',
        '/admin-dashboard.js' => $webDir . '/admin-dashboard.js',
        '/admin-updater.js' => $webDir . '/admin-updater.js',
        '/admin-login.js' => $webDir . '/admin-login.js',
        '/admin-login.css' => $webDir . '/admin-login.css',
        '/user-ui.css' => $webDir . '/user-ui.css',
        '/openapi.yaml' => __DIR__ . '/contracts/openapi.yaml',
    ];
    if (!isset($map[$pathname])) return false;
    $file = $map[$pathname];
    if (!is_file($file)) { http_response_code(404); exit; }
    $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
    $mime = match ($ext) {
        'css' => 'text/css; charset=utf-8',
        'js' => 'application/javascript; charset=utf-8',
        'yaml' => 'application/yaml; charset=utf-8',
        default => 'application/octet-stream'
    };
    http_response_code(200);
    header('Content-Type: ' . $mime);
    header('Cache-Control: no-cache, must-revalidate');
    header('X-Content-Type-Options: nosniff');
    readfile($file);
    return true;
}

function serveHtmlPage(string $filename, array $bootstrapVars = []): void
{
    $file = __DIR__ . '/web/' . $filename;
    if (!is_file($file)) { http_response_code(404); echo 'Not Found'; exit; }
    $html = file_get_contents($file);
    $script = '<script>window.__UC_BOOTSTRAP__=' . json_encode($bootstrapVars, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) . ';</script>';
    $html = str_replace('</head>', $script . "\n</head>", $html);
    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    echo $html;
    exit;
}

function htmlNotFound(): void
{
    http_response_code(404);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('X-Robots-Tag: noindex, nofollow');
    echo '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>页面不存在</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#f5f7fb;color:#0f172a}.box{text-align:center;padding:48px}.code{font-size:64px;font-weight:800;letter-spacing:-2px;color:#1e293b;margin-bottom:8px}p{color:#64748b;margin:8px 0 24px}a{display:inline-block;padding:11px 24px;border-radius:10px;background:#2563eb;color:#fff;text-decoration:none;font-size:14px;font-weight:600}</style></head><body><div class="box"><div class="code">404</div><p>抱歉，您访问的页面不存在。</p><a href="/">返回首页</a></div></body></html>';
    exit;
}

function hasValidUserSession(): bool
{
    $token = $_COOKIE['uc_session'] ?? '';
    if (!$token) return false;
    try {
        $token = urldecode((string)$token);
        $payload = Crypto::verifyJwtRS256($token, Auth::keys()['public_key_jwk']);
        if (!$payload || ($payload['typ'] ?? '') !== 'access') return false;
        if (($payload['realm'] ?? '') === 'ADMIN' || ($payload['aud'] ?? '') === 'user-center-admin') return false;
        return Db::first('users', ['user_id' => (string)($payload['sub'] ?? ''), 'status' => 'ACTIVE']) !== null;
    } catch (\Throwable) {
        return false;
    }
}

$uriPath = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
if ($uriPath !== '/' && str_ends_with($uriPath, '/')) $uriPath = rtrim($uriPath, '/');

// PHP 内置服务器单入口兼容（Apache/Nginx 已将 /install.php 直连安装脚本）
if ($uriPath === '/install.php' && PHP_SAPI === 'cli-server') {
    require __DIR__ . '/install.php';
    exit;
}

// 未安装拦截：浏览器访问页面跳转一键安装向导
if (!uc_is_installed()) {
    $accept = (string)($_SERVER['HTTP_ACCEPT'] ?? '');
    $isBrowserGet = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET' && str_contains($accept, 'text/html');
    if ($isBrowserGet && !str_starts_with($uriPath, '/api/')) {
        header('Location: /install.php');
        exit;
    }
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => ['code' => 'NOT_INSTALLED', 'message' => '系统尚未安装，请访问 /install.php 完成一键安装']], JSON_UNESCAPED_UNICODE);
    exit;
}

if (serveAsset($uriPath)) exit;

if ($uriPath === '/health') {
    $dbOk = false;
    try {
        uc_connect_db(true);
        $dbOk = Db::scalar('admins') >= 0;
    } catch (\Throwable) {}
    uc_send_json(['status' => $dbOk ? 'ok' : 'degraded', 'service' => 'user-center', 'db' => $dbOk ? 'mysql' : 'down', 'env' => Config::app('env', 'DEV'), 'time' => Crypto::nowIso()], $dbOk ? 200 : 503);
    exit;
}

if ($uriPath === '/favicon.ico') {
    http_response_code(204);
    exit;
}

// CORS 统一头
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Client-Id, X-Timestamp, X-Nonce, X-Signature, X-Trace-Id, X-Payment-Signature, Stripe-Signature, Idempotency-Key');
header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');

try {
    $ctx = Context::fromGlobals();
    if (strlen($ctx->bodyText) > 512 * 1024) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体超过 512KB');
    if ($ctx->method === 'OPTIONS') {
        http_response_code(204);
        exit;
    }

    uc_connect_db(true);
    if (!SeedService::isSeeded()) {
        $pdo = Db::pdo();
        SeedService::runSchema($pdo, (string)Config::db('prefix', 'uc_'));
        SeedService::seed();
    }

    $adminBase = AdminEntry::basePath();
    // 后台专属前缀下的 API 透传（先剥离前缀，再走统一页面/API 分发）
    if ($adminBase !== '' && str_starts_with($ctx->path, $adminBase . '/api/')) {
        $suffix = substr($ctx->path, strlen($adminBase));
        $ctx->path = $suffix;
        $ctx->rawPath = substr($ctx->rawPath, strlen($adminBase)) ?: $suffix;
        $uriPath = $suffix;
    }

    $method = $ctx->method;
    if ($method === 'GET' || $method === 'HEAD') {
        $isLegacyAdminPath = in_array($uriPath, ['/admin', '/admin.html', '/admin/login', '/admin/login.html'], true);
        if ($isLegacyAdminPath && $adminBase !== '/admin') htmlNotFound();

        // 加密后台入口（HTML 页面）
        if ($uriPath === $adminBase . '/login' || $uriPath === $adminBase . '/login.html') {
            header('X-Robots-Tag: noindex, nofollow');
            serveHtmlPage('admin-login.html', ['adminBase' => $adminBase, 'env' => Config::app('env', 'DEV')]);
        }
        if ($uriPath === $adminBase) {
            header('X-Robots-Tag: noindex, nofollow');
            serveHtmlPage('admin.html', ['adminBase' => $adminBase, 'env' => Config::app('env', 'DEV')]);
        }

        // 前台公开入口
        if ($uriPath === '/login' || $uriPath === '/login.html') {
            serveHtmlPage('login.html', ['env' => Config::app('env', 'DEV')]);
        }
        if ($uriPath === '/' || $uriPath === '/index.html') {
            if (hasValidUserSession()) serveHtmlPage('index.html', ['env' => Config::app('env', 'DEV')]);
            serveHtmlPage('login.html', ['env' => Config::app('env', 'DEV')]);
        }
        if ($uriPath === '/docs') {
            serveHtmlPage('index.html', ['env' => Config::app('env', 'DEV'), 'forceView' => 'docs']);
        }
        if ($uriPath === '/api-docs' || $uriPath === '/api-docs.html') {
            serveHtmlPage('integration-docs.html', ['env' => Config::app('env', 'DEV')]);
        }
        if ($uriPath === '/payment-return') {
            serveHtmlPage('index.html', ['env' => Config::app('env', 'DEV')]);
        }
        if ($uriPath === '/demo-app') {
            serveHtmlPage('demo-app.html', ['env' => Config::app('env', 'DEV')]);
        }
        // 未知非 API 路径返回简洁 404（不回显后台相关地址）
        if (!str_starts_with($uriPath, '/api/') && !str_starts_with($uriPath, '/oauth/') && !str_starts_with($uriPath, '/open/')) {
            htmlNotFound();
        }
    }

    try {
        $disp = Router::dispatch($ctx);
    } catch (HttpError $e) {
        if ($e->errCode === 'LOGIN_REQUIRED' && str_contains((string)($ctx->h('accept') ?: ''), 'text/html')) {
            $rawQuery = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_QUERY);
            $returnTo = $ctx->path . ($rawQuery !== null && $rawQuery !== '' ? '?' . $rawQuery : '');
            header('Location: /login?return_to=' . rawurlencode($returnTo), true, 302);
            exit;
        }
        throw $e;
    }

    $result = $disp['__result'];
    if (is_array($result) && array_key_exists('__raw', $result)) {
        http_response_code($result['__status'] ?? 200);
        header('Content-Type: ' . ($result['__contentType'] ?? 'text/plain; charset=utf-8'));
        header('Cache-Control: no-store');
        echo $result['__raw'];
        exit;
    }
    if (is_array($result) && array_key_exists('redirect', $result)) {
        header('Location: ' . $result['redirect'], true, 302);
        exit;
    }
    uc_maybe_scan_expirations();
    uc_send_json($result, $disp['__status'] ?? 200);
} catch (\Throwable $e) {
    uc_send_error($e);
}
