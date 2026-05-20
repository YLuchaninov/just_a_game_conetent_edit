# Frontier Forge — стандарт документации, политика комментариев и docs governance

**Версия:** 0.1  
**Дата:** 2026-05-19  
**Статус:** обязательный baseline для разработки  
**Проект:** Frontier Forge — контент-генератор / graph editor / validator / simulator для adventure-room content packs  
**Аудитория:** инженеры, AI/LLM-инженеры, content designers, QA, DevOps/SRE, technical leads, product owner, будущие контрибьюторы  
**Связанные документы:**

- `Frontier Forge — инженерный blueprint контент-генератора приключений`
- `Frontier Forge — инженерные стандарты, архитектурный style guide и quality gates`

---

## 0. Назначение документа

Этот документ определяет, **какую документацию вести в проекте, где она должна жить, кто за неё отвечает, как её ревьюить, когда обновлять и как писать комментарии в коде**.

Цель — не плодить документы ради документов. Цель — сделать так, чтобы Frontier Forge можно было развивать годами без потери контекста: Node.js / TypeScript / LangChain / LangGraph / PostgreSQL / graph editor / AI workflows / content schemas / validation / export.

Документация должна предотвращать следующие проблемы:

1. Новый инженер не понимает, как устроен генератор.
2. Content designer не понимает схемы, графы, валидаторы и ошибки.
3. AI workflow превращается в prompt spaghetti без публичного контракта.
4. Архитектурные решения остаются в чатах, комментариях или памяти команды.
5. API ведёт себя не так, как описано.
6. База данных меняется без migration notes.
7. Комментарии в коде устаревают, дублируют код, вводят в заблуждение или написаны на разных языках.
8. Сгенерированный контент не имеет traceability: кто сгенерировал, чем, почему, как проверялся.
9. Диаграммы расходятся с кодом.
10. Релиз невозможно объяснить пользователю или инженеру.

Главное правило:

```txt
Documentation is part of the product, not an afterthought.
```

Если фичу невозможно объяснить, проверить и эксплуатировать по документации, фича не готова.

---

## 1. Внешний baseline

Frontier Forge использует современные публичные практики как baseline.

| Источник | Что берём в проект |
|---|---|
| Diátaxis | Делить документацию по потребности читателя: tutorials, how-to, reference, explanation. |
| Google Developer Documentation Style Guide | Ясный стиль для developer documentation, активный залог, краткость, API reference comments. |
| Microsoft Writing Style Guide | Простая, понятная, user-centered техническая коммуникация. |
| GitLab Documentation Style Guide | Документация как single source of truth, единая структура страниц, docs linting. |
| ADR practice | Важные решения фиксируются с контекстом, альтернативами и последствиями. |
| OpenAPI Specification | HTTP API описывается machine-readable контрактом. |
| TSDoc | Публичные TypeScript API документируются стандартизированными doc comments. |
| Mermaid | Диаграммы архитектуры и процессов желательно хранить как текст в репозитории. |

Правило проекта:

```txt
Внешние гайды — рекомендательные. Этот документ — обязательный для Frontier Forge.
```

---

## 2. Базовые принципы документации

### 2.1. Non-negotiable правила

| Правило | Требование |
|---|---|
| Docs as code | Вся долговечная документация хранится в репозитории. Исключения явно помечаются как временные. |
| Comments in English | Все комментарии в исходном коде, TSDoc/JSDoc, TODO/FIXME, SQL comments и generated API docs — только на английском. |
| Русский разрешён в продуктовых docs | Product strategy, game design notes и user-facing RU docs могут быть на русском, если аудитория русскоязычная. |
| Single source of truth | У каждого факта должно быть одно каноническое место. Остальные документы ссылаются на него. |
| No undocumented public contract | Public API, exported modules, schemas, migrations и workflow nodes требуют документации. |
| No stale docs by design | У каждого документа есть owner, status и review trigger. |
| Docs go through PR | Документация ревьюится как код. |
| Searchable docs | Использовать предсказуемые имена файлов, заголовки, tags и glossary terms. |
| Validated docs | API docs, схемы, примеры, ссылки и диаграммы должны проверяться в CI, где возможно. |
| Comments are not architecture docs | Архитектура, решения и бизнес-правила не должны прятаться в комментариях. Для этого есть docs и ADR. |

### 2.2. Что считается хорошей документацией

Хороший документ отвечает:

```txt
Для кого это?
Какую проблему решает?
Что является текущей правдой?
Что недавно изменилось?
Какие решения здесь зафиксированы?
Какие примеры подтверждают поведение?
Что читатель должен сделать дальше?
```

Плохой документ:

- смешивает tutorial, reference и rationale в одну кашу;
- повторяет код без объяснения смысла;
- описывает старое поведение без статуса `Deprecated` или `Archived`;
- не имеет owner;
- не содержит примеров;
- использует расплывчатые слова: “как-то”, “примерно”, “наверное”, “может быть” там, где нужен контракт;
- содержит диаграмму, которую нельзя связать с кодом;
- содержит комментарии в коде на русском;
- документирует внутренние детали вместо публичного поведения.

---

## 3. Типы документации

Frontier Forge использует Diátaxis-inspired структуру.

