# Git History Explorer

A local-first Next.js application that analyzes any public GitHub repository's real Git history, branch lineage, and static module dependencies—with strictly grounded AI explanations, verifiable commit/file citations, and deterministic rule-based fallbacks.

## Architecture Overview

```
Landing (/) ─▶ POST /api/repo ─▶ SSE /api/repo/[id]/events ─▶ .cache/repos/<owner>__<repo>/
                                                                    │
         ┌──────────────────────┬──────────────────────┬────────────┴────────────┐
         ▼                      ▼                      ▼                         ▼
   /explorer              /modules               /insights                   /ask
Commit & Branch      Static AST/Import       Contributors, Churn &     Grounded Q&A &
  Lineage Graph       Dependency Map         Language Breakdown        3D Commit Cat
```

### Core Modules
- **Git Ingestion & Graph (`src/lib/git/`)**: Clones public GitHub repositories via `isomorphic-git` with size/branch/commit limits (`limits.ts`, `validate.ts`), constructs multi-branch commit graphs (`graph.ts`), computes real insights (`insights.ts`), and caches manifests locally in `.cache/`.
- **Static Module Analyzer (`src/lib/modules/`)**: Reads the repository's default branch Git tree directly (no AI for structure) and builds `Module[]` and `Dependency[]` edges from real imports (`parsers.ts`, `analyzer.ts`).
- **Grounded AI & Fallback (`src/lib/ai/`)**: Explains commits, commit ranges, module responsibilities, and repository questions (`explain.ts`, `grounding.ts`, `llm.ts`). Caches AI responses under `.cache/` and falls back deterministically to rule-based summaries when `LLM_API_KEY` is unset.
- **Optional Neon PostgreSQL Persistence (`src/lib/db/`)**: Stores repository manifests and module snapshots in PostgreSQL (`schema.sql`, `neon.ts`) when `DATABASE_URL` is configured, and seamlessly falls back to `.cache/` when unset or unreachable.

## Supported Languages (Module Dependency Map)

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
   - Without `LLM_API_KEY`, all explanations, module summaries, and Ask-the-Repo / Commit Cat answers run in deterministic rule-based mode.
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

This project strictly enforces the guarantees in `RULES.md`:
1. **English-Only UI and Comments**: All user-facing text and code comments are in English.
2. **Repository-Agnostic Analysis**: No hardcoded repository names, file counts, or module names.
3. **Real Git Data & Source Code**: Commit graphs and module dependency maps are built strictly from real Git trees and parsed imports—never generated or guessed by AI.
4. **No Invented Facts & Mandatory Citations**: Claims cite specific commit hashes or file paths; reasons ("why") are stated only when explicitly present in commit messages; unsupported queries return an explicit insufficient-evidence response.
5. **No Secrets Committed**: `.env*` and `.cache/` are gitignored; `.env.example` contains empty variable names only.
6. **Local-Only Execution & Caching**: Runs locally with `npm install` and `npm run dev`, caching data in `.cache/` (with optional `DATABASE_URL` mirroring).
7. **Animations & Performance**: UI animations use only `transform` and `opacity` and respect `prefers-reduced-motion`.
