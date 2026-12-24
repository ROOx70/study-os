-- AlterTable
ALTER TABLE `uploaded_files` MODIFY `purpose` ENUM('AVATAR', 'SOUND') NOT NULL,
    MODIFY `width` INTEGER NULL,
    MODIFY `height` INTEGER NULL;

-- CreateTable
CREATE TABLE `subjects` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `name` VARCHAR(40) NOT NULL,
    `description` VARCHAR(300) NOT NULL DEFAULT '',
    `icon` VARCHAR(32) NOT NULL DEFAULT 'book',
    `color` VARCHAR(24) NOT NULL DEFAULT 'pine',
    `position` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `subjects_user_id_position_idx`(`user_id`, `position`),
    UNIQUE INDEX `subjects_user_id_name_key`(`user_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `chapters` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `subject_id` CHAR(36) NOT NULL,
    `parent_id` CHAR(36) NULL,
    `name` VARCHAR(80) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `chapters_user_id_subject_id_position_idx`(`user_id`, `subject_id`, `position`),
    INDEX `chapters_parent_id_idx`(`parent_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `knowledge_points` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `subject_id` CHAR(36) NOT NULL,
    `chapter_id` CHAR(36) NULL,
    `name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(600) NOT NULL DEFAULT '',
    `notes` TEXT NULL,
    `mastery` VARCHAR(20) NOT NULL DEFAULT 'not_started',
    `difficulty` INTEGER NOT NULL DEFAULT 3,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `knowledge_points_user_id_subject_id_idx`(`user_id`, `subject_id`),
    INDEX `knowledge_points_chapter_id_idx`(`chapter_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tags` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `name` VARCHAR(32) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `tags_user_id_name_key`(`user_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `questions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `subject_id` CHAR(36) NOT NULL,
    `chapter_id` CHAR(36) NULL,
    `type` ENUM('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'FILL_BLANK', 'SHORT_ANSWER') NOT NULL,
    `stem` TEXT NOT NULL,
    `explanation` TEXT NULL,
    `difficulty` INTEGER NOT NULL DEFAULT 3,
    `source` VARCHAR(160) NOT NULL DEFAULT '',
    `correct_keys` JSON NULL,
    `accepted_answers` JSON NULL,
    `reference_answer` TEXT NULL,
    `rubric` TEXT NULL,
    `status` ENUM('ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    `content_hash` CHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `questions_user_id_subject_id_status_idx`(`user_id`, `subject_id`, `status`),
    INDEX `questions_user_id_chapter_id_idx`(`user_id`, `chapter_id`),
    INDEX `questions_user_id_type_idx`(`user_id`, `type`),
    INDEX `questions_user_id_difficulty_idx`(`user_id`, `difficulty`),
    INDEX `questions_user_id_content_hash_idx`(`user_id`, `content_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `question_options` (
    `id` CHAR(36) NOT NULL,
    `question_id` CHAR(36) NOT NULL,
    `key` VARCHAR(4) NOT NULL,
    `content` TEXT NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,

    INDEX `question_options_question_id_position_idx`(`question_id`, `position`),
    UNIQUE INDEX `question_options_question_id_key_key`(`question_id`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `question_knowledge_points` (
    `question_id` CHAR(36) NOT NULL,
    `knowledge_point_id` CHAR(36) NOT NULL,

    INDEX `question_knowledge_points_knowledge_point_id_idx`(`knowledge_point_id`),
    PRIMARY KEY (`question_id`, `knowledge_point_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `question_tags` (
    `question_id` CHAR(36) NOT NULL,
    `tag_id` CHAR(36) NOT NULL,

    INDEX `question_tags_tag_id_idx`(`tag_id`),
    PRIMARY KEY (`question_id`, `tag_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `practice_sessions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `subject_id` CHAR(36) NULL,
    `mode` ENUM('SEQUENTIAL', 'RANDOM', 'CHAPTER', 'KNOWLEDGE_POINT', 'WRONG', 'CUSTOM') NOT NULL,
    `status` ENUM('IN_PROGRESS', 'COMPLETED') NOT NULL DEFAULT 'IN_PROGRESS',
    `total_questions` INTEGER NOT NULL,
    `correct_count` INTEGER NOT NULL DEFAULT 0,
    `wrong_count` INTEGER NOT NULL DEFAULT 0,
    `current_combo` INTEGER NOT NULL DEFAULT 0,
    `best_combo` INTEGER NOT NULL DEFAULT 0,
    `config` JSON NULL,
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completed_at` DATETIME(3) NULL,
    `last_activity_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `practice_sessions_user_id_started_at_idx`(`user_id`, `started_at`),
    INDEX `practice_sessions_user_id_status_idx`(`user_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `practice_session_items` (
    `id` CHAR(36) NOT NULL,
    `session_id` CHAR(36) NOT NULL,
    `question_id` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL,
    `status` ENUM('UNANSWERED', 'AWAITING_SELF_GRADE', 'CORRECT', 'WRONG') NOT NULL DEFAULT 'UNANSWERED',
    `selected_answer` JSON NULL,
    `marked_for_review` BOOLEAN NOT NULL DEFAULT false,
    `answered_at` DATETIME(3) NULL,

    INDEX `practice_session_items_question_id_idx`(`question_id`),
    UNIQUE INDEX `practice_session_items_session_id_question_id_key`(`session_id`, `question_id`),
    UNIQUE INDEX `practice_session_items_session_id_position_key`(`session_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `practice_records` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `session_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `question_id` CHAR(36) NOT NULL,
    `selected_answer` JSON NOT NULL,
    `is_correct` BOOLEAN NOT NULL,
    `grading_method` VARCHAR(24) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `practice_records_item_id_key`(`item_id`),
    INDEX `practice_records_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `practice_records_user_id_question_id_idx`(`user_id`, `question_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wrong_questions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `question_id` CHAR(36) NOT NULL,
    `wrong_count` INTEGER NOT NULL DEFAULT 1,
    `consecutive_correct` INTEGER NOT NULL DEFAULT 0,
    `interval_days` INTEGER NOT NULL DEFAULT 0,
    `mastery_status` ENUM('LEARNING', 'MASTERED') NOT NULL DEFAULT 'LEARNING',
    `first_wrong_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_wrong_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `last_correct_at` DATETIME(3) NULL,
    `next_review_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `note` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `wrong_questions_user_id_mastery_status_next_review_at_idx`(`user_id`, `mastery_status`, `next_review_at`),
    UNIQUE INDEX `wrong_questions_user_id_question_id_key`(`user_id`, `question_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `feedback_settings` (
    `user_id` CHAR(36) NOT NULL,
    `sound_enabled` BOOLEAN NOT NULL DEFAULT true,
    `correct_sound_enabled` BOOLEAN NOT NULL DEFAULT true,
    `wrong_sound_enabled` BOOLEAN NOT NULL DEFAULT true,
    `volume` DOUBLE NOT NULL DEFAULT 0.65,
    `fireworks_enabled` BOOLEAN NOT NULL DEFAULT true,
    `emoji_enabled` BOOLEAN NOT NULL DEFAULT true,
    `animation_intensity` ENUM('SUBTLE', 'BALANCED', 'ENERGETIC') NOT NULL DEFAULT 'BALANCED',
    `animation_frequency` ENUM('LOW', 'NORMAL', 'HIGH') NOT NULL DEFAULT 'NORMAL',
    `haptics_enabled` BOOLEAN NOT NULL DEFAULT true,
    `haptic_strength` ENUM('LIGHT', 'MEDIUM') NOT NULL DEFAULT 'LIGHT',
    `visual_shake_fallback` BOOLEAN NOT NULL DEFAULT true,
    `combo_rewards_enabled` BOOLEAN NOT NULL DEFAULT true,
    `combo_small_threshold` INTEGER NOT NULL DEFAULT 3,
    `combo_medium_threshold` INTEGER NOT NULL DEFAULT 5,
    `combo_large_threshold` INTEGER NOT NULL DEFAULT 10,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`user_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_feedback_sounds` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `event_key` VARCHAR(24) NOT NULL,
    `file_id` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `user_feedback_sounds_file_id_key`(`file_id`),
    UNIQUE INDEX `user_feedback_sounds_user_id_event_key_key`(`user_id`, `event_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exam_papers` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `description` VARCHAR(500) NOT NULL DEFAULT '',
    `duration_minutes` INTEGER NOT NULL,
    `total_score` DECIMAL(8, 2) NOT NULL,
    `assembly_mode` ENUM('AUTO', 'MANUAL') NOT NULL,
    `blueprint` JSON NULL,
    `status` ENUM('READY', 'ARCHIVED') NOT NULL DEFAULT 'READY',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `exam_papers_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exam_questions` (
    `id` CHAR(36) NOT NULL,
    `paper_id` CHAR(36) NOT NULL,
    `question_id` CHAR(36) NOT NULL,
    `position` INTEGER NOT NULL,
    `score` DECIMAL(8, 2) NOT NULL,

    INDEX `exam_questions_question_id_idx`(`question_id`),
    UNIQUE INDEX `exam_questions_paper_id_question_id_key`(`paper_id`, `question_id`),
    UNIQUE INDEX `exam_questions_paper_id_position_key`(`paper_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exam_sessions` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `paper_id` CHAR(36) NOT NULL,
    `title` VARCHAR(100) NOT NULL,
    `duration_minutes` INTEGER NOT NULL,
    `max_score` DECIMAL(8, 2) NOT NULL,
    `objective_score` DECIMAL(8, 2) NOT NULL DEFAULT 0,
    `subjective_score` DECIMAL(8, 2) NOT NULL DEFAULT 0,
    `final_score` DECIMAL(8, 2) NOT NULL DEFAULT 0,
    `status` ENUM('IN_PROGRESS', 'PARTIALLY_GRADED', 'GRADED') NOT NULL DEFAULT 'IN_PROGRESS',
    `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deadline_at` DATETIME(3) NOT NULL,
    `submitted_at` DATETIME(3) NULL,
    `auto_submitted` BOOLEAN NOT NULL DEFAULT false,
    `last_saved_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `exam_sessions_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `exam_sessions_status_deadline_at_idx`(`status`, `deadline_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exam_session_questions` (
    `id` CHAR(36) NOT NULL,
    `session_id` CHAR(36) NOT NULL,
    `question_id` CHAR(36) NULL,
    `position` INTEGER NOT NULL,
    `score` DECIMAL(8, 2) NOT NULL,
    `snapshot` JSON NOT NULL,

    INDEX `exam_session_questions_question_id_idx`(`question_id`),
    UNIQUE INDEX `exam_session_questions_session_id_position_key`(`session_id`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exam_answers` (
    `id` CHAR(36) NOT NULL,
    `session_id` CHAR(36) NOT NULL,
    `item_id` CHAR(36) NOT NULL,
    `selected_answer` JSON NULL,
    `marked_for_review` BOOLEAN NOT NULL DEFAULT false,
    `is_correct` BOOLEAN NULL,
    `awarded_score` DECIMAL(8, 2) NULL,
    `graded_at` DATETIME(3) NULL,
    `grading_comment` VARCHAR(500) NULL,
    `saved_at` DATETIME(3) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `exam_answers_item_id_key`(`item_id`),
    INDEX `exam_answers_session_id_idx`(`session_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `subjects` ADD CONSTRAINT `subjects_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chapters` ADD CONSTRAINT `chapters_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chapters` ADD CONSTRAINT `chapters_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `chapters` ADD CONSTRAINT `chapters_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `chapters`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `knowledge_points` ADD CONSTRAINT `knowledge_points_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `knowledge_points` ADD CONSTRAINT `knowledge_points_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `knowledge_points` ADD CONSTRAINT `knowledge_points_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tags` ADD CONSTRAINT `tags_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questions` ADD CONSTRAINT `questions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questions` ADD CONSTRAINT `questions_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `questions` ADD CONSTRAINT `questions_chapter_id_fkey` FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_options` ADD CONSTRAINT `question_options_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_knowledge_points` ADD CONSTRAINT `question_knowledge_points_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_knowledge_points` ADD CONSTRAINT `question_knowledge_points_knowledge_point_id_fkey` FOREIGN KEY (`knowledge_point_id`) REFERENCES `knowledge_points`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_tags` ADD CONSTRAINT `question_tags_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `question_tags` ADD CONSTRAINT `question_tags_tag_id_fkey` FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_sessions` ADD CONSTRAINT `practice_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_sessions` ADD CONSTRAINT `practice_sessions_subject_id_fkey` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_session_items` ADD CONSTRAINT `practice_session_items_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `practice_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_session_items` ADD CONSTRAINT `practice_session_items_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_records` ADD CONSTRAINT `practice_records_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_records` ADD CONSTRAINT `practice_records_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `practice_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_records` ADD CONSTRAINT `practice_records_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `practice_session_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `practice_records` ADD CONSTRAINT `practice_records_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wrong_questions` ADD CONSTRAINT `wrong_questions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wrong_questions` ADD CONSTRAINT `wrong_questions_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `feedback_settings` ADD CONSTRAINT `feedback_settings_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_feedback_sounds` ADD CONSTRAINT `user_feedback_sounds_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_feedback_sounds` ADD CONSTRAINT `user_feedback_sounds_file_id_fkey` FOREIGN KEY (`file_id`) REFERENCES `uploaded_files`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_papers` ADD CONSTRAINT `exam_papers_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_questions` ADD CONSTRAINT `exam_questions_paper_id_fkey` FOREIGN KEY (`paper_id`) REFERENCES `exam_papers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_questions` ADD CONSTRAINT `exam_questions_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_sessions` ADD CONSTRAINT `exam_sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_sessions` ADD CONSTRAINT `exam_sessions_paper_id_fkey` FOREIGN KEY (`paper_id`) REFERENCES `exam_papers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_session_questions` ADD CONSTRAINT `exam_session_questions_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `exam_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_session_questions` ADD CONSTRAINT `exam_session_questions_question_id_fkey` FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_answers` ADD CONSTRAINT `exam_answers_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `exam_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `exam_answers` ADD CONSTRAINT `exam_answers_item_id_fkey` FOREIGN KEY (`item_id`) REFERENCES `exam_session_questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
