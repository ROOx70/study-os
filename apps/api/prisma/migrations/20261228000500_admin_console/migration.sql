-- AlterTable
ALTER TABLE `users` ADD COLUMN `disabled_at` DATETIME(3) NULL;

-- AlterTable
ALTER TABLE `user_sessions` ADD COLUMN `admin_verified_at` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `admin_actions` (
    `id` CHAR(36) NOT NULL,
    `actor_id` CHAR(36) NOT NULL,
    `target_id` CHAR(36) NOT NULL,
    `action` VARCHAR(32) NOT NULL,
    `detail` VARCHAR(240) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `admin_actions_created_at_id_idx`(`created_at`, `id`),
    INDEX `admin_actions_target_id_created_at_idx`(`target_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
