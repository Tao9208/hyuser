<?php
declare(strict_types=1);

/**
 * 解密组件 beast 预检引导页（纯明文独立文件，不依赖任何加密的 src 类）
 * 加密商业版在未安装 beast 扩展时由 index.php / install.php 调用
 */
function uc_render_beast_required(string $context = 'index'): void
{
    if (PHP_SAPI === 'cli') {
        fwrite(STDERR, "[hyuser] 未检测到 beast 解密扩展（extension=beast.so），请先执行 beast-loader/install-beast.sh 安装解密扩展。\n");
        exit(2);
    }
    http_response_code(200);
    header('Content-Type: text/html; charset=utf-8');
    header('X-Robots-Tag: noindex, nofollow');
    $phpVer = PHP_VERSION;
    $sapi = PHP_SAPI;
    $ts = defined('PHP_ZTS') && PHP_ZTS ? 'ZTS（线程安全）' : 'NTS（非线程安全）';
    $arch = function_exists('php_uname') ? php_uname('m') : 'x86_64';
    $target = is_file(__DIR__ . '/beast-loader/target-php.txt') ? trim((string)file_get_contents(__DIR__ . '/beast-loader/target-php.txt')) : substr($phpVer, 0, 3);
    $minor = substr($phpVer, 0, 3);
    $sub = $context === 'install' ? '安装用户中心（hyuser）前，需要先安装解密组件' : '站点核心代码已加密保护，需要先加载解密组件才能运行';
    $e = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
    echo '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex,nofollow"><title>需要安装解密组件 · hyuser 用户中心</title>'
        . '<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;padding:36px 16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:linear-gradient(135deg,#f8faff,#eef2ff);color:#1e293b;display:flex;justify-content:center;align-items:flex-start}'
        . '.card{width:100%;max-width:800px;background:#fff;border-radius:22px;padding:38px 40px;box-shadow:0 20px 55px rgba(30,41,99,.09);border:1px solid rgba(99,102,241,.14)}'
        . '.tag{display:inline-block;font-size:12px;font-weight:700;color:#4338ca;background:#eef2ff;padding:5px 12px;border-radius:99px;margin-bottom:14px}'
        . 'h1{margin:0 0 10px;font-size:25px;color:#0f172a}p{line-height:1.85;color:#475569;font-size:14px;margin:0 0 16px}'
        . '.info{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;margin:18px 0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px}'
        . '.info div{font-size:12px;color:#64748b}.info b{display:block;font-size:14px;color:#0f172a;margin-top:4px;font-family:ui-monospace,Consolas,monospace}'
        . 'h3{font-size:15px;margin:22px 0 8px;color:#0f172a}ol{margin:0;padding-left:20px;font-size:13.5px;line-height:2;color:#334155}'
        . 'pre{background:#0f172a;color:#e2e8f0;padding:13px 15px;border-radius:10px;font-size:12.5px;line-height:1.7;overflow:auto;user-select:all;margin:8px 0 14px;font-family:ui-monospace,Consolas,monospace}'
        . 'code{background:#f1f5f9;padding:1px 6px;border-radius:4px;font-size:12.5px;color:#1e293b}'
        . '.btn{display:inline-block;background:linear-gradient(135deg,#4f46e5,#2563eb);color:#fff;text-decoration:none;padding:11px 26px;border-radius:10px;font-size:14px;font-weight:600;border:none;cursor:pointer}'
        . '.tip{margin-top:20px;padding:12px 14px;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;font-size:12.5px;color:#9a3412;line-height:1.8}'
        . '@media(max-width:600px){.card{padding:26px 20px}h1{font-size:20px}}</style></head><body><div class="card">'
        . '<div class="tag">hyuser 用户中心 · 加密商业版（PHP ' . $e($target) . '）</div>'
        . '<h1>未检测到解密扩展（beast）</h1>'
        . '<p>' . $e($sub) . '。源码采用 php-beast 私有密钥加密，安装解密扩展即可正常运行，并非程序损坏。</p>'
        . '<div class="info">'
        . '<div>当前 PHP 版本<b>' . $e($phpVer) . '</b></div>'
        . '<div>目标 PHP 版本<b>' . $e($target) . '</b></div>'
        . '<div>运行方式<b>' . $e($sapi) . '</b></div>'
        . '<div>线程安全模式<b>' . $e($ts) . '</b></div>'
        . '</div>'
        . '<h3>方式一：SSH 一键安装（推荐，使用包内自带官方脚本）</h3>'
        . '<ol><li>确认程序完整解压到站点目录，目录内存在 <code>beast-loader/</code> 文件夹。</li>'
        . '<li>在 SSH 或宝塔「终端」中执行：</li></ol>'
        . '<pre>cd /www/wwwroot/你的站点目录\nsudo bash beast-loader/install-beast.sh</pre>'
        . '<p style="font-size:12.5px;color:#64748b">脚本会自动校验 PHP 小版本、NTS 与 x86_64 架构，写入独立 ini 配置并重启 PHP-FPM。</p>'
        . '<h3>方式二：宝塔面板手动配置</h3>'
        . '<ol><li>确认站点使用 <strong>PHP ' . $e($target) . '</strong>（NTS 版本），且服务器为 Linux x86_64。</li>'
        . '<li>将 <code>beast-loader/beast.so</code> 复制到 PHP 扩展目录（<code>/www/server/php/' . $e($target) . '/lib/php/extensions/no-debug-non-zts-*/</code>）。</li>'
        . '<li>在宝塔「PHP ' . $e($target) . ' 设置 → 配置文件（php.ini）」末尾加入 <code>extension=beast.so</code>，保存后重启 PHP-FPM。</li></ol>'
        . '<div style="margin-top:24px"><button class="btn" onclick="location.reload()">我已安装扩展，刷新页面重试</button></div>'
        . '<div class="tip"><strong>环境提示：</strong>请确认下载的是与您 PHP 小版本（当前检测到 ' . $e($minor) . '）一致的加密包。纯共享虚拟主机通常不支持加载自定义 PHP 扩展，请使用 VPS / 云服务器或 Docker 部署。</div>'
        . '</div></body></html>';
}
