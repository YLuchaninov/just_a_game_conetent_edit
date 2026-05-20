# Frontier Forge — инженерные стандарты, архитектурный style guide и quality gates

**Версия:** 0.1  
**Дата:** 2026-05-19  
**Статус:** обязательный engineering baseline для разработки  
**Продукт:** Frontier Forge — content generator / editor / validator / simulator для adventure-room content packs  
**Целевая аудитория:** backend-инженеры, frontend-инженеры, AI/LLM-инженеры, DevOps/SRE, security reviewers, technical leads, game/content designers  
**Связанный документ:** `Frontier Forge — инженерный blueprint контент-генератора приключений`  
**Основная цель:** создать систему, которую можно развивать годами без превращения в клубок god objects, prompt spaghetti, JSON хаоса и невалидируемых AI-выходов.

---

## 0. Исполнительное резюме

Этот документ задаёт инженерный стандарт для Frontier Forge. Он описывает не “как красиво писать код”, а **какие архитектурные, кодовые, security, AI, data, testing и operational требования обязаны соблюдаться**, чтобы проект не стал хрупким после первых 2-3 итераций.

Frontier Forge должен производить, проверять и экспортировать статические JSON content packs для adventure-room игры. Поэтому здесь есть четыре главных риска:

1. **Архитектурный распад.** Генератор легко превратить в один огромный `GenerationService`, который знает всё: prompts, DB, editor state, graph, validators, LLM, content schema, export. Это запрещено.
2. **AI-хаос.** LLM может возвращать правдоподобный, но структурно неверный контент. Все AI-выходы считаются недоверенными до schema validation, reference validation, graph validation и simulation validation.
3. **JSON без дисциплины.** Контент-пак может быстро стать “любым JSON”. Это запрещено. Все сущности должны иметь схемы, версии, constraints, migration path и export compatibility.
4. **Editor как god component.** Визуальный редактор графов легко превратить в один компонент с бизнес-логикой. Это запрещено. UI отображает состояние и вызывает application commands; domain validation живёт вне React.

Главная инженерная формула:

```txt
High cohesion + low coupling + typed boundaries + validation gates + observable workflows + small modules + human-reviewable AI output
```

Самые важные non-negotiable требования:

| Область | Требование |
|---|---|
| Архитектура | Hexagonal / Clean Architecture style: domain не зависит от DB, HTTP, React, LangChain, LangGraph, React Flow или vendor SDK. |
| Модули | Каждый bounded context имеет публичный API и не импортирует private files другого context. |
| God objects | Запрещены классы/файлы/сервисы, которые отвечают более чем за одну фазу pipeline. |
| Magic numbers | Все числовые пороги, лимиты, веса и таймауты именуются и имеют единицы измерения. |
| AI output | Structured output + schema validation + repair loop + human approval для publish/export. |
| Graph correctness | Любой pack проходит reachability, dead-end, reference, lock/key, finale, path coverage и simulation checks. |
| Security | OWASP ASVS/Secure Coding + OWASP LLM Top 10 + NIST SSDF как baseline. |
| Supply chain | Lockfile, SBOM, dependency review, secret scanning, least-privilege CI, provenance target. |
| Observability | OpenTelemetry traces/metrics/logs для API, jobs, LangGraph nodes, LLM calls и validation runs. |
| Release | Нельзя мержить без typecheck, lint, tests, architecture validation, content validation и security scans. |

---

## 1. Исследовательская база и внешние стандарты

Документ собран на базе текущих best practices и требований, которые в 2025-2026 уже стали “ожидаемым минимумом” для серьёзных web/AI/Node.js проектов.

| Источник | Что берём в Frontier Forge |
|---|---|
| OWASP Application Security Verification Standard | Security requirements для web/API, auth, access control, input validation, API hardening, error handling. |
| OWASP Secure Coding Practices Quick Reference Guide | Secure coding checklist: validation, output encoding, auth, session, access control, crypto, logging, error handling. |
| OWASP Top 10 for LLM Applications 2025 | Prompt injection, sensitive information disclosure, supply chain, excessive agency, output handling, unbounded consumption. |
| NIST SP 800-218 Secure Software Development Framework | Secure SDLC: prepare organization, protect software, produce well-secured software, respond to vulnerabilities. |
| NIST AI RMF / Generative AI Profile | AI risk management: governance, measurement, monitoring, human oversight, privacy, information integrity. |
| CISA Secure by Design | Security burden belongs to manufacturer/developer, not only to users; secure defaults and accountability. |
| SLSA / OpenSSF | Supply-chain integrity, provenance, dependency hygiene, secure build pipeline. |
| CycloneDX | SBOM format for dependency and artifact inventory. |
| Node.js Security Best Practices | Node.js supply chain, dependency pinning, production security, avoiding transitive dependency risk. |
| TypeScript strict mode / typescript-eslint | Type safety, typed linting, unsafe-any restrictions, no-floating-promises, no-misused-promises. |
| ESLint no-magic-numbers | Named constants for readability and refactoring safety. |
| Twelve-Factor App | Config via environment, backing services as attached resources, portability, deployment discipline. |
| OpenTelemetry | Vendor-neutral traces, metrics, logs and correlation across distributed workflows. |
| LangGraph docs | Durable execution, human-in-the-loop, persistence, graph-based agent workflows. |
| LangChain structured output docs | Typed machine-readable model output instead of natural-language parsing. |
| PostgreSQL docs | JSONB, GIN indexes, relational constraints, transactional integrity. |
| pgvector | Embeddings and vector similarity inside PostgreSQL. |
| React Flow / Cytoscape.js / Monaco / Ajv | Graph editor, graph analysis, code/JSON editor and JSON Schema validation. |

**Engineering conclusion:** Frontier Forge должен быть не просто “Node.js app with AI”, а secure-by-design authoring platform с typed domain model, graph validation, strict CI gates, controlled AI workflows и отслеживаемой supply chain.

---

## 2. Product-specific архитектурный контекст

Frontier Forge является отдельным проектом от игрового runtime. Он не должен управлять live game state. Его задача — создавать и проверять content packs.

```txt
Frontier Forge
  creates / edits / validates / simulates / exports content packs

Game Runtime
  consumes static JSON content packs
  stores game state, events, snapshots
  resolves player commands server-authoritatively
```

Это разделение обязательно.

### 2.1. Что Frontier Forge делает

- Создаёт adventure content packs.
- Генерирует crisis shell, scenes, dungeon sites, node activities, conflict scenes, props, side quests, NPC encounters, clues, claims, finales, recap atoms.
- Позволяет вручную редактировать сущности.
- Показывает граф приключения.
- Проверяет связи, достижимость, тупики, условия, вариативность, replayability.
- Запускает симуляции прохождений.
- Хранит версии, approvals, issues, validation history, generation traces.
- Экспортирует versioned static JSON pack.

### 2.2. Чего Frontier Forge не делает

- Не является live game backend.
- Не бросает кубики за игроков в live-игре.
- Не хранит player sessions.
- Не заменяет game state machine.
- Не делает AI generation на каждом live ходе.
- Не отдаёт невалидированный AI JSON как production pack.

### 2.3. Главная архитектурная граница

```txt
Authoring-time AI is allowed.
Runtime AI is not part of alpha product.
```

Все AI-сгенерированные элементы должны пройти:

```txt
LLM output
→ structured parser
→ schema validation
→ reference validation
→ graph validation
→ design quality validation
→ simulation validation
→ human review
→ export
```

---

## 3. Non-negotiable engineering principles

### 3.1. Single Responsibility is not optional

Каждый модуль, класс и use case должен иметь одну причину для изменения.

Запрещено:

```txt
GenerationService
  - builds prompts
  - calls model
  - validates JSON
  - writes DB
  - repairs graph
  - exports ZIP
  - sends websocket event
  - calculates billing
```

Разрешено:

```txt
PromptAssembler
StructuredOutputRunner
ContentSchemaValidator
ReferenceValidator
AdventureGraphAnalyzer
SimulationRunner
PackExporter
GenerationRunRepository
```

### 3.2. Low coupling / high cohesion

Модуль считается связанным слишком сильно, если:

- импортирует 4+ соседних bounded contexts;
- знает internal table names другого модуля;
- знает prompt templates другого модуля;
- напрямую вызывает DB и LLM в одном методе;
- возвращает raw ORM rows в UI;
- принимает `any` или `Record<string, any>` вместо typed DTO;
- меняется при изменении UI, DB и domain logic одновременно.

### 3.3. Dependency rule

Направление зависимостей:

```txt
apps/*
  → packages/application
    → packages/domain
      → packages/shared-kernel

packages/infrastructure
  → packages/application ports
  → packages/domain types

packages/editor-ui
  → packages/application DTOs
  → packages/content-schema

packages/domain
  must not import:
    - React
    - React Flow
    - Fastify / NestJS
    - Drizzle / Prisma
    - LangChain
    - LangGraph
    - Google Gen AI SDK
    - filesystem
    - process.env
```

### 3.4. Explicit boundaries over convenience

Если модуль хочет сделать что-то за пределами своей зоны, он должен идти через port/interface.

Пример:

```ts
// domain/application port
export interface GenerationTraceWriter {
  recordNodeStarted(input: TraceNodeStarted): Promise<void>
  recordNodeFinished(input: TraceNodeFinished): Promise<void>
}
```

Infrastructure реализует port. Domain/application не знают, Gemini API это, OpenTelemetry, Postgres или файл.

### 3.5. Generated content is untrusted

Любой LLM output считается таким же недоверенным, как пользовательский ввод.

Обязательные проверки:

