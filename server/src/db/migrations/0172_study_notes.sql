CREATE TABLE "study_notebook_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"notebook_id" integer NOT NULL,
	"annotation_id" integer,
	"note_id" integer,
	"sort_position" integer DEFAULT 0 NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_notebook_entries_one_target_chk" CHECK (("study_notebook_entries"."annotation_id" is null) <> ("study_notebook_entries"."note_id" is null))
);
--> statement-breakpoint
CREATE TABLE "study_notebooks" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"client_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" varchar(2000) DEFAULT '' NOT NULL,
	"sort_position" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "study_notebooks_version_positive_chk" CHECK ("study_notebooks"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "study_notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"client_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" varchar(300) DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"book_id" integer,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "study_notes_body_length_chk" CHECK (char_length("study_notes"."body") <= 50000),
	CONSTRAINT "study_notes_version_positive_chk" CHECK ("study_notes"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "study_tag_links" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"tag_id" integer NOT NULL,
	"annotation_id" integer,
	"note_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "study_tag_links_one_target_chk" CHECK (("study_tag_links"."annotation_id" is null) <> ("study_tag_links"."note_id" is null))
);
--> statement-breakpoint
CREATE TABLE "study_tags" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"name" varchar(60) NOT NULL,
	"normalized_name" varchar(60) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "study_notebook_entries" ADD CONSTRAINT "study_notebook_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_notebook_entries" ADD CONSTRAINT "study_notebook_entries_notebook_id_study_notebooks_id_fk" FOREIGN KEY ("notebook_id") REFERENCES "public"."study_notebooks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_notebook_entries" ADD CONSTRAINT "study_notebook_entries_annotation_id_annotations_id_fk" FOREIGN KEY ("annotation_id") REFERENCES "public"."annotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_notebook_entries" ADD CONSTRAINT "study_notebook_entries_note_id_study_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."study_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_notebooks" ADD CONSTRAINT "study_notebooks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_notes" ADD CONSTRAINT "study_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_notes" ADD CONSTRAINT "study_notes_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_tag_links" ADD CONSTRAINT "study_tag_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_tag_links" ADD CONSTRAINT "study_tag_links_tag_id_study_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."study_tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_tag_links" ADD CONSTRAINT "study_tag_links_annotation_id_annotations_id_fk" FOREIGN KEY ("annotation_id") REFERENCES "public"."annotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_tag_links" ADD CONSTRAINT "study_tag_links_note_id_study_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."study_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_tags" ADD CONSTRAINT "study_tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "study_notebook_entries_annotation_uidx" ON "study_notebook_entries" USING btree ("notebook_id","annotation_id") WHERE "study_notebook_entries"."annotation_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "study_notebook_entries_note_uidx" ON "study_notebook_entries" USING btree ("notebook_id","note_id") WHERE "study_notebook_entries"."note_id" is not null;--> statement-breakpoint
CREATE INDEX "study_notebook_entries_order_idx" ON "study_notebook_entries" USING btree ("notebook_id","sort_position","id");--> statement-breakpoint
CREATE INDEX "study_notebook_entries_annotation_idx" ON "study_notebook_entries" USING btree ("annotation_id");--> statement-breakpoint
CREATE INDEX "study_notebook_entries_note_idx" ON "study_notebook_entries" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "study_notebook_entries_user_idx" ON "study_notebook_entries" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "study_notebooks_user_client_id_uidx" ON "study_notebooks" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "study_notebooks_user_order_idx" ON "study_notebooks" USING btree ("user_id","sort_position","id");--> statement-breakpoint
CREATE INDEX "study_notebooks_user_updated_idx" ON "study_notebooks" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "study_notes_user_client_id_uidx" ON "study_notes" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "study_notes_user_updated_idx" ON "study_notes" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "study_notes_book_id_idx" ON "study_notes" USING btree ("book_id");--> statement-breakpoint
CREATE INDEX "study_notes_title_trgm" ON "study_notes" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "study_notes_body_trgm" ON "study_notes" USING gin ("body" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "study_tag_links_annotation_uidx" ON "study_tag_links" USING btree ("tag_id","annotation_id") WHERE "study_tag_links"."annotation_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "study_tag_links_note_uidx" ON "study_tag_links" USING btree ("tag_id","note_id") WHERE "study_tag_links"."note_id" is not null;--> statement-breakpoint
CREATE INDEX "study_tag_links_annotation_idx" ON "study_tag_links" USING btree ("annotation_id");--> statement-breakpoint
CREATE INDEX "study_tag_links_note_idx" ON "study_tag_links" USING btree ("note_id");--> statement-breakpoint
CREATE INDEX "study_tag_links_user_idx" ON "study_tag_links" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "study_tags_user_name_uidx" ON "study_tags" USING btree ("user_id","normalized_name");