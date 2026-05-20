# Frontier Forge — инженерный blueprint контент-генератора приключений

**Версия:** 0.1  
**Дата:** 2026-05-19  
**Статус:** проектный документ для разработки отдельного продукта  
**Целевая аудитория:** backend-инженеры, frontend-инженеры, AI/LLM-инженеры, game designers, технический продюсер  
**База:** система «Хроники Пограничья» / браузерная adventure-room игра / content packs / crisis-based приключения

---

## 0. Исполнительное резюме

`Frontier Forge` — отдельный инженерный проект для создания, редактирования, проверки, симуляции и экспорта контент-паков приключений для «Хроник Пограничья Online».

Это **не игровой backend** и не замена Supabase game state. Это **authoring, generation and validation platform**, которая выпускает статические JSON content packs, совместимые с игровой платформой.

Главная цель:

> Позволить дизайнерам и авторам быстро создавать кризисы, данжи, узлы, диалоги, бои с окружением, побочные квесты, случайные NPC-встречи, улики, финалы, recap-атомы и story badges — при этом автоматически проверять, что приключение логически связано, играбельно, не имеет тупиков и даёт разные финалы.

Ключевые принципы:

1. **Generated, but human-owned.** LLM помогает создавать и чинить контент, но человек утверждает финальную версию.
2. **JSON-first.** Итоговый экспорт — versioned static JSON pack.
3. **Graph-first.** Приключение хранится и визуализируется как граф: узлы, активности, переходы, улики, претензии, финалы.
4. **Validation-first.** Каждый pack проходит schema validation, reference validation, graph validation, simulation validation и design quality validation.
5. **No tactical grid in generator alpha product.** Бои строятся через conflict activities, environment props и node outcomes, а не через клетки, HP и инициативу.
6. **No unbounded AI runtime.** Генератор работает в authoring phase. Игровой runtime должен использовать готовый content pack.

Рекомендуемый стек:

```txt
Runtime / Backend:
  Node.js 22 LTS или актуальная LTS
  TypeScript
  Fastify или NestJS; рекомендация: Fastify для alpha product, NestJS если команда любит enterprise-структуру
  LangChain.js
  LangGraph.js
  Zod
  Drizzle ORM или Prisma; рекомендация: Drizzle для строгого SQL-first контроля

Database:
  PostgreSQL + pgvector
  JSONB для content entity body
  relational tables для версий, графов, ревью, генераций, симуляций
  pgvector для semantic retrieval по world bible, style bible, прошлым сценам

Frontend / Editor:
  Next.js или Vite React; рекомендация: Next.js App Router, если нужен полноценный web app
  React Flow для node-based editor и интерактивного графа
  Cytoscape.js опционально для graph analysis / reachability / dense graphs
  Monaco Editor для JSON/schema editing
  Tailwind CSS
  Zustand или TanStack Store
  TanStack Query

Async / Jobs:
  BullMQ + Redis для очередей генерации и симуляции
  LangGraph Postgres checkpointer для stateful generation workflow

Artifacts:
  S3-compatible storage: Cloudflare R2 / MinIO / Supabase Storage
  Export ZIP with content pack JSON files
```

---

## 1. Контекст текущей игры

Базовая игра уже спроектирована как браузерная session-based / async multiplayer adventure game, где игрок входит по ссылке, выбирает героя и проходит кризис, а сервер автоматизирует броски, правила, прогресс, угрозу, претензии и финал.

Существующая игровая архитектура предполагает:

- static JSON content packs;
- Zod validation content pack;
- server-authoritative game state;
- event log + snapshot;
- replay, debug, analytics, async;
- PixiJS как визуальный слой карты;
- React/Tailwind как UI для сцен, карточек, модалок, чата и логов;
- первый vertical slice: 1 кризис, 12–15 сцен, 5 финалов, Firebase chat, Supabase event log, PixiJS карта и shareable recap.

`Frontier Forge` должен выдавать именно такой тип паков, но расширенный под новые подсистемы:

```txt
crises
regions
map_nodes
node_activities
activity_steps
activity_options
scenes
dungeon_sites
dungeon_nodes
enemies
environment_props
boss_challenges
side_quests
npc_encounters
rumors
clues
mysteries
truth_variants
npc_relationships
personal_hooks
camp_events
secrets
claims
final_outcomes
consequences
recap_atoms
story_badges
localization
```

---

## 2. Что именно строим

### 2.1. Название проекта

Рабочее название: **Frontier Forge**.

### 2.2. Продуктовое определение

`Frontier Forge` — это web-приложение для авторов приключений, которое позволяет:

1. Создать adventure brief.
2. Сгенерировать crisis pack через LangGraph workflow.
3. Просмотреть результат как граф приключения.
4. Проверить связи, тупики, недостижимые сцены, перепады угрозы и нелогичные финалы.
5. Отредактировать сцены, узлы, активности, диалоги, бои и окружение.
6. Запустить симуляцию прохождений ботами.
7. Получить validation report.
8. Экспортировать production-ready JSON content pack.

### 2.3. Не делаем в alpha product

```txt
- Не делаем полноценный VTT.
- Не делаем игровой runtime.
- Не генерируем live narration на каждом ходе игрока.
- Не делаем marketplace в первой версии.
- Не делаем тактический бой на клетках.
- Не делаем физический движок.
- Не делаем открытый мир без фокуса.
- Не допускаем бесконечную процедурную генерацию без human review.
```

### 2.4. Что считается готовым результатом alpha product

alpha product считается готовым, если инженерная команда может:

```txt
1. Ввести brief кризиса.
2. Запустить LangGraph generation run.
3. Получить 1 pack с:
   - crisis
   - 5–7 map/dungeon nodes
   - 8–12 node activities
   - 2–3 conflict activities
   - 8–10 clues
   - 4–6 claims
   - 3–5 final outcomes
   - 10–20 recap atoms
4. Увидеть adventure graph в редакторе.
5. Найти и исправить validation errors.
6. Запустить 50–200 симуляций прохождения.
7. Экспортировать ZIP content pack.
8. Импортировать pack в игровой прототип.
```

---

## 3. Главные продуктовые требования

### 3.1. Генератор должен создавать не текст, а систему

Каждый generated pack должен содержать не просто литературное описание, а структурированные игровые объекты:

```txt
Scene / Activity:
  stake
  actor/NPC/enemy
  choices
  checks
  consequences
  node state changes
  unlocks
  claims
  clues
  recap atoms
```

### 3.2. Узел должен иметь activity

Ключевая модель:

```txt
Map Node
  -> Node Activity
     -> Activity Options / Steps
        -> Checks / Conditions
           -> Activity Resolution
              -> Node Outcome
                 -> Graph transition / claim / clue / consequence / final modifier
```

### 3.3. Бой должен использовать окружение

Бой не должен быть только `attack`. Важная сцена конфликта должна иметь environment props:

```txt
cover
throwable
breakable
hazard
mechanism
high_ground
darkness
ritual_object
resource_cache
npc_objective
escape_route
unstable_structure
```

### 3.4. Провал не должен стопорить игру

Валидатор должен запрещать dead-end failures. На 6- должна происходить минимум одна вещь:

```txt
- threat +1
- openScene
- unlockAlternativePath
- consequence
- costlyProgress
- enemyMoves
- time +1
- worseFinaleModifier
```

### 3.5. Претензии должны влиять на финал

Каждая claim должна быть связана с минимум одним final outcome:

```txt
claim -> finalOutcomeModifier
claim -> unlocksOutcome
claim -> improvesOutcome
claim -> blocksBadOutcome
claim -> givesFinalArgument
```

### 3.6. Recap должен собираться из событий

Каждая важная активность должна отдавать `recapAtom`, чтобы после игры можно было собрать хронику:

```txt
NPC saved
NPC betrayed
claim gained
clue revealed
prop used
dramatic roll
boss stake resolved
final choice made
```

---

## 4. Архитектура верхнего уровня

Архитектура делится на шесть слоёв. Каждый слой имеет одну зону ответственности.

| Слой | Технологии | Ответственность |
|---|---|---|
| Frontend authoring editor | Next.js / React / Tailwind / React Flow / Monaco | Визуальное редактирование паков, графов, JSON, ревью, запуск генерации и симуляции |
| API server | Node.js / TypeScript / Fastify или NestJS / Zod | CRUD, RBAC, API, SSE/WebSocket progress, запуск workers |
| LangGraph generation worker | LangGraph.js / LangChain.js | Генерация crisis pack, repair loops, human interrupts, structured output |
| Validation and simulation worker | Node.js / TypeScript | Graph validation, design validation, bot playthroughs, balance scoring |
| PostgreSQL + pgvector | Postgres, JSONB, relational tables, vector embeddings | Projects, packs, versions, entities, graph edges, validation, simulation, checkpoints, semantic retrieval |
| Object storage | S3-compatible storage | Exported ZIPs, generated previews, optional sanitized prompt logs |

Основной поток данных:

```txt
Author brief
  -> API creates generation run
  -> LangGraph worker produces structured draft
  -> draft is persisted as versioned content entities
  -> validators build issues and graph overlays
  -> editor displays graph and issues
  -> human edits / approves / asks AI repair
  -> simulator tests paths
  -> exporter builds canonical JSON pack ZIP
  -> game project imports static content pack
```

Важно: generation worker не пишет напрямую production export. Он пишет draft entities. Экспорт разрешается только после validation + human approval.

---

## 5. Почему PostgreSQL + pgvector — правильная БД

### 5.1. Требования к данным

Система должна хранить:

1. Реляционные сущности: пользователи, проекты, версии, права, ревью.
2. Полуструктурированные content objects: сцены, активности, props, финалы.
3. Графовые связи: node -> activity -> option -> outcome -> final.
4. Историю версий и diff.
5. Generation runs и checkpoints.
6. Validation reports.
7. Simulation reports.
8. Embeddings для semantic retrieval.

### 5.2. Почему не MongoDB как основная БД

MongoDB удобен для документов, но здесь много связей, версий, прав, графовых проверок и SQL-аналитики. Для инженерного проекта, где нужно делать reference integrity и экспортить строго валидные pack-и, PostgreSQL лучше.

### 5.3. Почему не Neo4j как основная БД

Neo4j силён для graph traversal, но в этом проекте граф не единственный тип данных. Большинство данных — JSON content entities + ревью + версии + validation + generation metadata. Для alpha product граф можно хранить нормализованными таблицами `graph_nodes` и `graph_edges`, а traversal делать SQL/TypeScript валидаторами. Neo4j можно добавить позже как analytical mirror, но не как primary database.

### 5.4. Почему pgvector

pgvector позволяет хранить embeddings внутри PostgreSQL. Это нужно для:

```txt
- поиска похожих сцен;
- RAG по world bible;
- поиска конфликтующих идей;
- style consistency;
- избежания повторов;
- retrieval прошлых решений автора.
```

### 5.5. Итоговый выбор