| Тип | Цель | Вопрос читателя | Примеры |
|---|---|---|---|
| Tutorial | Научить через первый успешный результат. | “Как мне освоиться?” | Create first content pack, run first validation. |
| How-to guide | Решить конкретную задачу. | “Как сделать X?” | Add LangGraph node, export pack, add schema field. |
| Reference | Дать точный контракт. | “Какой точный формат?” | API reference, schema reference, DB tables, event types. |
| Explanation | Объяснить почему система устроена так. | “Почему так?” | Architecture overview, generation pipeline rationale. |
| ADR | Зафиксировать решение. | “Почему выбрали это?” | PostgreSQL over MongoDB, React Flow, LangGraph. |
| Runbook | Помочь эксплуатировать/чинить систему. | “Что делать, если сломалось?” | Stuck queue, failed export, DB rollback. |
| Checklist | Проверить готовность. | “Это точно готово?” | Release checklist, feature docs checklist. |

Правило:

```txt
Не смешивать разные типы документации в одной странице, если это не overview-страница со ссылками.
```

---

## 4. Обязательная карта документации

### 4.1. Документы уровня репозитория

Минимальная структура:

```txt
README.md
CONTRIBUTING.md
CODE_OF_CONDUCT.md
SECURITY.md
CHANGELOG.md
docs/
  INDEX.md
  GLOSSARY.md
  DOCUMENTATION_STANDARD.md
  ARCHITECTURE/
  ADR/
  API/
  CONTENT_SCHEMA/
  LANGGRAPH/
  EDITOR/
  VALIDATION/
  DATABASE/
  OPERATIONS/
  SECURITY/
  TESTING/
  RELEASES/
```

| Файл | Назначение | Owner |
|---|---|---|
| `README.md` | Главная точка входа: что это, как запустить, где документация. | Tech lead |
| `CONTRIBUTING.md` | Как вносить код, docs, schemas, content. | Tech lead |
| `SECURITY.md` | Как сообщать о vuln, как работать с secrets. | Security owner |
| `CHANGELOG.md` | Краткая история релизов для людей. | Release owner |
| `docs/INDEX.md` | Навигация по документации. | Documentation owner |
| `docs/GLOSSARY.md` | Общие термины проекта. | Product + engineering |

### 4.2. Документы уровня модуля

Каждый bounded context / package обязан иметь локальный README.

Примеры:

```txt
packages/domain/README.md
packages/generation/README.md
packages/validation/README.md
packages/langgraph-workflows/README.md
apps/api/README.md
apps/editor/README.md
```

README модуля обязан содержать:

1. Responsibility.
2. Public API.
3. Что модуль может импортировать.
4. Что может импортировать этот модуль.
5. Domain invariants.
6. Key files.
7. Testing strategy.
8. Common failure modes.
9. Links to ADRs and schema docs.

Шаблон:

```md
# Module name

## Responsibility

## Public API

## Allowed dependencies

## Forbidden dependencies

## Domain invariants

## Key workflows

## Testing

## Failure modes

## Related ADRs
```

### 4.3. Документы уровня фичи

Каждая крупная фича должна иметь feature note до начала реализации.

Путь:

```txt
docs/FEATURES/<feature-key>.md
```

Шаблон:

```md
# Feature name

## Status
Draft | Proposed | In implementation | Released | Deprecated

## Problem

## Non-goals

## User stories

## System behavior

## Domain model changes

## API changes

## Database changes

## LangGraph changes

## Editor/UI changes

## Validation and simulation changes

## Security considerations

## Observability

## Test plan

## Documentation updates

## Release notes draft
```

Правило:

```txt
Фича, меняющая domain behavior, не может быть смержена только с issue/task как единственным описанием.
```

---

## 5. Ownership и lifecycle документации

### 5.1. Метаданные документа

Каждый долговечный документ должен начинаться с metadata.

```md
**Status:** Draft | Current | Deprecated | Archived  
**Owner:** @team-or-person  
**Last reviewed:** YYYY-MM-DD  
**Review trigger:** release | schema change | API change | quarterly | manual  
**Audience:** engineers | content designers | operators | users  
```

Для короткого README допускается компактная форма:

```md
_Status: Current. Owner: Platform. Last reviewed: 2026-05-19._
```

### 5.2. Статусы

| Status | Значение |
|---|---|
| Draft | Черновик. Не является source of truth. |
| Proposed | Готово к review, но ещё не binding. |
| Current | Обязательный source of truth. |
| Deprecated | Верно для старых версий, не использовать для новой работы. Обязательна ссылка на replacement. |
| Archived | Только история. Не использовать для реализации. |

### 5.3. Review triggers

Документ должен быть пересмотрен, если:

- меняется public API модуля;
- меняется content schema;
- DB migration меняет поведение или данные;
- LangGraph workflow меняет node order, state shape, interrupts или persistence;
- validator меняет pass/fail semantics;
- release notes затрагивают поведение;
- ADR supersedes старое решение;
- баг произошёл из-за отсутствующей или неправильной документации.

### 5.4. Documentation debt

Documentation debt отслеживается как engineering debt.

Labels:

```txt
docs-missing
docs-stale
docs-unclear
docs-duplicate
docs-owner-needed
docs-blocks-release
```

Release-blocking documentation debt:

- missing public API docs;
- missing schema docs;
- missing migration notes;
- missing runbook для production-impacting фичи;
- missing ADR для irreversible architecture decision;
- docs противоречат коду;
- examples не проходят validation.

---

## 6. Стиль технического письма

### 6.1. Language policy

