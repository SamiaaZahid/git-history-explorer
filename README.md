# Git History Explorer

A local-first Next.js application that analyzes any public GitHub repository's real Git history, branch lineage, and static module dependencies—with strictly grounded AI explanations, verifiable commit/file citations, interactive 3D visualizations, and deterministic rule-based fallbacks.

## Architecture Overview

```
Landing (/) ─▶ POST /api/repo ─▶ SSE /api/repo/[id]/events ─▶ .cache/repos/<owner>__<repo>/
                                                                    │
         ┌──────────────────────┬──────────────────────┬────────────┴────────────┐
         ▼                      ▼                      ▼                         ▼
   /overview              /explorer              /modules                    /insights
  Start Here               History               Structure                    Insights
(Overview + Tour)   (2D/3D Commit Graph)   (2D/3D Module Map)     (Hot Files, Co-Changes, Authors)
                                                                                 │
                                    3D Commit Cat Ask Drawer (every page) ◀──────┘
```

### Navigation & Beginner-Friendly Features
- **3 Plain-Name Tabs**: **History** (`/explorer`), **Structure** (`/modules`), and **Insights** (`/insights`), plus a **Start here** overview (`/overview`) and a skippable 3-step **Help & Tour** modal.
- **2D / 3D Graph Toggle**: Both **History** (one lane per branch, left-to-right timeline, all merge parents, spring-back draggable nodes, Reset view) and **Structure** (`react-force-graph-3d` with `"Needs"` and `"Files that rely on this"` color coding and particle arrows) support switching between 2D and 3D views.
- **Real 3D Commit Cat Assistant**: A lazy-loaded Three.js / React Three Fiber 3D cat mascot in the bottom-right corner with cursor tracking, tail wagging, breathing, blinking, state reactions (`idle`, `hover`, `thinking`, `success`, `shrug`), a Motion On/Off toggle, `prefers-reduced-motion` support, and a 2D SVG fallback if WebGL is unavailable.

### Core Backend Modules
- **Git Ingestion & Graph (`src/lib/git/`)**: Dynamically resolves the repository default branch from remote `HEAD` symref (`main` -> `master` -> `develop` -> first branch -> detached `HEAD`), enforces size/branch/commit limits (`limits.ts`, `validate.ts`), constructs multi-branch commit graphs (`graph.ts`), computes real insights & co-change pairs (`insights.ts`), and caches manifests locally in `.cache/`.
- **Static Module Analyzer (`src/lib/modules/`)**: Reads the repository's default branch Git tree directly (no AI for structure) and builds `Module[]` and `Dependency[]` edges from real imports (`parsers.ts`, `analyzer.ts`).
- **Grounded AI & Fallback (`src/lib/ai/`)**: Explains commits, commit ranges, module responsibilities, and repository questions (`explain.ts`, `grounding.ts`, `llm.ts`) with mandatory citations and deterministic rule-based fallbacks when `LLM_API_KEY` is unset.
- **Optional Neon PostgreSQL Persistence (`src/lib/db/`)**: Mirrors repository manifests and module snapshots to PostgreSQL (`schema.sql`, `neon.ts`) when `DATABASE_URL` is set, seamlessly falling back to `.cache/` when unset or unreachable.

## Supported Languages (Structure / Module Map)

| Language | Import Parsing & Resolution |
| --- | --- |
| **JavaScript / TypeScript** | TypeScript AST (`import`, `export ... from`, `require()`, dynamic `import()`); resolves relative paths, `tsconfig.json` `baseUrl`/`paths`, and monorepo workspace packages (`packages/*`, `apps/*`). |
| **Python** | `import ...` and `from ... import ...` (including relative dot imports and `src/` layouts). |
| **Java** | `package` declarations mapped to `import` and wildcard `import ...*` statements. |
| **Other Languages** | Cleanly falls back to folder structure with accurate file counts, line counts, and language detection. |

## Local Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables (optional)**
   Copy `.env.example` to `.env.local` and fill in only the variables you want to enable:
   ```env
   LLM_API_KEY=
   LLM_BASE_URL=
   LLM_MODEL=
   DATABASE_URL=
   ```
   - Without `LLM_API_KEY`, all explanations, module summaries, and Commit Cat answers run in deterministic rule-based mode.
   - Without `DATABASE_URL`, all repository manifests and module snapshots are stored locally in `.cache/`.

3. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

4. **Run tests and production build**
   ```bash
   npx vitest run
   npm run build
   ```

## `RULES.md` Guarantees

1. **English-Only UI and Comments**: All user-facing text and code comments are in English.
2. **Repository-Agnostic Analysis**: No hardcoded repository names, file counts, or module names.
3. **Real Git Data & Source Code**: Commit graphs and module dependency maps are built strictly from real Git trees and parsed imports—never generated or guessed by AI.
4. **No Invented Facts & Mandatory Citations**: Claims cite specific commit hashes or file paths; reasons ("why") are stated only when explicitly present in commit messages; unsupported queries return an explicit insufficient-evidence response.
5. **No Secrets Committed**: `.env*` and `.cache/` are gitignored; `.env.example` contains empty variable names only.
6. **Local-Only Execution & Caching**: Runs locally with `npm install` and `npm run dev`, caching data in `.cache/` (with optional `DATABASE_URL` mirroring).
7. **Animations & Performance**: UI and 3D animations respect `prefers-reduced-motion` and the Motion On/Off toggle, cap visible 3D nodes/pulses, and pause when the browser tab is hidden.
