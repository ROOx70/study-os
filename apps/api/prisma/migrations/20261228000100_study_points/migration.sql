-- CreateTable
CREATE TABLE `user_points` (
    `user_id` CHAR(36) NOT NULL,
    `balance` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `earned` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `spent` INTEGER UNSIGNED NOT NULL DEFAULT 0,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `answer_groups` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `active_user_id` CHAR(36) NULL,
    `session_id` CHAR(36) NOT NULL,
    `snapshots` JSON NOT NULL,
    `correct_count` INTEGER NULL,
    `reward` INTEGER NULL,
    `settled_at` DATETIME(3) NULL,

    UNIQUE INDEX `answer_groups_active_user_id_key`(`active_user_id`),
    UNIQUE INDEX `answer_groups_session_id_key`(`session_id`),
    INDEX `answer_groups_user_id_settled_at_idx`(`user_id`, `settled_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `points_transactions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `delta` INTEGER NOT NULL,
    `before` INTEGER UNSIGNED NOT NULL,
    `after` INTEGER UNSIGNED NOT NULL,
    `reason` VARCHAR(180) NOT NULL,
    `actor_id` CHAR(36) NULL,
    `request_id` VARCHAR(80) NOT NULL,
    `group_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `points_transactions_group_id_key`(`group_id`),
    INDEX `points_transactions_user_id_created_at_id_idx`(`user_id`, `created_at`, `id`),
    UNIQUE INDEX `points_transactions_user_id_request_id_key`(`user_id`, `request_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user_points` ADD CONSTRAINT `user_points_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `answer_groups` ADD CONSTRAINT `answer_groups_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `answer_groups` ADD CONSTRAINT `answer_groups_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `practice_sessions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `points_transactions` ADD CONSTRAINT `points_transactions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `points_transactions` ADD CONSTRAINT `points_transactions_group_id_fkey` FOREIGN KEY (`group_id`) REFERENCES `answer_groups`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