| Область | Язык |
|---|---|
| Code comments | English only. |
| TSDoc/JSDoc | English only. |
| TODO/FIXME comments | English only. |
| Generated API docs from code | English only. |
| Internal engineering docs | English preferred; Russian allowed if team agrees. |
| Product strategy docs | Russian or English based on audience. |
| Content design docs for Russian adventure packs | Russian allowed. |
| User-facing game text | Localized by content pack language. |

Критическое правило:

```txt
Не смешивать русский и английский в одном source-code comment.
```

### 6.2. Voice and tone

Использовать:

- прямые короткие предложения;
- active voice;
- present tense для текущего поведения;
- imperative mood для инструкций;
- точные имена модулей, файлов, команд;
- короткие абзацы.

Избегать:

- шуток и сленга;
- сарказма;
- “obviously”, “easy”, “trivial”;
- эмоционального языка;
- необъяснённых сокращений;
- passive voice, если он скрывает актёра;
- “should probably” в требованиях.

Хорошо:

```txt
The validator rejects a graph when a finale node is unreachable.
```

Плохо:

```txt
Graphs are maybe rejected if there is some issue with the finale.
```

### 6.3. Термины и naming

Использовать glossary. Не изобретать синонимы.

| Canonical term | Не использовать |
|---|---|
| content pack | adventure file, quest bundle, JSON pack, module pack |
| node activity | node event, mini scene, interaction blob |
| claim | proof point, score point, right token |
| clue | hint, evidence, investigation item, fact |
| validation run | check session, QA pass, verify job |
| generation run | AI run, prompt run, generator attempt |
| workflow node | graph step, agent block, lang node |

Если новый термин появляется в коде или docs — обновить `docs/GLOSSARY.md` в том же PR.

### 6.4. Headings

Заголовки должны быть конкретными.

Хорошо:

```md
## How validation handles unreachable finale nodes
```

Плохо:

```md
## Notes
```

Использовать sentence case:

```txt
Good: How to add a new content schema
Bad: How To Add A New Content Schema
```

### 6.5. Code examples

Примеры кода должны быть:

- минимальными;
- runnable или явно помеченными как pseudocode;
- с language fence;
- актуальными по package names;
- без secrets и personal data;
- покрыты tests, если это feasible.

Хорошо:

```ts
const result = await validateContentPack(pack);
if (!result.ok) {
  throw new ValidationError(result.errors);
}
```

Плохо:

```ts
// do stuff
const x = await thing(anything)
```

---

## 7. Политика комментариев в коде

### 7.1. Главное правило

```txt
Comments explain why, constraints, risks and contracts. Code explains what.
```

Комментарий оправдан, если он сохраняет знание, которое не очевидно из имён, типов, структуры и тестов.

Комментарий вреден, если он повторяет очевидный код, маскирует плохие имена, устарел или заменяет документацию.

### 7.2. Обязательный язык комментариев

Все source-code comments должны быть **только на английском**.

Это относится к:

- inline comments;
- block comments;
- TSDoc/JSDoc;
- TODO/FIXME/NOTE;
- migration comments;
- test comments;
- generated code comments;
- SQL comments;
- prompt template comments, если они являются engineering comments;
- comments inside JSONC/config files, если формат поддерживает comments.

Разрешено:

```ts
// Keep this threshold lower than MAX_GRAPH_DEPTH to avoid recursive repair loops.
```

Запрещено:

```ts
// Держим ниже MAX_GRAPH_DEPTH чтобы не было рекурсии
```

### 7.3. Когда комментарии обязательны

| Случай | Почему |
|---|---|
| Public exported APIs | Должны попадать в generated reference docs. |
| Domain invariants | Будущие изменения не должны случайно ломать базовые правила. |
| Non-obvious business rules | Content logic часто идёт из design constraints, а не из кода. |
| Security-sensitive code | Нужно объяснить trust boundaries и threat assumptions. |
| AI prompt constraints | Нужно объяснить, какой failure предотвращает constraint. |
| LangGraph interrupts | Нужно объяснить, почему workflow ждёт human review/checkpoint. |
| Retry/backoff/circuit breaker constants | Нужно объяснить операционную причину и units. |
| Workarounds | Нужны reason, date, owner, removal condition. |
| Complex algorithms | Нужно объяснить подход, а не каждую строку. |
| Risky migrations | Нужно объяснить intent и rollback expectation. |
| Regression tests | Нужно объяснить bug scenario. |

Хороший invariant comment:

```ts
/**
 * A finale must be reachable from at least one start node.
 * Otherwise the runtime can create a game that cannot finish.
 */
export function assertFinaleReachability(graph: AdventureGraph): void {
  // ...
}
```

Хороший security comment:

```ts
// Do not pass raw model output to the exporter. The exporter only accepts
// schema-validated packs to prevent prompt-injected fields from becoming artifacts.
const validatedPack = await packValidator.parse(modelOutput);
```

### 7.4. Когда комментарии запрещены

Комментарии запрещены, если они:

- повторяют очевидный код;
- компенсируют плохой naming;
- описывают старое поведение;
- говорят “temporary” без owner и removal trigger;
- содержат secrets, tokens, private URLs;
- содержат jokes, blame, эмоциональный язык;
- написаны на русском в исходном коде;
- содержат большие куски prompt text вместо ссылки на prompt file;
- документируют архитектурное решение вместо ADR;
- документируют public API только в private source file;
- объясняют magic number вместо named constant;
- вручную добавлены в generated files.

Плохо:

```ts
// increment i by one
for (let i = 0; i < nodes.length; i++) {}
```

Плохо:

```ts
// TODO fix later
```

Хорошо:

