-- CreateTable
CREATE TABLE `note_categories` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `preset` BOOLEAN NOT NULL DEFAULT false,

    UNIQUE INDEX `note_categories_user_id_name_key`(`user_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notebooks` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `category_id` CHAR(36) NOT NULL,
    `title` VARCHAR(80) NOT NULL,
    `description` VARCHAR(240) NOT NULL DEFAULT '',
    `style` VARCHAR(16) NOT NULL,
    `color` CHAR(7) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `notebooks_user_id_deleted_at_updated_at_id_idx`(`user_id`, `deleted_at`, `updated_at`, `id`),
    INDEX `notebooks_user_id_category_id_idx`(`user_id`, `category_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notes` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `notebook_id` CHAR(36) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `body` JSON NOT NULL,
    `plain_text` MEDIUMTEXT NOT NULL,
    `version` INTEGER NOT NULL DEFAULT 1,
    `last_save_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,
    `deleted_at` DATETIME(3) NULL,

    INDEX `notes_user_id_deleted_at_updated_at_id_idx`(`user_id`, `deleted_at`, `updated_at`, `id`),
    INDEX `notes_user_id_notebook_id_deleted_at_updated_at_idx`(`user_id`, `notebook_id`, `deleted_at`, `updated_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `note_categories` ADD CONSTRAINT `note_categories_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notebooks` ADD CONSTRAINT `notebooks_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notebooks` ADD CONSTRAINT `notebooks_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `note_categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notes` ADD CONSTRAINT `notes_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notes` ADD CONSTRAINT `notes_notebook_id_fkey` FOREIGN KEY (`notebook_id`) REFERENCES `notebooks`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

