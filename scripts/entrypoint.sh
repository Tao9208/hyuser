#!/usr/bin/env bash
set -e

echo "[USER-CENTER-PHP] Starting PHP-FPM container..."

mkdir -p /var/www/html/config /var/www/html/storage
chown -R www-data:www-data /var/www/html 2>/dev/null || true

DB_HOST="${DB_HOST:-mysql}"
DB_PORT="${DB_PORT:-3306}"
DB_USER="${DB_USER:-root}"
DB_PASSWORD="${DB_PASSWORD:-}"

echo "[USER-CENTER-PHP] Waiting for MySQL at ${DB_HOST}:${DB_PORT} ..."
php -r '
$host = getenv("DB_HOST") ?: "mysql";
$port = (int)(getenv("DB_PORT") ?: 3306);
$user = getenv("DB_USER") ?: "root";
$pass = getenv("DB_PASSWORD") !== false ? getenv("DB_PASSWORD") : "";
$ok = false;
for ($i = 0; $i < 90; $i++) {
    try {
        new PDO("mysql:host={$host};port={$port};charset=utf8mb4", $user, $pass, [PDO::ATTR_TIMEOUT => 3]);
        $ok = true;
        break;
    } catch (Throwable $e) {
        if ($i % 10 === 0) echo "  waiting... " . $e->getMessage() . "\n";
        usleep(2000000);
    }
}
if (!$ok) { fwrite(STDERR, "MySQL unreachable after timeout\n"); exit(1); }
echo "MySQL is ready.\n";
'

# 幂等安装：首次启动自动建库建表、生成初始超管与 RSA 密钥并写配置与安装锁
php /var/www/html/install.php

php -r '
require "/var/www/html/src/bootstrap.php";
try {
    App\Support\Config::pdo(true);
    uc_connect_db(true);
    $base = App\Support\AdminEntry::basePath();
    echo "[USER-CENTER-PHP] 专属加密后台入口: {$base}\n";
    echo "[USER-CENTER-PHP] 后台登录地址后缀: {$base}/login （拼接您的域名或 IP:端口 即可访问，请妥善保存）\n";
} catch (Throwable $e) {}
'

exec docker-php-entrypoint "$@"
