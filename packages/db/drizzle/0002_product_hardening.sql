create extension if not exists vector;

create table if not exists content_entities (
  id text primary key,
  pack_id text not null references packs(id) on delete cascade,
  kind text not null check (kind in ('crisis', 'node', 'edge', 'activity', 'prop', 'clue', 'claim', 'finale', 'recap', 'story_badge')),
  semantic_id text not null,
  body jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique(pack_id, kind, semantic_id)
);

create table if not exists graph_edges (
  id text primary key,
  pack_id text not null references packs(id) on delete cascade,
  from_node_id text not null,
  to_node_id text not null,
  condition text,
  body jsonb not null default '{}'::jsonb,
  created_at timestamptz not null
);

create table if not exists generation_checkpoints (
  id text primary key,
  run_id text not null references runs(id) on delete cascade,
  node_name text not null,
  state jsonb not null,
  created_at timestamptz not null,
  unique(run_id, node_name)
);

create table if not exists prompt_workflow_versions (
  id text primary key,
  registry_version text not null,
  workflow_version text not null,
  provider text not null,
  model text not null,
  body jsonb not null,
  created_at timestamptz not null
);

create table if not exists pack_embeddings (
  id text primary key,
  pack_id text not null references packs(id) on delete cascade,
  entity_id text,
  embedding vector(768),
  source_text text not null,
  created_at timestamptz not null
);

create index if not exists content_entities_pack_kind_idx on content_entities(pack_id, kind);
create index if not exists graph_edges_pack_idx on graph_edges(pack_id);
create index if not exists generation_checkpoints_run_idx on generation_checkpoints(run_id);
create index if not exists prompt_workflow_versions_registry_idx on prompt_workflow_versions(registry_version);
create index if not exists pack_embeddings_pack_idx on pack_embeddings(pack_id);