- JSON parse validation;
- schema validation;
- content type validation;
- allowed enum validation;
- reference existence validation;
- graph reachability validation;
- unsafe text policy validation;
- duplication validation;
- design quality validation;
- simulation validation.

### 3.6. Human review is part of the architecture

Для publication/export нельзя считать “LLM succeeded” достаточным. Нужен explicit approval:

```txt
Draft → Validated → Simulated → Reviewed → Approved → Exported
```

---

## 4. Рекомендуемый runtime и platform baseline

### 4.1. Node.js version policy

As of 2026-05-19:

- **Node.js 24 LTS** является рекомендованной production baseline версией.
- Node.js 26 является Current и может использоваться только для experimentation branch, пока не войдёт в LTS.
- Node.js 22 LTS можно поддерживать временно, если есть legacy constraint, но новые проекты должны стартовать на Node 24 LTS.

Policy:

```txt
Production runtime: Node.js 24 LTS
Package manager: pnpm via Corepack
TypeScript: strict mode required
Module system: ESM preferred
```

Файлы:

```json
// package.json
{
  "engines": {
    "node": ">=24 <25",
    "pnpm": ">=10"
  },
  "packageManager": "pnpm@10.0.0"
}
```

### 4.2. Framework baseline

Recommended stack:

```txt
Backend API: Fastify + TypeScript
Jobs: BullMQ + Redis
AI workflows: LangGraph.js + LangChain.js
Database: PostgreSQL + pgvector
ORM/query builder: Drizzle ORM recommended
Frontend: React + Vite or Next.js
Graph editor: React Flow
Graph analysis: Cytoscape.js optional/headless
JSON/code editor: Monaco Editor
Schema validation: Zod for runtime TS; JSON Schema + Ajv for exported packs
Testing: Vitest, Playwright, Testcontainers
Observability: OpenTelemetry + sanitized application logs + custom AI eval reports
```

### 4.3. Why Drizzle over Prisma for this project

Prisma is productive, but Frontier Forge benefits from SQL-first visibility:

- graph and validation queries may need custom SQL;
- JSONB indexing and constraints need careful control;
- pgvector search benefits from SQL-level tuning;
- migration review should be explicit;
- generated content is complex and versioned.

Recommendation:

```txt
Use Drizzle for schema and typed queries.
Use raw SQL only in repository layer.
Never put raw SQL in controllers, UI, graph nodes or LangGraph steps.
```

---

## 5. Repository architecture

### 5.1. Monorepo structure

```txt
frontier-forge/
  package.json
  pnpm-lock.yaml
  pnpm-workspace.yaml
  tsconfig.base.json
  eslint.config.js
  vitest.config.ts
  turbo.json or nx.json

  apps/
    api/
      src/
        main.ts
        routes/
        plugins/
        http/
        composition-root.ts
    editor/
      src/
        app/
        pages/
        widgets/
        features/
        entities/
        shared/
    worker/
      src/
        main.ts
        queues/
        processors/
    storybook/

  packages/
    shared-kernel/
      src/
        ids/
        result/
        errors/
        time/
        constants/
    domain/
      src/
        content/
        graph/
        adventure/
        validation/
        simulation/
    application/
      src/
        use-cases/
        ports/
        dto/
        policies/
    content-schema/
      src/
        zod/
        json-schema/
        versions/
        migrations/
    graph-analysis/
      src/
        reachability/
        dead-ends/
        coverage/
        lock-key/
        finale-analysis/
    ai-workflows/
      src/
        graphs/
        nodes/
        prompts/
        structured-output/
        evals/
    infrastructure/
      src/
        db/
        repositories/
        storage/
        llm/
        telemetry/
        queues/
    editor-graph/
      src/
        mappers/
        layouts/
        node-types/
        edge-types/
    ui-kit/
    test-kit/
    config/

  db/
    migrations/
    seeds/
    fixtures/

  docs/
    adr/
    architecture/
    security/
    styleguide/
    runbooks/

  scripts/
    validate-architecture.ts
    validate-content-pack.ts
    generate-sbom.ts
    check-magic-numbers.ts
```

### 5.2. Module boundary matrix

| From / To | shared-kernel | domain | application | infrastructure | ai-workflows | editor-ui |
|---|---:|---:|---:|---:|---:|---:|
| shared-kernel | yes | no | no | no | no | no |
| domain | yes | yes | no | no | no | no |
| application | yes | yes | yes | no | no | no |
| infrastructure | yes | yes | yes | yes | yes via ports only | no |
| ai-workflows | yes | yes | yes | infra adapters via ports | yes | no |
| editor-ui | yes | content-schema DTOs | API DTOs | no | no | yes |

### 5.3. Boundary enforcement tools

Required:

```txt
eslint-plugin-boundaries or dependency-cruiser
madge or dependency-cruiser for cycle detection
knip for unused exports/deps
eslint import/no-restricted-paths
```

CI must fail on:

- circular dependencies;
- domain importing infrastructure;
- domain importing framework code;
- app importing private package internals;
- unused public exports after two release cycles;
- forbidden deep imports.

Example forbidden import:

```ts
// forbidden
import { db } from '@forge/infrastructure/db/client'

// allowed
import type { ContentPackRepository } from '@forge/application/ports'
```

---

## 6. Architecture style: modular monolith first

### 6.1. Why not microservices first

Frontier Forge has many moving parts, but early microservices would add avoidable operational complexity.

Use modular monolith:

```txt
one deployable API
one worker deployable
one database
many strict packages/bounded contexts
```

Split into services only when:

- generation job throughput requires separate scaling;
- graph simulation becomes CPU-heavy;
- compliance requires separate data boundary;
- team size makes independent deployment valuable;
- queue latency or uptime domains diverge.

### 6.2. Bounded contexts

Required contexts:

| Context | Responsibility |
|---|---|
| Project | ownership, workspaces, permissions, settings |
| Content Pack | pack metadata, versions, export state |
| Content Entity | scenes, nodes, activities, NPCs, clues, claims, props |
| Adventure Graph | nodes, edges, conditions, reachability, visual layout |
| Generation | LangGraph runs, prompt versions, model usage, repair loops |
| Validation | schema/reference/design/graph/simulation results |
| Review | comments, approvals, issue workflow |
| Export | JSON pack creation, compatibility validation, artifact storage |
| Telemetry | traces, cost, tokens, latency, failures |
| Library / RAG | world bible, style guide, embeddings, examples |

### 6.3. Hexagonal structure per context

Each context should follow:

```txt
context/
  domain/
    entities.ts
    value-objects.ts
    events.ts
    policies.ts
  application/
    use-cases/
    ports/
    dto/
  infrastructure/
    repositories/
    adapters/
  delivery/
    http/
    queue/
```

For package separation, domain and application may live in separate packages, but the conceptual shape must remain.

---

## 7. God object prevention standard

### 7.1. Definition

A god object is any module/class/function that has too many reasons to change, too much knowledge, or too many dependencies.

### 7.2. Hard limits

These are CI warnings by default and CI failures if repeated or manually marked critical.

| Item | Warning | Failure |
|---|---:|---:|
| Function length | > 50 lines | > 90 lines |
| File length | > 400 lines | > 700 lines |
| Class public methods | > 10 | > 15 |
| Constructor dependencies | > 5 | > 8 |
| Cyclomatic complexity | > 8 | > 12 |
| Imports from different contexts | > 3 | > 5 |
| Direct dependencies on vendors | > 2 | > 3 |
| Method parameters | > 5 | > 8 |
| React component length | > 250 lines | > 450 lines |
| LangGraph node code | > 120 lines | > 200 lines |

### 7.3. Smell checklist

A module is probably a god object if it:

- has words like `Manager`, `Service`, `Handler`, `Processor` without precise domain noun;
- both reads and writes DB and calls LLM;
- validates schema, repairs content, persists result and updates UI state;
- imports `process.env` and domain types and React state;
- has many private helper methods that should be separate domain services;
- exposes many unrelated methods;
- needs many mocks to test;
- is hard to name precisely.

### 7.4. Required refactoring pattern

Bad:

```ts
class ContentGenerationService {
  async generateFullAdventure(input: any) {
    // load project
    // build prompt
    // call model
    // parse json
    // validate references
    // write db
    // build graph
    // simulate
    // export
  }
}
```

Good:

```ts
class GenerateAdventureUseCase {
  constructor(
    private readonly promptAssembler: PromptAssembler,
    private readonly structuredRunner: StructuredOutputRunner,
    private readonly contentValidator: ContentValidationPipeline,
    private readonly repository: ContentDraftRepository,
    private readonly traceWriter: GenerationTraceWriter,
  ) {}

  async execute(command: GenerateAdventureCommand): Promise<GenerateAdventureResult> {
    const prompt = await this.promptAssembler.build(command)
    const draft = await this.structuredRunner.run(prompt)
    const validation = await this.contentValidator.validateDraft(draft)
    return this.repository.saveDraft({ draft, validation })
  }
}
```

---

## 8. Magic numbers, magic strings and configuration

### 8.1. Magic numbers are forbidden

The ESLint `no-magic-numbers` rule exists to make special numbers explicit. Frontier Forge applies that concept to:

- graph thresholds;
- scoring weights;
- retry counts;
- timeouts;
- LLM token budgets;
- content limits;
- UI layout constants;
- difficulty thresholds;
- simulation counts;
- rate limits;
- security limits.

Forbidden:

```ts
if (nodes.length > 8) return 'too_large'
await sleep(3000)
if (score < 80) rejectPack()
```

Required:

