<?php
declare(strict_types=1);

use App\Support\Crypto;
use App\Support\Db;

if (!function_exists('audit')) {
    function audit(string $actor_type, string $actor_id, string $action, string $target_type, string $target_id, string $app_id, string $trace_id, array $detail = []): void
    {
        Db::insert('audit_logs', [
            'id' => Crypto::newId('aud'), 'actor_type' => $actor_type, 'actor_id' => $actor_id,
            'action' => $action, 'target_type' => $target_type, 'target_id' => $target_id,
            'app_id' => $app_id, 'trace_id' => $trace_id, 'detail' => $detail, 'created_at' => Crypto::nowIso()
        ]);
    }
}

if (!function_exists('now_iso')) {
    function now_iso(): string
    {
        return Crypto::nowIso();
    }
}
