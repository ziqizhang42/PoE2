ALTER TABLE "games" DROP CONSTRAINT "games_rated_is_standard";--> statement-breakpoint
ALTER TABLE "rating_events" DROP CONSTRAINT "rating_events_score_is_a_result";--> statement-breakpoint
ALTER TABLE "games" ALTER COLUMN "handicap_half_points" SET DEFAULT 14;--> statement-breakpoint
ALTER TABLE "rating_events" ALTER COLUMN "score" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_rated_is_standard" CHECK (not "games"."rated" or ("games"."board_size" = 7 and "games"."handicap_half_points" in (11, 14) and "games"."base" = '2'));--> statement-breakpoint
ALTER TABLE "rating_events" ADD CONSTRAINT "rating_events_score_is_a_result" CHECK ("rating_events"."score" in (0, 0.5, 1));