```txt
Primary DB: PostgreSQL 16+ / 17+ / managed Postgres
Extensions:
  pgvector
  uuid-ossp или pgcrypto
  pg_trgm optional
  unaccent optional

Recommended managed options:
  Supabase Postgres, если команда уже использует Supabase
  Neon, если нужен serverless Postgres workflow
  Railway/Render/Fly Postgres для простого devops

alpha product recommendation:
  Local Docker Postgres + pgvector
  Production: managed Postgres with daily backups
```

---

## 6. Архитектура репозитория

Рекомендуемый monorepo:

```txt
frontier-forge/
  package.json
  pnpm-workspace.yaml
  turbo.json
  .env.example
  docker-compose.yml

  apps/
    api/
      src/
        main.ts
        server.ts
        env.ts
        routes/
          auth.routes.ts
          projects.routes.ts
          packs.routes.ts
          entities.routes.ts
          generation.routes.ts
          validation.routes.ts
          graph.routes.ts
          simulation.routes.ts
          export.routes.ts
        services/
          db.ts
          auth.ts
          rbac.ts
          storage.ts
          events.ts
        workers/
          generation.worker.ts
          validation.worker.ts
          simulation.worker.ts
        langgraph/
          graphs/
            generateCrisisPack.graph.ts
            repairPack.graph.ts
          nodes/
            parseBrief.node.ts
            retrieveContext.node.ts
            crisisArchitect.node.ts
            factionDesigner.node.ts
            mapDesigner.node.ts
            activityDesigner.node.ts
            combatEnvironmentDesigner.node.ts
            sideQuestDesigner.node.ts
            clueClaimDesigner.node.ts
            finalOutcomeDesigner.node.ts
            recapDesigner.node.ts
            schemaNormalizer.node.ts
            designCritic.node.ts
            repairPlanner.node.ts
            humanReview.node.ts
          state.ts
          prompts/
            systemPrompts.ts
            outputContracts.ts
        validators/
          validateSchema.ts
          validateReferences.ts
          validateGraph.ts
          validateDesignQuality.ts
          validateBalance.ts
          validateSafety.ts
        simulator/
          simulatePack.ts
          botPolicies.ts
          coverage.ts
        export/
          buildContentPackZip.ts
          buildManifest.ts

    editor/
      src/
        app/
          layout.tsx
          page.tsx
          projects/
          packs/
          generation/
          validation/
          simulator/
        components/
          graph/
            AdventureGraph.tsx
            NodeInspector.tsx
            EdgeInspector.tsx
            ValidationOverlay.tsx
            GraphToolbar.tsx
          entity/
            EntityForm.tsx
            JsonMonacoEditor.tsx
            DiffViewer.tsx
          generation/
            GenerationRunPanel.tsx
            HumanReviewPanel.tsx
          simulation/
            SimulationTimeline.tsx
            CoverageHeatmap.tsx
        lib/
          api.ts
          query.ts
          graphAdapters.ts
          schemas.ts
        stores/
          editorStore.ts

  packages/
    schemas/
      src/
        contentPack.schema.ts
        crisis.schema.ts
        mapNode.schema.ts
        nodeActivity.schema.ts
        environmentProp.schema.ts
        validation.schema.ts
        export.schema.ts
    generator-core/
      src/
        ids.ts
        slugs.ts
        normalization.ts
        graphModel.ts
        contentModel.ts
    db/
      drizzle/
        schema.ts
        migrations/
    prompts/
      src/
        promptRegistry.ts
        templates/
    test-fixtures/
      packs/
        singing_mine_minimal/
        invalid_dead_end_pack/
        invalid_missing_finale_pack/

  docs/
    ENGINEERING_BLUEPRINT.md
    CONTENT_SCHEMA.md
    VALIDATION_RULES.md
    EDITOR_UX.md
    GENERATION_PROMPTS.md
    DEPLOYMENT.md
```

---

## 7. Контентная модель pack v0.3

### 7.1. Файлы экспортируемого pack

```txt
content/packs/<pack_id>/
  manifest.json
  regions.json
  crises.json
  factions.json
  heroes.json
  professions.json

  map_nodes.json
  graph_edges.json
  node_activities.json
  activity_steps.json
  activity_options.json

  scenes.json
  dungeon_sites.json
  dungeon_nodes.json
  enemies.json
  environment_props.json
  boss_challenges.json

  side_quests.json
  npc_encounters.json
  rumors.json
  clues.json
  mysteries.json
  truth_variants.json
  claims.json
  final_outcomes.json
  consequences.json

  npc_relationships.json
  personal_hooks.json
  camp_events.json
  secrets.json

  recap_atoms.json
  story_badges.json
  content_rating.json
  localization_ru.json
  validation_report.json
```

### 7.2. Manifest

```json
{
  "id": "base_ru_singing_mine",
  "version": "0.3.0",
  "title": "Хроники Пограничья: Поющая шахта",
  "language": "ru",
  "entryCrisisId": "singing_mine",
  "compatibleRulesVersion": "0.3",
  "generator": {
    "name": "Frontier Forge",
    "version": "0.1.0",
    "runId": "genrun_01HX...",
    "humanApproved": true
  },
  "features": {
    "nodeActivities": true,
    "dungeonSites": true,
    "environmentProps": true,
    "conflictScenes": true,
    "bossChallenges": true,
    "sideQuests": true,
    "npcEncounters": true,
    "truthVariants": true,
    "tacticalGrid": false
  }
}
```

### 7.3. Crisis

```ts
export type Crisis = {
  id: string
  title: string
  logline: string
  theme: string
  regionId: string
  externalProblem: string
  hiddenTruth: string
  visibleStakes: string[]
  patronFactionIds: string[]
  antagonistIds: string[]
  entryNodeId: string
  twistRevealRule: {
    progressAtLeast?: number
    clueIds?: string[]
    threatAtLeast?: number
  }
  progressTrack: Record<string, string>
  threatTrack: Record<string, string>
  finaleNodeId: string
  finalOutcomeIds: string[]
}
```

### 7.4. MapNode

```ts
export type MapNode = {
  id: string
  crisisId: string
  siteId?: string
  title: string
  nodeType:
    | 'region'
    | 'settlement'
    | 'road'
    | 'dungeon_room'
    | 'camp'
    | 'faction_site'
    | 'secret'
    | 'boss_room'
  position: { x: number; y: number }
  visibleAtStart: boolean
  activityId?: string
  sceneId?: string
  tags: string[]
  stateKeys?: string[]
  recapTags?: string[]
}
```

### 7.5. GraphEdge

```ts
export type GraphEdge = {
  id: string
  crisisId: string
  fromNodeId: string
  toNodeId: string
  edgeType: 'path' | 'unlock' | 'shortcut' | 'fallback' | 'rival_route'
  condition?: Condition
  risk?: Effect
  visibleAtStart: boolean
}
```

### 7.6. NodeActivity

```ts
export type NodeActivity = {
  id: string
  nodeId: string
  crisisId: string
  title: string
  type:
    | 'dialogue'
    | 'branching_dialogue'
    | 'conflict'
    | 'dialogue_conflict'
    | 'investigation'
    | 'hazard'
    | 'puzzle_light'
    | 'ritual'
    | 'rescue'
    | 'trade'
    | 'stealth'
    | 'faction_standoff'
    | 'boss_activity'
  opening: string
  stake: string
  npcIds?: string[]
  enemyIds?: string[]
  environmentPropIds?: string[]
  stepIds?: string[]
  optionIds?: string[]
  resolutions: ActivityResolution[]
  recap: Record<string, string>
}
```

### 7.7. ActivityOption

```ts
export type ActivityOption = {
  id: string
  activityId: string
  label: string
  description?: string
  tag:
    | 'combat'
    | 'stealth'
    | 'magic'
    | 'faith'
    | 'nature'
    | 'craft'
    | 'social'
    | 'knowledge'
    | 'defense'
  stat?: 'strength' | 'agility' | 'reason' | 'will'
  requires?: Condition
  check?: {
    stat: 'strength' | 'agility' | 'reason' | 'will'
    difficulty: 1 | 2 | 3 | 4
  }
  usesPropId?: string
  on10: Effect
  on79: Effect
  on6: Effect
  nextStepId?: string
}
```

### 7.8. EnvironmentProp

```ts
export type EnvironmentProp = {
  id: string
  nodeId: string
  activityId?: string
  title: string
  type:
    | 'cover'
    | 'throwable'
    | 'breakable'
    | 'hazard'
    | 'mechanism'
    | 'high_ground'
    | 'darkness'
    | 'ritual_object'
    | 'resource_cache'
    | 'npc_objective'
    | 'escape_route'
    | 'unstable_structure'
  description: string
  initialState: 'ready' | 'hidden' | 'unstable' | 'controlled' | 'blocked'
  actions: EnvironmentAction[]
  afterUse?: {
    state: string
    removeActionIds?: string[]
  }
  recapKeys?: Record<string, string>
}
```

### 7.9. Effect

```ts
export type Effect = {
  progress?: number
  threat?: number
  time?: number
  wound?: number
  focus?: number
  claim?: string
  clue?: string
  resource?: Record<string, number>
  reputation?: Record<string, number>
  npcRelationship?: Record<string, string>
  unlockNode?: string
  lockNode?: string
  openScene?: string
  openActivity?: string
  unlockFinalOutcome?: string
  finalOutcomeModifier?: string
  consequence?: string
  nodeState?: Record<string, string>
  propState?: Record<string, string>
  enemyState?: Record<string, string>
  temporaryAdvantage?: string
  nextActionBonus?: number
  cost?: Record<string, unknown>
  costOptions?: string[]
  recapAtom?: string
}
```

### 7.10. Condition

```ts
export type Condition = {
  allOf?: Condition[]
  anyOf?: Condition[]
  not?: Condition
  hasClue?: string
  hasClaim?: string
  hasResource?: Record<string, number>
  nodeState?: Record<string, string>
  propState?: Record<string, string>
  npcRelationship?: Record<string, string>
  threatAtLeast?: number
  threatAtMost?: number
  progressAtLeast?: number
  completedActivity?: string
  completedOption?: string
  partyKey?: 'A' | 'B'
}
```

---

## 8. Zod-схемы

### 8.1. Общие enum

```ts
import { z } from 'zod'

export const StatSchema = z.enum(['strength', 'agility', 'reason', 'will'])

export const TagSchema = z.enum([
  'combat',
  'stealth',
  'magic',
  'faith',
  'nature',
  'craft',
  'social',
  'knowledge',
  'defense'
])

export const ActivityTypeSchema = z.enum([
  'dialogue',
  'branching_dialogue',
  'conflict',
  'dialogue_conflict',
  'investigation',
  'hazard',
  'puzzle_light',
  'ritual',
  'rescue',
  'trade',
  'stealth',
  'faction_standoff',
  'boss_activity'
])
```

### 8.2. Effect schema

