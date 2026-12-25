CREATE TYPE "public"."storage_provider" AS ENUM('local', 's3');--> statement-breakpoint
CREATE TYPE "public"."storage_tier" AS ENUM('hot', 'warm', 'cold', 'archive');--> statement-breakpoint
CREATE TABLE "storage_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"provider" "storage_provider" NOT NULL,
	"tier" "storage_tier" NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"config" jsonb NOT NULL,
	"credentials_enc" text,
	"cost_per_gb_month" numeric(10, 4) DEFAULT '0' NOT NULL,
	"capacity_bytes" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "storage_locations_single_primary_idx" ON "storage_locations" USING btree ("is_primary") WHERE is_primary = true;