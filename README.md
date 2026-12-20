# Tracelyt

**Codebase intelligence and change impact analyzer for JavaScript and TypeScript repositories.**

Tracelyt is a full-stack MERN application that imports a public GitHub repository or ZIP archive, analyzes its source code, and turns internal imports into an interactive dependency graph. Developers can explore files, trace potential change impact, detect circular dependencies, manage engineering issues, and revisit previous analysis snapshots.

Prepared for Frigga Cloud's Software Developer Intern assessment.

[**GitHub repository**](https://github.com/PatilNinad18/TraceFlow) · [Code0 development experience](CODE0_EXPERIENCE.md) · [API reference](docs/API.md)

**Demonstration video** — _Recording link to be added before submission._

![Tracelyt application landing page with its original TraceFlow branding](docs/screenshots/landing.png)

## Problem statement

As a codebase grows, it becomes difficult to determine which files depend on one another, which modules may be affected by a change, and where circular imports introduce coupling. Tracelyt provides a visual, repository-level view of these relationships using static analysis of the actual source files. It helps developers identify potential regression-test targets and understand unfamiliar projects.

## Key features

- **Repository import and analysis** — Import a public GitHub URL or upload a ZIP, follow live analysis progress, and reanalyze to create a new snapshot.
- **Codebase explorer** — Browse the source tree, read syntax-highlighted source, and inspect a file's imports, dependencies and dependents.
- **Interactive dependency graphs** — Switch between Dependency Flow, expandable Architecture View and Force-Directed Graph. Search, filter by folder, focus on direct neighbors, and select files for details.
- **Change impact analysis** — Identify direct and transitive dependents, with shortest dependency depths.
- **Circular dependencies** — Detect directed cycles, list their closed paths, and highlight the exact cycle edges.
- **Engineering issues and history** — Create, update, filter and delete issues associated with source files, and revisit persisted analysis snapshots.
- **Structural importance visualization** — Force-directed nodes use deterministic folder colors and sizes based on incoming, outgoing or total connections. The graph also supports hover details, pan, zoom, drag, fit, labels and fullscreen.

## Application screenshots

These captures show the running application under its original TraceFlow branding. The repository-analysis screens below show `PatilNinad18/ProjectResumeAnalyzer`.

| Repository analysis progress                                                                                                                            | File-level dependency graph                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![Persisted repository analysis progress](docs/screenshots/analysis-progress.png)](docs/screenshots/analysis-progress.png)                             | [![Dependency Flow showing directed file imports](docs/screenshots/dependency-flow.png)](docs/screenshots/dependency-flow.png)                                          |
| **Force-directed circular dependency view**                                                                                                             | **Selected cycle and file tooltip**                                                                                                                                     |
| [![Force-directed network with folder colors and circular paths](docs/screenshots/force-directed-graph.png)](docs/screenshots/force-directed-graph.png) | [![Selected circular dependency and file connectivity tooltip](docs/screenshots/circular-dependency-highlight.png)](docs/screenshots/circular-dependency-highlight.png) |

Click any capture to view it at full size.

## Technology stack

| Layer             | Technologies                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Frontend          | React 18, TypeScript, Vite, Tailwind CSS, TanStack Query                                   |
| Graphs and editor | React Flow, react-force-graph-2d, D3 force simulation, Monaco Editor, Lucide icons         |
| Backend           | Node.js 22, Express, TypeScript, Zod                                                       |
| Analysis          | Babel Parser and Traverse, TypeScript module resolution, GitHub REST API, yauzl ZIP reader |
| Database          | MongoDB, Mongoose                                                                          |
| Testing and CI    | Vitest, Supertest, React Testing Library, ESLint, GitHub Actions, Docker                   |

## Application architecture

```mermaid
flowchart LR
    User["Developer"] --> UI["React / Vite workspace"]
    UI <-->|REST API and status polling| API["Express API"]
    API --> Repo["Repository and analysis services"]
    Repo -->|Commit tree and blobs| GitHub["Public GitHub REST API"]
    Repo -->|Validate and read| ZIP["ZIP archive reader"]
    Repo --> Engine["Source analysis engine"]
    Engine --> AST["Babel AST extraction"]
    AST --> Resolver["Internal import resolution"]
    Resolver --> Graph["Directed dependency graph"]
    Graph --> DFS["DFS cycle detection"]
    Repo --> DB[("MongoDB")]
    DFS --> Repo
    API --> Read["Snapshot and issue services"]
    Read --> DB
    Read --> BFS["Reverse BFS impact analysis"]
```