```ts
export const EffectSchema = z.object({
  progress: z.number().int().optional(),
  threat: z.number().int().optional(),
  time: z.number().int().optional(),
  wound: z.number().int().optional(),
  focus: z.number().int().optional(),
  claim: z.string().optional(),
  clue: z.string().optional(),
  resource: z.record(z.number()).optional(),
  reputation: z.record(z.number()).optional(),
  npcRelationship: z.record(z.string()).optional(),
  unlockNode: z.string().optional(),
  lockNode: z.string().optional(),
  openScene: z.string().optional(),
  openActivity: z.string().optional(),
  unlockFinalOutcome: z.string().optional(),
  finalOutcomeModifier: z.string().optional(),
  consequence: z.string().optional(),
  nodeState: z.record(z.string()).optional(),
  propState: z.record(z.string()).optional(),
  enemyState: z.record(z.string()).optional(),
  temporaryAdvantage: z.string().optional(),
  nextActionBonus: z.number().int().optional(),
  cost: z.record(z.unknown()).optional(),
  costOptions: z.array(z.string()).optional(),
  recapAtom: z.string().optional()
}).strict()
```

### 8.3. EnvironmentProp schema

```ts
export const EnvironmentActionSchema = z.object({
  id: z.string(),
  label: z.string(),
  actionType: z.enum([
    'take_cover',
    'throw',
    'push',
    'break',
    'block_path',
    'open_path',
    'create_distraction',
    'create_hazard',
    'disable_mechanism',
    'activate_mechanism',
    'rescue_npc',
    'use_ritual_object',
    'escape',
    'gain_high_ground',
    'extinguish_light',
    'set_fire',
    'collapse_structure'
  ]),
  tag: TagSchema,
  stat: StatSchema.optional(),
  requires: z.lazy(() => ConditionSchema).optional(),
  on10: EffectSchema,
  on79: EffectSchema,
  on6: EffectSchema
})

export const EnvironmentPropSchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  activityId: z.string().optional(),
  title: z.string(),
  type: z.enum([
    'cover',
    'throwable',
    'breakable',
    'hazard',
    'mechanism',
    'high_ground',
    'darkness',
    'ritual_object',
    'resource_cache',
    'npc_objective',
    'escape_route',
    'unstable_structure'
  ]),
  description: z.string(),
  initialState: z.enum(['ready', 'hidden', 'unstable', 'controlled', 'blocked']),
  actions: z.array(EnvironmentActionSchema).min(1).max(4),
  afterUse: z.object({
    state: z.string(),
    removeActionIds: z.array(z.string()).optional()
  }).optional(),
  recapKeys: z.record(z.string()).optional()
})
```

### 8.4. NodeActivity schema

```ts
export const ActivityOptionSchema = z.object({
  id: z.string(),
  activityId: z.string(),
  label: z.string(),
  description: z.string().optional(),
  tag: TagSchema,
  stat: StatSchema.optional(),
  requires: z.lazy(() => ConditionSchema).optional(),
  check: z.object({
    stat: StatSchema,
    difficulty: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
  }).optional(),
  usesPropId: z.string().optional(),
  on10: EffectSchema,
  on79: EffectSchema,
  on6: EffectSchema,
  nextStepId: z.string().optional()
})

export const ActivityResolutionSchema = z.object({
  id: z.string(),
  condition: z.lazy(() => ConditionSchema).optional(),
  result: EffectSchema,
  recapKey: z.string().optional()
})

export const NodeActivitySchema = z.object({
  id: z.string(),
  nodeId: z.string(),
  crisisId: z.string(),
  title: z.string(),
  type: ActivityTypeSchema,
  opening: z.string().min(20),
  stake: z.string().min(10),
  npcIds: z.array(z.string()).optional(),
  enemyIds: z.array(z.string()).optional(),
  environmentPropIds: z.array(z.string()).optional(),
  stepIds: z.array(z.string()).optional(),
  optionIds: z.array(z.string()).min(2),
  resolutions: z.array(ActivityResolutionSchema).min(1),
  recap: z.record(z.string())
})
```

---

## 9. PostgreSQL schema

### 9.1. Основные таблицы

```sql
create extension if not exists pgcrypto;
create extension if not exists vector;

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  display_name text not null,
  role text not null default 'author',
  created_at timestamptz not null default now()
);

create table workspace_members (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('owner','editor','reviewer','viewer')),
  primary key (workspace_id, user_id)
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  slug text not null,
  description text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, slug)
);

create table content_packs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  pack_key text not null,
  title text not null,
  language text not null default 'ru',
  status text not null default 'draft' check (status in ('draft','review','approved','exported','archived')),
  current_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(project_id, pack_key)
);

create table pack_versions (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references content_packs(id) on delete cascade,
  version text not null,
  status text not null default 'draft' check (status in ('draft','validated','approved','exported')),
  manifest jsonb not null default '{}',
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique(pack_id, version)
);
```

### 9.2. Content entities и версии

```sql
create table content_entities (
  id uuid primary key default gen_random_uuid(),
  pack_version_id uuid not null references pack_versions(id) on delete cascade,
  entity_key text not null,
  entity_type text not null,
  title text,
  body jsonb not null,
  body_hash text not null,
  status text not null default 'draft' check (status in ('draft','review','approved','deprecated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(pack_version_id, entity_type, entity_key)
);

create index content_entities_pack_type_idx on content_entities(pack_version_id, entity_type);
create index content_entities_body_gin_idx on content_entities using gin (body jsonb_path_ops);

create table entity_versions (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references content_entities(id) on delete cascade,
  version_number int not null,
  body jsonb not null,
  change_reason text,
  changed_by uuid references users(id),
  created_at timestamptz not null default now(),
  unique(entity_id, version_number)
);
```

### 9.3. Графовые таблицы

```sql
create table graph_nodes (
  id uuid primary key default gen_random_uuid(),
  pack_version_id uuid not null references pack_versions(id) on delete cascade,
  node_key text not null,
  node_type text not null,
  entity_id uuid references content_entities(id) on delete cascade,
  label text not null,
  x numeric,
  y numeric,
  meta jsonb not null default '{}',
  unique(pack_version_id, node_key)
);

create table graph_edges (
  id uuid primary key default gen_random_uuid(),
  pack_version_id uuid not null references pack_versions(id) on delete cascade,
  edge_key text not null,
  from_node_key text not null,
  to_node_key text not null,
  edge_type text not null,
  condition jsonb,
  effect jsonb,
  meta jsonb not null default '{}',
  unique(pack_version_id, edge_key)
);

create index graph_edges_from_idx on graph_edges(pack_version_id, from_node_key);
create index graph_edges_to_idx on graph_edges(pack_version_id, to_node_key);
```

### 9.4. Generation runs

```sql
create table generation_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  pack_version_id uuid references pack_versions(id) on delete set null,
  status text not null default 'queued' check (status in ('queued','running','interrupted','repairing','succeeded','failed','cancelled')),
  brief jsonb not null,
  langgraph_thread_id text not null,
  model_config jsonb not null default '{}',
  progress jsonb not null default '{}',
  token_usage jsonb not null default '{}',
  error text,
  created_by uuid references users(id),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table generation_events (
  id uuid primary key default gen_random_uuid(),
  generation_run_id uuid not null references generation_runs(id) on delete cascade,
  event_type text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);
```

### 9.5. Валидация

```sql
create table validation_runs (
  id uuid primary key default gen_random_uuid(),
  pack_version_id uuid not null references pack_versions(id) on delete cascade,
  status text not null default 'running' check (status in ('running','passed','failed')),
  score numeric,
  summary jsonb not null default '{}',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table validation_issues (
  id uuid primary key default gen_random_uuid(),
  validation_run_id uuid not null references validation_runs(id) on delete cascade,
  severity text not null check (severity in ('info','warning','error','critical')),
  category text not null,
  entity_type text,
  entity_key text,
  path text,
  message text not null,
  suggested_fix jsonb,
  created_at timestamptz not null default now()
);
```

### 9.6. Simulation

```sql
create table simulation_runs (
  id uuid primary key default gen_random_uuid(),
  pack_version_id uuid not null references pack_versions(id) on delete cascade,
  seed text not null,
  bot_policy text not null,
  runs_count int not null,
  status text not null default 'running',
  summary jsonb not null default '{}',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table simulation_events (
  id uuid primary key default gen_random_uuid(),
  simulation_run_id uuid not null references simulation_runs(id) on delete cascade,
  run_index int not null,
  step_index int not null,
  event_type text not null,
  payload jsonb not null default '{}'
);
```

### 9.7. Embeddings

```sql
create table semantic_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  doc_type text not null,
  source_key text not null,
  title text,
  content text not null,
  metadata jsonb not null default '{}',
  embedding vector(1536),
  created_at timestamptz not null default now()
);

create index semantic_documents_embedding_idx
  on semantic_documents
  using ivfflat (embedding vector_cosine_ops)
  with (lists = 100);
```

### 9.8. Экспорты

```sql
create table exports (
  id uuid primary key default gen_random_uuid(),
  pack_version_id uuid not null references pack_versions(id) on delete cascade,
  status text not null default 'running' check (status in ('running','succeeded','failed')),
  artifact_url text,
  artifact_hash text,
  manifest jsonb not null default '{}',
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
```

---

## 10. LangGraph generation workflow

### 10.1. Почему LangGraph

Генерация pack-а — это не один LLM вызов. Это длинный workflow:

```txt
brief -> context retrieval -> crisis design -> graph design -> scenes -> activities -> props -> validation -> repair -> human review -> export
```

Для этого нужен stateful graph, checkpoints, resume, human-in-the-loop и repair loops.

### 10.2. State shape

```ts
export type GeneratePackState = {
  runId: string
  workspaceId: string
  projectId: string
  packVersionId?: string

  brief: AdventureBrief
  context: {
    worldBible: RetrievedDoc[]
    styleBible: RetrievedDoc[]
    mechanicsDocs: RetrievedDoc[]
    similarScenes: RetrievedDoc[]
  }

  draft: {
    manifest?: Manifest
    crisis?: Crisis
    factions?: Faction[]
    npcs?: Npc[]
    mapNodes?: MapNode[]
    graphEdges?: GraphEdge[]
    nodeActivities?: NodeActivity[]
    activityOptions?: ActivityOption[]
    environmentProps?: EnvironmentProp[]
    enemies?: Enemy[]
    sideQuests?: SideQuest[]
    npcEncounters?: NpcEncounter[]
    clues?: Clue[]
    claims?: Claim[]
    finalOutcomes?: FinalOutcome[]
    recapAtoms?: RecapAtom[]
    storyBadges?: StoryBadge[]
  }

  validation: {
    schemaIssues: ValidationIssue[]
    referenceIssues: ValidationIssue[]
    graphIssues: ValidationIssue[]
    designIssues: ValidationIssue[]
    balanceIssues: ValidationIssue[]
    safetyIssues: ValidationIssue[]
    score?: number
  }

  simulation?: {
    summary: SimulationSummary
    criticalFindings: ValidationIssue[]
  }

  repairPlan?: RepairPlan
  humanReview?: {
    requested: boolean
    questions: string[]
    decisions: HumanDecision[]
  }

  status: 'planning' | 'generating' | 'validating' | 'repairing' | 'human_review' | 'done' | 'failed'
}
```

