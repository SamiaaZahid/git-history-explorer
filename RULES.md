# Project Rules

All tasks and contributions in this repository must follow these rules:

1. **English-Only UI and Comments**
   - All user-facing UI text and code comments must be written in English.

2. **Repository-Agnostic Analysis**
   - Never hardcode anything specific to a repository (such as repository names, file counts, or module names).
   - The tool must dynamically analyze whatever public GitHub repository it is given.

3. **Real Git Data & Source Code (No AI-Generated Graphs)**
   - The commit graph and dependency map must be built strictly from real Git data and source code—never generated or guessed by AI.
   - AI is used only for explanations, summaries, and chatbot answers.

4. **No Invented Facts & Mandatory Citations**
   - Never invent facts.
   - A reason ("why") may be stated only when a commit message explicitly provides one.
   - Every claim must cite specific commit hashes or file names.

5. **No Secrets Committed**
   - Never commit secrets (`.env*`, API keys, tokens).
   - Provide `.env.example` with empty variable names only.

6. **Local-Only Execution & Caching**
   - No deployment and no database.
   - The application runs locally via `npm install` and `npm run dev`.
   - Cache data locally in the `.cache/` folder (which remains gitignored).

7. **Code Quality**
   - Code must be strictly typed, small, well-commented, and organized.

8. **Animations & Performance**
   - Animate only `transform` and `opacity`.
   - Respect `prefers-reduced-motion`.
   - Maintain 60fps performance.

9. **Development Workflow**
   - State your plan before writing any code.
   - Commit after each step with a clear commit message.
