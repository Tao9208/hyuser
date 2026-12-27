FROM php:8.1-fpm-bookworm

LABEL maintainer="howe0823" \
      description="hyuser User Center (PHP 8.3 + PDO + MySQL 8.0) - php-beast encrypted, online GitHub updater, isolated realms & multi-app membership"

ENV DEBIAN_FRONTEND=noninteractive

# 同时安装 zip（在线升级解压必需）与 opcache 扩展
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libonig-dev libcurl4-openssl-dev libzip-dev pkg-config \
    && docker-php-ext-install -j$(nproc) pdo_mysql mbstring curl zip opcache \
    && apt-get purge -y --auto-remove libonig-dev libcurl4-openssl-dev pkg-config \
    && rm -rf /var/lib/apt/lists/*

# PHP 运行参数（支持在线升级包上传、OPcache 立即检查新文件）
RUN { \
        echo 'upload_max_filesize = 64M'; \
        echo 'post_max_size = 64M'; \
        echo 'memory_limit = 512M'; \
        echo 'max_execution_time = 300'; \
        echo 'date.timezone = UTC'; \
        echo 'expose_php = Off'; \
        echo 'opcache.enable = 1'; \
        echo 'opcache.validate_timestamps = 1'; \
        echo 'opcache.revalidate_freq = 0'; \
    } > /usr/local/etc/php/conf.d/user-center.ini

WORKDIR /var/www/html

# 复制程序源码（构建上下文为打包后的干净发行目录）
COPY index.php install.php .htaccess version.json beast-check.php /var/www/html/
COPY src /var/www/html/src
COPY database /var/www/html/database
COPY web /var/www/html/web
COPY contracts /var/www/html/contracts
COPY beast-loader /var/www/html/beast-loader
COPY scripts/entrypoint.sh /usr/local/bin/uc-entrypoint

# 若发行目录附带 beast.so 则自动内置加载私有解密扩展（明文源码构建时自动跳过）；赋予 www-data 写权限以支持后台在线升级
RUN if [ -f /var/www/html/beast-loader/beast.so ]; then \
        EXT_DIR="$(php-config --extension-dir)" \
        && cp /var/www/html/beast-loader/beast.so "$EXT_DIR/beast.so" \
        && chmod 0755 "$EXT_DIR/beast.so" \
        && printf '; hyuser php-beast loader\nextension=beast.so\n' > /usr/local/etc/php/conf.d/99-hyuser-beast.ini; \
    fi \
    && mkdir -p /var/www/html/config /var/www/html/storage \
    && chmod +x /usr/local/bin/uc-entrypoint \
    && chown -R www-data:www-data /var/www/html \
    && chmod 755 /var/www/html

EXPOSE 9000

ENTRYPOINT ["/usr/local/bin/uc-entrypoint"]
CMD ["php-fpm"]