### 10.3. Graph nodes

```txt
START
  -> parseBrief
  -> retrieveContext
  -> createCrisisSkeleton
  -> designFactionsAndNpcs
  -> designMapGraph
  -> designCoreCluesClaims
  -> designNodeActivities
  -> designCombatEnvironment
  -> designSideQuestsAndEncounters
  -> designFinalOutcomes
  -> designRecapAtomsAndBadges
  -> normalizeToSchemas
  -> validateSchema
  -> validateReferences
  -> validateGraph
  -> validateDesignQuality
  -> simulatePack
  -> decideRepairOrHumanReview
      -> repairPlan
      -> applyRepair
      -> validateSchema ... loop
      -> humanReviewInterrupt
  -> persistPackVersion
  -> END
```

### 10.4. Routing logic

```ts
function routeAfterValidation(state: GeneratePackState) {
  const critical = countCriticalIssues(state.validation)
  const errors = countErrors(state.validation)

  if (critical > 0) return 'repairPlan'
  if (errors > 0) return 'repairPlan'
  if ((state.validation.score ?? 0) < 80) return 'repairPlan'
  if (requiresHumanReview(state)) return 'humanReviewInterrupt'
  return 'persistPackVersion'
}
```

### 10.5. Human interrupt points

Human review нужен, когда:

```txt
- theme is sensitive;
- generated hidden truth changes product tone;
- final outcomes are ethically/morally intense;
- validator cannot decide if a branch is acceptable;
- AI repair would delete authored content;
- pack score remains below threshold after 2 repairs.
```

Human decision types:

```ts
export type HumanDecision =
  | { type: 'approve' }
  | { type: 'edit'; patch: JsonPatch[] }
  | { type: 'reject'; reason: string }
  | { type: 'ask_regenerate'; scope: string; instruction: string }
```

---

## 11. LangGraph implementation skeleton

### 11.1. Installation

```bash
pnpm add @langchain/langgraph @langchain/core langchain zod
pnpm add @google/genai
pnpm add @langchain/langgraph-checkpoint-postgres
pnpm add pg drizzle-orm
```

### 11.2. Graph builder skeleton

```ts
import { StateGraph, START, END, Annotation } from '@langchain/langgraph'
import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import pg from 'pg'

const GeneratePackAnnotation = Annotation.Root({
  runId: Annotation<string>(),
  workspaceId: Annotation<string>(),
  projectId: Annotation<string>(),
  brief: Annotation<AdventureBrief>(),
  context: Annotation<GeneratePackState['context']>(),
  draft: Annotation<GeneratePackState['draft']>(),
  validation: Annotation<GeneratePackState['validation']>(),
  repairPlan: Annotation<RepairPlan | undefined>(),
  status: Annotation<GeneratePackState['status']>()
})

export async function buildGeneratePackGraph() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  const checkpointer = new PostgresSaver(pool, undefined, { schema: 'langgraph' })
  await checkpointer.setup()

  const graph = new StateGraph(GeneratePackAnnotation)
    .addNode('parseBrief', parseBriefNode)
    .addNode('retrieveContext', retrieveContextNode)
    .addNode('createCrisisSkeleton', createCrisisSkeletonNode)
    .addNode('designFactionsAndNpcs', designFactionsAndNpcsNode)
    .addNode('designMapGraph', designMapGraphNode)
    .addNode('designCoreCluesClaims', designCoreCluesClaimsNode)
    .addNode('designNodeActivities', designNodeActivitiesNode)
    .addNode('designCombatEnvironment', designCombatEnvironmentNode)
    .addNode('designSideQuestsAndEncounters', designSideQuestsAndEncountersNode)
    .addNode('designFinalOutcomes', designFinalOutcomesNode)
    .addNode('designRecapAtomsAndBadges', designRecapAtomsAndBadgesNode)
    .addNode('normalizeToSchemas', normalizeToSchemasNode)
    .addNode('validateSchema', validateSchemaNode)
    .addNode('validateReferences', validateReferencesNode)
    .addNode('validateGraph', validateGraphNode)
    .addNode('validateDesignQuality', validateDesignQualityNode)
    .addNode('simulatePack', simulatePackNode)
    .addNode('repairPlan', repairPlanNode)
    .addNode('applyRepair', applyRepairNode)
    .addNode('humanReviewInterrupt', humanReviewInterruptNode)
    .addNode('persistPackVersion', persistPackVersionNode)

  graph.addEdge(START, 'parseBrief')
  graph.addEdge('parseBrief', 'retrieveContext')
  graph.addEdge('retrieveContext', 'createCrisisSkeleton')
  graph.addEdge('createCrisisSkeleton', 'designFactionsAndNpcs')
  graph.addEdge('designFactionsAndNpcs', 'designMapGraph')
  graph.addEdge('designMapGraph', 'designCoreCluesClaims')
  graph.addEdge('designCoreCluesClaims', 'designNodeActivities')
  graph.addEdge('designNodeActivities', 'designCombatEnvironment')
  graph.addEdge('designCombatEnvironment', 'designSideQuestsAndEncounters')
  graph.addEdge('designSideQuestsAndEncounters', 'designFinalOutcomes')
  graph.addEdge('designFinalOutcomes', 'designRecapAtomsAndBadges')
  graph.addEdge('designRecapAtomsAndBadges', 'normalizeToSchemas')
  graph.addEdge('normalizeToSchemas', 'validateSchema')
  graph.addEdge('validateSchema', 'validateReferences')
  graph.addEdge('validateReferences', 'validateGraph')
  graph.addEdge('validateGraph', 'validateDesignQuality')
  graph.addEdge('validateDesignQuality', 'simulatePack')

  graph.addConditionalEdges('simulatePack', routeAfterValidation, {
    repairPlan: 'repairPlan',
    humanReviewInterrupt: 'humanReviewInterrupt',
    persistPackVersion: 'persistPackVersion'
  })

  graph.addEdge('repairPlan', 'applyRepair')
  graph.addEdge('applyRepair', 'normalizeToSchemas')
  graph.addEdge('humanReviewInterrupt', 'normalizeToSchemas')
  graph.addEdge('persistPackVersion', END)

  return graph.compile({ checkpointer })
}
```

### 11.3. Structured output wrapper

```ts
import { GoogleGenAI, Type } from '@google/genai'
import { z } from 'zod'

export async function runStructuredGemini<T extends z.ZodTypeAny>(
  prompt: string,
  schema: T
) {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })

  return ai.models.generateContent({
    model: process.env.DEFAULT_GENERATION_MODEL ?? 'gemini-2.5-pro',
    contents: prompt,
    config: {
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: zodToGeminiResponseSchema(schema)
    }
  })
}

function zodToGeminiResponseSchema(schema: z.ZodTypeAny): Type {
  // Implement in the future Gemini adapter; schema conversion must stay isolated.
  throw new Error('Gemini schema conversion is not implemented yet.')
}
```

---

## 12. Agent roles

### 12.1. Crisis Architect

Отвечает за:

```txt
- logline;
- theme;
- external problem;
- hidden truth;
- twist;
- threat track;
- 3–5 final outcomes.
```

Никогда не пишет полный pack. Только crisis skeleton.

### 12.2. Faction Designer

Отвечает за:

```txt
- 2–4 фракции;
- разумные цели;
- конфликт интересов;
- покровителей;
- репутационные последствия.
```

### 12.3. Map Graph Designer

Отвечает за:

```txt
- 5–10 узлов;
- пути;
- unlock/fallback edges;
- отсутствие линейного коридора;
- позиционирование для React Flow / Pixi map.
```

### 12.4. Node Activity Designer

Отвечает за:

```txt
- activity внутри каждого важного узла;
- branching dialogue;
- investigation;
- trade/rescue/hazard;
- outcomes.
```

### 12.5. Combat Environment Designer

Отвечает за:

```txt
- conflict activities;
- dialogue + fight hybrid;
- environment props;
- action cards;
- prop states;
- non-combat solutions;
- boss stakes.
```

### 12.6. Clue / Claim Designer

Отвечает за:

```txt
- улики;
- ложные следы;
- claims as evidence;
- links to final outcomes;
- mystery reveal path.
```

### 12.7. Recap Designer

Отвечает за:

```txt
- recap atoms;
- story badges;
- shareable moments;
- event log language.
```

### 12.8. Design Critic

Проверяет:

```txt
- нет ли тупиков;
- нет ли бессмысленного рандома;
- не слишком ли много боёв;
- хватает ли NPC и драматических ставок;
- есть ли последствия мира;
- есть ли разные финалы.
```

---

## 13. Prompt contracts

### 13.1. Базовый system prompt

```txt
Ты создаёшь контент для игры «Хроники Пограничья».

Это браузерная adventure-room RPG без ведущего.
Контент должен быть структурированным JSON, а не литературным рассказом.

Запрещено:
- генерировать HP, AC, initiative, tactical grid;
- делать бой единственным способом решения;
- делать провал тупиком;
- делать линейное приключение без выбора;
- копировать известные IP, персонажей, локации или уникальные названия;
- добавлять live AI narration requirements в игровой runtime.

Обязательно:
- каждая ключевая сцена имеет stake;
- каждый важный узел имеет activity;
- каждый конфликт имеет минимум один non-combat вариант;
- каждый 6- двигает историю дальше;
- каждая claim влияет на finale;
- каждая важная активность имеет recapAtom;
- итог должен проходить Zod schema.

Верни только JSON по указанной схеме.
```

### 13.2. Prompt для node activity

```txt
Создай node activity для adventure-room игры.

Контекст:
- Кризис: {{crisis.title}}
- Тема: {{crisis.theme}}
- Скрытая правда: {{crisis.hiddenTruth}}
- Узел: {{node.title}}
- Роль узла: {{node.tags}}
- NPC: {{npcSummary}}
- Фракции: {{factionsSummary}}

Сгенерируй:
- NodeActivity
- 3–5 ActivityOptions
- 2–4 ActivityResolutions
- минимум 1 вариант без боя, если activity является conflict/dialogue_conflict
- минимум 1 consequence на 6-
- минимум 1 recap atom

Не делай длинное дерево диалогов. Максимум 1–3 шага.
```

### 13.3. Prompt для environment props

```txt
Создай интерактивное окружение для conflict activity.

Контекст:
- Узел: {{node.title}}
- Активность: {{activity.title}}
- Враг/давление: {{enemy.title}}
- Ставка: {{activity.stake}}

Нужно 2–4 props.
Каждый prop должен иметь:
- type;
- description;
- 1–3 actions;
- on10/on79/on6;
- изменение propState или nodeState;
- риск или цену;
- recapKey.

Минимум один prop должен дать non-damage solution.
Минимум один prop должен открыть или закрыть путь.
Props не должны быть просто numerical bonus.
```

---

## 14. Validation system

### 14.1. Уровни валидации

```txt
1. Schema validation
2. Reference validation
3. Graph validation
4. Adventure design validation
5. Balance validation
6. Safety/IP validation
7. Simulation validation
8. Export validation
```