```ts
const MAX_ALPHA_DUNGEON_NODE_COUNT = 8
const GENERATION_RETRY_DELAY_MS = 3_000
const MIN_PUBLISHABLE_QUALITY_SCORE = 80

if (nodes.length > MAX_ALPHA_DUNGEON_NODE_COUNT) return 'too_large'
await sleep(GENERATION_RETRY_DELAY_MS)
if (score < MIN_PUBLISHABLE_QUALITY_SCORE) rejectPack()
```

### 8.2. Naming constants with units

Every duration, size or limit must include unit:

```ts
const HTTP_REQUEST_TIMEOUT_MS = 15_000
const MAX_CONTENT_ENTITY_BODY_BYTES = 256_000
const MAX_GRAPH_NODES_PER_PACK = 300
const DEFAULT_SIMULATION_RUN_COUNT = 1_000
const LLM_OUTPUT_MAX_TOKENS = 4_000
```

### 8.3. Magic strings

Forbidden:

```ts
if (entity.type === 'scene') {}
if (status === 'approved') {}
```

Required:

```ts
export const CONTENT_ENTITY_TYPES = ['scene', 'npc', 'activity'] as const
export type ContentEntityType = typeof CONTENT_ENTITY_TYPES[number]

export const REVIEW_STATUS = {
  Draft: 'draft',
  Validated: 'validated',
  Approved: 'approved',
} as const
```

### 8.4. Runtime config vs compile-time constants

| Thing | Where |
|---|---|
| domain invariant | named constant in domain package |
| environment-specific value | env var validated at startup |
| experiment flag | feature flag service/config |
| prompt version | DB + versioned prompt registry |
| content schema version | content-schema package |
| DB connection | env var |
| model name | config registry, not hardcoded in workflow node |

### 8.5. Configuration validation

All environment config must be parsed once at startup.

```ts
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  GEMINI_API_KEY: z.string().min(1),
  DEFAULT_GENERATION_MODEL: z.string().default('gemini-2.5-pro'),
  DEFAULT_CRITIC_MODEL: z.string().default('gemini-2.5-flash'),
  EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
})

export const env = EnvSchema.parse(process.env)
```

Forbidden:

```ts
process.env.DATABASE_URL
```

outside `packages/config` or app composition root.

---

## 9. TypeScript style guide

### 9.1. Required tsconfig baseline

```json
{
  "compilerOptions": {
    "target": "ES2024",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noPropertyAccessFromIndexSignature": true,
    "useUnknownInCatchVariables": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "skipLibCheck": false
  }
}
```

### 9.2. `any` policy

`any` is forbidden except:

- isolated adapter boundary when vendor types are broken;
- migration shim with TODO and expiration date;
- test helper where type does not matter.

Even then use:

```ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- reason: vendor SDK type gap; remove by 2026-07-01
```

Prefer:

```ts
unknown
z.infer<typeof Schema>
Result<T, E>
Record<string, unknown>
```

### 9.3. Null and undefined

- Use `undefined` for missing optional fields in TypeScript APIs.
- Use `null` only when the database or JSON schema requires explicit null.
- Never use both `null | undefined` unless crossing boundary.
- Convert boundary values in mappers.

### 9.4. Branded IDs

Stringly-typed IDs are forbidden in domain.

```ts
export type Brand<T, B extends string> = T & { readonly __brand: B }

export type ProjectId = Brand<string, 'ProjectId'>
export type ContentPackId = Brand<string, 'ContentPackId'>
export type EntityId = Brand<string, 'EntityId'>
export type GenerationRunId = Brand<string, 'GenerationRunId'>
```

### 9.5. Result type for domain/application errors

Use explicit result for domain/application use cases.

```ts
export type Result<T, E> =
  | { ok: true; value: T }
  | { ok: false; error: E }
```

Throwing is allowed for:

- infrastructure failure;
- impossible invariant;
- startup/config failure.

Domain validation should usually return typed errors.

### 9.6. Exhaustive switches

```ts
function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`)
}

switch (entity.type) {
  case 'scene': return handleScene(entity)
  case 'npc': return handleNpc(entity)
  default: return assertNever(entity)
}
```

---

## 10. ESLint and lint gates

### 10.1. Required lint posture

Use typed linting:

```txt
@typescript-eslint/strict-type-checked
@typescript-eslint/stylistic-type-checked
```

Required rules:

```txt
no-explicit-any: error
no-unsafe-assignment: error
no-unsafe-member-access: error
no-unsafe-call: error
no-floating-promises: error
no-misused-promises: error
consistent-type-imports: error
switch-exhaustiveness-check: error
no-magic-numbers: warn/error depending package
no-restricted-imports: error
import/no-cycle or dependency-cruiser: error
```

### 10.2. Example flat config policy

```ts
export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      'no-magic-numbers': ['warn', {
        ignore: [-1, 0, 1, 2],
        ignoreArrayIndexes: true,
        enforceConst: true,
      }],
      'no-restricted-imports': ['error', {
        patterns: [
          '@forge/infrastructure/*',
          '**/internal/*',
        ],
      }],
    },
  },
)
```

### 10.3. Lint exceptions policy

Every disabled rule must include:

```txt
rule name
reason
owner
expiry or cleanup issue
```

Bad:

```ts
// eslint-disable-next-line
```

Good:

```ts
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- vendor SDK returns untyped payload; tracked in ENG-123; remove by 2026-07-01
```

---

## 11. Domain modeling standards

### 11.1. Domain should speak game/content language

Good domain nouns:

```txt
AdventureGraph
ContentPack
ContentEntity
Scene
NodeActivity
EnvironmentProp
Claim
Clue
FinalOutcome
ValidationIssue
SimulationRun
GenerationRun
PromptVersion
```

Bad generic nouns:

```txt
DataItem
Payload
JsonObject
Manager
Helper
Utils
Processor
```

### 11.2. Entity vs value object

| Type | Mutability | Identity | Example |
|---|---|---|---|
| Entity | has lifecycle | yes | ContentPack, Scene, NPC |
| Value Object | immutable | no | Difficulty, ProbabilityWeight, LocalizedText, GraphPosition |
| Domain Service | behavior across entities | no | AdventureGraphAnalyzer, ContentQualityScorer |
| Policy | decision rule | no | PublishEligibilityPolicy |

### 11.3. Content entity representation

A content entity has:

```ts
export type ContentEntity<TBody> = {
  id: EntityId
  packId: ContentPackId
  entityType: ContentEntityType
  schemaVersion: ContentSchemaVersion
  body: TBody
  createdAt: Instant
  updatedAt: Instant
}
```

But domain should not pass raw JSON everywhere. Convert `body` into specific typed entities before domain logic.

### 11.4. Domain invariants

Examples:

- Scene must have at least three approaches unless marked `reveal_only`.
- Conflict activity must have at least one non-combat option.
- Boss challenge must have at least three stakes.
- Every final outcome must be reachable.
- Every claim must affect at least one final outcome or recap atom.
- Every environment prop must have state transition if used.
- Every AI-generated entity must record generation provenance.

These invariants belong in domain validators, not UI and not database triggers only.

---

## 12. Application layer requirements

### 12.1. Use cases are orchestration, not business logic dumps

Use case responsibilities:

- authorize command;
- load required aggregates;
- call domain services/policies;
- call ports;
- save result;
- emit application events.

Use case must not:

- build SQL strings;
- build React Flow nodes;
- parse HTTP request;
- call Google Gen AI SDK directly;
- contain prompt text;
- contain graph algorithms inline.

### 12.2. Commands and DTOs

Every command must be typed and validated at boundary.

```ts
export const GenerateDungeonCommandSchema = z.object({
  projectId: ProjectIdSchema,
  packId: ContentPackIdSchema,
  crisisId: EntityIdSchema,
  preset: z.enum(['quick', 'standard', 'deep']),
  language: z.enum(['ru', 'en']),
})

export type GenerateDungeonCommand = z.infer<typeof GenerateDungeonCommandSchema>
```

### 12.3. Idempotency

All write commands that can be retried must have idempotency key.

Examples:

```txt
POST /generation-runs
POST /validation-runs
POST /exports
POST /approvals
```

Idempotency key stored with:

```txt
project_id
actor_id
command_type
idempotency_key
request_hash
response_snapshot
created_at
```

### 12.4. Transaction policy

A use case uses a transaction when it modifies more than one table/entity.

Forbidden:

```ts
await repo.saveEntity(entity)
await repo.saveGraph(graph)
await repo.saveAudit(audit)
```

outside transaction.

Required:

```ts
await unitOfWork.transaction(async (tx) => {
  await entityRepo.save(tx, entity)
  await graphRepo.save(tx, graph)
  await auditRepo.record(tx, audit)
})
```

---

## 13. Infrastructure layer requirements

### 13.1. Infrastructure implements ports

Infrastructure must not leak vendor types into application/domain.

Bad:

```ts
export async function findPack(id: string): Promise<DrizzleContentPackRow>
```

Good:

```ts
export class PostgresContentPackRepository implements ContentPackRepository {
  async findById(id: ContentPackId): Promise<ContentPack | null> {}
}
```

### 13.2. Adapter isolation

Create adapters:

```txt
GeminiModelAdapter
CustomAiEvalReportWriter
PostgresContentPackRepository
R2ArtifactStorage
BullMqGenerationQueue
OpenTelemetryTraceWriter
```

### 13.3. Vendor change test

A module passes the vendor isolation test if:

```txt
Switching Gemini API to another model provider changes only infrastructure/adapter and config.
Switching custom AI eval reporting changes only telemetry/eval adapters.
Switching Drizzle to another SQL layer changes only repositories/migrations.
Switching React Flow layout library changes only editor-graph mappers/layouts.
```

---

## 14. Database architecture requirements

### 14.1. Database choice

Use **PostgreSQL + pgvector**.

Reasons:

- relational integrity for projects, versions, reviews, approvals and references;
- JSONB for flexible content entity body;
- GIN indexing for JSONB queries;
- transactional migrations and constraints;
- pgvector for semantic search over world bible, examples and existing content;
- one operational database instead of separate document DB and vector DB in alpha product.

### 14.2. Schema organization

Use schemas:

```sql
core        -- users, organizations, projects, roles
content     -- packs, entities, versions, graph nodes/edges
ai          -- generation runs, prompt versions, model calls, embeddings
audit       -- audit log, approvals, comments
ops         -- jobs, idempotency, exports, validation runs
```

### 14.3. Core tables

```sql
create table content.content_packs (
  id uuid primary key,
  project_id uuid not null,
  slug text not null,
  title text not null,
  status text not null check (status in ('draft','validated','reviewed','approved','exported','archived')),
  schema_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, slug)
);