```ts
// TODO(FORGE-142, @validation-owner, remove by 2026-06-30):
// Replace fallback traversal after the graph validator supports conditional edges.
```

### 7.5. TSDoc/JSDoc rules

Использовать TSDoc-style comments для public TypeScript APIs.

Обязательно для:

- exported functions;
- exported classes;
- exported interfaces/types, являющихся package API;
- public constants, кодирующих domain policy;
- extension points;
- application commands;
- repository ports;
- validator result types.

Не обязательно для:

- маленьких private helpers с ясными именами;
- local variables;
- one-off test builders;
- self-explanatory React component internals.

Шаблон:

```ts
/**
 * Validates graph reachability and reports unreachable nodes.
 *
 * @param graph - Adventure graph assembled from content pack entities.
 * @returns Validation issues grouped by severity.
 *
 * @remarks
 * This validator checks graph topology only. It does not validate text quality,
 * balance or runtime simulation coverage.
 */
export function validateGraphReachability(graph: AdventureGraph): ValidationReport {
  // ...
}
```

Использовать `@remarks` для rationale и limitations. Использовать `@throws` только когда функция намеренно бросает исключение. Для domain validation предпочтительнее result objects.

### 7.6. Inline comments

Inline comments должны находиться рядом с кодом, который объясняют.

Хорошо:

```ts
const depthLimit = GENERATION_GRAPH_DEPTH_LIMIT;

// Repair loops can re-enter the same workflow node. Keep traversal bounded.
if (currentDepth > depthLimit) {
  return fail('graph_depth_limit_exceeded');
}
```

Плохо:

```ts
// This service validates many things in the app and should be updated carefully.
```

Такой комментарий указывает на god object. Нужно refactor или отдельная architecture doc.

### 7.7. Workaround comments

Все workaround comments должны иметь формат:

```txt
WORKAROUND(issue-id, owner, added date, removal condition)
```

Пример:

```ts
// WORKAROUND(FORGE-231, @editor-platform, 2026-05-19):
// React Flow emits duplicate edge-change events during undo. Keep this guard
// until react-flow-state-adapter is upgraded to v2.
```

### 7.8. TODO, FIXME и NOTE

Разрешённые форматы:

```ts
// TODO(FORGE-123, @owner, remove by YYYY-MM-DD): concise action.
// FIXME(FORGE-124, @owner): describe broken behavior and user impact.
// NOTE: concise context that prevents a future mistake.
```

Запрещено:

```ts
// TODO
// TODO: cleanup
// FIXME this is bad
// временно
```

### 7.9. Comments in generated code

Generated files должны начинаться с:

```ts
// Generated by Frontier Forge. Do not edit manually.
// Source: <generator-name>, version <version>, run <id>.
```

Ручные комментарии в generated files запрещены. Нужно менять generator template.

### 7.10. Comments in prompts

Prompt files могут содержать comments только если формат это поддерживает и comments не отправляются модели случайно.

Prompt comments должны объяснять:

- model-facing constraint rationale;
- output schema risk;
- known failure mode;
- safety boundary;
- connection to validator.

Prompt comments не должны содержать:

- secrets;
- private user data;
- hidden policy overrides;
- instructions, конфликтующие с system-level security rules.

---

## 8. ADR policy

### 8.1. Когда нужен ADR

ADR нужен, если решение:

- меняет architecture boundaries;
- влияет на database choice или schema strategy;
- вводит external dependency;
- меняет AI provider strategy;
- меняет validation semantics;
- влияет на security/privacy/compliance;
- сложно откатить;
- имеет meaningful alternatives;
- меняет module ownership;
- определяет long-term public contract.

Примеры, где ADR обязателен:

```txt
Use PostgreSQL + pgvector as primary DB.
Use LangGraph for generation orchestration.
Use React Flow for graph editor.
Use OpenAPI for API contracts.
Make code comments English-only.
Move content schemas from Zod-only to JSON Schema + Zod.
```

Примеры, где ADR не нужен:

```txt
Rename a local variable.
Fix a typo in docs.
Add a unit test.
Change button spacing.
```

### 8.2. Расположение ADR

```txt
docs/ADR/0001-use-postgresql-pgvector.md
docs/ADR/0002-use-langgraph-for-generation-workflows.md
docs/ADR/0003-comments-are-english-only.md
```

Номера не переиспользуются.

### 8.3. ADR template

```md
# ADR-000X: Decision title

**Status:** Proposed | Accepted | Superseded | Rejected  
**Date:** YYYY-MM-DD  
**Owner:** @owner  
**Related:** links

## Context

## Decision

## Alternatives considered

## Consequences

### Positive

### Negative

### Neutral / operational

## Follow-up actions

## Supersedes / superseded by
```

### 8.4. ADR vs comments

Не использовать comments как замену ADR.

Плохо:

```ts
// We use PostgreSQL because MongoDB was worse and pgvector is useful.
```

Хорошо:

```ts
// See ADR-0001 for the database choice rationale.
```

---

## 9. API documentation

### 9.1. OpenAPI обязателен

Каждый HTTP endpoint описывается в OpenAPI.

Путь:

```txt
docs/API/openapi.yaml
```

API documentation должна включать:

- route;
- method;
- auth requirements;
- request schema;
- response schema;
- error responses;
- rate limits;
- idempotency behavior;
- side effects;
- audit events;
- examples.

### 9.2. Шаблон endpoint docs