### 14.2. Schema validation

Проверяет Zod схемы всех сущностей.

Ошибки:

```txt
critical:
  JSON не парсится
  entity не проходит required fields
  invalid enum

error:
  min/max violated
  strict schema unknown fields

warning:
  optional but recommended field missing
```

### 14.3. Reference validation

Проверяет, что все ссылки существуют:

```txt
activity.nodeId -> map_nodes.id
option.usesPropId -> environment_props.id
claim.finalOutcomeIds -> final_outcomes.id
clue.reveals -> mysteries.id
edge.fromNodeId/toNodeId -> map_nodes.id
recapAtom.trigger entity -> existing event/entity
```

### 14.4. Graph validation

Проверки:

```txt
- entryNode reachable;
- finale reachable from entry;
- no required activity unreachable;
- no final outcome impossible;
- every lock has unlock path;
- every dead end has fallback edge or fail-forward effect;
- no node has only incoming edges unless finale;
- no node has only outgoing edges if it is terminal but not finale;
- rival mode has fair route access for A/B;
- graph has at least one branch.
```

Псевдокод:

```ts
export function validateReachability(graph: AdventureGraph) {
  const reachable = bfs(graph.entryNodeId, graph.edges)
  const issues = []

  for (const node of graph.nodes) {
    if (!reachable.has(node.id) && node.required) {
      issues.push(error('unreachable_node', node.id))
    }
  }

  if (!reachable.has(graph.finaleNodeId)) {
    issues.push(critical('finale_unreachable', graph.finaleNodeId))
  }

  return issues
}
```

### 14.5. Activity validation

```txt
[ ] Each important node has activity.
[ ] Activity has stake.
[ ] Activity has 2–5 options.
[ ] Conflict activity has combat option and non-combat option.
[ ] Dialogue conflict can escalate or resolve peacefully.
[ ] Every option has on10/on79/on6.
[ ] Every on6 moves game forward.
[ ] At least one resolution changes nodeState or graph state.
```

### 14.6. Environment validation

```txt
[ ] Conflict activity has 2–4 props.
[ ] Boss activity has 3–6 props.
[ ] No scene has more than 6 props.
[ ] At least one prop changes nodeState.
[ ] At least one prop gives non-damage solution.
[ ] Props are not only +1 bonuses.
[ ] Props have state transitions.
[ ] Props have recap keys.
```

### 14.7. Design quality score

Score 0–100:

```txt
Hook quality: 10
Faction conflict: 10
Hidden truth / twist: 10
Graph branching: 10
Clue network: 10
Claims to finale linkage: 10
NPC emotional stakes: 10
Conflict variety: 10
Fail-forward: 10
Recap/share moments: 10
```

Minimum publication threshold:

```txt
alpha product internal draft: 60+
Playtest ready: 75+
Public alpha: 85+
Premium pack: 90+
```

---

## 15. Simulation engine

### 15.1. Цель симуляции

Симулятор не заменяет плейтест. Он нужен, чтобы быстро найти:

```txt
- тупики;
- недостижимые финалы;
- слишком лёгкий/тяжёлый progress;
- слишком быстрый рост threat;
- неиспользуемые узлы;
- неиспользуемые claims;
- слишком линейные пути;
- activity options, которые никогда не выбираются;
- финалы, которые невозможно открыть.
```

### 15.2. Bot policies

```ts
export type BotPolicy =
  | 'random_valid'
  | 'progress_maximizer'
  | 'threat_minimizer'
  | 'claim_collector'
  | 'combat_preferred'
  | 'social_preferred'
  | 'stealth_preferred'
  | 'risky_story'
```

### 15.3. Simulation state

```ts
export type SimState = {
  currentNodeId: string
  progress: number
  threat: number
  time: number
  clues: Set<string>
  claims: Set<string>
  resources: Record<string, number>
  nodeStates: Record<string, string>
  propStates: Record<string, string>
  npcRelationships: Record<string, string>
  openedFinalOutcomes: Set<string>
  visitedNodes: string[]
  eventLog: SimEvent[]
}
```

### 15.4. Dice model

Симуляция может работать в двух режимах:

```txt
1. deterministic no dice: берёт expected result согласно policy;
2. seeded dice: 2d6 with deterministic PRNG.
```

### 15.5. Output report

```json
{
  "runs": 200,
  "completionRate": 0.92,
  "averageProgress": 5.4,
  "averageThreat": 3.8,
  "finalOutcomeDistribution": {
    "ritual_compromise": 0.31,
    "seal_mine_for_spirits": 0.22,
    "baron_control": 0.18
  },
  "unreachableNodes": [],
  "rarelyVisitedNodes": ["secret_archive"],
  "deadEndCount": 0,
  "unusedClaims": ["captain_hesitated"],
  "warnings": [
    "threat reaches 6 in 48% of random_valid runs",
    "combat options dominate 70% of successful paths"
  ]
}
```

---

## 16. Editor UX

### 16.1. Основные экраны

```txt
/dashboard
/projects
/projects/:projectId
/packs/:packId/overview
/packs/:packId/graph
/packs/:packId/entities
/packs/:packId/validation
/packs/:packId/simulator
/packs/:packId/export
/generation/:runId
```

### 16.2. Adventure Graph View

Использовать React Flow.

Визуальные node types:

```txt
Crisis node
Map node
Dungeon node
Activity node
Option node
Clue node
Claim node
NPC node
Final outcome node
Consequence node
Recap atom node
Validation issue node
```

Edge types:

```txt
path
unlock
requires
reveals
grants
modifies_finale
recap_trigger
relationship
failure_path
rival_route
```

### 16.3. Graph modes

Редактор должен иметь несколько режимов, потому что один граф всего приключения быстро станет перегруженным.

```txt
1. Map Flow
   Узлы карты и маршруты.

2. Activity Flow
   Выбранный узел -> activity -> options -> resolutions.

3. Clue & Mystery Graph
   Где лежат улики, что они раскрывают.

4. Claim & Finale Graph
   Какие claims открывают/усиливают финалы.

5. NPC Relationship Graph
   NPC, фракции, отношения и последствия.

6. Recap Graph
   Какие события дают какие recap atoms.

7. Validation Overlay
   Ошибки поверх графа.
```

### 16.4. Node Inspector

При клике на node показывать:

```txt
- type;
- title;
- human-readable summary;
- JSON body;
- validation issues;
- incoming/outgoing edges;
- used by / references;
- simulation coverage;
- buttons:
  - edit form
  - open JSON
  - ask AI repair
  - regenerate this entity
  - lock entity
  - approve entity
```

### 16.5. Validation overlay

Ошибки должны быть видны на графе:

```txt
red border: critical/error
orange border: warning
blue badge: info
edge highlight: broken reference
node dim: unreachable
heatmap: rarely visited / overused
```

### 16.6. Playthrough simulator viewer

Показывать:

```txt
- timeline of selected simulated run;
- node path;
- chosen options;
- roll results;
- gained clues/claims;
- threat/progress curves;
- final outcome;
- failure moments;
- recap preview.
```

### 16.7. AI repair UI

У каждой ошибки должна быть кнопка:

```txt
Repair this
Explain issue
Suggest fixes
Regenerate entity
Apply patch
Reject patch
```

AI repair не должен автоматически применять изменения без review, если pack status >= review.

---

## 17. API design

### 17.1. Projects

```http
GET    /api/projects
POST   /api/projects
GET    /api/projects/:id
PATCH  /api/projects/:id
DELETE /api/projects/:id
```

### 17.2. Packs

```http
GET    /api/projects/:projectId/packs
POST   /api/projects/:projectId/packs
GET    /api/packs/:packId
POST   /api/packs/:packId/versions
PATCH  /api/pack-versions/:versionId/status
```

### 17.3. Entities

```http
GET    /api/pack-versions/:versionId/entities
GET    /api/pack-versions/:versionId/entities/:entityType/:entityKey
POST   /api/pack-versions/:versionId/entities
PATCH  /api/entities/:entityId
DELETE /api/entities/:entityId
GET    /api/entities/:entityId/versions
POST   /api/entities/:entityId/approve
POST   /api/entities/:entityId/lock
```

### 17.4. Generation

```http
POST   /api/generation-runs
GET    /api/generation-runs/:runId
GET    /api/generation-runs/:runId/events
POST   /api/generation-runs/:runId/resume
POST   /api/generation-runs/:runId/cancel
POST   /api/generation-runs/:runId/apply-human-decision
```

SSE:

```http
GET /api/generation-runs/:runId/stream
```

### 17.5. Validation

```http
POST /api/pack-versions/:versionId/validate
GET  /api/validation-runs/:runId
GET  /api/validation-runs/:runId/issues
POST /api/validation-issues/:issueId/repair
```

### 17.6. Graph

```http
GET  /api/pack-versions/:versionId/graph?mode=map
GET  /api/pack-versions/:versionId/graph?mode=claims
GET  /api/pack-versions/:versionId/graph?mode=clues
PATCH /api/graph-nodes/:nodeId/position
POST /api/graph-edges
DELETE /api/graph-edges/:edgeId
```

### 17.7. Simulation

```http
POST /api/pack-versions/:versionId/simulations
GET  /api/simulations/:simulationId
GET  /api/simulations/:simulationId/events?runIndex=0
```

### 17.8. Export

```http
POST /api/pack-versions/:versionId/export
GET  /api/exports/:exportId
GET  /api/exports/:exportId/download
```

---

## 18. Generation run lifecycle

### 18.1. Run states

```txt
queued
running
interrupted
repairing
succeeded
failed
cancelled
```

### 18.2. Run event types

```txt
RUN_STARTED
NODE_STARTED
NODE_STREAM
NODE_COMPLETED
VALIDATION_STARTED
VALIDATION_ISSUE_FOUND
REPAIR_PLANNED
REPAIR_APPLIED
HUMAN_REVIEW_REQUESTED
HUMAN_DECISION_RECEIVED
SIMULATION_STARTED
SIMULATION_COMPLETED
PACK_PERSISTED
RUN_FAILED
```

### 18.3. Idempotency

Каждый generation node должен быть idempotent относительно `runId` и `nodeName`. Если worker падает, LangGraph checkpoint и `generation_events` должны позволять восстановить статус.

---

## 19. Export pipeline

### 19.1. Steps

```txt
1. Load pack_version.
2. Load all approved entities.
3. Re-run validation.
4. Build canonical JSON files by entity_type.
5. Sort keys and arrays deterministically.
6. Build manifest with hashes.
7. Build validation_report.json.
8. Create ZIP.
9. Store artifact.
10. Mark export succeeded.
```

### 19.2. Canonical JSON

Все JSON файлы должны быть canonical:

```txt
- stable ordering by id;
- no undefined;
- no editor-only fields;
- no prompt logs;
- no private comments;
- no generation chain-of-thought;
- no raw LLM transcript unless explicitly public and sanitized.
```

### 19.3. Export manifest hash