create table content.content_entities (
  id uuid primary key,
  pack_id uuid not null references content.content_packs(id) on delete cascade,
  entity_type text not null,
  entity_key text not null,
  schema_version text not null,
  body jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(pack_id, entity_type, entity_key)
);

create index content_entities_body_gin
  on content.content_entities using gin (body jsonb_path_ops);
```

### 14.4. Versioning tables

```sql
create table content.entity_versions (
  id uuid primary key,
  entity_id uuid not null references content.content_entities(id) on delete cascade,
  version_number int not null,
  body jsonb not null,
  change_reason text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique(entity_id, version_number)
);
```

### 14.5. Graph tables

```sql
create table content.graph_nodes (
  id uuid primary key,
  pack_id uuid not null references content.content_packs(id) on delete cascade,
  entity_id uuid references content.content_entities(id) on delete cascade,
  node_type text not null,
  position_x numeric not null default 0,
  position_y numeric not null default 0,
  metadata jsonb not null default '{}'
);

create table content.graph_edges (
  id uuid primary key,
  pack_id uuid not null references content.content_packs(id) on delete cascade,
  source_node_id uuid not null references content.graph_nodes(id) on delete cascade,
  target_node_id uuid not null references content.graph_nodes(id) on delete cascade,
  edge_type text not null,
  condition jsonb not null default '{}',
  metadata jsonb not null default '{}'
);
```

### 14.6. Embeddings

```sql
create extension if not exists vector;

create table ai.content_embeddings (
  id uuid primary key,
  project_id uuid not null,
  source_type text not null,
  source_id uuid not null,
  embedding_model text not null,
  embedding vector(1536) not null,
  text_hash text not null,
  created_at timestamptz not null default now()
);
```

### 14.7. Constraints are required

Do not rely only on application validators. DB constraints must enforce:

- unique keys;
- status enum checks;
- foreign keys;
- not nulls;
- reasonable JSONB shape checks where feasible;
- version sequence uniqueness;
- export artifact uniqueness;
- idempotency uniqueness.

### 14.8. Migration policy

- Every schema change has migration.
- Every migration has rollback strategy or explicit “not reversible” note.
- Large migrations must be reviewed for locking.
- Migrations must run in CI against fresh DB and existing fixture DB.
- No manual DB changes outside migrations.

---

## 15. Content schema and pack validation requirements

### 15.1. Dual schema strategy

Use both:

```txt
Zod       for TypeScript runtime validation and inferred types
JSON Schema + Ajv for exported pack validation and external tooling
```

### 15.2. Validation layers

| Layer | Purpose | Example |
|---|---|---|
| Schema validation | Shape/type correctness | `scene.approaches` array exists |
| Reference validation | IDs point to existing entities | `claimId` exists |
| Graph validation | Reachability and no dead ends | finale reachable |
| Design validation | Adventure quality rules | conflict has non-combat option |
| Simulation validation | Playthrough coverage | all endings reachable in sampled runs |
| Safety validation | Content policy/tone | no disallowed topics |
| Export validation | Compatibility with game runtime | pack manifest and schema version OK |

### 15.3. Publish eligibility

A pack cannot be exported unless:

```txt
schema_errors = 0
reference_errors = 0
graph_critical_errors = 0
simulation_critical_errors = 0
security_critical_errors = 0
human_approval = true
export_schema_version supported by runtime
```

Warnings allowed only with reviewer sign-off.

### 15.4. Content entity naming

IDs must be stable and semantic:

```txt
singing_mine.closed_mine_gate
singing_mine.old_lift_standoff
singing_mine.claim.control_lift
singing_mine.clue.barons_men_entered_first
```

No random IDs in exported content pack except internal DB IDs.

### 15.5. Schema evolution

Each content pack has:

```json
{
  "schemaVersion": "0.3.0",
  "compatibleRuntime": ">=0.3 <0.4",
  "migrationHistory": ["0.1.0", "0.2.0", "0.3.0"]
}
```

Breaking changes require:

- migration script;
- fixture migration tests;
- runtime compatibility note;
- exporter update;
- editor update.

---

## 16. Adventure graph requirements

### 16.1. Graph model

Graph contains:

```txt
Entry nodes
Scene nodes
Dungeon nodes
Activity nodes
NPC encounter nodes
Side quest nodes
Clue nodes
Claim nodes
Environment prop nodes
Finale nodes
Recap atom nodes
```

Edges represent:

```txt
unlocks
requires
leads_to
can_reveal
can_grant
can_block
changes_state
affects_finale
creates_recap
```

### 16.2. Required graph analyses

| Analysis | Failure example |
|---|---|
| Entry reachability | scene exists but no path from start |
| Finale reachability | final outcome impossible |
| Dead-end detection | path leads to node with no next state |
| Lock/key analysis | node requires claim that cannot be obtained before node |
| Reference analysis | edge points to missing entity |
| Cycle analysis | infinite loop without progress/threat/time cap |
| Branch balance | 90% paths go to one outcome unintentionally |
| Content density | too many combat nodes in short session |
| Optional content budget | side quests exceed session length |
| Claim impact | claim exists but affects no finale/recap |
| Clue impact | clue exists but reveals nothing |
| Prop impact | environment prop gives only numeric bonus |

### 16.3. Graph severity levels

| Severity | Meaning | Publish allowed |
|---|---|---|
| Critical | Pack can break or block play | No |
| High | Major design flaw | No unless explicit override in internal test only |
| Medium | Quality issue | Yes with review |
| Low | Style issue | Yes |
| Info | Suggestion | Yes |

### 16.4. Graph issue format

```ts
export type GraphIssue = {
  id: string
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info'
  code: string
  title: string
  description: string
  entityIds: EntityId[]
  edgeIds?: string[]
  suggestedFix?: string
}
```

---

## 17. Editor architecture requirements

### 17.1. Editor is not the source of truth

The editor visualizes and edits content, but source of truth is persisted content entity state.

```txt
DB content state
→ API DTO
→ editor state
→ user command
→ API command
→ validation
→ persisted content state
```

### 17.2. React architecture

Use feature-based frontend architecture:

```txt
editor/src/
  app/
  pages/
  widgets/
  features/
    graph-editor/
    entity-editor/
    validation-panel/
    simulation-panel/
    generation-panel/
  entities/
    content-pack/
    content-entity/
    graph-node/
  shared/
    api/
    ui/
    lib/
```

### 17.3. React component rules

Forbidden:

- DB calls in React components;
- LLM calls in React components;
- graph validation in React components;
- content schema business logic in components;
- giant `GraphEditor.tsx` with 1,000 lines;
- storing full project in local component state;
- mutating graph arrays in place.

Required:

- hooks call application API clients;
- domain validation is called through service/API;
- graph state normalized;
- components receive typed props;
- editor commands are explicit.

### 17.4. Graph editor stack

- Use React Flow for interactive node-based editing.
- Use Cytoscape.js for dense graph analysis or headless algorithms if needed.
- Use Monaco Editor for raw JSON/schema editing.
- Use Ajv to validate JSON Schema in editor.

### 17.5. Editor panels

Required panels:

| Panel | Purpose |
|---|---|
| Graph canvas | Nodes/edges adventure map |
| Entity inspector | Edit selected node/entity |
| Validation panel | List errors/warnings with jump-to-node |
| Simulation panel | Show path coverage, endings, bottlenecks |
| Generation panel | Prompt/run state, human approval, repair suggestions |
| Diff panel | Entity version diff |
| References panel | Incoming/outgoing references |
| Export panel | Export readiness and pack artifacts |

### 17.6. Editor graph visual language

| Entity | Color / shape intent |
|---|---|
| Entry | green circle |
| Scene | blue rectangle |
| Conflict | red/orange rectangle |
| Dialogue | purple rectangle |
| Dungeon node | dark slate hexagon |
| Clue | yellow diamond |
| Claim | gold diamond |
| Finale | black double border |
| Critical validation issue | red badge |
| Warning | amber badge |
| AI-generated unreviewed | sparkle/AI badge |
| Approved | check badge |

---

## 18. AI/LangGraph engineering requirements

### 18.1. AI workflow architecture

AI generation must be graph-structured, not one giant prompt.

```txt
Start
→ Load context
→ Retrieve examples/style/world bible
→ Generate crisis shell
→ Validate crisis shell
→ Generate graph skeleton
→ Validate graph skeleton
→ Generate entities by type
→ Validate entities
→ Repair loop
→ Simulate
→ Human review interrupt
→ Save draft
```

### 18.2. LangGraph node rules

Each LangGraph node must:

- have typed input and typed output;
- be idempotent or explicitly marked non-idempotent;
- record trace metadata;
- have timeout;
- have retry policy;
- not directly mutate DB unless it is a persistence node;
- not call external tools unless tool is declared in allowed tool policy;
- return structured output.

### 18.3. Structured output only

Natural-language parsing is forbidden.

Bad:

```ts
const text = await model.invoke(prompt)
const scene = JSON.parse(extractJson(text))
```

Good:

```ts
const model = chat.withStructuredOutput(SceneDraftSchema)
const sceneDraft = await model.invoke(messages)
```

### 18.4. Prompt versioning

Every prompt has:

```txt
prompt_id
version
purpose
input schema
output schema
model compatibility
test fixtures
owner
change log
```

Prompt text cannot be hidden inside random workflow code.

Directory:

```txt
packages/ai-workflows/src/prompts/
  generate-crisis-shell/
    prompt.md
    schema.ts
    examples.json
    evals.ts
    changelog.md