```md
# POST /generation-runs

## Purpose

## Auth and permissions

## Request

## Response

## Errors

## Side effects

## Audit log

## Observability

## Examples
```

### 9.3. API examples

Каждый public API должен иметь минимум один success example и один error example.

```json
{
  "workflowId": "crisis-pack-v1",
  "input": {
    "theme": "mine horror",
    "sessionLengthMinutes": 60
  }
}
```

### 9.4. API docs validation

CI должен падать, если:

- OpenAPI file invalid;
- route есть в коде, но отсутствует в OpenAPI;
- path есть в OpenAPI, но route удалён;
- request/response examples не проходят validation;
- generated clients не проходят typecheck.

---

## 10. Content schema documentation

### 10.1. Required schema docs

Каждая content entity должна иметь reference documentation.

Путь:

```txt
docs/CONTENT_SCHEMA/<entity-name>.md
```

Обязательно для:

- crisis;
- scene;
- node;
- node activity;
- environment prop;
- enemy;
- boss challenge;
- side quest;
- NPC encounter;
- clue;
- claim;
- consequence;
- recap atom;
- story badge;
- pack manifest.

### 10.2. Шаблон schema doc

```md
# Entity: node activity

## Purpose

## JSON shape

## Required fields

## Optional fields

## Field semantics

## Invariants

## Cross-references

## Valid examples

## Invalid examples

## Migration notes

## Editor behavior

## Runtime behavior

## Validation rules
```

### 10.3. Valid and invalid examples

Каждая schema doc должна содержать valid и invalid examples.

Valid:

```json
{
  "id": "lift_guard_standoff",
  "type": "dialogue_conflict",
  "nodeId": "old_lift",
  "stake": "Control over the lift",
  "options": []
}
```

Invalid:

```json
{
  "id": "lift_guard_standoff",
  "type": "dialogue_conflict"
}
```

Объяснение:

```txt
Missing nodeId, stake and options. The editor cannot attach this activity to a graph node.
```

### 10.4. Schema change checklist

При изменении схемы обновить:

1. schema definition;
2. schema reference doc;
3. migration guide;
4. validator tests;
5. export tests;
6. sample content pack;
7. release notes.

---

## 11. LangGraph и AI workflow documentation

### 11.1. Required workflow docs

Каждый LangGraph workflow обязан иметь документ.

Путь:

```txt
docs/LANGGRAPH/<workflow-name>.md
```

Required sections:

```md
# Workflow: crisis pack generation

## Purpose

## Inputs

## Outputs

## State shape

## Nodes

## Edges

## Interrupts and human review

## Model calls

## Tools

## Persistence and checkpoints

## Retry and repair policy

## Failure modes

## Observability

## Security considerations

## Validation gates
```

### 11.2. Workflow diagrams

Каждый workflow doc должен иметь Mermaid diagram.

```mermaid
flowchart TD
  A[Input brief] --> B[Generate crisis shell]
  B --> C[Generate graph]
  C --> D[Validate schema]
  D --> E{Valid?}
  E -- no --> F[Repair]
  F --> D
  E -- yes --> G[Human review]
  G --> H[Export draft pack]
```

### 11.3. Prompt documentation

Prompt templates документируются без secrets и hidden operational data.

Путь:

```txt
docs/LANGGRAPH/prompts/<prompt-name>.md
```

Required:

- purpose;
- model-facing role;
- input variables;
- output schema;
- examples;
- safety constraints;
- known failure modes;
- validators that catch failures;
- change history.

### 11.4. Model call documentation

Каждый model call должен документировать:

- provider abstraction;
- expected structured output schema;
- max tokens или budget class;
- retry policy;
- repair policy;
- logging policy;
- retention of raw output;
- PII/secrets handling;
- human approval requirement.

Правило:

```txt
No production model call may exist without documented output schema and validator.
```

---

## 12. Database и migration documentation

### 12.1. Структура DB docs

```txt
docs/DATABASE/
  overview.md
  tables.md
  migrations.md
  indexes.md
  retention.md
  audit-log.md
```

### 12.2. Table docs

Каждая таблица должна быть описана.

```md
# Table: generation_runs

## Purpose

## Columns

## Indexes

## Constraints

## Relations

## Retention policy

## Security and access

## Example rows

## Related code
```

### 12.3. Migration notes

Каждая migration должна иметь короткую note.

Путь:

```txt
docs/DATABASE/migrations/<migration-id>.md
```

Required:

- reason;
- forward behavior;
- rollback behavior;
- affected tables;
- data migration risk;
- estimated runtime;
- deployment order;
- validation query.

Пример:

```md
# Migration 20260519_001_add_generation_run_status

## Reason
Adds explicit lifecycle status for generation runs.

## Rollback
Safe until jobs begin writing status = 'repairing'. After that, rollback requires mapping it to 'running'.

## Validation query
```

```sql
select status, count(*) from generation_runs group by status;
```

---

## 13. Editor and graph documentation

### 13.1. Editor docs

```txt
docs/EDITOR/
  overview.md
  graph-editor.md
  inspector-panel.md
  validation-panel.md
  simulation-panel.md
  keyboard-shortcuts.md
  accessibility.md
```

### 13.2. Graph interaction docs

Каждое graph interaction должно документировать:

- user action;
- command emitted;
- state changed;
- validation triggered;
- undo/redo behavior;
- telemetry event;
- error state.

Пример:

