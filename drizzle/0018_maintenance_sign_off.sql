ALTER TABLE "maintenance_events" ADD COLUMN "review_requested_by" uuid;--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD COLUMN "review_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD COLUMN "approved_by" uuid;--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD CONSTRAINT "maintenance_events_review_requested_by_users_id_fk" FOREIGN KEY ("review_requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_events" ADD CONSTRAINT "maintenance_events_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Jobs already in review keep who sent them there, until now read from the audit log.
-- The status is compared as text: on a fresh database every migration runs in one transaction,
-- and Postgres refuses an enum value added in that same transaction.
UPDATE "maintenance_events" AS m SET "review_requested_by" = a."actor_user_id", "review_requested_at" = a."created_at"
FROM (
  SELECT DISTINCT ON ("entity_id") "entity_id", "actor_user_id", "created_at" FROM "audit_log"
  WHERE "entity_type" = 'maintenance' AND "action" = 'maintenance.status' AND "after"->>'status' = 'review'
  ORDER BY "entity_id", "created_at" DESC
) AS a
WHERE m."status"::text = 'review' AND a."entity_id" = m."id";
