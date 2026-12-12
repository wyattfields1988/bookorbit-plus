CREATE TABLE "highlight_palettes" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"client_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"sort_position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "highlight_palettes_version_positive_chk" CHECK ("highlight_palettes"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "highlight_styles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"palette_id" integer NOT NULL,
	"client_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(100) NOT NULL,
	"definition" jsonb NOT NULL,
	"fallback_color" varchar(20) NOT NULL,
	"fallback_style" varchar(20) NOT NULL,
	"is_favorite" boolean DEFAULT false NOT NULL,
	"shortcut" smallint,
	"sort_position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "highlight_styles_shortcut_range_chk" CHECK ("highlight_styles"."shortcut" is null or "highlight_styles"."shortcut" between 1 and 9),
	CONSTRAINT "highlight_styles_fallback_style_chk" CHECK ("highlight_styles"."fallback_style" in ('highlight', 'underline', 'strikethrough', 'squiggly', 'invert')),
	CONSTRAINT "highlight_styles_version_positive_chk" CHECK ("highlight_styles"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "annotations" ADD COLUMN "style_id" integer;--> statement-breakpoint
ALTER TABLE "annotations" ADD COLUMN "client_id" uuid;--> statement-breakpoint
ALTER TABLE "highlight_palettes" ADD CONSTRAINT "highlight_palettes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "highlight_styles" ADD CONSTRAINT "highlight_styles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "highlight_styles" ADD CONSTRAINT "highlight_styles_palette_id_highlight_palettes_id_fk" FOREIGN KEY ("palette_id") REFERENCES "public"."highlight_palettes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "highlight_palettes_user_client_id_uidx" ON "highlight_palettes" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "highlight_palettes_user_order_idx" ON "highlight_palettes" USING btree ("user_id","sort_position","id");--> statement-breakpoint
CREATE INDEX "highlight_palettes_user_updated_idx" ON "highlight_palettes" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "highlight_styles_user_client_id_uidx" ON "highlight_styles" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "highlight_styles_user_shortcut_uidx" ON "highlight_styles" USING btree ("user_id","shortcut") WHERE "highlight_styles"."shortcut" is not null;--> statement-breakpoint
CREATE INDEX "highlight_styles_palette_order_idx" ON "highlight_styles" USING btree ("palette_id","sort_position","id");--> statement-breakpoint
CREATE INDEX "highlight_styles_user_updated_idx" ON "highlight_styles" USING btree ("user_id","updated_at");--> statement-breakpoint
ALTER TABLE "annotations" ADD CONSTRAINT "annotations_style_id_highlight_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."highlight_styles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "annotations_style_id_idx" ON "annotations" USING btree ("style_id") WHERE "annotations"."style_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "annotations_user_client_id_uidx" ON "annotations" USING btree ("user_id","client_id") WHERE "annotations"."client_id" is not null;