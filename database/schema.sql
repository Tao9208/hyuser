-- WEB 用户中心 MySQL 8.0 数据库结构（{prefix} 由安装器替换为表前缀，如 uc_）
-- 说明：时间字段统一存 ISO-8601 UTC 字符串（YYYY-MM-DDTHH:ii:ss.mmmZ），与原 Node 版排序/序列化完全一致
-- seq 自增列保证与原版数组插入顺序一致的稳定排序

CREATE TABLE IF NOT EXISTS `{prefix}kv_store` (
  `meta_key` VARCHAR(128) NOT NULL,
  `meta_value` LONGTEXT NULL,
  PRIMARY KEY (`meta_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}admins` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_id` VARCHAR(64) NOT NULL,
  `login_name` VARCHAR(64) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `display_name` VARCHAR(80) NOT NULL,
  `role` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  `created_at` VARCHAR(40) NOT NULL,
  `last_login_at` VARCHAR(40) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_admin_id` (`admin_id`), UNIQUE KEY `uk_admin_login` (`login_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}admin_sessions` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `admin_id` VARCHAR(64) NOT NULL,
  `token_hash` VARCHAR(64) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `issued_at` VARCHAR(40) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_asess_id` (`id`), KEY `idx_asess_tok` (`token_hash`), KEY `idx_asess_admin` (`admin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}users` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(64) NOT NULL,
  `primary_identifier_hash` VARCHAR(64) NOT NULL,
  `identifier_type` VARCHAR(16) NOT NULL,
  `identifier_masked` VARCHAR(64) NOT NULL,
  `dev_contact` VARCHAR(191) NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  `registration_source` VARCHAR(64) NOT NULL,
  `registered_at` VARCHAR(40) NOT NULL,
  `last_active_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_user_id` (`user_id`), UNIQUE KEY `uk_user_ident` (`primary_identifier_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}user_credentials` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `type` VARCHAR(32) NOT NULL,
  `secret_hash` VARCHAR(255) NOT NULL,
  `failed_attempts` INT NOT NULL DEFAULT 0,
  `locked_until` VARCHAR(40) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_ucred_id` (`id`), KEY `idx_ucred_user` (`user_id`, `type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}user_profiles` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(64) NOT NULL,
  `nickname` VARCHAR(80) NOT NULL,
  `locale` VARCHAR(32) NOT NULL DEFAULT 'zh-CN',
  `timezone` VARCHAR(64) NOT NULL DEFAULT 'Asia/Shanghai',
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_profile_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}user_consents` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `consent_type` VARCHAR(64) NOT NULL,
  `policy_version` VARCHAR(32) NOT NULL,
  `granted` TINYINT(1) NOT NULL DEFAULT 1,
  `granted_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_consent_id` (`id`), KEY `idx_consent_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}identity_verifications` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `method` VARCHAR(64) NOT NULL,
  `verification_status` VARCHAR(32) NOT NULL,
  `verified_at` VARCHAR(40) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_iv_id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}apps` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `app_id` VARCHAR(32) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `owner_admin_id` VARCHAR(64) NOT NULL,
  `manager_admin_ids` JSON NULL,
  `default_level_code` VARCHAR(32) NOT NULL DEFAULT 'FREE',
  `owner_user_id` VARCHAR(64) NULL,
  `category` VARCHAR(64) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `redirect_uris` JSON NULL,
  `allowed_scopes` JSON NULL,
  `created_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_app_id` (`app_id`), KEY `idx_app_owner` (`owner_admin_id`), KEY `idx_app_status` (`status`, `category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}app_credentials` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `env` VARCHAR(16) NOT NULL,
  `client_id` VARCHAR(128) NOT NULL,
  `client_secret_hash` VARCHAR(128) NOT NULL,
  `client_secret_pepper` VARCHAR(128) NOT NULL,
  `dev_secret_plain` VARCHAR(128) NULL,
  `created_at` VARCHAR(40) NOT NULL,
  `revoked_at` VARCHAR(40) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_cred_id` (`id`), UNIQUE KEY `uk_client_id` (`client_id`), KEY `idx_cred_app` (`app_id`, `env`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}app_authorizations` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `auth_id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `product_code` VARCHAR(64) NOT NULL DEFAULT 'hyblog',
  `domain` VARCHAR(253) NOT NULL,
  `target_type` VARCHAR(16) NOT NULL,
  `license_key` VARCHAR(64) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `machine_id` VARCHAR(128) NULL,
  `created_at` VARCHAR(40) NOT NULL,
  `revoked_at` VARCHAR(40) NULL,
  `last_verified_at` VARCHAR(40) NULL,
  `last_site_version` VARCHAR(32) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_auth_id` (`auth_id`), UNIQUE KEY `uk_license_key` (`license_key`), KEY `idx_auth_user` (`user_id`, `status`), KEY `idx_auth_prod_domain` (`product_code`, `domain`), KEY `idx_auth_app` (`app_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}license_products` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `product_code` VARCHAR(64) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `en_name` VARCHAR(80) NOT NULL,
  `logo_text` VARCHAR(16) NOT NULL,
  `accent` VARCHAR(16) NOT NULL,
  `tagline` VARCHAR(200) NOT NULL,
  `description` TEXT NULL,
  `site_noun` VARCHAR(40) NOT NULL,
  `plan_code` VARCHAR(80) NOT NULL,
  `plan_name` VARCHAR(80) NOT NULL,
  `level_code` VARCHAR(32) NOT NULL DEFAULT 'LIFETIME',
  `price` DECIMAL(12,2) NOT NULL DEFAULT 99,
  `currency` VARCHAR(16) NOT NULL DEFAULT 'CNY',
  `entitlement_prefix` VARCHAR(64) NOT NULL,
  `modules` JSON NULL,
  `basic_features` JSON NULL,
  `module_desc` VARCHAR(200) NULL,
  `admin_entry` VARCHAR(120) NULL,
  `guide_steps` JSON NULL,
  `token_aud` VARCHAR(80) NOT NULL,
  `enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `builtin` TINYINT(1) NOT NULL DEFAULT 0,
  `sort` INT NOT NULL DEFAULT 99,
  `created_at` VARCHAR(40) NOT NULL,
  `updated_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_prod_code` (`product_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}app_user_registrations` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `source` VARCHAR(32) NOT NULL,
  `assigned_level_code` VARCHAR(32) NOT NULL DEFAULT 'FREE',
  `subscription_id` VARCHAR(64) NOT NULL,
  `registered_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_aur_id` (`id`), UNIQUE KEY `uk_app_user_reg` (`app_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}authorization_codes` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(128) NOT NULL,
  `client_id` VARCHAR(128) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `redirect_uri` VARCHAR(500) NOT NULL,
  `scope` VARCHAR(255) NOT NULL,
  `code_challenge` VARCHAR(128) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  `consumed_at` VARCHAR(40) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_auth_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}oauth_tokens` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `client_id` VARCHAR(128) NOT NULL,
  `scope` VARCHAR(255) NOT NULL,
  `access_token_hash` VARCHAR(64) NOT NULL,
  `refresh_token_hash` VARCHAR(64) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `issued_at` VARCHAR(40) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_otok_id` (`id`), KEY `idx_otok_at` (`access_token_hash`), KEY `idx_otok_rt` (`refresh_token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}membership_levels` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(32) NOT NULL,
  `name` VARCHAR(64) NOT NULL,
  `priority` INT NOT NULL,
  `duration_unit` VARCHAR(16) NOT NULL,
  `duration_value` INT NOT NULL,
  `is_lifetime` TINYINT(1) NOT NULL,
  `is_purchasable` TINYINT(1) NOT NULL,
  `is_auto_renewable` TINYINT(1) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_level_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}subscriptions` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `subscription_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `level_code` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `started_at` VARCHAR(40) NOT NULL,
  `expires_at` VARCHAR(40) NULL,
  `auto_renew` TINYINT(1) NOT NULL DEFAULT 0,
  `order_ref` VARCHAR(80) NOT NULL,
  `source_app_id` VARCHAR(32) NOT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  `updated_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_sub_id` (`subscription_id`), KEY `idx_sub_user_scope` (`user_id`, `app_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}subscription_events` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `subscription_id` VARCHAR(64) NOT NULL,
  `event_type` VARCHAR(64) NOT NULL,
  `occurred_at` VARCHAR(40) NOT NULL,
  `idempotency_key` VARCHAR(191) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_sevt_id` (`id`), UNIQUE KEY `uk_sevt_idem` (`idempotency_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}entitlement_definitions` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `entitlement_id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NULL,
  `code` VARCHAR(80) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(400) NULL,
  `type` VARCHAR(32) NOT NULL,
  `unit` VARCHAR(40) NULL,
  `status` VARCHAR(32) NOT NULL,
  `schema_version` VARCHAR(32) NOT NULL,
  `version_no` INT NOT NULL DEFAULT 1,
  `draft_version_id` VARCHAR(64) NULL,
  `created_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_ent_id` (`entitlement_id`), KEY `idx_ent_app_code` (`app_id`, `code`, `status`), KEY `idx_ent_draft` (`draft_version_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}level_bindings` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NULL,
  `level_code` VARCHAR(32) NOT NULL,
  `entitlement_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(80) NOT NULL,
  `value` TEXT NULL,
  `merge_policy` VARCHAR(32) NOT NULL,
  `priority` INT NOT NULL DEFAULT 10,
  `effective_from` VARCHAR(40) NOT NULL,
  `effective_to` VARCHAR(40) NULL,
  `draft_version_id` VARCHAR(64) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_bnd_id` (`id`), KEY `idx_bnd_lookup` (`level_code`, `app_id`), KEY `idx_bnd_ent` (`entitlement_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}user_grants` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `entitlement_id` VARCHAR(64) NOT NULL,
  `code` VARCHAR(80) NOT NULL,
  `value` TEXT NULL,
  `source` VARCHAR(32) NOT NULL,
  `valid_from` VARCHAR(40) NOT NULL,
  `valid_until` VARCHAR(40) NULL,
  `granted_by` VARCHAR(64) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_grant_id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}entitlement_reports` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `report_id` VARCHAR(80) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `env` VARCHAR(16) NOT NULL,
  `schema_version` VARCHAR(32) NOT NULL,
  `payload_hash` VARCHAR(64) NOT NULL,
  `validation_status` VARCHAR(32) NOT NULL,
  `accepted_count` INT NOT NULL DEFAULT 0,
  `rejected` JSON NULL,
  `draft_version_id` VARCHAR(64) NULL,
  `submitted_by` VARCHAR(128) NOT NULL,
  `submitted_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_report_app` (`app_id`, `report_id`), KEY `idx_report_draft` (`draft_version_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}entitlement_releases` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `release_id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `draft_version_id` VARCHAR(64) NOT NULL,
  `reviewer_id` VARCHAR(64) NOT NULL,
  `release_status` VARCHAR(32) NOT NULL,
  `target_env` VARCHAR(16) NOT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  `released_at` VARCHAR(40) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_rel_id` (`release_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}message_templates` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `template_code` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NULL,
  `scene` VARCHAR(64) NOT NULL,
  `channel` VARCHAR(16) NOT NULL,
  `language` VARCHAR(16) NOT NULL,
  `version` INT NOT NULL DEFAULT 1,
  `content_spec` TEXT NOT NULL,
  `variable_schema` JSON NULL,
  `category` VARCHAR(32) NOT NULL,
  `review_status` VARCHAR(32) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_tpl_code` (`template_code`), KEY `idx_tpl_scene` (`scene`, `channel`, `review_status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}messages` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `message_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `scene` VARCHAR(64) NOT NULL,
  `channel` VARCHAR(16) NOT NULL,
  `template_code` VARCHAR(64) NOT NULL,
  `recipient_masked` VARCHAR(80) NOT NULL,
  `idempotency_key` VARCHAR(191) NOT NULL,
  `content` TEXT NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `provider_ref` VARCHAR(128) NULL,
  `failure_reason` VARCHAR(255) NULL,
  `retry_count` INT NOT NULL DEFAULT 0,
  `sent_at` VARCHAR(40) NOT NULL,
  `delivered_at` VARCHAR(40) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_msg_id` (`message_id`), UNIQUE KEY `uk_msg_idem` (`idempotency_key`), KEY `idx_msg_user` (`user_id`, `sent_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}message_preferences` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` VARCHAR(64) NOT NULL,
  `scene` VARCHAR(64) NOT NULL,
  `channel` VARCHAR(16) NOT NULL,
  `subscribed` TINYINT(1) NOT NULL DEFAULT 0,
  `category` VARCHAR(32) NOT NULL,
  `updated_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_mpref` (`user_id`, `scene`, `channel`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}verification_codes` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code_id` VARCHAR(64) NOT NULL,
  `target_hash` VARCHAR(64) NOT NULL,
  `scene` VARCHAR(32) NOT NULL,
  `channel` VARCHAR(16) NOT NULL,
  `code_hash` VARCHAR(64) NOT NULL,
  `dev_code` VARCHAR(16) NOT NULL,
  `issued_at` VARCHAR(40) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  `attempts` INT NOT NULL DEFAULT 0,
  `consumed_at` VARCHAR(40) NULL,
  `bound_action` VARCHAR(255) NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_vc_id` (`code_id`), KEY `idx_vc_target` (`target_hash`, `scene`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}audit_logs` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `actor_type` VARCHAR(32) NOT NULL,
  `actor_id` VARCHAR(80) NOT NULL,
  `action` VARCHAR(80) NOT NULL,
  `target_type` VARCHAR(64) NOT NULL,
  `target_id` VARCHAR(191) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `trace_id` VARCHAR(80) NOT NULL,
  `detail` JSON NULL,
  `created_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_aud_id` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}events` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `event_id` VARCHAR(64) NOT NULL,
  `event_type` VARCHAR(80) NOT NULL,
  `occurred_at` VARCHAR(40) NOT NULL,
  `schema_version` VARCHAR(32) NOT NULL,
  `trace_id` VARCHAR(80) NOT NULL,
  `app_id` VARCHAR(32) NULL,
  `user_id` VARCHAR(64) NULL,
  `payload` JSON NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_evt_id` (`event_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}payment_orders` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` VARCHAR(64) NOT NULL,
  `out_trade_no` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `auth_id` VARCHAR(64) NOT NULL,
  `app_id` VARCHAR(32) NOT NULL,
  `product_code` VARCHAR(64) NOT NULL,
  `plan_code` VARCHAR(80) NOT NULL,
  `subject` VARCHAR(200) NOT NULL,
  `channel` VARCHAR(32) NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `currency` VARCHAR(16) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `qr_code` TEXT NULL,
  `approval_url` TEXT NULL,
  `session_id` VARCHAR(128) NULL,
  `provider_trade_no` VARCHAR(128) NULL,
  `created_at` VARCHAR(40) NOT NULL,
  `expires_at` VARCHAR(40) NOT NULL,
  `paid_at` VARCHAR(40) NULL,
  `closed_at` VARCHAR(40) NULL,
  `last_sync_at` VARCHAR(40) NULL,
  `last_message` VARCHAR(255) NULL,
  `trace_id` VARCHAR(80) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_pord_id` (`order_id`), UNIQUE KEY `uk_out_trade_no` (`out_trade_no`), KEY `idx_pord_user` (`user_id`, `created_at`), KEY `idx_pord_auth` (`auth_id`, `channel`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `{prefix}payment_events` (
  `seq` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `id` VARCHAR(64) NOT NULL,
  `channel` VARCHAR(32) NOT NULL,
  `event_key` VARCHAR(191) NOT NULL,
  `out_trade_no` VARCHAR(64) NOT NULL,
  `created_at` VARCHAR(40) NOT NULL,
  PRIMARY KEY (`seq`), UNIQUE KEY `uk_pevt_id` (`id`), UNIQUE KEY `uk_pevt_key` (`event_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
