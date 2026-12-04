ALTER TABLE "game_moves" DROP CONSTRAINT "game_moves_ply_range";--> statement-breakpoint
ALTER TABLE "game_moves" DROP CONSTRAINT "game_moves_row_range";--> statement-breakpoint
ALTER TABLE "game_moves" DROP CONSTRAINT "game_moves_col_range";--> statement-breakpoint
ALTER TABLE "games" DROP CONSTRAINT "games_outcome_matches_status";--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "board_size" smallint DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "handicap_half_points" smallint DEFAULT 11 NOT NULL;--> statement-breakpoint
ALTER TABLE "game_moves" ADD CONSTRAINT "game_moves_ply_range" CHECK ("game_moves"."ply" >= 0 and "game_moves"."ply" < 121);--> statement-breakpoint
ALTER TABLE "game_moves" ADD CONSTRAINT "game_moves_row_range" CHECK ("game_moves"."row" >= 0 and "game_moves"."row" < 11);--> statement-breakpoint
ALTER TABLE "game_moves" ADD CONSTRAINT "game_moves_col_range" CHECK ("game_moves"."col" >= 0 and "game_moves"."col" < 11);--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_only_a_full_board_draws" CHECK ("games"."winner" is not null or "games"."outcome_reason" is null or "games"."outcome_reason" = 'board_full');--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_board_size_range" CHECK ("games"."board_size" between 3 and 11 and mod("games"."board_size", 2) = 1);--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_handicap_range" CHECK ("games"."handicap_half_points" between 0 and 40);--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_rated_is_standard" CHECK (not "games"."rated" or ("games"."board_size" = 7 and "games"."handicap_half_points" = 11));--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_outcome_matches_status" CHECK (("games"."status" = 'finished') = ("games"."finished_at" is not null and "games"."outcome_reason" is not null and ("games"."winner" is not null or "games"."outcome_reason" = 'board_full')));