The frontend polls persisted analysis status and renders the resulting graph, source-file details and issues. The backend handles repository access, static analysis and data persistence. The application supports local, single-user workflows with asynchronous analysis in the server process.

### Backend analysis pipeline

1. **Fetch and scan** the selected GitHub commit or validated ZIP archive. Retain supported JavaScript and TypeScript files and module-resolution configuration.
2. **Save source files** under a new analysis snapshot in MongoDB.
3. **Extract dependencies** from each source file using Babel's AST.
4. **Resolve imports** against the captured repository inventory and deduplicate directed edges from importer to imported file.
5. **Detect cycles** in the resulting graph, enforce resource limits, and save results and status.
6. **Serve impact results on demand** using reverse BFS over the saved graph.

The progress stages exposed by the API reflect fetching, scanning, extracting, building, cycle detection, preparation and completion. Failed runs retain their status and diagnostic message.

### Analysis algorithms

| Algorithm                                                     | Implementation                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Babel AST parsing](server/src/analysis/dependency-parser.ts) | Parses JavaScript, JSX, TypeScript and TSX. Extracts static imports, re-exports, type-only references, literal dynamic imports and unshadowed literal CommonJS calls.                                                                                                                                       |
| [Import resolution](server/src/analysis/import-resolver.ts)   | Normalizes repository-relative paths and tries exact matches, supported extensions, TypeScript ESM source equivalents and directory indexes. [Configured aliases](server/src/analysis/resolution-config.ts) resolve local `tsconfig.json` or `jsconfig.json` paths and base URLs against the same snapshot. |
| [Reverse BFS](server/src/analysis/impact-analyzer.ts)         | Builds reverse adjacency and visits dependents in breadth-first order. Each file is recorded once with its shortest hop distance. Depth one is direct impact, greater depths are transitive impact. Time and auxiliary space are O(V + E).                                                                  |
| [Directed DFS](server/src/analysis/cycle-detector.ts)         | Finds strongly connected components using forward and reverse DFS, then enumerates simple cycles using path-local backtracking and stable vertex ordering. Handles self-imports and overlapping cycles without rotational duplicates. Enumeration has exponential worst-case output and is bounded.         |

Here, V is the number of source files and E is the number of resolved internal edges. Import direction is `importer → imported file`. A directed path such as `a.ts → b.ts → a.ts` represents a two-file cycle.

## MongoDB database design

| Model         | Stored data and relationships                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Repository`  | Unique URL, source type, name, owner, branch and metadata.                                                                                                        |
| `Analysis`    | Repository ID, commit SHA or archive digest, status, progress, counts, directed edges and closed cycle paths. Each analysis retains its own snapshot.             |
| `File`        | Analysis ID, repository-relative path, size, source content and extracted import references. Unique compound index on analysis ID and path.                       |
| `ArchiveFile` | Repository ID, path, size and content retained for ZIP reanalysis, including supported resolution configuration. Unique compound index on repository ID and path. |
| `Issue`       | Repository ID, title, description, category, priority, status and associated source-file paths.                                                                   |

Source content is stored in separate documents, keeping analysis documents focused on bounded graph results and metadata. Repository deletion removes its analyses, source documents, issues and retained archive files.

## Local installation

**Prerequisites**

- Node.js 22 and npm
- Git
- MongoDB Atlas, a local MongoDB service, or Docker

### 1. Clone and install

```bash
git clone https://github.com/PatilNinad18/TraceFlow.git
cd TraceFlow
npm ci
```

### 2. Configure the environment

Copy [.env.example](.env.example) to `.env` in the project root.

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```bash
# macOS / Linux / Git Bash
cp .env.example .env
```

| Variable          | Default                               | Purpose                                                  |
| ----------------- | ------------------------------------- | -------------------------------------------------------- |
| `PORT`            | `4000`                                | Express API port                                         |
| `MONGODB_URI`     | `mongodb://127.0.0.1:27017/traceflow` | Application database connection                          |
| `CLIENT_ORIGIN`   | `http://localhost:5173`               | Allowed frontend origin                                  |
| `GITHUB_TOKEN`    | Empty                                 | Optional GitHub API token for public-repository requests |
| `MAX_FILES`       | `150`                                 | Maximum source files per analysis                        |
| `MAX_FILE_BYTES`  | `150000`                              | Maximum bytes per file                                   |
| `MAX_TOTAL_BYTES` | `5000000`                             | Maximum total source bytes                               |

