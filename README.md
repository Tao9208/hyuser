# hyuser 用户中心 · 加密商业版（PHP 8.4 专用分支）

> 本仓库为基于 **php-beast 私有密钥加密** 的用户中心发行代码（与混元博客 hyblog 采用同一加密扩展与定制密钥）。核心后端类（`src/Router.php`、`src/Services/**`、`src/Support/**`）均已加密，**必须加载本包自带的 `beast` 解密扩展才能运行**。前端静态资源（`web/`）、数据库结构（`database/schema.sql`）、入口文件（`index.php`、`install.php`）保持明文以便自定义与安装。

## 分支与 PHP 版本对应

| 分支 | 适用服务器 PHP | 自带解密扩展 |
|---|---|---|
| `main` | PHP 8.3（NTS, Linux x86_64） | `beast-loader/beast.so`（PHP 8.3 API） |
| `php-8.1` | PHP 8.1（NTS, Linux x86_64） | `beast-loader/beast.so`（PHP 8.1 API） |
| `php-8.2` | PHP 8.2（NTS, Linux x86_64） | `beast-loader/beast.so`（PHP 8.2 API） |
| `php-8.4` | PHP 8.4（NTS, Linux x86_64） | `beast-loader/beast.so`（PHP 8.4 API） |

当前分支目标 PHP 版本：**8.4**。请勿跨版本使用源码目录，推荐到 **Releases** 下载与您 PHP 小版本一致的完整 ZIP 包。

## 快速部署

### 宝塔 / 传统 Linux 部署
1. 下载并解压 `hyuser-v*-enc-php84-linux-x64.zip`。注意压缩包内有一层 `hyuser/` 目录，请把 `hyuser/` **里面的所有文件**放到网站根目录（确保 `网站根目录/install.php` 直接存在，宝塔「运行目录」选 `/`）。
2. SSH 进入网站根目录执行：`sudo bash beast-loader/install-beast.sh` 安装解密扩展，并在宝塔 PHP 管理中重载/重启 PHP（未装扩展时网页会显示中文引导）。PHP 扩展需启用 `pdo_mysql`、`curl`、`mbstring`、`openssl`、`zip`。目录属主设为 `www` 并确保 `config`、`storage` 可写（`chown -R www:www . && chmod -R 775 config storage`）。
3. 配置 Nginx 伪静态（网站设置 → 伪静态，完整规则见 `deploy/nginx/baota-pseudo-static.conf`）或 Apache（自带 `.htaccess`）：
   ```nginx
   location ~* ^/(login\.css|user-ui\.css|admin\.css|admin-login\.css|styles\.css|login\.js|app\.js|admin\.js|admin-login\.js|admin-dashboard\.js|admin-updater\.js|api-docs-data\.js|integration-docs\.css|integration-docs\.js|vendor/qrcode\.js)$ {
       try_files $uri /index.php$is_args$args;
   }
   location ~* ^/(config|src|database|storage|scripts|deploy|tests|beast-loader)(/|$) { return 404; }
   location ~* \.(sql|lock|log|md|ini)$ { return 404; }
   location / {
       try_files $uri $uri/ /index.php$is_args$args;
   }
   ```
   > 第一段静态资源规则不可省略，否则宝塔默认的 `\.(js|css)$` 规则会拦截请求导致 CSS/JS 返回 404、页面无样式。若使用 Cloudflare 等 CDN，修改后请清除 CDN 缓存并强刷浏览器。
4. 浏览器访问 `/install.php` 完成一键安装，保存安装成功页给出的专属加密后台登录地址。

### Docker 部署（扩展已内置，开箱即用）
使用官方 Docker Hub 镜像 `howe0823/user-center-php:1.1.4`（或 `latest`），已内置 PHP 8.3 beast 扩展与 zip/OPcache，容器启动自动安装。

## 在线升级
使用超级管理员登录后台 → 左侧 **「系统更新」**：
- **一键在线升级**：从 GitHub Releases 自动检测最新正式版并下载当前 PHP 版本对应的官方签名升级包，校验 RSA 签名与全量 SHA-256 哈希后自动备份、原子覆盖、迁移表结构并刷新 OPcache。
- **离线包上传升级**：手动上传 `hyuser-vX.Y.Z-enc-php84-update.zip` 官方加密升级包。
- **回滚**：每次升级保留快照（含可选 MySQL 数据库 SQL 备份），支持页面一键回滚与备份下载。