```json
{
  "files": {
    "crises.json": "sha256:...",
    "node_activities.json": "sha256:...",
    "environment_props.json": "sha256:..."
  }
}
```

---

## 20. Security and safety

### 20.1. RBAC

Roles:

```txt
owner: all permissions
editor: create/edit/generate/validate/simulate
reviewer: comment/approve/reject
viewer: read-only
```

### 20.2. LLM security

Threats:

```txt
- prompt injection from imported content;
- model leaking secrets;
- model copying copyrighted IP;
- model producing unsafe content;
- runaway token/cost usage;
- malicious JSON references;
- generated SQL/tool calls.
```

Controls:

```txt
- no secrets in prompts;
- tool allowlist;
- structured outputs only;
- JSON schema validation;
- content safety classifiers;
- plagiarism/IP heuristic checks;
- max token budget per run;
- human review for sensitive changes;
- audit log for all AI-applied patches.
```

### 20.3. Data privacy

Do not store:

```txt
- private API keys in content;
- hidden chain-of-thought;
- raw user personal data in exported packs;
- reviewer private notes in exported packs.
```

### 20.4. Content safety tags

Each pack must have:

```json
{
  "contentRating": {
    "age": "12+",
    "tone": ["dark_fantasy", "mystery"],
    "safetyTags": ["mild_horror", "injury", "ghosts"],
    "excludedTopics": ["graphic_torture", "sexual_violence"]
  }
}
```

---

## 21. Observability

### 21.1. What to log

```txt
- generation run lifecycle;
- LangGraph node start/end;
- model, tokens, latency;
- validation scores;
- simulation results;
- export hash;
- editor changes;
- repair patches.
```

### 21.2. What not to log

```txt
- secrets;
- complete private prompts if they contain user/private world data;
- hidden chain-of-thought;
- full auth tokens;
- raw provider responses with sensitive data.
```

### 21.3. Metrics

```txt
generation_run_duration_seconds
generation_tokens_total
generation_cost_estimate_usd
validation_score
validation_issues_total
simulation_completion_rate
export_success_total
entity_edit_count
ai_repair_acceptance_rate
```

---

## 22. Testing strategy

### 22.1. Unit tests

```txt
- Zod schemas;
- graph traversal;
- condition evaluation;
- effect application;
- export canonicalization;
- prompt output parsers;
- simulation policies.
```

### 22.2. Integration tests

```txt
- generation run creates pack draft;
- validation detects broken reference;
- repair fixes broken reference;
- export creates ZIP;
- editor graph loads correct nodes/edges;
- simulation produces expected summary.
```

### 22.3. Golden pack tests

Keep fixtures:

```txt
valid_singing_mine_minimal
invalid_missing_finale
invalid_dead_end
invalid_claim_not_linked
invalid_combat_only
invalid_prop_bonus_only
```

Every validator must be tested against these fixtures.

### 22.4. E2E tests

Playwright scenarios:

```txt
1. Create project.
2. Create pack.
3. Start generation.
4. Wait for interrupt or success.
5. Open graph view.
6. Fix validation issue.
7. Run simulation.
8. Export pack.
```

---

## 23. Local development

### 23.1. docker-compose.yml

```yaml
version: '3.9'
services:
  postgres:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_USER: frontier
      POSTGRES_PASSWORD: frontier
      POSTGRES_DB: frontier_forge
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7
    ports:
      - "6379:6379"

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minio
      MINIO_ROOT_PASSWORD: minio123
    ports:
      - "9000:9000"
      - "9001:9001"
    volumes:
      - minio_data:/data

volumes:
  postgres_data:
  minio_data:
```

### 23.2. .env.example

```env
DATABASE_URL=postgresql://frontier:frontier@localhost:5432/frontier_forge
REDIS_URL=redis://localhost:6379
S3_ENDPOINT=http://localhost:9000
S3_ACCESS_KEY_ID=minio
S3_SECRET_ACCESS_KEY=minio123
S3_BUCKET=frontier-forge

GEMINI_API_KEY=
DEFAULT_GENERATION_MODEL=gemini-2.5-pro
DEFAULT_CRITIC_MODEL=gemini-2.5-flash
EMBEDDING_MODEL=gemini-embedding-001
```

### 23.3. Install and run

```bash
pnpm install
pnpm dev
pnpm dev:build
pnpm docker:down
pnpm docker:down:volumes
```

`pnpm dev` starts source dev with Compose infrastructure and no Docker image build. `pnpm dev:build` starts infrastructure, runs migrations, builds API/worker/editor images, and starts the full Compose stack. `pnpm docker:down` preserves named volumes; `pnpm docker:down:volumes` deletes them for a clean local state.

---

## 24. Production deployment

### 24.1. Services

```txt
frontend editor: Vercel / Cloudflare Pages / self-hosted Next.js
api: Fly.io / Render / Railway / Kubernetes
workers: same platform as API, separate process
postgres: managed Postgres with pgvector
redis: managed Redis
object storage: Cloudflare R2 / S3 / Supabase Storage
```

### 24.2. Required backups

```txt
Postgres daily backups
Object storage versioning
Export artifact hashes
Prompt template versions
Pack export archive
```

### 24.3. Scaling

alpha product:

```txt
1 API instance
1 generation worker
1 validation/simulation worker
Postgres single primary
Redis basic
```

Growth:

```txt
multiple workers by queue
separate simulation queue
separate export queue
read replicas if editor graph reads grow
cache graph views
```

---

## 25. Implementation roadmap

### Phase 0 — foundations

```txt
- monorepo setup
- PostgreSQL + pgvector
- Drizzle schema
- basic auth/RBAC
- content entity CRUD
- Zod schemas
```

Exit criteria:

```txt
Can create project, pack version, and manually store content entities.
```

### Phase 1 — graph editor alpha product

```txt
- React Flow graph view
- entity inspector
- JSON editor
- graph nodes/edges API
- reference validation
```

Exit criteria:

```txt
Can manually author a small adventure graph and see validation errors.
```

### Phase 2 — LangGraph generation alpha product

```txt
- generation run API
- LangGraph workflow skeleton
- structured output per node
- Postgres checkpointer
- generation event stream
- pack persistence
```

Exit criteria:

```txt
Can generate a crisis skeleton + map nodes + activities.
```

### Phase 3 — validators and repair loops

```txt
- schema validator
- reference validator
- graph validator
- design quality validator
- repairPlan/applyRepair nodes
- validation overlay in editor
```

Exit criteria:

```txt
Invalid generated pack can be repaired to pass core validation.
```

### Phase 4 — activities, combat, props

```txt
- node activity schema
- environment props schema
- conflict activity generator
- dialogue_conflict generator
- prop validation
- activity flow editor
```

Exit criteria:

```txt
Can generate and edit fight/dialogue scene with interactive environment.
```

### Phase 5 — simulation

```txt
- seed-based simulator
- bot policies
- coverage report
- simulation viewer
- heatmap overlay
```

Exit criteria:

```txt
Can run 100 simulated playthroughs and see unreachable/rare/overused content.
```

### Phase 6 — export

```txt
- canonical JSON export
- ZIP builder
- artifact storage
- validation report export
- import test into the separate game runtime
```

Exit criteria:

```txt
The separate game runtime can load exported pack and start a scenario.
```

### Phase 7 — production authoring

```txt
- comments
- approvals
- entity locks
- diff viewer
- style bible retrieval
- human review interrupts
- prompt versioning
```

Exit criteria:

```txt
A designer can author, review, approve and export a pack without engineer intervention.
```

---

## 26. Definition of Done

A generated pack is production-ready only if:

```txt
[ ] All Zod schemas pass.
[ ] All references resolve.
[ ] Entry node reaches finale.
[ ] There are no hard dead ends.
[ ] Every important node has activity.
[ ] Every conflict has non-combat path.
[ ] Every conflict has environment props if marked important.
[ ] Every prop has state change or meaningful effect.
[ ] Every claim affects at least one final outcome.
[ ] Every clue reveals or supports mystery/finale.
[ ] There are at least 3 final outcomes.
[ ] 6- results move story forward.
[ ] Recap atoms exist for major events.
[ ] Simulation completion rate is acceptable.
[ ] Design quality score >= target threshold.
[ ] Human reviewer approved pack.
[ ] Export hash generated.
[ ] Game runtime import test passes.
```

---

## 27. Минимальный первый pack для разработки

Для тестового pack-а использовать «Поющую шахту».

Target content:

```txt
1 crisis
1 region
2–3 factions
5–7 map/dungeon nodes
7–10 node activities
2 dialogue_conflict activities
1 boss_activity
8 clues
4 claims
3 side quests
6 npc encounters
10 environment props
5 final outcomes
15–25 recap atoms
4 story badges
```

Core graph:

```txt
mine_gate
  -> old_lift
  -> helmet_hall
  -> collapsed_tunnel
  -> survivor_camp
  -> rune_vein
  -> heart_of_the_mine
```

Important activities:

```txt
mine_gate: guarded access / dialogue
old_lift: soldiers + mechanism + environment props
helmet_hall: investigation / clue reveal
collapsed_tunnel: hazard + rescue
survivor_camp: NPC trust negotiation
rune_vein: ritual / hidden truth
heart_of_the_mine: boss activity with 3 stakes
```

---

## 28. Пример activity with environment props

```json
{
  "id": "lift_guard_standoff",
  "nodeId": "old_lift",
  "crisisId": "singing_mine",
  "title": "Солдаты у старого подъёмника",
  "type": "dialogue_conflict",
  "opening": "У подъёмника стоят солдаты барона. Капитан Рован кладёт руку на рукоять меча: «Приказ ясен. Никто не спускается». Ржавая цепь дрожит в такт песне шахты.",
  "stake": "Кто получит контроль над спуском в нижние тоннели.",
  "npcIds": ["captain_rovan"],
  "enemyIds": ["barons_mine_soldiers"],
  "environmentPropIds": ["ore_cart", "lift_chain", "wall_torches", "service_vent"],
  "optionIds": [
    "appeal_to_law",
    "show_baron_clue",
    "push_ore_cart",
    "cut_lift_chain",
    "crawl_service_vent"
  ],
  "resolutions": [
    {
      "id": "peaceful_passage",
      "condition": { "hasClue": "barons_men_entered_first" },
      "result": {
        "progress": 1,
        "claim": "captain_hesitated",
        "nodeState": { "old_lift": "open_under_guard" },
        "unlockNode": "helmet_hall",
        "recapAtom": "captain_hesitated_at_lift"
      }
    },
    {
      "id": "forced_control",
      "condition": { "completedOption": "push_ore_cart" },
      "result": {
        "progress": 1,
        "threat": 1,
        "claim": "control_lift",
        "nodeState": { "old_lift": "controlled_by_party" },
        "unlockNode": "helmet_hall",
        "recapAtom": "ore_cart_scattered_soldiers"
      }
    }
  ],
  "recap": {
    "peaceful_passage": "{party} заставили капитана Рована усомниться в приказе и прошли к подъёмнику без крови.",
    "forced_control": "{party} опрокинули вагонетку с поющей рудой и взяли подъёмник силой."
  }
}
```

