-- Property compliance planner records and immutable completion evidence.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
ALTER TYPE compliance_source_module ADD VALUE IF NOT EXISTS 'property_check';

CREATE TABLE compliance_planner_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 property_id uuid NOT NULL,
 obligation_id uuid NOT NULL,
 first_due_on date NOT NULL,
 frequency text NOT NULL CHECK (frequency IN ('weekly','monthly','quarterly','six_monthly','yearly')),
 responsible text,
 evidence_policy text NOT NULL DEFAULT 'either' CHECK (evidence_policy IN ('signed','document','either','both')),
 archived_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT compliance_planner_items_property_fk FOREIGN KEY (tenant_id,property_id) REFERENCES hospitality_properties(tenant_id,id),
 CONSTRAINT compliance_planner_items_obligation_fk FOREIGN KEY (tenant_id,obligation_id) REFERENCES compliance_obligations(tenant_id,id),
 UNIQUE (tenant_id,id),
 UNIQUE (tenant_id,id,property_id),
 UNIQUE (tenant_id,obligation_id)
);
CREATE INDEX compliance_planner_items_property_idx ON compliance_planner_items(tenant_id,property_id);

CREATE TABLE compliance_planner_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 item_id uuid NOT NULL,
 property_id uuid NOT NULL,
 due_on date NOT NULL,
 completed_at timestamptz NOT NULL DEFAULT now(),
 actor_name text NOT NULL,
 actor_user_id text,
 notes text,
 signed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT compliance_planner_records_item_fk FOREIGN KEY (tenant_id,item_id,property_id) REFERENCES compliance_planner_items(tenant_id,id,property_id),
 UNIQUE (tenant_id,id),
 UNIQUE (tenant_id,id,property_id),
 UNIQUE (tenant_id,item_id,due_on)
);

CREATE TABLE compliance_planner_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 record_id uuid NOT NULL,
 property_id uuid NOT NULL,
 attachment_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT compliance_planner_evidence_record_fk FOREIGN KEY (tenant_id,record_id,property_id) REFERENCES compliance_planner_records(tenant_id,id,property_id),
 CONSTRAINT compliance_planner_evidence_attachment_fk FOREIGN KEY (tenant_id,attachment_id) REFERENCES attachments(tenant_id,id),
 UNIQUE (tenant_id,record_id,attachment_id)
);
CREATE INDEX compliance_planner_evidence_attachment_idx ON compliance_planner_evidence(tenant_id,attachment_id);

CREATE TABLE compliance_planner_schedule_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 item_id uuid NOT NULL, property_id uuid NOT NULL, first_due_on date NOT NULL, until_on date,
 frequency text NOT NULL CHECK (frequency IN ('weekly','monthly','quarterly','six_monthly','yearly')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT compliance_planner_schedule_versions_item_fk FOREIGN KEY (tenant_id,item_id,property_id)
   REFERENCES compliance_planner_items(tenant_id,id,property_id),
 CONSTRAINT compliance_planner_schedule_versions_range_ck CHECK (until_on IS NULL OR until_on >= first_due_on),
 UNIQUE (tenant_id,item_id,first_due_on)
);