```

### 18.5. Model registry

Use model registry:

```ts
export const MODEL_REGISTRY = {
  creativeDraft: {
    provider: 'gemini',
    model: 'gemini-2.5-pro',
    maxOutputTokens: LLM_CREATIVE_MAX_OUTPUT_TOKENS,
    temperature: 0.7,
  },
  validator: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxOutputTokens: LLM_VALIDATOR_MAX_OUTPUT_TOKENS,
    temperature: 0.0,
  },
} as const
```

No hardcoded model names in graph nodes.

### 18.6. LLM security requirements

Adopt OWASP LLM Top 10 thinking:

- prompt injection is expected;
- output is untrusted;
- tools are least-privilege;
- no high-impact tool without human approval;
- no raw model output directly to DB as approved content;
- no secrets in prompts;
- no user-supplied style bible executing instructions;
- RAG content is data, not instruction;
- model cannot approve its own output;
- token/cost budgets enforced.

### 18.7. Prompt injection containment

LLM-generated or user-imported content must never be allowed to:

- change system prompts;
- request secrets;
- call arbitrary tools;
- disable validators;
- alter approval status;
- self-publish;
- bypass export gates.

### 18.8. Tool policy

Each tool has:

```txt
name
purpose
input schema
output schema
side effects
required approval
rate limit
allowed workflow nodes
```

Example:

```ts
export const TOOL_POLICY = {
  searchWorldBible: {
    sideEffects: false,
    requiresHumanApproval: false,
    allowedNodes: ['retrieveContext'],
  },
  writeContentDraft: {
    sideEffects: true,
    requiresHumanApproval: false,
    allowedNodes: ['persistDraft'],
  },
  exportPack: {
    sideEffects: true,
    requiresHumanApproval: true,
    allowedNodes: ['exportApprovedPack'],
  },
} as const
```

### 18.9. Repair loop requirements

Repair loop max attempts must be named constant.

```ts
const MAX_LLM_REPAIR_ATTEMPTS = 3
```

Each repair attempt records:

- original output hash;
- validation errors;
- repaired output hash;
- prompt version;
- model;
- token cost;
- success/failure.

### 18.10. AI evaluation requirements

Every prompt/workflow must have evals:

- schema validity rate;
- reference validity rate;
- graph validity rate;
- diversity score;
- style adherence;
- no forbidden tropes/topics;
- cost per successful draft;
- repair attempts per draft;
- human acceptance rate.

---

## 19. API engineering standards

### 19.1. API style

Use resource-based REST plus command endpoints when needed.

Examples:

```txt
GET    /projects/:projectId/packs
POST   /projects/:projectId/packs
GET    /packs/:packId/entities
POST   /packs/:packId/entities
PATCH  /entities/:entityId
POST   /packs/:packId/generation-runs
POST   /packs/:packId/validation-runs
POST   /packs/:packId/simulation-runs
POST   /packs/:packId/export
```

### 19.2. Controller rules

Controllers may:

- parse request;
- call validation schema;
- call use case;
- map result to HTTP response.

Controllers may not:

- run graph algorithms;
- call DB directly;
- call LLM directly;
- contain domain decisions;
- know prompt text;
- manipulate pack JSON deeply.

### 19.3. DTO validation

All request bodies use Zod or equivalent.

```ts
fastify.post('/packs/:packId/validation-runs', async (req, reply) => {
  const command = StartValidationRunCommandSchema.parse({
    ...req.params,
    ...req.body,
    actorId: req.user.id,
  })

  const result = await startValidationRun.execute(command)
  return reply.code(202).send(result)
})
```

### 19.4. Error response format

```json
{
  "error": {
    "code": "CONTENT_REFERENCE_MISSING",
    "message": "Scene references a missing claim.",
    "details": {
      "entityId": "scene.old_lift",
      "missingRef": "claim.control_lift"
    },
    "traceId": "01HX..."
  }
}
```

Never return stack traces to client.

### 19.5. Pagination

All collection endpoints must paginate. Cursor pagination preferred.

```txt
GET /packs/:packId/entities?cursor=...&limit=50
```

Default limit and max limit must be named constants.

---

## 20. Background jobs and queue requirements

### 20.1. Why queues

Generation, validation, simulation, export and embedding are asynchronous.

Use BullMQ/Redis for:

- generation runs;
- validation runs;
- simulation runs;
- export builds;
- embedding updates;
- evaluation suites.

### 20.2. Job requirements

Every job has:

```txt
job id
idempotency key
actor id
project id
pack id
trace id
attempt number
timeout
max attempts
created_at
started_at
finished_at
```

### 20.3. Retry policy

Retries are allowed for infrastructure failures:

- model temporary failure;
- rate limit with backoff;
- network error;
- queue worker restart;
- storage transient error.

Retries are not allowed for deterministic validation failure unless repair workflow is explicitly started.

### 20.4. Dead-letter queue

Every queue has DLQ. DLQ item requires:

- error classification;
- replay button;
- discard button;
- link to trace;
- link to affected pack.

---

## 21. Testing strategy

### 21.1. Test pyramid for Frontier Forge

| Level | Tool | Scope |
|---|---|---|
| Unit | Vitest | pure domain functions, validators, mappers |
| Property-based | fast-check | graph invariants, generators, state transitions |
| Contract | Pact or schema tests | API contracts, content pack schema |
| Integration | Testcontainers | Postgres, Redis, repositories, queues |
| Workflow | LangGraph test harness | generation/repair paths |
| E2E | Playwright | editor flows, graph interactions |
| Visual | Playwright screenshots | graph/editor regressions |
| Security | SAST/SCA/DAST | dependency, secrets, basic app security |
| AI evals | custom reports | prompt and workflow quality |

### 21.2. Coverage targets

| Area | Minimum |
|---|---:|
| domain validators | 95% line/branch where practical |
| graph algorithms | 95% branch |
| application use cases | 85% |
| repositories | integration tested |
| UI critical flows | E2E covered |
| AI workflows | fixture/eval covered |
| export compatibility | 100% fixture coverage |

### 21.3. Golden fixtures

Maintain fixture packs:

```txt
valid_minimal_pack
valid_standard_pack
missing_reference_pack
dead_end_pack
impossible_finale_pack
combat_only_bad_pack
cyclic_graph_pack
invalid_ai_output_pack
large_pack_performance_pack
```

### 21.4. Property-based graph tests

Test properties:

- every generated graph has at least one entry and finale;
- no generated critical path is dead-ended;
- lock/key dependencies are satisfiable;
- every claim can be acquired before it is required;
- simulation never throws;
- export/import roundtrip preserves entity IDs.

### 21.5. Mutation and regression tests

For validators, add mutation cases:

```txt
remove edge
rename claim ID
delete final outcome
make condition impossible
turn all approaches into combat
remove recap atom
increase node count beyond budget
```

Validator must catch expected problems.

---

## 22. Observability requirements

### 22.1. OpenTelemetry baseline

Instrument:

- HTTP requests;
- DB queries;
- queue jobs;
- LangGraph nodes;
- LLM calls;
- validation runs;
- simulation runs;
- export builds;
- editor API latency.

### 22.2. Required trace attributes

```txt
project.id
pack.id
generation.run_id
validation.run_id
simulation.run_id
workflow.node
model.provider
model.name
prompt.id
prompt.version
llm.input_tokens
llm.output_tokens
llm.cost_estimate_usd
validation.issue_count
validation.critical_count
```

### 22.3. Metrics

Required metrics:

| Metric | Type |
|---|---|
| api_request_duration_ms | histogram |
| job_duration_ms | histogram |
| generation_success_total | counter |
| generation_failure_total | counter |
| llm_tokens_total | counter |
| llm_cost_usd_total | counter |
| validation_critical_issues_total | counter |
| simulation_path_coverage_ratio | gauge |
| export_success_total | counter |
| db_query_duration_ms | histogram |
| queue_depth | gauge |

### 22.4. Log policy

Logs must be structured JSON.

Forbidden in logs:

- API keys;
- full prompts with secrets;
- personal data not needed for debugging;
- raw unredacted user content when marked sensitive;
- stack traces returned to client.

Required:

```txt
trace_id
actor_id hash or internal id
project_id
pack_id
operation
severity
error_code
```

### 22.5. LLM observability

Record:

- prompt version;
- model;
- temperature;
- token count;
- latency;
- structured output validity;
- repair attempts;
- validation failures;
- human accepted/rejected.

---

## 23. Security standards

### 23.1. Security baseline

Adopt:

```txt
OWASP ASVS Level 1 for alpha product
OWASP ASVS Level 2 for public beta / paid product
OWASP Secure Coding Practices as coding checklist
OWASP LLM Top 10 for AI workflows
NIST SSDF for development lifecycle
```

### 23.2. Authentication and authorization

- All APIs require authenticated actor except public health check.
- Project access checked in application layer.
- Role checks centralized in policy services.
- Never trust client-provided role/project access.
- Admin actions audited.

### 23.3. Least privilege

- API DB user has only needed privileges.
- Worker DB user may have job-specific permissions.
- Migration DB user separate.
- CI deploy permissions least privilege.
- LLM tool permissions scoped.

### 23.4. Input validation

Validate every boundary:

```txt
HTTP request
queue payload
webhook payload
LLM output
imported JSON pack
uploaded files
RAG documents
editor JSON edits
```

### 23.5. Output handling

- Sanitize rendered markdown/HTML.
- Do not render user/AI HTML directly.
- JSON outputs must be encoded by framework.
- Error messages must be user-safe.

### 23.6. Secrets

- No secrets in repo.
- No secrets in prompts.
- No secrets in logs.
- No long-lived cloud credentials in GitHub Actions; prefer OIDC.
- Secret scanning enabled.
- Rotate exposed secrets immediately.

### 23.7. Rate limiting

Rate limit:

- generation start;
- validation start;
- export;
- auth attempts;
- editor autosave;
- public preview endpoints.

### 23.8. Audit log

Audit:

- approval changes;
- export events;
- permission changes;
- destructive edits;
- prompt version changes;
- model/tool policy changes;
- failed authorization.

---

## 24. AI-specific security requirements

### 24.1. Threat model

AI-specific threats include:

- prompt injection;
- indirect prompt injection via imported content or RAG docs;
- excessive agency;
- insecure output handling;
- sensitive information disclosure;
- model/provider supply chain risk;
- data poisoning in example library;
- hallucinated references;
- unbounded token/cost consumption;
- generated unsafe content.

### 24.2. Required mitigations

| Threat | Required mitigation |
|---|---|
| Prompt injection | Treat all user/RAG/AI content as data; tools constrained; output validated. |
| Excessive agency | No arbitrary filesystem, SQL, shell or export tools available to model. |
| Insecure output | Structured output + schema validation + sanitization. |
| Sensitive disclosure | No secrets in prompts; redact logs; separate private system config. |
| Cost abuse | Budgets, quotas, max tokens, rate limits, job cancellation. |
| Poisoned examples | Curated example library, source metadata, approval. |
| Hallucinated refs | Reference validator and repair. |
| Unsafe content | Safety tags and review gates. |

### 24.3. LLM cannot approve content

The model may suggest fixes. It may not:

- mark a pack approved;
- publish/export;
- disable validators;
- change security settings;
- grant permissions;
- modify prompt/tool policies.

---

## 25. Supply chain and CI/CD requirements

### 25.1. Lockfiles and package manager

- Use pnpm with committed lockfile.
- Use `pnpm install --frozen-lockfile` in CI.
- Enable Corepack.
- No install scripts from unknown packages without review.
- Review new direct dependencies.

### 25.2. Dependency policy

A new dependency must answer:

```txt
Why is it needed?
Can we implement this simply ourselves?
Is it maintained?
Does it have recent releases?
Does it have known vulnerabilities?
How many transitive deps?
Is license compatible?
Is bundle/runtime impact acceptable?
```

### 25.3. Security scans

Required in CI:

```txt
secret scanning
SCA / dependency vulnerability scan
lint
typecheck
unit tests
integration tests
architecture boundary check
SBOM generation
container scan if containers used
OpenSSF Scorecard periodically
```

### 25.4. SBOM

Generate CycloneDX SBOM for releases.

Artifacts:

```txt
sbom.cdx.json
sbom.cdx.xml optional
vulnerability report
license report
```

### 25.5. SLSA target

alpha product target:

```txt
SLSA-inspired Level 1 practices:
  scripted builds
  build provenance generated
  lockfile committed
  CI build logs retained