---

## 29. Риски проекта

### 29.1. Самый большой риск

Генератор начнёт производить много текста, но мало игры.

Контроль:

```txt
- validation-first architecture;
- graph-first editor;
- every content object has mechanical effects;
- simulation required before export;
- no publishing without human approval.
```

### 29.2. Риск LLM hallucination

LLM будет создавать ссылки на несуществующие IDs.

Контроль:

```txt
- structured output;
- reference validator;
- repair loop;
- ID registry inside state;
- no free text IDs in later nodes unless from registry.
```

### 29.3. Риск чрезмерной сложности

Если добавить всё сразу, alpha product не выйдет.

Контроль:

```txt
alpha product entities:
  crisis
  map_nodes
  graph_edges
  node_activities
  activity_options
  environment_props
  clues
  claims
  final_outcomes
  recap_atoms

Later:
  marketplace
  visual prompt builder
  truth variants
  async campaign tools
  advanced localization
```

### 29.4. Риск плохой редакторской UX

Граф может стать нечитаемым.

Контроль:

```txt
- graph modes;
- progressive disclosure;
- filters;
- validation overlay;
- per-node activity view;
- clustering by act/site/type;
- auto-layout with manual override.
```

---

## 30. Final engineering recommendation

Строить `Frontier Forge` как отдельную authoring-платформу с PostgreSQL + pgvector, LangGraph generation workflows, React Flow editor и обязательным validation/simulation слоем.

Не пытаться сделать «магический AI, который пишет игру за один запрос». Правильная инженерная модель:

```txt
AI creates draft
validators find issues
repair loop fixes structure
human approves meaning
simulator tests playability
exporter emits canonical JSON pack
```

Итоговая продуктовая формула:

> **Frontier Forge — это не генератор текста, а фабрика проверяемых приключенческих графов.**

---

## 31. Источники и технические ориентиры

- LangGraph.js documentation: https://docs.langchain.com/oss/javascript/langgraph/overview
- LangGraph.js persistence: https://docs.langchain.com/oss/javascript/langgraph/persistence
- LangChain.js structured output: https://docs.langchain.com/oss/javascript/langchain/structured-output
- LangGraph.js Postgres checkpoint saver: https://langchain-ai.github.io/langgraphjs/reference/modules/langgraph-checkpoint-postgres.html
- PostgreSQL JSONB documentation: https://www.postgresql.org/docs/current/datatype-json.html
- PostgreSQL GIN indexes: https://www.postgresql.org/docs/current/gin.html
- pgvector: https://github.com/pgvector/pgvector
- React Flow: https://reactflow.dev/
- Cytoscape.js: https://js.cytoscape.org/
- Project source: multiplayer_blueprint_chronicles_ru.md
- Project source: chronicles_frontier_design_pack.zip

---

## 32. Detailed editor module specification

### 32.1. Editor layout

Рекомендуемый layout редактора:

| Зона интерфейса | Содержимое |
|---|---|
| Top bar | project / pack / version / status / validate / export |
| Left sidebar | entity tree, filters, validation shortcuts, search |
| Main canvas | React Flow graph, Activity Flow, Simulation timeline, diff view |
| Inspector | entity form, Monaco JSON editor, validation issues, AI repair |

### 32.2. Entity tree

Entity tree должен группировать объекты по типу:

```txt
Crisis
Regions
Factions
NPCs
Map Nodes
Node Activities
Activity Options
Environment Props
Clues
Claims
Final Outcomes
Recap Atoms
Story Badges
Validation Issues
```

Для каждой сущности показывать:

```txt
- title;
- status;
- validation badge;
- lock status;
- changed indicator;
- simulation coverage badge.
```

### 32.3. Inspector tabs

Inspector должен иметь вкладки:

```txt
Summary
Form
JSON
References
Validation
Simulation
Comments
History
AI Repair
```

### 32.4. Summary tab

Summary показывает human-readable карточку:

```txt
Название
Роль в приключении
Ставка
Связи
Что даёт игрокам
Что случится при провале
Какие recap atoms создаёт
```

### 32.5. Form tab

Form — специализированная форма для entity type. Не заставлять дизайнера редактировать только JSON.

Пример для `NodeActivity`:

```txt
Title
Type
Opening text
Stake
NPCs
Enemies
Environment props
Options table
Resolutions table
Recap templates
```

### 32.6. JSON tab

Monaco Editor:

```txt
- JSON schema validation;
- autocomplete entity IDs;
- highlight broken references;
- diff with previous version;
- format button;
- apply patch button.
```

### 32.7. References tab

Показывает:

```txt
Incoming references:
  graph edge from mine_gate
  clue found in activity X
  final outcome modified by claim Y

Outgoing references:
  npcIds
  enemyIds
  environmentPropIds
  optionIds
  recapAtoms
```

### 32.8. AI Repair tab

Функции:

```txt
- Explain issue in simple language.
- Generate patch.
- Preview patch.
- Apply patch.
- Reject patch.
- Regenerate only this entity.
- Regenerate linked mini-subgraph.
```

AI repair patch format:

```json
[
  { "op": "replace", "path": "/stake", "value": "..." },
  { "op": "add", "path": "/optionIds/-", "value": "crawl_service_vent" }
]
```

---

## 33. Graph view details

### 33.1. Map Flow mode

Цель: показать физическое/приключенческое движение.

Nodes:

```txt
map_node
site_node
dungeon_node
finale_node
```

Edges:

```txt
path
shortcut
unlock
fallback
rival_route
```

Overlay:

```txt
visited heatmap
validation errors
locked/unlocked state
simulation traffic
```

### 33.2. Activity Flow mode

Цель: показать интерактивность внутри узла.

Graph:

```txt
Node
  -> Activity
    -> Option A
      -> on10
      -> on79
      -> on6
    -> Option B
      -> on10
      -> on79
      -> on6
    -> Resolution
      -> NodeOutcome
```

Это ключевой режим для проверки боёв с диалогом и окружением.

### 33.3. Clue Graph mode

Цель: показать расследование.

Graph:

```txt
Scene/Activity -> Clue -> Mystery/Revelation -> Claim/FinalOutcome
```

Checks:

```txt
- no orphan clue;
- every mystery has 2+ clues;
- false clue is marked as false/partial;
- critical truth has fallback reveal;
- finale can be reached without one mandatory clue bottleneck.
```

### 33.4. Claim / Finale Graph mode

Цель: проверить, что финальный спор имеет доказательства.

Graph:

```txt
Activity -> Claim -> Final Outcome -> Consequence
```

Checks:

```txt
- every final outcome has at least one supporting claim or default path;
- every claim supports at least one final outcome;
- compromise outcome has claims from both sides or special condition;
- bad ending can happen from threat/time/failure.
```

### 33.5. NPC Relationship Graph mode

Graph:

```txt
NPC -> Faction
NPC -> Activity
Activity -> Relationship State
Relationship State -> Side Quest / Claim / Consequence
```

Purpose:

```txt
- ensure NPCs are not one-off decorations;
- track emotional stakes;
- track betrayal/help consequences.
```

---

## 34. Content lifecycle

### 34.1. Entity states

```txt
draft
review
approved
deprecated
```

Rules:

```txt
- draft can be edited freely;
- review requires comments/approval;
- approved entity cannot be changed without creating new version;
- deprecated entity remains in history but is excluded from export.
```

### 34.2. Pack version states

```txt
draft
validated
approved
exported
archived
```

Rules:

```txt
- draft can contain warnings/errors;
- validated has no errors, warnings allowed;
- approved requires human approval;
- exported cannot be modified;
- archived is read-only.
```

### 34.3. Locking

Use locks to prevent two editors overwriting the same entity.

```sql
create table entity_locks (
  entity_id uuid primary key references content_entities(id) on delete cascade,
  locked_by uuid not null references users(id),
  locked_at timestamptz not null default now(),
  expires_at timestamptz not null
);
```

### 34.4. Comments

```sql
create table entity_comments (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references content_entities(id) on delete cascade,
  author_id uuid references users(id),
  path text,
  body text not null,
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now()
);
```

---

## 35. Model routing and cost control

### 35.1. Model roles

Use different models for different tasks:

```txt
High-quality creative generation:
  crisis skeleton
  hidden truth
  final outcomes
  important activities

Cheaper structured generation:
  props
  rumors
  recap atoms
  variants

Critic model:
  design critique
  safety critique
  repair plan

Embedding model:
  world bible retrieval
  similar scene retrieval
```

### 35.2. Token budget per run

Example budgets:

```txt
Quick mini-pack:
  50k–100k input/output tokens total

Standard crisis pack:
  200k–500k tokens total

Premium regional pack:
  1M+ tokens, generated across multiple runs
```

### 35.3. Hard controls

```txt
- max tokens per node;
- max repair attempts;
- max generated entities;
- stop generation if validation score decreases after repair twice;
- require human review before expensive regeneration;
- cache retrieved context;
- cache accepted prompt outputs by hash.
```

### 35.4. Prompt versioning

Every generated entity should store:

```json
{
  "generationMeta": {
    "runId": "...",
    "nodeName": "designNodeActivities",
    "promptVersion": "activity_designer_v3",
    "model": "...",
    "createdAt": "..."
  }
}
```

This field is editor-only and must be removed from export unless explicitly whitelisted.

---

## 36. RAG / knowledge base

### 36.1. Documents to embed

```txt
world bible
style bible
mechanics docs
content authoring bible
existing approved scenes
existing approved NPCs
previous validation fixes
tone examples
forbidden tropes/IP list
```

### 36.2. Retrieval namespaces

```txt
workspace:<id>:world
workspace:<id>:style
workspace:<id>:mechanics
workspace:<id>:approved_entities
workspace:<id>:forbidden
```

### 36.3. Retrieval process

```txt
1. Build query from brief + current graph node.
2. Retrieve 5–12 relevant docs.
3. Re-rank by entity type and tags.
4. Inject only short summaries, not full documents.
5. Track doc IDs used in generation metadata.
```

### 36.4. Avoiding repetition

Before creating a new scene/activity:

```txt
- embed draft summary;
- search similar approved entities;
- if too similar, ask model to diversify;
- validator flags duplicate premise or duplicate resolution.
```

---

## 37. Import/export with game project

### 37.1. Export contract

The game runtime should only know about:

```txt
manifest.json
content JSON files
validation_report.json optional
```

The game runtime should not know about:

```txt
generation_runs
comments
prompt versions
editor positions unless exported for map layout
repair history
simulation logs
```

### 37.2. Import smoke test

After export, run a CLI test against the game content loader:

```bash
pnpm --filter game-content test:load-pack /path/to/export.zip
```

Required checks:

```txt
- manifest readable;
- all content files present;
- Zod schemas pass;
- entry crisis found;
- entry node found;
- first activity can render;
- all commands from generated activities compile to valid runtime commands.
```

### 37.3. Content pack migration

If schema changes from v0.3 to v0.4:

