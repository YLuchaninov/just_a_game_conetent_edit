# AIDP adapters

Adapters are thin routers for AI tools. They are not canonical runtime truth.

Install one router by default. Use multiple routers only intentionally.

If a target file already exists, do not overwrite blindly. Merge manually and keep the file thin.

Every router should say:

- if `.aidp/` exists, AIDP is active;
- canonical truth lives in `.aidp/*`;
- read `.aidp/AGENTS.md`, `.aidp/os.yaml`, `.aidp/work.md`, `.aidp/routes.md`;
- lifecycle mode is not enough;
- normal mode requires a work route;
- Plan Mode / Spec Kit / external specs are optional aids, not AIDP replacements;
- monitor blocks must not be placed in routers.


## Managed router blocks

Router presets may use:

```text
<!-- aidp-router:start -->
managed AIDP router text
<!-- aidp-router:end -->
```

During updates, refresh only the managed block. Preserve useful operator/project text outside the block and move durable truth into the correct `.aidp/*` owner file when needed.
