ALTER TABLE "flights" ADD COLUMN "pilot_user_id" uuid;--> statement-breakpoint
ALTER TABLE "flights" ADD COLUMN "passengers" integer;--> statement-breakpoint
ALTER TABLE "flights" ADD COLUMN "fbo_name" text;--> statement-breakpoint
ALTER TABLE "flights" ADD COLUMN "fbo_address" text;--> statement-breakpoint
ALTER TABLE "flights" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "flights" ADD CONSTRAINT "flights_pilot_user_id_users_id_fk" FOREIGN KEY ("pilot_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "flights_pilot_departs_idx" ON "flights" USING btree ("pilot_user_id","departs_at");