```txt
- write migration script;
- store old and new pack versions;
- run validation after migration;
- never silently mutate exported packs.
```

Migration example:

```ts
export function migrate_0_3_to_0_4(pack: ContentPackV03): ContentPackV04 {
  return {
    ...pack,
    manifest: {
      ...pack.manifest,
      compatibleRulesVersion: '0.4'
    },
    node_activities: pack.node_activities.map(activity => ({
      ...activity,
      pacingWeight: inferPacingWeight(activity)
    }))
  }
}
```

---

## 38. CLI tools

A CLI is useful for engineers and designers who work with JSON directly.

### 38.1. Commands

```bash
frontier-forge validate ./content/packs/singing_mine
frontier-forge graph ./content/packs/singing_mine --out graph.json
frontier-forge simulate ./content/packs/singing_mine --runs 100 --policy random_valid
frontier-forge export --pack-version <id>
frontier-forge import ./content/packs/singing_mine.zip --project <id>
frontier-forge diff ./pack_v1 ./pack_v2
frontier-forge repair ./content/packs/singing_mine --issue <issueId>
```

### 38.2. CLI output

```txt
Validation score: 84/100
Errors: 0
Warnings: 7
Graph: reachable finale yes
Simulation completion: 91%
Most common final: ritual_compromise 34%
Unused claims: captain_hesitated
```

---

## 39. Detailed validator list

### 39.1. Structural validators

```txt
schema.valid_json
schema.required_fields
schema.enum_values
schema.strict_unknown_fields
references.all_ids_exist
references.no_duplicate_ids
references.entity_type_matches
```

### 39.2. Graph validators

```txt
graph.entry_exists
graph.finale_exists
graph.finale_reachable
graph.no_required_unreachable
graph.no_hard_dead_end
graph.lock_has_unlock
graph.has_branching
graph.has_fallbacks
graph.no_infinite_loop_without_progress
graph.rival_routes_balanced
```

### 39.3. Adventure validators

```txt
adventure.has_hook
adventure.has_theme
adventure.has_hidden_truth
adventure.has_twist
adventure.has_factions
adventure.has_npcs
adventure.has_moral_choice
adventure.has_world_consequences
adventure.has_comeback_hook
```

### 39.4. Activity validators

```txt
activity.has_stake
activity.option_count_valid
activity.options_have_effects
activity.has_fail_forward
activity.conflict_has_noncombat
activity.dialogue_conflict_has_escalation_or_peace
activity.boss_has_three_stakes
```

### 39.5. Environment validators

```txt
env.props_count_valid
env.prop_has_action
env.prop_has_state_change
env.prop_not_bonus_only
env.prop_has_risk
env.prop_recap_exists
env.important_conflict_has_props
```

### 39.6. Clue/claim validators

```txt
clue.has_reveal
clue.no_single_point_mandatory_bottleneck
clue.mystery_has_multiple_clues
claim.affects_finale
claim.not_abstract_points_only
claim.has_source_activity
```

### 39.7. Recap validators

```txt
recap.major_events_have_atoms
recap.final_outcomes_have_templates
recap.atoms_have_trigger
recap.no_debug_language
recap.shareable_length_ok
```

---

## 40. Example validation issue payloads

```json
{
  "severity": "error",
  "category": "graph.finale_reachable",
  "entityType": "map_node",
  "entityKey": "heart_of_the_mine",
  "path": "graph",
  "message": "Finale node is not reachable from entry node.",
  "suggestedFix": {
    "type": "add_edge",
    "fromNodeId": "rune_vein",
    "toNodeId": "heart_of_the_mine",
    "edgeType": "path"
  }
}
```

```json
{
  "severity": "warning",
  "category": "environment.prop_not_bonus_only",
  "entityType": "environment_prop",
  "entityKey": "wooden_table_cover",
  "path": "actions[0].on10",
  "message": "Prop action only gives nextActionBonus and does not change scene, node, prop or enemy state.",
  "suggestedFix": {
    "type": "modify_effect",
    "add": {
      "propState": { "wooden_table_cover": "splintered" },
      "enemyState": { "barons_soldiers": "blocked" },
      "recapAtom": "table_splintered_under_arrows"
    }
  }
}
```

---

## 41. Human review workflow

### 41.1. Review queue

Review queue groups items by severity:

```txt
Critical structural problems
Design concerns
Tone/safety concerns
Low-quality generated text
Balance concerns
Export blockers
```

### 41.2. Review actions

```txt
Approve entity
Approve pack
Request changes
Apply AI patch
Edit manually
Regenerate scoped entity
Regenerate subgraph
Reject generation run
```

### 41.3. Human review interrupt in generation

If LangGraph pauses:

```json
{
  "type": "human_review_required",
  "reason": "Pack has two morally sensitive final outcomes and validator cannot classify tone.",
  "questions": [
    "Should the ritual sacrifice outcome remain available?",
    "Should this be marked 16+ instead of 12+?"
  ],
  "options": ["approve", "edit", "reject", "regenerate_finales"]
}
```

---

## 42. Performance targets

### 42.1. Editor performance

```txt
Graph initial load < 2s for 500 nodes / 1000 edges
Entity save < 300ms p95 excluding validation
Validation quick pass < 5s for alpha product pack
Full validation < 30s for alpha product pack
Simulation 100 runs < 60s for alpha product pack
```

### 42.2. Generation performance

```txt
Mini pack generation < 10 min
Standard crisis pack generation < 30 min
Repair loop per pass < 5 min
Human interrupt can wait indefinitely
```

### 42.3. Data size assumptions

alpha product pack:

```txt
entities: 100–250
edges: 150–500
JSON size: 0.5–3 MB
```

Premium regional pack:

```txt
entities: 1000–3000
edges: 2000–8000
JSON size: 10–50 MB
```

---

## 43. Recommended engineering decisions

### 43.1. Fastify vs NestJS

Recommendation: **Fastify for alpha product**.

Why:

```txt
- lighter;
- faster to set up;
- works well with Zod;
- easy SSE/WebSocket;
- enough for focused API.
```

Choose NestJS if:

```txt
- larger backend team;
- formal module structure needed;
- enterprise DI preferred;
- long-term backend platform planned.
```

### 43.2. Drizzle vs Prisma

Recommendation: **Drizzle**.

Why:

```txt
- SQL-first;
- strong TypeScript types;
- easier custom indexes/extensions;
- better control for JSONB/vector tables;
- less abstraction around graph queries.
```

Prisma is acceptable if team productivity with Prisma is much higher, but JSONB typing, migrations for vector indexes, and advanced SQL may require raw SQL.

### 43.3. React Flow vs Cytoscape.js

Recommendation:

```txt
React Flow for authoring/editing node-based UI.
Cytoscape.js optional for analysis-heavy graph visualizations.
```

Reason:

```txt
React Flow is better for draggable node editor.
Cytoscape.js is better for dense graph analysis and layouts.
```

### 43.4. Redis/BullMQ

Recommendation: use BullMQ for job queues.

```txt
Generation jobs
Validation jobs
Simulation jobs
Export jobs
Embedding jobs
```

LangGraph handles workflow state; BullMQ handles job scheduling and worker distribution.

---

## 44. alpha product backlog with tasks

### Backend

```txt
[ ] Setup monorepo
[ ] Setup Postgres + pgvector
[ ] Implement Drizzle schema
[ ] Implement auth mock/dev login
[ ] Implement project/pack/entity CRUD
[ ] Implement generation_runs table/API
[ ] Implement LangGraph checkpointer
[ ] Implement generation worker
[ ] Implement validation worker
[ ] Implement simulation worker
[ ] Implement export worker
[ ] Implement SSE for run events
```

### Schemas

```txt
[ ] ManifestSchema
[ ] CrisisSchema
[ ] MapNodeSchema
[ ] GraphEdgeSchema
[ ] NodeActivitySchema
[ ] ActivityOptionSchema
[ ] EnvironmentPropSchema
[ ] ClueSchema
[ ] ClaimSchema
[ ] FinalOutcomeSchema
[ ] RecapAtomSchema
[ ] StoryBadgeSchema
[ ] ContentPackSchema
```

### Validators

```txt
[ ] validateSchema
[ ] validateReferences
[ ] validateGraphReachability
[ ] validateFailForward
[ ] validateClaimsToFinales
[ ] validateEnvironmentProps
[ ] validateDesignQualityScore
[ ] validateExportReadiness
```

### Frontend

```txt
[ ] Project dashboard
[ ] Pack overview
[ ] Entity tree
[ ] React Flow graph
[ ] Node inspector
[ ] Entity form
[ ] Monaco JSON editor
[ ] Validation overlay
[ ] Generation run panel
[ ] Simulation report panel
[ ] Export panel
```

### AI/LangGraph

```txt
[ ] Prompt registry
[ ] Structured output helpers
[ ] parseBrief node
[ ] retrieveContext node
[ ] crisisArchitect node
[ ] mapDesigner node
[ ] nodeActivityDesigner node
[ ] environmentPropDesigner node
[ ] clueClaimDesigner node
[ ] finaleDesigner node
[ ] recapDesigner node
[ ] schemaNormalizer node
[ ] critic node
[ ] repair node
[ ] human review interrupt
```

---

## 45. Acceptance test: first end-to-end scenario

### Input brief

```json
{
  "title": "Шахта, которая поёт",
  "tone": "dark_mystery",
  "sessionLength": 60,
  "players": "2-5",
  "coreConflict": "город хочет открыть шахту, друиды хотят запечатать её",
  "mustInclude": [
    "поющая руда",
    "баронские солдаты",
    "духи шахтёров",
    "старый подъёмник",
    "компромиссный финал"
  ],
  "combatDensity": "medium",
  "sideQuestCount": 2
}
```

### Expected output

```txt
Pack generated
Validation score >= 75
No critical issues
Finale reachable
At least 3 final outcomes
At least 2 conflict activities
At least 1 dialogue_conflict
At least 8 clues
At least 4 claims
At least 10 environment props
Simulation completion >= 80%
Export ZIP created
```

---

## 46. Long-term extensions

After alpha product and game integration:

```txt
- visual adventure template builder;
- author marketplace;
- pack monetization metadata;
- collaborative editing presence;
- Discord bot for test sessions;
- localization pipeline;
- voice/read-aloud script generation;
- image prompt generation for scene art;
- Foundry/Roll20 export adapters;
- white-label IP pack generation;
- automated playtest survey integration;
- creator analytics dashboard.
```

---

## 47. One-page engineering rulebook

Every engineer should remember:

```txt
1. The generator produces playable graphs, not prose.
2. PostgreSQL is source of truth for authoring state.
3. Exported JSON is source of truth for game runtime.
4. LangGraph state is workflow state, not content database.
5. Every generated object must pass Zod.
6. Every reference must resolve.
7. Every important node must have activity.
8. Every conflict must have non-combat path.
9. Every failure must move story forward.
10. Every claim must matter in the finale.
11. Every major moment should produce recap atom.
12. Human approval is required before production export.
```