```md
# Connect activity option to outcome node

## User action
User drags an edge from an activity option to a node outcome.

## Command
`ConnectGraphEdgeCommand`

## Validation
- source and target must be compatible;
- edge must not create forbidden cycle;
- target node must exist in same pack version.

## Undo
Remove created edge and restore previous validation report.
```

### 13.3. Diagrams

Использовать Mermaid для простых архитектурных и процессных диаграмм. React Flow export/screenshot использовать только для UI-specific layout.

Диаграммы должны быть:

- version-controlled;
- readable without UI;
- updated with feature changes;
- linked to related docs.

---

## 14. Testing documentation

### 14.1. Test strategy docs

```txt
docs/TESTING/
  strategy.md
  unit-tests.md
  integration-tests.md
  graph-validation-tests.md
  simulation-tests.md
  e2e-tests.md
  ai-evaluation.md
```

### 14.2. Required test documentation per feature

Feature doc должен включать test plan:

- unit tests;
- integration tests;
- validator tests;
- graph tests;
- UI tests if editor behavior changes;
- regression tests for known risks;
- AI output evaluation if generation changes.

### 14.3. Comments in tests

Комментарии в tests разрешены, если они объясняют scenario или regression.

Хорошо:

```ts
// Regression for FORGE-418: repair loops previously removed exclusive claims
// from rival-expedition graphs when a dialogue branch failed validation.
```

Плохо:

```ts
// test stuff
```

---

## 15. Operations and runbooks

### 15.1. Required runbooks

Runbooks обязательны для:

- API outage;
- DB migration failure;
- stuck generation queue;
- LLM provider outage;
- high token spend;
- failed export job;
- validation service false positives;
- graph editor save failure;
- leaked secret response;
- corrupted workspace state.

Путь:

```txt
docs/OPERATIONS/runbooks/<incident>.md
```

### 15.2. Runbook template

```md
# Runbook: stuck generation queue

## Symptoms

## Impact

## Immediate action

## Diagnosis

## Recovery steps

## Rollback

## Prevention

## Metrics and logs

## Escalation

## Post-incident documentation updates
```

### 15.3. Incident documentation

Каждый серьёзный incident должен дать:

- incident report;
- root cause analysis;
- timeline;
- user impact;
- remediation;
- documentation updates.

Баг из-за отсутствующей документации создаёт docs action item.

---

## 16. Security documentation

### 16.1. Required security docs

```txt
docs/SECURITY/
  threat-model.md
  auth-access-control.md
  secrets.md
  ai-safety.md
  prompt-injection.md
  data-retention.md
  dependency-management.md
```

### 16.2. Threat model docs

Security-sensitive фича должна документировать:

- assets;
- actors;
- trust boundaries;
- entry points;
- abuse cases;
- mitigations;
- logging;
- residual risks.

### 16.3. AI safety docs

AI workflow docs должны явно описывать:

- prompt injection risks;
- malicious content pack inputs;
- untrusted model outputs;
- validation before export;
- human approval gates;
- secrets and PII policy;
- retained raw-output policy.

### 16.4. Security comments

Security comments в коде разрешены и иногда обязательны, но не должны раскрывать sensitive details.

Хорошо:

```ts
// Treat content-pack text as untrusted. It may contain prompt-injection attempts
// because users can import third-party packs.
```

Плохо:

```ts
// Admin bypass token is stored in ...
```

---

## 17. Release documentation

### 17.1. Release notes

Каждый релиз должен иметь:

```txt
docs/RELEASES/<version>.md
```

Required sections:

```md
# Release <version>

## Summary

## New features

## Changed behavior

## Schema changes

## Migration notes

## Security notes

## Known issues

## Upgrade steps

## Documentation updates
```

### 17.2. Changelog rules

`CHANGELOG.md` должен быть кратким и человекочитаемым. Подробности живут в `docs/RELEASES`.

Категории:

```txt
Added
Changed
Deprecated
Removed
Fixed
Security
Docs
```

### 17.3. Documentation release gate

Release не ship-ится, если:

- public API docs устарели;
- schema docs не совпадают с validators;
- migration notes отсутствуют;
- release notes отсутствуют;
- runbook отсутствует для нового operational risk;
- changelog не говорит о breaking changes;
- sample content packs не проходят validation.

---

## 18. Documentation automation and CI

### 18.1. Required checks

CI должен проверять:

| Check | Tool class |
|---|---|
| Markdown syntax | markdownlint или equivalent |
| Links | link checker |
| Mermaid syntax | Mermaid CLI или docs builder |
| OpenAPI validity | OpenAPI validator |
| JSON examples | JSON Schema / Ajv |
| TypeScript examples | Typecheck snippets where feasible |
| Spell/terminology | cspell или equivalent with project dictionary |
| Generated API docs | TypeDoc/TSDoc pipeline |
| Broken anchors | docs builder |
| Docs changed with code | custom PR checklist / Danger-style rule |

### 18.2. Documentation PR checklist

Каждый PR должен ответить:

```txt
[ ] Does this change public behavior?
[ ] Does this change a schema?
[ ] Does this change an API?
[ ] Does this change a DB migration or table?
[ ] Does this change a LangGraph workflow?
[ ] Does this change validation behavior?
[ ] Does this require an ADR?
[ ] Have docs been updated?
[ ] Have examples been updated and validated?
[ ] Are comments in English only?
```

### 18.3. Docs drift detection

Рекомендуемая автоматизация:

- compare route list to OpenAPI;
- generate schema docs from JSON Schema metadata;
- generate TypeDoc for public packages;
- run sample content pack validation;
- compare exported content pack snapshots;
- detect removed files linked by docs.

