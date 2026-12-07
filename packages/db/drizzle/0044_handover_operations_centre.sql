-- Operational handovers are tenant- and property-scoped. Publication and
-- action completion are intentionally separate lifecycles.
CREATE TYPE "handover_publication_status" AS ENUM ('draft','published','archived');
CREATE TYPE "handover_action_status" AS ENUM ('open','in_progress','completed','cancelled');

CREATE TABLE "handovers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
  "property_id" uuid NOT NULL,
  "title" text NOT NULL,
  "department" text,
  "shift" text NOT NULL,
  "handover_at" timestamptz NOT NULL,
  "status" "handover_publication_status" DEFAULT 'draft' NOT NULL,
  "priority" text DEFAULT 'normal' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "key_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "author_tenant_user_id" uuid NOT NULL,
  "published_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "handovers_tenant_property_fk" FOREIGN KEY ("tenant_id","property_id") REFERENCES "hospitality_properties"("tenant_id","id"),
  CONSTRAINT "handovers_tenant_author_fk" FOREIGN KEY ("tenant_id","author_tenant_user_id") REFERENCES "tenant_users"("tenant_id","id")
);
CREATE UNIQUE INDEX "handovers_tenant_id_id_ux" ON "handovers" ("tenant_id","id");
CREATE INDEX "handovers_tenant_property_handover_at_idx" ON "handovers" ("tenant_id","property_id","handover_at");
CREATE INDEX "handovers_tenant_status_handover_at_idx" ON "handovers" ("tenant_id","status","handover_at");
CREATE INDEX "handovers_search_idx" ON "handovers" USING gin (to_tsvector('simple', coalesce("title", '') || ' ' || coalesce("notes", '') || ' ' || coalesce("department", '') || ' ' || coalesce("shift", '')));

CREATE TABLE "handover_actions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
  "handover_id" uuid NOT NULL,
  "title" text NOT NULL,
  "status" "handover_action_status" DEFAULT 'open' NOT NULL,
  "priority" text DEFAULT 'normal' NOT NULL,
  "due_at" timestamptz,
  "assigned_to_tenant_user_id" uuid,
  "carried_forward_from_id" uuid,
  "completed_at" timestamptz,
  "completed_by_tenant_user_id" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "handover_actions_tenant_handover_fk" FOREIGN KEY ("tenant_id","handover_id") REFERENCES "handovers"("tenant_id","id") ON DELETE cascade,
  CONSTRAINT "handover_actions_tenant_assignee_fk" FOREIGN KEY ("tenant_id","assigned_to_tenant_user_id") REFERENCES "tenant_users"("tenant_id","id"),
  CONSTRAINT "handover_actions_tenant_completer_fk" FOREIGN KEY ("tenant_id","completed_by_tenant_user_id") REFERENCES "tenant_users"("tenant_id","id")
);
CREATE UNIQUE INDEX "handover_actions_tenant_id_id_ux" ON "handover_actions" ("tenant_id","id");
CREATE INDEX "handover_actions_tenant_handover_status_idx" ON "handover_actions" ("tenant_id","handover_id","status");
CREATE UNIQUE INDEX "handover_actions_carry_forward_ux" ON "handover_actions" ("tenant_id","carried_forward_from_id") WHERE "carried_forward_from_id" IS NOT NULL;

CREATE TABLE "handover_acknowledgements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
  "handover_id" uuid NOT NULL,
  "tenant_user_id" uuid NOT NULL,
  "acknowledged_at" timestamptz DEFAULT now() NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "handover_acknowledgements_tenant_handover_fk" FOREIGN KEY ("tenant_id","handover_id") REFERENCES "handovers"("tenant_id","id") ON DELETE cascade,
  CONSTRAINT "handover_acknowledgements_tenant_user_fk" FOREIGN KEY ("tenant_id","tenant_user_id") REFERENCES "tenant_users"("tenant_id","id")
);
CREATE UNIQUE INDEX "handover_acknowledgements_handover_user_ux" ON "handover_acknowledgements" ("tenant_id","handover_id","tenant_user_id");