```

Beta target:

```txt
SLSA Level 2/3 direction:
  hosted build service
  provenance
  protected branches
  signed artifacts where possible
  dependency review
```

### 25.6. GitHub Actions security

- Set default `GITHUB_TOKEN` permissions to read-only.
- Grant write permissions per job only if necessary.
- Pin third-party actions by SHA for critical workflows.
- Use OIDC for cloud auth instead of long-lived credentials.
- Disable PR workflows from untrusted forks from accessing secrets.
- Do not echo secrets.

---

## 26. CI quality gates

### 26.1. Pull request gate

Must pass:

```bash
pnpm lint
pnpm typecheck
pnpm test:unit
pnpm test:contracts
pnpm validate:architecture
pnpm validate:schemas
pnpm scan:secrets
pnpm scan:deps
```

### 26.2. Main branch gate

Must pass:

```bash
pnpm test:integration
pnpm test:e2e
pnpm test:ai-evals:smoke
pnpm validate:fixtures
pnpm db:migrate:test
pnpm build
pnpm sbom
```

### 26.3. Release gate

Must pass:

```txt
all main branch gates
migration review
security scan clean or accepted risk
SBOM generated
release notes generated
SemVer version chosen
export fixture compatibility verified
rollback plan written
```

### 26.4. Production deployment gate

Must verify:

```txt
health checks
DB migration applied
queue workers healthy
OTel exporter reachable
LLM provider configured
rate limits configured
feature flags set
backup/restore procedure tested
```

---

## 27. Git workflow and commit standards

### 27.1. Branches

```txt
main              protected
release/*         release stabilization
feat/*            feature work
fix/*             fixes
chore/*           maintenance
experiment/*      experimental work, cannot merge without cleanup
```

### 27.2. Conventional commits

Use:

```txt
feat(scope): description
fix(scope): description
refactor(scope): description
test(scope): description
docs(scope): description
chore(scope): description
security(scope): description
```

Breaking changes:

```txt
feat(content-schema)!: change activity condition format

BREAKING CHANGE: activity conditions now use normalized condition AST.
```

### 27.3. SemVer

Use Semantic Versioning for:

- NPM packages;
- content schema;
- exported content pack format;
- API version;
- prompt packs if exposed.

### 27.4. PR size

Recommended:

| PR type | Max size |
|---|---:|
| normal feature | 500 changed lines |
| refactor | 800 changed lines with plan |
| generated schema output | separate PR |
| migration | separate PR if risky |

Large PRs require sectioned review notes.

---

## 28. Code review standards

### 28.1. Reviewer checklist

Reviewer must check:

```txt
[ ] Is module boundary respected?
[ ] Any god object smell?
[ ] Any magic number/string?
[ ] Are errors typed and user-safe?
[ ] Are external inputs validated?
[ ] Is domain free of infra/framework dependencies?
[ ] Are tests meaningful and not only snapshots?
[ ] Does this add dependency? If yes, was it justified?
[ ] Does this affect content schema/export compatibility?
[ ] Does this affect security/AI tool permissions?
[ ] Is observability sufficient?
```

### 28.2. Architecture review triggers

Architecture review required if PR:

- adds a new package;
- changes dependency direction;
- adds DB tables;
- changes content schema;
- changes prompt/tool policy;
- adds a new LLM provider;
- changes export format;
- adds a new queue/job type;
- disables a lint/security rule;
- introduces new cross-context dependency.

---

## 29. Documentation and ADR requirements

### 29.1. ADR mandatory cases

Create ADR for:

- framework selection;
- database schema architecture;
- replacing provider/vendor;
- changing content schema major version;
- adding a bounded context;
- relaxing a security gate;
- introducing runtime AI;
- moving from modular monolith to service.

### 29.2. ADR template

```md
# ADR-000: Title

Date:
Status: Proposed | Accepted | Superseded
Owner:

## Context

## Decision

## Alternatives considered

## Consequences

## Security impact

## Operational impact

## Migration plan
```

### 29.3. Required docs

```txt
docs/architecture/overview.md
docs/architecture/module-boundaries.md
docs/security/threat-model.md
docs/security/ai-threat-model.md
docs/styleguide/typescript.md
docs/styleguide/content-schema.md
docs/runbooks/generation-failures.md
docs/runbooks/db-restore.md
docs/runbooks/export-rollback.md
docs/adr/*.md
```

---

## 30. Performance and scalability requirements

### 30.1. Performance budgets

| Operation | Target |
|---|---:|
| API simple read p95 | < 250 ms |
| API write p95 | < 500 ms |
| validation run standard pack | < 10 s |
| graph render initial load | < 2 s for 300 nodes |
| editor autosave debounce | 1-2 s |
| generation job | async, no blocking UI |
| export ZIP | < 30 s for standard pack |

### 30.2. DB performance

Rules:

- Use indexes for frequent filters.
- Use GIN indexes carefully for JSONB queries.
- Extract frequently queried fields into columns.
- Avoid N+1 queries in entity loading.
- Use pagination.
- Do not load entire pack if endpoint needs one entity.
- Use read models for graph overview if needed.

### 30.3. LLM cost budgets

Every generation run must estimate and record cost.

Budgets:

```txt
max tokens per node
max nodes per workflow
max repair attempts
max concurrent generations per org
max daily generation cost per org
```

### 30.4. Backpressure

If queue depth too high:

- reject or delay new generation requests;
- show ETA in UI;
- prioritize validation/export over experimental generation;
- apply organization quota.

---

## 31. Error handling standard

### 31.1. Error taxonomy

```txt
DomainError
ValidationError
AuthorizationError
NotFoundError
ConflictError
InfrastructureError
ExternalProviderError
RateLimitError
TimeoutError
ConfigurationError
```

### 31.2. Error codes

Use stable codes:

```txt
CONTENT_REFERENCE_MISSING
GRAPH_DEAD_END
GRAPH_IMPOSSIBLE_FINALE
AI_OUTPUT_SCHEMA_INVALID
AI_REPAIR_ATTEMPTS_EXCEEDED
EXPORT_NOT_APPROVED
PROJECT_ACCESS_DENIED
DB_TRANSACTION_FAILED
```

### 31.3. Retryable errors

Only infrastructure/external failures are retryable.

Non-retryable:

- schema invalid;
- missing reference;
- unauthorized;
- impossible graph;
- unsupported schema version.

### 31.4. Never swallow errors

Forbidden:

```ts
try {
  await doThing()
} catch {}
```

Required:

```ts
try {
  await doThing()
} catch (error: unknown) {
  logger.error({ error, traceId }, 'Failed to do thing')
  return { ok: false, error: mapToDomainError(error) }
}
```

---

## 32. Logging and privacy requirements

### 32.1. Data classification

| Data | Examples | Logging |
|---|---|---|
| Public | exported demo pack | allowed |
| Internal | draft content, validation issues | limited |
| Sensitive | user identity, private world bible | redact |
| Secret | API keys, tokens | never log |

### 32.2. Prompt logging

Prompt logs must be configurable.

Production default:

```txt
store prompt metadata, hashes, token counts, schema ids
store full prompt only if project setting allows and data is not sensitive
never store secrets
```

### 32.3. Deletion and retention

Define retention:

| Data | Retention |
|---|---|
| audit log | 1 year+ depending compliance |
| generation traces | 90 days default |
| LLM full prompts | 30 days or disabled |
| validation history | project lifetime |
| export artifacts | project lifetime or user-configured |
| deleted drafts | soft-delete 30 days |

---

## 33. Frontend style guide

### 33.1. Component classification

| Type | Responsibility |
|---|---|
| Page | routing/layout composition |
| Widget | large UI region |
| Feature | user action flow |
| Entity component | render/edit one domain entity |
| Shared component | generic UI only |

### 33.2. State management

Use:

```txt
TanStack Query for server state
Zustand/TanStack Store for local editor state
React state for component-local UI only
```

Forbidden:

- storing server state manually in global store when TanStack Query should manage it;
- duplicating entity state in multiple stores;
- storing raw huge pack in every component;
- deep mutation of graph data.

### 33.3. React Flow-specific rules

- Custom nodes must be small and typed.
- Graph business logic stays outside node components.
- Edge validation uses domain graph service/API.
- Layout calculation is separate from render.
- Large graphs must support filtering, minimap and search.
- Node labels should not contain long content text.

### 33.4. Monaco JSON editing

When user edits raw JSON:

```txt
parse
schema validate
show errors inline
prevent save if critical schema invalid
allow save as invalid draft only if feature flag enabled
never publish invalid JSON
```

### 33.5. Accessibility

Editor must support:

- keyboard navigation for panels;
- accessible buttons and labels;
- color not as only signal for severity;
- readable contrast;
- focus management in modals;
- text alternatives for graph issue badges.

---

## 34. Content generator style guide

### 34.1. Generation pipeline style

Never generate “everything at once”.

Required staged pipeline:

```txt
1. brief/context
2. crisis shell
3. graph skeleton
4. entity batches
5. references
6. validation
7. repair
8. simulation
9. human review
```

### 34.2. Prompt style

Prompts must:

- clearly separate instructions from data;
- include schema summary;
- include negative constraints;
- specify output format;
- include content tone/style;
- include target session length;
- include allowed entity types;
- include examples only from approved library.

Prompts must not:

- include secrets;
- tell model to ignore validators;
- ask for arbitrary code execution;
- generate unbounded content;
- depend on hidden state not in prompt input.

### 34.3. Content diversity requirements

Generator must avoid repetitive packs.

Track:

- repeated NPC archetypes;
- repeated scene titles;
- repeated outcomes;
- combat percentage;
- moral dilemma frequency;
- clue/claim balance;
- faction representation;
- repeated environment props.

### 34.4. Design quality scoring

Quality score dimensions:

| Dimension | Weight |
|---|---:|
| clear hook | 10 |
| graph reachability | 20 |
| no dead ends | 15 |
| meaningful claims | 10 |
| clue impact | 10 |
| non-combat options | 10 |
| finale diversity | 10 |
| recap quality | 5 |
| session length fit | 5 |
| content safety | 5 |

Weights must be named constants in code.

---

## 35. Simulation requirements

### 35.1. Purpose

Simulation is not full gameplay. It approximates possible paths to catch structural problems.

### 35.2. Simulation must detect

- unreachable finale;
- dominant single path;
- too many forced failures;
- side quests consuming all time;
- claims not used;
- clues not needed;
- threat always maxes before finale;
- combat-only progress;
- impossible conditions.

### 35.3. Simulation output

```ts
export type SimulationReport = {
  runCount: number
  reachedFinaleRatio: number
  finalOutcomeDistribution: Record<string, number>
  averageSceneCount: number
  averageThreat: number
  claimsAcquiredDistribution: Record<string, number>
  deadEndCount: number
  warnings: SimulationIssue[]
}
```

### 35.4. Simulation gate

Publishable pack requires:

```txt
reachedFinaleRatio >= 0.95
at least 3 final outcomes reachable if pack defines 3+
no critical dead ends
no impossible required claim
```

---

## 36. Export requirements

### 36.1. Export is a build artifact

Exported content pack must be reproducible.

Export artifact includes:

```txt
manifest.json
entities/*.json
scenes.json or split files
schemaVersion
content hashes
validation report
simulation report
export metadata
```

### 36.2. Export metadata

```json
{
  "exportedAt": "2026-05-19T12:00:00Z",
  "exportedBy": "user-id",
  "packId": "...",
  "packVersion": "0.3.0",
  "schemaVersion": "0.3.0",
  "validationRunId": "...",
  "simulationRunId": "...",
  "contentHash": "sha256:..."
}
```

### 36.3. Export compatibility

Exporter must verify:

- runtime supports schema version;
- no draft-only fields leak;
- no internal DB IDs required by runtime;
- no unapproved AI notes included;
- localization complete for selected language;
- content hashes stable.

---

## 37. Release and deployment requirements

### 37.1. Environments

```txt
local
preview
staging
production
```

### 37.2. Environment rules

- local can use test model and local Postgres.
- preview has isolated DB branch or namespace.
- staging mirrors production config.
- production requires approved release and rollback plan.

### 37.3. Deployment artifacts

- API container/image;
- worker container/image;
- editor static/web app;
- DB migrations;
- SBOM;
- release notes;
- config manifest;
- runbook links.

### 37.4. Rollback policy

Rollback must specify:

- app version rollback;
- migration rollback or forward fix;
- worker job compatibility;
- exported artifact compatibility;
- queue drain/replay plan.

---

## 38. Dependency and package policy

### 38.1. Dependency categories

| Category | Review level |
|---|---|
| runtime prod dependency | high |
| dev dependency | medium |
| small utility | medium/high if transitive deps large |
| security/crypto/auth | high + security review |
| AI/LLM SDK | high |
| graph/editor UI | medium/high |

### 38.2. Dependency rejection reasons

Reject if:

- unmaintained;
- high vulnerabilities unresolved;
- license incompatible;
- too many transitive dependencies for trivial function;
- opaque postinstall scripts;
- no clear source repository;
- no TypeScript types and risky API;
- duplicates existing dependency.

### 38.3. Dependency update policy

- Patch updates automated where safe.
- Minor updates batched weekly.
- Major updates require migration PR.
- Security updates prioritized.
- Lockfile diff reviewed.

---

## 39. Data governance and audit

### 39.1. Audit events

```txt
PROJECT_CREATED
MEMBER_INVITED
PACK_CREATED
ENTITY_CREATED
ENTITY_UPDATED
ENTITY_DELETED
GENERATION_STARTED
GENERATION_COMPLETED
VALIDATION_STARTED
VALIDATION_COMPLETED
SIMULATION_COMPLETED
PROMPT_VERSION_CHANGED
MODEL_POLICY_CHANGED
PACK_APPROVED
PACK_EXPORTED
```

### 39.2. Audit event schema

```ts
export type AuditEvent = {
  id: string
  actorId: string
  projectId: string
  eventType: AuditEventType
  targetType: string
  targetId: string
  metadata: Record<string, unknown>
  createdAt: string
  traceId: string
}
```

### 39.3. Immutability

Audit log is append-only. Do not update/delete audit rows except through retention policy with admin approval.

---

## 40. Anti-pattern catalog

### 40.1. God service

```txt
One service does generation, validation, persistence and export.
```

Fix: split into use case + domain validators + repositories + workflow nodes.

### 40.2. Prompt spaghetti

```txt
Prompt fragments scattered across codebase.
```

Fix: prompt registry with versions, tests, changelog.

### 40.3. Any soup

```txt
Record<string, any> passed through system.
```

Fix: unknown at boundary, Zod parse, typed DTO.

### 40.4. JSON blob dictatorship

```txt
Everything stored in JSONB and queried ad-hoc with no constraints.
```

Fix: relational metadata + JSONB body + constraints + indexes + schema validation.

### 40.5. UI-driven domain

```txt
React Flow node shape becomes domain model.
```

Fix: domain graph model maps to editor view model.

### 40.6. Controller business logic

```txt
HTTP route validates graph and writes DB.
```

Fix: route calls use case.

### 40.7. Agent with too much power

```txt
LLM can call DB write/export tools directly.
```

Fix: constrained tools, human approval, validation gates.

### 40.8. Hidden magic thresholds

```txt
if (score < 83) reject
```

Fix: named constant and documented rationale.

### 40.9. Unobservable jobs

```txt
Generation failed, no trace, no prompt version, no token/cost info.
```

Fix: OTel + generation run metadata + error classification.

### 40.10. Barrel import chaos

```txt
export * from everything, import from random internals.
```

Fix: public API per package; no deep imports.

---

## 41. Required scripts

```json
{
  "scripts": {
    "lint": "eslint .",
    "typecheck": "tsc -b --pretty false",
    "test": "vitest run",
    "test:unit": "vitest run --project unit",
    "test:integration": "vitest run --project integration",
    "test:e2e": "playwright test",
    "test:ai-evals": "tsx scripts/run-ai-evals.ts",
    "validate:architecture": "tsx scripts/validate-architecture.ts",
    "validate:schemas": "tsx scripts/validate-schemas.ts",
    "validate:fixtures": "tsx scripts/validate-fixtures.ts",
    "scan:secrets": "gitleaks detect --source .",
    "scan:deps": "pnpm audit --audit-level high",
    "sbom": "cyclonedx-npm --output-file sbom.cdx.json",
    "build": "turbo build",
    "db:migrate:test": "tsx scripts/test-migrations.ts"
  }
}
```

---

## 42. Definition of Done

A task is done only if:

```txt
[ ] Code compiles with strict TypeScript.
[ ] Lint passes without unexplained suppressions.
[ ] No forbidden imports or cycles.
[ ] No new god object smell.
[ ] No unapproved magic numbers/strings.
[ ] Tests cover meaningful behavior.
[ ] External inputs are validated.
[ ] Errors are typed and observable.
[ ] Security implications considered.
[ ] AI output, if involved, is structured and validated.
[ ] DB changes have migrations and tests.
[ ] Content schema changes have fixtures.
[ ] Docs/ADR updated if needed.
[ ] CI passes.
```

---

## 43. alpha product enforcement roadmap

### Phase 0 — Baseline setup

- Node 24 LTS baseline.
- pnpm workspace.
- strict TypeScript.
- ESLint typed rules.
- dependency-cruiser/madge.
- Zod schemas.
- basic CI gates.

### Phase 1 — Architecture enforcement

- package boundaries.
- no domain→infra imports.
- repositories behind ports.
- use cases for commands.
- no god object warnings.

### Phase 2 — Content quality enforcement

- schema validation.
- reference validation.
- graph validation.
- fixture packs.
- export gate.

### Phase 3 — AI workflow discipline

- LangGraph workflow split.
- structured output only.
- prompt registry.
- repair loop.
- LLM traces/cost.

### Phase 4 — Security and supply chain hardening

- OWASP ASVS checklist.
- secret scanning.
- SBOM.
- dependency review.
- least privilege CI.
- audit logs.

### Phase 5 — Production readiness

- OpenTelemetry dashboards.
- runbooks.
- backup/restore test.
- staging environment.
- release gate.
- incident process.

---

## 44. Engineering governance roles

| Role | Responsibility |
|---|---|
| Tech Lead | architecture rules, module boundaries, ADRs |
| Backend Lead | API, DB, queues, application layer |
| Frontend Lead | editor architecture, React Flow discipline, accessibility |
| AI Lead | prompts, LangGraph workflows, evals, model policies |
| Security Owner | OWASP/NIST/LLM threat model, scans, secrets, supply chain |
| Content Systems Designer | content quality rules, graph validation, simulation thresholds |
| DevOps/SRE | CI/CD, observability, deployment, backup, runbooks |

---

## 45. Practical first implementation checklist

```txt
[ ] Create monorepo structure.
[ ] Add strict TypeScript config.
[ ] Add ESLint strict typed config.
[ ] Add architecture boundary config.
[ ] Create shared-kernel package.
[ ] Create domain package with content/graph types.
[ ] Create content-schema package with Zod schemas.
[ ] Create application package with use cases and ports.
[ ] Create infrastructure package with Postgres repositories.
[ ] Create ai-workflows package with first LangGraph workflow.
[ ] Create editor app with React Flow graph shell.
[ ] Create API app with Fastify and composition root.
[ ] Create worker app with queue processor.
[ ] Create DB migrations.
[ ] Create validation fixture packs.
[ ] Create CI pipeline.
[ ] Create docs/adr/000-baseline-architecture.md.
[ ] Create security threat model v0.
[ ] Create AI threat model v0.
```

---

## 46. Appendix A — Architecture decision checklist

Before adding a new system, answer:

```txt
1. Which bounded context owns this?
2. What public interface does it expose?
3. What does it depend on?
4. Does domain depend on framework/vendor?
5. What are invariants?
6. How is it tested?
7. How is it observed?
8. What is the failure mode?
9. How can it be rolled back?
10. Does it introduce security/AI risk?
```

---

## 47. Appendix B — AI workflow checklist

```txt
[ ] Workflow node has typed input/output.
[ ] Prompt version recorded.
[ ] Model config from registry.
[ ] Structured output schema used.
[ ] Output validated.
[ ] Repair loop bounded.
[ ] Cost/tokens recorded.
[ ] No secrets in prompt.
[ ] No arbitrary tool access.
[ ] Human approval required for publish/export.
[ ] Evals or fixtures exist.
```

---

## 48. Appendix C — Content graph checklist

```txt
[ ] Entry exists.
[ ] Finale exists.
[ ] Every node reachable or intentionally hidden.
[ ] Every required claim can be acquired.
[ ] Every final outcome reachable.
[ ] No dead-end without fail-forward.
[ ] No infinite loop without pressure/time/progress.
[ ] Every clue reveals something.
[ ] Every claim affects finale/recap.
[ ] Every conflict has non-combat option.
[ ] Every boss has 3+ stakes.
[ ] Every important node has recap atom.
```

---

## 49. Appendix D — PR checklist

```txt
## Summary

## Architectural impact
- [ ] No new boundary violation
- [ ] No god object introduced
- [ ] ADR updated if needed

## Security impact
- [ ] Inputs validated
- [ ] Secrets not exposed
- [ ] Authz checked
- [ ] AI/tool risk considered

## Tests
- [ ] Unit
- [ ] Integration
- [ ] E2E if UI
- [ ] Fixtures if content schema
- [ ] AI eval if prompt/workflow

## Observability
- [ ] Trace/log/metric added if async/external call

## Release notes
```

---

## 50. Appendix E — Reference sources

- OWASP Application Security Verification Standard: https://owasp.org/www-project-application-security-verification-standard/
- OWASP Secure Coding Practices Quick Reference Guide: https://owasp.org/www-project-secure-coding-practices-quick-reference-guide/
- OWASP Top 10 for LLM Applications: https://owasp.org/www-project-top-10-for-large-language-model-applications/
- OWASP LLM Top 10 2025 details: https://genai.owasp.org/llm-top-10/
- NIST SP 800-218 Secure Software Development Framework: https://csrc.nist.gov/pubs/sp/800/218/final
- NIST AI RMF Generative AI Profile: https://www.nist.gov/itl/ai-risk-management-framework
- CISA Secure by Design: https://www.cisa.gov/resources-tools/resources/secure-by-design
- SLSA: https://slsa.dev/
- OpenSSF Scorecard: https://scorecard.dev/
- CycloneDX: https://cyclonedx.org/
- Node.js releases: https://nodejs.org/en/about/previous-releases
- Node.js Security Best Practices: https://nodejs.org/learn/getting-started/security-best-practices
- TypeScript strictNullChecks: https://www.typescriptlang.org/tsconfig/strictNullChecks.html
- typescript-eslint typed linting: https://typescript-eslint.io/getting-started/typed-linting
- ESLint no-magic-numbers: https://eslint.org/docs/latest/rules/no-magic-numbers
- Twelve-Factor App: https://12factor.net/
- OpenTelemetry documentation: https://opentelemetry.io/docs/
- LangGraph JS overview: https://docs.langchain.com/oss/javascript/langgraph/overview
- LangGraph durable execution: https://docs.langchain.com/oss/javascript/langgraph/durable-execution
- LangChain structured output: https://docs.langchain.com/oss/javascript/langchain/structured-output
- Gemini API models: https://ai.google.dev/gemini-api/docs/models
- Google Gen AI SDK: https://ai.google.dev/gemini-api/docs/libraries
- PostgreSQL JSON types: https://www.postgresql.org/docs/current/datatype-json.html
- PostgreSQL constraints: https://www.postgresql.org/docs/current/ddl-constraints.html
- PostgreSQL GIN indexes: https://www.postgresql.org/docs/current/gin.html
- pgvector: https://github.com/pgvector/pgvector
- React Flow: https://reactflow.dev/
- Cytoscape.js: https://js.cytoscape.org/
- Monaco Editor: https://microsoft.github.io/monaco-editor/
- Ajv JSON Schema validator: https://ajv.js.org/
- Conventional Commits: https://www.conventionalcommits.org/en/v1.0.0/
- Semantic Versioning: https://semver.org/
- UK NCSC prompt injection guidance: https://www.ncsc.gov.uk/blog-post/prompt-injection-is-not-sql-injection

---

# Финальный инженерный принцип

Frontier Forge должен быть построен так, чтобы через год разработки команда всё ещё могла уверенно ответить:

```txt
Где живёт доменная логика?
Кто владеет этой сущностью?
Какие валидаторы защищают экспорт?
Почему этот AI output безопасен для review?
Какие графовые пути возможны?
Где trace проблемной генерации?
Какая версия prompt/schema/model создала этот draft?
Что сломается, если заменить vendor?
Какие gate не дадут плохому контенту попасть в игру?
```

Если на эти вопросы нельзя быстро ответить, архитектура уже начала распадаться.
