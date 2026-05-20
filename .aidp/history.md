# AIDP History

This file owns completed and archived work.

Do not store active work here. Active work belongs in `.aidp/work.md`.

No work is archived yet. SETUP-001 is ready for operator review in `.aidp/work.md`; archive it here only after review/acceptance.

<!-- aidp-monitor:start aidp_history_index v1 -->
```yaml
aidp_history_index:
  schema: 1
  projection_status: current
  summary:
    total_archived: 0
    total_superseded: 0
    recent_limit: 50
  recent_entries: []
  lesson_candidates: []
  superseded_entries: []
  cancelled_entries: []
```
<!-- aidp-monitor:end -->

## History Rules

- Archive only completed/cancelled/superseded work.
- Do not archive active or review-pending work.
- Do not silently rewrite old history.
- If old history was wrong, supersede or correct explicitly.
- `aidp_history_index` indexes history entries; it is not a separate history.