For a local database managed by Docker, start MongoDB with the following command.

```bash
docker compose up -d
```

For MongoDB Atlas or another existing MongoDB service, set `MONGODB_URI` to the appropriate connection string. Keep credentials and GitHub tokens in the local gitignored `.env` file.

### 3. Run Tracelyt

```bash
npm run dev
```

The development command starts Express, waits for the API to report a healthy MongoDB connection, and then starts Vite.

- Application — [http://localhost:5173](http://localhost:5173)
- API health — [http://localhost:4000/api/health](http://localhost:4000/api/health)

Choose **Analyze Repository**, enter a public GitHub URL or select a ZIP archive, and follow analysis progress into the workspace. **Access Workspace** opens existing analyses. **Load sample** creates a clearly labeled demonstration fixture.

To build both workspaces, run `npm run build`. The compiled backend starts with `npm run start -w server`. The frontend build is in `client/dist` and requires a web server with an `/api` reverse proxy for production-style serving.

## REST API overview

All endpoints are available under `/api`. Successful responses use a `data` envelope, while errors include `error.message`.

| Method             | Endpoint                                             | Purpose                                |
| ------------------ | ---------------------------------------------------- | -------------------------------------- |
| GET                | `/health`, `/dashboard`                              | Readiness and repository summary       |
| POST               | `/repositories`                                      | Import public GitHub repository by URL |
| POST               | `/repositories/archive?name=repo.zip`                | Import repository ZIP                  |
| GET                | `/repositories`                                      | List repositories and latest snapshots |
| POST               | `/repositories/:id/analyses/start`                   | Start asynchronous analysis            |
| GET                | `/repositories/:id/analyses`                         | Analysis history                       |
| GET                | `/analyses/:id/status`                               | Poll persisted progress and status     |
| GET                | `/analyses/:id/files`, `/analyses/:id/file?path=...` | File metadata and source details       |
| GET                | `/analyses/:id/dependencies`, `/analyses/:id/cycles` | Directed graph and circular paths      |
| GET                | `/analyses/:id/impact?path=...`                      | Direct and transitive dependents       |
| POST, GET          | `/issues`                                            | Create and list issues                 |
| GET, PATCH, DELETE | `/issues/:id`                                        | Read, update and delete issues         |

See the [complete API reference](docs/API.md) for request fields, pagination, synchronous analysis and deletion endpoints.

## Automated testing and verification

| Check                               | Independent review milestone | Final local verification |
| ----------------------------------- | ---------------------------: | -----------------------: |
| Backend tests                       |                    55 passed |                65 passed |
| Frontend tests                      |                     6 passed |                18 passed |
| Skipped tests with isolated MongoDB |                            0 |                        0 |
| ESLint                              |                       Passed |                   Passed |
| TypeScript checks                   |                       Passed |                   Passed |
| Production builds                   |                       Passed |                   Passed |

The initial Code0 verification reported 40 passing backend tests and three skipped MongoDB-dependent tests. Subsequent independent Codex review and later product development expanded the coverage. The suites cover parsing, path resolution, BFS and DFS, API responses, archive imports, persistence, database isolation, issue workflows, graph style switching, filtering and selected-cycle highlighting. Component tests mock browser graph rendering where needed.

Run the checks locally with the following commands.

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

For full database coverage, start a disposable MongoDB instance on a separate port and set `TEST_MONGODB_URI=mongodb://127.0.0.1:27018` before running `npm test`. Tests use a unique guarded database name and verify that name before cleanup. See [testing instructions](docs/TESTING.md) for the Docker command, shell-specific setup and opt-in live GitHub workflow.

### Actual GitHub repository analysis results

The recorded independent live workflow imported and analyzed two real public repositories using the GitHub REST API and isolated MongoDB. The counts apply to the specific analyzed commits.

| Repository                                             | Commit                                     | Files | Internal dependency edges | Cycles |
| ------------------------------------------------------ | ------------------------------------------ | ----: | ------------------------: | -----: |
| [TimeBoard](https://github.com/PatilNinad18/TimeBoard) | `c2dc04af19181eada7985190a919bcd0d2fef986` |    84 |                       111 |      0 |
| [TraceFlow](https://github.com/PatilNinad18/TraceFlow) | `af3b7a8b31319d0d3ab263dd68f1099413fcd93f` |    41 |                        70 |      0 |

| Repository | Impact analysis file             | Direct | Transitive | Max depth |
| ---------- | -------------------------------- | -----: | ---------: | --------: |
| TimeBoard  | `backend/db/database.js`         |     14 |          2 |         2 |
| TraceFlow  | `client/src/layouts/Sidebar.tsx` |      1 |          1 |         2 |

Both workflows also passed file and graph retrieval, impact, issue CRUD and history checks. Positive circular-dependency cases are verified by dedicated algorithm, pipeline and persistence tests. See [recorded live results](docs/TESTING.md#independent-review-verification).

## AI development experience — Code0

Code0 assisted with the planning and implementation of Tracelyt's analysis core across five documented development activities, during its development as TraceFlow.

1. **Codebase exploration** — Understand the existing engine, data contracts, API flow and missing coverage.
2. **Babel AST extraction** — Plan and implement ordered static imports and re-export extraction.
3. **Relative import resolution** — Resolve nested paths, extensionless files and directory indexes.
4. **Reverse BFS** — Find direct and transitive dependents with unique shortest depths.
5. **Directed DFS** — Enumerate unique circular paths, including self-imports and overlapping cycles.

The original Code0 plans and completion reports were compared with the actual source and Git history. Subsequent Codex-assisted review independently verified the implementations and addressed integration, database testing, resource limits and later product enhancements. The detailed account includes genuine prompts, planned approaches, test evidence, tooling issues and separate attribution of the subsequent fixes.

Read the full [CODE0_EXPERIENCE.md](CODE0_EXPERIENCE.md).

## Security and resource limits

- Source analysis is static. Imported source is parsed in memory and never executed.
- GitHub imports are restricted to public repositories, with URL validation, commit-based retrieval, and visibility rechecks. Generated directories, minified sources, symlinks and unsupported source types are excluded.
- ZIP imports are bounded, validated and processed in memory. Unsafe paths, duplicate entries and symlinks are rejected or excluded.
- Express applies Helmet, configured CORS, Zod input validation and a limit of 150 requests per minute. Credentials remain in the backend environment.
- Analysis caps prevent overly large graphs and excessive cycle enumeration.

| Resource          | Limit                                                                      |
| ----------------- | -------------------------------------------------------------------------- |
| ZIP archive       | 20 MiB compressed, up to 10,000 entries                                    |
| Source files      | 150 default, configurable up to 1,000                                      |
| Source bytes      | 150,000 per file and 5,000,000 total by default                            |
| GitHub retrieval  | 15-second per-request timeout, 120-second overall source-retrieval budget  |
| Dependency graph  | 10,000 directed edges, 8,000,000-byte serialized result budget             |
| Cycle enumeration | 1,000 cycles, 1,000,000 edge inspections, 4,000,000 serialized cycle bytes |

See [architecture](docs/ARCHITECTURE.md) and [implementation decisions](docs/IMPLEMENTATION_DECISIONS.md) for details.

## Known limitations

- Language coverage is limited to supported JavaScript and TypeScript source files. External package relationships, computed import expressions, unsupported assets and other bundler-specific resolution conventions may be absent.
- Static dependency reachability indicates potential change impact. Runtime behavior and business impact require additional investigation.
- Large or densely cyclic repositories can exceed configured limits and receive an explicit failed-analysis diagnostic.
- Asynchronous analysis runs within a single backend process. A durable job queue and additional graph virtualization would help at larger scale.
- Tracelyt is designed for local, single-user use. Public multi-user deployment requires authentication, authorization, ownership isolation and additional abuse protection.

## Repository structure

```text
client/             React workspace, explorer, graph views and UI tests
server/             Express API, graph algorithms, models, services and tests
scripts/            Development startup health gate
docs/               Architecture, API, tests, Code0 experience and screenshots
docker-compose.yml  Optional local MongoDB instance
```
