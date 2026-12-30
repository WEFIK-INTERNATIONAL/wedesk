CREATE TABLE "computers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid,
	"key" text NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"system" text DEFAULT 'windows' NOT NULL,
	"version" text NOT NULL,
	"printers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"bw" text,
	"color" text,
	"auto" boolean DEFAULT false NOT NULL,
	"slip" boolean DEFAULT false NOT NULL,
	"test" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "computers_shopId_unique" UNIQUE("shop_id"),
	CONSTRAINT "computers_key_unique" UNIQUE("key"),
	CONSTRAINT "computers_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "computers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "print_state" text;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "print_note" text;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "print_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "computers" ADD CONSTRAINT "computers_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_print" ON "files" USING btree ("shop_id") WHERE print_state in ('waiting', 'printing', 'stopping');