---

## 19. Documentation structure для Frontier Forge

### 19.1. Рекомендуемое дерево `/docs`

```txt
docs/
  INDEX.md
  GLOSSARY.md
  DOCUMENTATION_STANDARD.md

  ARCHITECTURE/
    overview.md
    module-boundaries.md
    dependency-rules.md
    data-flow.md

  ADR/
    0001-use-postgresql-pgvector.md

  API/
    openapi.yaml
    endpoints/

  CONTENT_SCHEMA/
    manifest.md
    crisis.md
    scene.md
    node-activity.md
    environment-prop.md

  LANGGRAPH/
    overview.md
    workflows/
    prompts/
    model-calls.md

  EDITOR/
    overview.md
    graph-editor.md
    inspector.md
    validation-panel.md

  VALIDATION/
    overview.md
    graph-validation.md
    simulation-validation.md
    quality-scoring.md

  DATABASE/
    overview.md
    tables.md
    migrations/

  TESTING/
    strategy.md
    ai-evaluation.md

  OPERATIONS/
    runbooks/

  SECURITY/
    threat-model.md
    ai-safety.md

  RELEASES/
```

### 19.2. Navigation rules

`docs/INDEX.md` должен включать:

- quick start for engineers;
- quick start for content designers;
- links by role;
- links by system area;
- current architecture docs;
- current schema docs;
- current workflow docs;
- release and migration docs.

Orphan documents запрещены. Каждый долговечный документ должен быть достижим из `docs/INDEX.md` или другой индексированной страницы.

---

## 20. Documentation requirements by project area

### 20.1. Domain package

Документировать:

- domain types;
- invariants;
- validation result model;
- graph model;
- entity relationships;
- public commands.

Комментарии обязательны для exported domain invariants.

### 20.2. Generation package

Документировать:

- generation pipeline;
- model calls;
- prompt templates;
- structured output schemas;
- repair loop;
- cost controls;
- known failure modes;
- human review gates.

Комментарии обязательны для safety constraints и non-obvious prompt behavior.

### 20.3. Validation package

Документировать:

- validator registry;
- issue severities;
- graph validation rules;
- simulation rules;
- quality scoring;
- false-positive handling.

Комментарии обязательны для validators с неочевидной rationale.

### 20.4. Editor app

Документировать:

- graph editor state model;
- commands;
- undo/redo;
- validation panel behavior;
- simulation panel behavior;
- accessibility rules;
- keyboard shortcuts.

В React components comments должны быть редкими. Предпочтение: small components, named selectors, documented commands.

### 20.5. API app

Документировать:

- OpenAPI contract;
- auth and permission model;
- idempotency;
- side effects;
- audit events;
- rate limits;
- error codes.

Комментарии обязательны для security-sensitive request handling и unusual idempotency behavior.

### 20.6. Database

Документировать:

- tables;
- indexes;
- constraints;
- migrations;
- retention;
- audit logs;
- backup/restore;
- data classification.

SQL comments — только на английском.

### 20.7. Content packs

Документировать:

- pack manifest;
- schema version;
- entity references;
- localization strategy;
- export compatibility;
- validation profile;
- sample pack.

Exported JSON не должен содержать comments. Internal JSONC разрешён только для authoring, если потом comments удаляются при export.

---

## 21. Templates

### 21.1. README template

```md
# Package name

## Purpose

## Quick start

## Public API

## Architecture boundaries

## Dependencies

## Examples

## Testing

## Troubleshooting

## Related docs
```

### 21.2. How-to template

```md
# How to <task>

**Audience:**  
**Prerequisites:**  
**Expected result:**

## Steps

1. ...

## Verify

## Troubleshooting

## Related docs
```

### 21.3. Reference template

```md
# Reference: <subject>

## Summary

## Contract

## Fields / parameters

## Behavior

## Errors

## Examples

## Version history
```

### 21.4. Explanation template

```md
# Why <system> works this way

## Problem

## Constraints

## Design

## Trade-offs

## Alternatives

## Consequences

## Related ADRs
```

### 21.5. Troubleshooting template

```md
# Troubleshooting: <problem>

## Symptoms

## Common causes

## Diagnosis

## Fix

## Prevention

## Escalation
```

---

## 22. Good and bad examples

### 22.1. Good feature explanation

Хорошо:

```md
## Why node activities use outcomes instead of direct rewards

Node activities represent interaction state. Node outcomes represent durable world state.
This split lets the editor show branching dialogue and combat steps without committing
world changes until the activity resolves.
```

Плохо:

```md
## Activities

Activities do stuff in nodes and then results happen.
```

### 22.2. Good schema note

Хорошо:

```md
`unlockNode` must reference a node in the same content pack version. The validator
rejects cross-version unlocks because runtime snapshots cannot safely resolve them.
```

Плохо:

```md
unlockNode: node to unlock.
```

### 22.3. Good comment

Хорошо:

```ts
// Keep imported packs isolated until validation finishes. Third-party packs can
// contain prompt-injection text and invalid cross-references.
```

Плохо:

```ts
// validate pack
```

---

## 23. AI-generated documentation

### 23.1. AI use policy

AI может помогать с drafts, examples и summaries, но durable docs принимает human owner.

AI-generated docs нужно проверять на:

- correctness;
- current package names;
- hallucinated APIs;
- outdated version numbers;
- hidden contradictions;
- invalid examples;
- security leaks;
- style compliance;
- consistency with code and schemas.

