#!/usr/bin/env bash
# hyuser 用户中心解密组件 beast.so 一键安装脚本（Linux x86_64 + NTS，适配宝塔与常规 Linux）
# 用法：
#   bash install-beast.sh                 自动为匹配目标版本的 PHP 安装解密扩展
#   bash install-beast.sh --php-bin /www/server/php/83/bin/php   指定某个 PHP 二进制安装
#   bash install-beast.sh --uninstall     从已安装的 PHP 配置中移除 beast 扩展并重启 PHP-FPM
set -u

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SO_FILE="$DIR/beast.so"
TARGET_VER="$(cat "$DIR/target-php.txt" 2>/dev/null | tr -d ' \r\n')"
UNINSTALL=0
PHP_BIN_ARG=""

while [ $# -gt 0 ]; do
  case "$1" in
    --uninstall) UNINSTALL=1; shift ;;
    --php-bin) PHP_BIN_ARG="${2:-}"; shift 2 ;;
    -h|--help)
      echo "Usage: bash install-beast.sh [--php-bin /path/to/php] [--uninstall]"
      exit 0 ;;
    *) echo "未知参数：$1（使用 -h 查看帮助）"; exit 1 ;;
  esac
done

trim_str() { printf '%s' "$1" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//'; }

if [ -z "$TARGET_VER" ]; then
  echo "[错误] 缺少 target-php.txt 或内容为空，安装包不完整。"
  exit 1
fi
if [ "$UNINSTALL" -eq 0 ] && [ ! -f "$SO_FILE" ]; then
  echo "[错误] 未找到 $SO_FILE，请保持 install-beast.sh 与 beast.so 在同一目录下运行。"
  exit 1
fi
if [ "$(id -u 2>/dev/null || echo 1000)" -ne 0 ] && [ "${SKIP_ROOT_CHECK:-0}" != "1" ]; then
  echo "[提示] 当前不是 root 用户，若因权限不足失败请使用：sudo bash $0"
fi

VER_NODOT="$(echo "$TARGET_VER" | tr -d '.')"

find_php_bins() {
  if [ -n "$PHP_BIN_ARG" ]; then
    [ -x "$PHP_BIN_ARG" ] && echo "$PHP_BIN_ARG"
    return
  fi
  for b in "/www/server/php/${VER_NODOT}/bin/php" "$(command -v php 2>/dev/null || true)" /www/server/php/*/bin/php /usr/local/bin/php /usr/bin/php; do
    [ -n "$b" ] && [ -x "$b" ] && echo "$b"
  done | awk '!seen[$0]++'
}

restart_phpfpm() {
  local nodot="$1"
  if [ -x "/etc/init.d/php-fpm-${nodot}" ]; then
    "/etc/init.d/php-fpm-${nodot}" restart >/dev/null 2>&1 && return 0
  fi
  if command -v systemctl >/dev/null 2>&1; then
    for svc in "php-fpm-${nodot}" "php${TARGET_VER}-fpm" "php-fpm"; do
      systemctl restart "$svc" >/dev/null 2>&1 && return 0
    done
  fi
  if command -v service >/dev/null 2>&1; then
    service "php-fpm-${nodot}" restart >/dev/null 2>&1 && return 0
  fi
  return 1
}

INSTALLED_ANY=0

for PHP_BIN in $(find_php_bins); do
  P_VER="$($PHP_BIN -r 'echo PHP_VERSION;' 2>/dev/null || true)"
  P_MINOR="$(echo "$P_VER" | cut -d. -f1-2)"
  P_ZTS="$($PHP_BIN -r 'echo (int)(defined("PHP_ZTS") ? PHP_ZTS : 0);' 2>/dev/null || echo 1)"
  P_ARCH="$(uname -m 2>/dev/null || echo unknown)"

  [ "$P_MINOR" != "$TARGET_VER" ] && continue

  echo "------------------------------------------------------"
  echo "检测到匹配 PHP：$PHP_BIN（版本 $P_VER）"

  if [ "$UNINSTALL" -eq 0 ]; then
    if [ "$P_ZTS" != "0" ]; then
      echo "[跳过] 该 PHP 为 ZTS（线程安全）模式，本包自带扩展为 NTS 版本，不能直接加载。请使用宝塔默认的 NTS 版 PHP。"
      continue
    fi
    if [ "$P_ARCH" != "x86_64" ]; then
      echo "[跳过] 当前服务器架构为 $P_ARCH，本包自带扩展仅支持 Linux x86_64。"
      continue
    fi
  fi

  EXT_DIR="$($PHP_BIN -r 'echo ini_get("extension_dir");' 2>/dev/null || true)"
  [ -z "$EXT_DIR" ] && { echo "[跳过] 无法获取 extension_dir"; continue; }
  if ! echo "$EXT_DIR" | grep -q '^/'; then
    PHP_PREFIX="$($PHP_BIN -r 'echo PHP_BINARY ? dirname(dirname(PHP_BINARY)) : "";' 2>/dev/null || true)"
    EXT_DIR="$PHP_PREFIX/lib/php/$EXT_DIR"
  fi

  # 解析 php.ini 扫描目录与主 php.ini 文件路径
  INI_DUMP="$($PHP_BIN --ini 2>/dev/null || true)"
  SCAN_DIR="$(printf '%s\n' "$INI_DUMP" | awk -F': ' '/Scan for additional .ini files in/{print $2}' | head -n1)"
  SCAN_DIR="$(trim_str "$SCAN_DIR")"
  INI_DIR_DEF="$($PHP_BIN -r 'echo PHP_CONFIG_FILE_PATH;' 2>/dev/null || true)"
  INI_DIR_DEF="$(trim_str "$INI_DIR_DEF")"
  LOADED_INI="$(printf '%s\n' "$INI_DUMP" | awk -F': ' '/Loaded Configuration File/{print $2}' | head -n1)"
  LOADED_INI="$(trim_str "$LOADED_INI")"

  INI_FILE="$LOADED_INI"
  if [ -z "$INI_FILE" ] || [ "$INI_FILE" = "(none)" ] || [ ! -f "$INI_FILE" ] || [ -d "$INI_FILE" ]; then
    if [ -n "$INI_DIR_DEF" ] && [ -d "$INI_DIR_DEF" ]; then
      INI_FILE="$INI_DIR_DEF/php.ini"
    elif [ -d "/www/server/php/${VER_NODOT}/etc" ]; then
      INI_FILE="/www/server/php/${VER_NODOT}/etc/php.ini"
    else
      INI_FILE=""
    fi
  fi

  DROPIN_FILE=""
  if [ -n "$SCAN_DIR" ] && [ "$SCAN_DIR" != "(none)" ]; then
    DROPIN_FILE="$SCAN_DIR/99-hyuser-beast.ini"
  fi

  if [ "$UNINSTALL" -eq 1 ]; then
    if [ -n "$DROPIN_FILE" ] && [ -f "$DROPIN_FILE" ]; then
      rm -f "$DROPIN_FILE" && echo "[OK] 已删除独立扩展配置 $DROPIN_FILE"
    fi
    if [ -n "$INI_FILE" ] && [ -f "$INI_FILE" ] && grep -q -E '^[[:space:]]*extension[[:space:]]*=[[:space:]]*beast\.so' "$INI_FILE"; then
      cp "$INI_FILE" "${INI_FILE}.bak_beast_uninstall_$(date +%Y%m%d%H%M%S)" 2>/dev/null || true
      TMP_INI="$(dirname "$INI_FILE")/.beast_tmp_$$"
      grep -v -E '^[[:space:]]*extension[[:space:]]*=[[:space:]]*beast\.so' "$INI_FILE" > "$TMP_INI" && cat "$TMP_INI" > "$INI_FILE"
      rm -f "$TMP_INI"
      echo "[OK] 已从 $INI_FILE 移除 beast.so 配置"
    fi
    restart_phpfpm "$VER_NODOT" || echo "[提示] 请手动在面板中重启 PHP ${TARGET_VER} 使卸载生效"
    continue
  fi

  mkdir -p "$EXT_DIR" 2>/dev/null || true
  if ! cp -f "$SO_FILE" "$EXT_DIR/beast.so" 2>/dev/null; then
    echo "[失败] 无法写入 $EXT_DIR/beast.so（请检查权限，使用 sudo 运行）"
    continue
  fi
  chmod 0755 "$EXT_DIR/beast.so" 2>/dev/null || true

  # 优先写独立 ini（不动主 php.ini），不支持扫描目录时再写 php.ini
  if [ -n "$DROPIN_FILE" ] && (mkdir -p "$(dirname "$DROPIN_FILE")" 2>/dev/null || true) && printf '; hyuser encryption loader\nextension=beast.so\n' > "$DROPIN_FILE" 2>/dev/null; then
    echo "[OK] 已写入独立扩展配置 $DROPIN_FILE（主 php.ini 无需改动）"
  elif [ -n "$INI_FILE" ] && (touch "$INI_FILE" 2>/dev/null || true) && [ -f "$INI_FILE" ]; then
    if ! grep -q -E '^[[:space:]]*extension[[:space:]]*=[[:space:]]*beast\.so' "$INI_FILE"; then
      cp "$INI_FILE" "${INI_FILE}.bak_beast_$(date +%Y%m%d%H%M%S)" 2>/dev/null || true
      printf '\n; hyuser encryption loader\nextension=beast.so\n' >> "$INI_FILE"
      echo "[OK] 已写入扩展配置到 $INI_FILE（已先备份原 php.ini）"
    else
      echo "[OK] php.ini 已存在 extension=beast.so，无需重复添加"
    fi
  else
    echo "[警告] 无法写入扩展 ini 配置，请手动在 PHP 配置中添加 extension=beast.so"
  fi

  if restart_phpfpm "$VER_NODOT"; then
    echo "[OK] 已自动重启 PHP ${TARGET_VER} 服务"
  else
    echo "[提示] 未能自动重启服务（非宝塔 init.d 环境时属正常），请重启对应的 PHP-FPM 进程使扩展生效"
  fi

  if $PHP_BIN -m 2>/dev/null | grep -qi '^beast$'; then
    echo "[成功] PHP $PHP_BIN 已加载 beast 解密扩展！"
    INSTALLED_ANY=1
  else
    echo "[待生效] 扩展配置已写入，重启 PHP-FPM 后即可生效。"
  fi
done

if [ "$UNINSTALL" -eq 1 ]; then
  exit 0
fi
if [ "$INSTALLED_ANY" -eq 1 ]; then
  echo "======================================================"
  echo "安装完成！现在请回到浏览器刷新你的站点或打开 /install.php 继续安装。"
  exit 0
else
  echo "======================================================"
  echo "[未完成] 没有找到匹配「PHP ${TARGET_VER} + NTS + x86_64」的 PHP 环境。"
  echo "请先在宝塔「软件商店 → 运行环境」安装 PHP ${TARGET_VER}（默认即为 NTS 版本），再重新执行本脚本；"
  echo "或用 --php-bin /www/server/php/${VER_NODOT}/bin/php 指定具体 PHP 路径。"
  exit 2
fi
