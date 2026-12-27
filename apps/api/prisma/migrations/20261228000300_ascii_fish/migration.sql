-- CreateTable
CREATE TABLE `user_fish` (
    `user_id` CHAR(36) NOT NULL,
    `name` VARCHAR(24) NOT NULL DEFAULT '小澄',
    `color` VARCHAR(24) NOT NULL DEFAULT 'default',
    `environment` VARCHAR(24) NOT NULL DEFAULT 'pond',
    `sound` BOOLEAN NOT NULL DEFAULT false,
    `animation` BOOLEAN NOT NULL DEFAULT true,
    `feeds` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fish_items` (
    `id` VARCHAR(40) NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `slot` VARCHAR(24) NOT NULL,
    `price` INTEGER UNSIGNED NOT NULL,
    `preview` VARCHAR(48) NOT NULL,
    `description` VARCHAR(160) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fish_inventory` (
    `user_id` CHAR(36) NOT NULL,
    `item_id` VARCHAR(40) NOT NULL,
    `quantity` INTEGER UNSIGNED NOT NULL,

    PRIMARY KEY (`user_id`, `item_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fish_equipment` (
    `user_id` CHAR(36) NOT NULL,
    `slot` VARCHAR(24) NOT NULL,
    `item_id` VARCHAR(40) NOT NULL,

    PRIMARY KEY (`user_id`, `slot`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fish_interactions` (
    `user_id` CHAR(36) NOT NULL,
    `request_id` CHAR(36) NOT NULL,
    `item_id` VARCHAR(40) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fish_interactions_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`user_id`, `request_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user_fish` ADD CONSTRAINT `user_fish_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fish_inventory` ADD CONSTRAINT `fish_inventory_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fish_inventory` ADD CONSTRAINT `fish_inventory_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `fish_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fish_equipment` ADD CONSTRAINT `fish_equipment_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fish_equipment` ADD CONSTRAINT `fish_equipment_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `fish_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fish_interactions` ADD CONSTRAINT `fish_interactions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fish_interactions` ADD CONSTRAINT `fish_interactions_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `fish_items`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