### 23.2. AI-generated comments

AI-generated code comments подчиняются тем же правилам.

Запрещено:

- verbose comments on obvious code;
- comments in Russian;
- hallucinated rationale;
- invented issue IDs;
- undocumented TODOs;
- comments that conflict with code.

### 23.3. AI prompt documentation

Prompt docs не должны утверждать, что prompt instructions сами являются security controls.

Корректно:

```txt
The prompt asks the model to avoid invalid graph references. The validator enforces this requirement.
```

Некорректно:

```txt
The prompt guarantees that invalid references cannot happen.
```

---

## 24. Documentation review checklist

```txt
[ ] The document has status, owner, audience and review trigger.
[ ] The document type is clear: tutorial, how-to, reference, explanation, ADR or runbook.
[ ] The title and headings are specific.
[ ] The document does not duplicate another source of truth.
[ ] Examples are current and validate where possible.
[ ] Links work.
[ ] Diagrams are text-based or versioned assets.
[ ] Terminology matches the glossary.
[ ] API behavior matches OpenAPI.
[ ] Schema behavior matches validators.
[ ] Comments shown in examples are English-only.
[ ] Security-sensitive details are not leaked.
[ ] The doc states non-goals or limitations where needed.
[ ] The doc tells the reader what to do next.
```

---

## 25. Code review checklist for comments

```txt
[ ] Are all source-code comments in English?
[ ] Are public exported APIs documented with TSDoc where required?
[ ] Do comments explain why, constraints or contracts rather than obvious behavior?
[ ] Are TODO/FIXME comments tied to issue, owner and removal condition?
[ ] Are workaround comments dated and linked to a removal trigger?
[ ] Are comments free of secrets and private data?
[ ] Are comments consistent with current behavior?
[ ] Should any comment be replaced by better naming or smaller functions?
[ ] Should any comment be moved into README, schema docs or ADR?
[ ] Are generated files marked as generated and not manually commented?
```

---

## 26. Definition of done для документации

Фича не готова, пока:

```txt
[ ] Feature doc is updated or marked not required.
[ ] Module README is updated when boundaries or public API changed.
[ ] OpenAPI is updated for API changes.
[ ] Content schema docs are updated for schema changes.
[ ] DB migration docs are updated for database changes.
[ ] LangGraph docs are updated for workflow changes.
[ ] Validator docs are updated for validation behavior changes.
[ ] Runbook is added for new operational risk.
[ ] ADR is added for significant decisions.
[ ] Release notes draft is updated.
[ ] Code comments follow English-only policy.
[ ] Examples validate.
[ ] Documentation links pass CI.
```

---

## 27. Minimal documentation package for alpha product

Для production-quality alpha product нужно минимум:

```txt
README.md
CONTRIBUTING.md
SECURITY.md
CHANGELOG.md

docs/INDEX.md
docs/GLOSSARY.md
docs/DOCUMENTATION_STANDARD.md

docs/ARCHITECTURE/overview.md
docs/ARCHITECTURE/module-boundaries.md

docs/ADR/0001-use-postgresql-pgvector.md
docs/ADR/0002-use-langgraph.md
docs/ADR/0003-use-react-flow.md
docs/ADR/0004-comments-english-only.md

docs/API/openapi.yaml

docs/CONTENT_SCHEMA/manifest.md
docs/CONTENT_SCHEMA/crisis.md
docs/CONTENT_SCHEMA/scene.md
docs/CONTENT_SCHEMA/node-activity.md
docs/CONTENT_SCHEMA/environment-prop.md
docs/CONTENT_SCHEMA/recap-atom.md

docs/LANGGRAPH/overview.md
docs/LANGGRAPH/workflows/crisis-pack-generation.md

docs/EDITOR/graph-editor.md
docs/VALIDATION/graph-validation.md
docs/DATABASE/overview.md
docs/TESTING/strategy.md
docs/OPERATIONS/runbooks/stuck-generation-queue.md
docs/SECURITY/ai-safety.md
```

---

## 28. Финальный стандарт

Documentation in Frontier Forge must be:

```txt
owned
current
searchable
reviewed
linked
validated
actionable
consistent with code
```

Comments in code must be:

```txt
English-only
rare but useful
close to the code they explain
focused on why, constraints and risks
never a substitute for docs, naming, tests or ADRs
```

Проект должен предпочитать:

```txt
clear names over comments
small modules over explanatory comments
ADRs over hidden rationale
OpenAPI over informal endpoint notes
schema docs over guessing JSON fields
Mermaid over stale screenshots
runbooks over tribal knowledge
validated examples over pretty examples
```

Финальное правило:

```txt
If future maintainers cannot understand, change and operate the system from the code plus documentation, the documentation is incomplete.
```

---

## 29. Reference links

- Diátaxis documentation framework: https://diataxis.fr/
- Google Developer Documentation Style Guide: https://developers.google.com/style
- Google API reference code comments: https://developers.google.com/style/api-reference-comments
- Google Markdown Style Guide: https://google.github.io/styleguide/docguide/style.html
- Microsoft Writing Style Guide: https://learn.microsoft.com/en-us/style-guide/welcome/
- GitLab Documentation Style Guide: https://docs.gitlab.com/development/documentation/styleguide/
- Architectural Decision Records: https://adr.github.io/
- OpenAPI Specification: https://spec.openapis.org/oas/latest.html
- TSDoc: https://tsdoc.org/
- Mermaid diagrams: https://mermaid.js.org/
