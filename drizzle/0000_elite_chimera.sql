CREATE TYPE "public"."division" AS ENUM('BAR', 'DAPUR', 'WAITERS', 'KASIR', 'MULTI');--> statement-breakpoint
CREATE TYPE "public"."shift_code" AS ENUM('PAGI', 'MIDDLE', 'MALAM', 'OFF');--> statement-breakpoint
CREATE TABLE "daily_stock_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"log_date" date NOT NULL,
	"opening_freezer_qty" integer DEFAULT 0 NOT NULL,
	"restock_qty" integer DEFAULT 0 NOT NULL,
	"cooked_qty" integer DEFAULT 0 NOT NULL,
	"sold_qty" integer DEFAULT 0 NOT NULL,
	"waste_qty" integer DEFAULT 0 NOT NULL,
	"actual_leftover_qty" integer,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"primary_division" "division" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"unit" text DEFAULT 'pcs' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "inventory_items_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "shift_schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"shift_code" "shift_code" NOT NULL,
	"assigned_division" "division",
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "shift_types" (
	"code" "shift_code" PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"start_time" time,
	"end_time" time,
	"color_hex" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weekly_shift_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"shift_code" "shift_code" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "daily_stock_logs" ADD CONSTRAINT "daily_stock_logs_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_schedules" ADD CONSTRAINT "shift_schedules_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_schedules" ADD CONSTRAINT "shift_schedules_shift_code_shift_types_code_fk" FOREIGN KEY ("shift_code") REFERENCES "public"."shift_types"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_shift_templates" ADD CONSTRAINT "weekly_shift_templates_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_shift_templates" ADD CONSTRAINT "weekly_shift_templates_shift_code_shift_types_code_fk" FOREIGN KEY ("shift_code") REFERENCES "public"."shift_types"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "daily_stock_logs_item_date_uidx" ON "daily_stock_logs" USING btree ("item_id","log_date");--> statement-breakpoint
CREATE UNIQUE INDEX "shift_schedules_emp_date_uidx" ON "shift_schedules" USING btree ("employee_id","work_date");--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_shift_templates_emp_dow_uidx" ON "weekly_shift_templates" USING btree ("employee_id","day_of_week");