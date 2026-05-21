create table if not exists generation_traces (
  id text primary key,
  run_id text not null references runs(id) on delete cascade,
  body jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create unique index if not exists generation_traces_run_id_idx on generation_traces(run_id);
