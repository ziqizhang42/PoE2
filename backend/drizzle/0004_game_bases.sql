ALTER TABLE "games" DROP CONSTRAINT "games_rated_is_standard";--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "base" text DEFAULT '2' NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_base_written_form" CHECK ("games"."base" ~ '^([1-3]([.][0-9]?[1-9])?|4|sqrt2|plastic|phi|silver|e|pi)$');--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_rated_is_standard" CHECK (not "games"."rated" or ("games"."board_size" = 7 and "games"."handicap_half_points" = 11 and "games"."base" = '2'));