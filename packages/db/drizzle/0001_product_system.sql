create table if not exists projects (
  id text primary key,
  name text not null,
  world_bible text not null default '',
  style_bible text not null default '',
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create table if not exists packs (
  id text primary key,
  project_id text not null references projects(id) on delete cascade,
  status text not null check (status in ('draft', 'validated', 'approved', 'exported')),
  brief jsonb not null,
  pack jsonb not null,
  validation_report jsonb,
  simulation_summary jsonb,
  approved_at timestamptz,
  exported_at timestamptz,
  updated_at timestamptz not null
);

create table if not exists pack_versions (
  id text primary key,
  pack_id text not null references packs(id) on delete cascade,
  version integer not null,
  reason text not null,
  pack jsonb not null,
  created_at timestamptz not null
);

create table if not exists runs (
  id text primary key,
  type text not null check (type in ('generation', 'validation', 'simulation', 'export')),
  status text not null check (status in ('queued', 'running', 'succeeded', 'failed')),
  pack_id text,
  progress integer not null check (progress >= 0 and progress <= 100),
  detail text not null,
  created_at timestamptz not null,
  finished_at timestamptz,
  error text
);

create table if not exists exports (
  id text primary key,
  pack_id text not null references packs(id) on delete cascade,
  filename text not null,
  content_type text not null,
  bytes_base64 text not null,
  storage_key text not null,
  manifest jsonb not null,
  created_at timestamptz not null
);

create table if not exists approvals (
  id text primary key,
  pack_id text not null references packs(id) on delete cascade,
  checklist jsonb not null,
  comment text not null,
  approved_at timestamptz not null
);

create table if not exists audit_events (
  id text primary key,
  type text not null,
  entity_id text,
  summary text not null,
  created_at timestamptz not null
);

create index if not exists packs_project_id_idx on packs(project_id);
create index if not exists runs_pack_id_idx on runs(pack_id);
create index if not exists exports_pack_id_idx on exports(pack_id);
create index if not exists audit_events_created_at_idx on audit_events(created_at desc);
