<?php
declare(strict_types=1);

use App\Services\MessageService;
use App\Support\Config;
use App\Support\Db;
use App\Support\HttpError;

define('UC_ROOT', dirname(__DIR__));
define('UC_START_TIME', microtime(true));

// PSR-4 风格自动加载（App\ -> src/），零 Composer 依赖
spl_autoload_register(function (string $class): void {
    $prefix = 'App\\';
    if (str_starts_with($class, $prefix)) {
        $rel = substr($class, strlen($prefix));
        $file = UC_ROOT . '/src/' . str_replace('\\', '/', $rel) . '.php';
        if (is_file($file)) require_once $file;
    }
});

require_once UC_ROOT . '/src/functions.php';
require_once UC_ROOT . '/src/Router.php';

mb_internal_encoding('UTF-8');
date_default_timezone_set('UTC');

/** 连接数据库并初始化 Db 访问层 */
function uc_connect_db(bool $withDb = true): PDO
{
    $pdo = Config::pdo($withDb);
    Db::init($pdo, (string)Config::db('prefix', 'uc_'));
    return $pdo;
}

function uc_is_installed(): bool
{
    return is_file(UC_ROOT . '/config/config.php') && is_file(UC_ROOT . '/storage/installed.lock');
}

/** 递归剔除代理主键 seq 并保证列表索引连续（输出 JSON 数组而非对象） */
function uc_clean_json(mixed $data): mixed
{
    if (!is_array($data)) return $data;
    $isList = array_is_list($data);
    $out = [];
    foreach ($data as $k => $v) {
        if (!$isList && $k === 'seq') continue;
        $out[$k] = uc_clean_json($v);
    }
    return $isList ? array_values($out) : $out;
}

function uc_send_json(mixed $data, int $status = 200): void
{
    if (!headers_sent()) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
    }
    echo json_encode(uc_clean_json($data), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

function uc_send_error(Throwable $e): void
{
    if ($e instanceof HttpError) {
        $err = ['code' => $e->errCode, 'message' => $e->getMessage()];
        if ($e->details !== null) $err['details'] = $e->details;
        uc_send_json(['error' => $err], $e->status);
        return;
    }
    error_log('[UC_UNHANDLED] ' . get_class($e) . ': ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    $env = Config::app('env', 'DEV');
    $msg = $env === 'PROD' ? '内部错误' : ('内部错误：' . $e->getMessage());
    uc_send_json(['error' => ['code' => 'INTERNAL_ERROR', 'message' => $msg]], 500);
}

/** 每分钟一次低成本到期提醒扫描（与 Node 端 setInterval 行为对齐） */
function uc_maybe_scan_expirations(): void
{
    try {
        $last = (int)Db::kvGet('last_expiry_scan_ms', 0);
        $nowMs = (int)(microtime(true) * 1000);
        if ($nowMs - $last < 60000) return;
        Db::kvSet('last_expiry_scan_ms', $nowMs);
        MessageService::scanExpiringSubscriptions();
    } catch (\Throwable $e) {
        error_log('[UC_EXPIRY_SCAN] ' . $e->getMessage());
    }
}
