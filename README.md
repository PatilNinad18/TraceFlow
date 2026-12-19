# TraceFlow

TraceFlow helps developers understand JavaScript and TypeScript repositories, inspect file dependencies, identify potential change impact, find cycles and associate engineering issues with source files.

## Features

- Public GitHub imports and immutable commit-based analysis snapshots.
- Overview, source explorer, dependency graph, impact and cycle views, issues and history.
- Static import and re-export parsing, relative import resolution, reverse dependency traversal, and directed cycle detection.
- Clearly labeled predetermined sample project for demonstrations.
- MongoDB persistence for repositories, snapshots, individual source files and issues.

## Stack and architecture

React, Vite, TypeScript, Tailwind, React Flow, TanStack Query, Monaco, Lucide, Express, Mongoose, MongoDB, Zod, Babel Parser, Vitest, Supertest and React Testing Library. See [architecture](docs/ARCHITECTURE.md), [API](docs/API.md), [testing](docs/TESTING.md) and [decisions](docs/IMPLEMENTATION_DECISIONS.md).

## Setup (Windows / Linux)

Install Node.js 22 and npm, and use MongoDB Atlas, a local MongoDB service, or Docker Desktop/Engine.

PowerShell: `Copy-Item .env.example .env`. CMD: `copy .env.example .env`. Bash: `cp .env.example .env`.

```sh
npm install
docker compose up -d
npm run dev
```

Docker is optional if MongoDB is already available. Open http://localhost:5173. API: http://localhost:4000/api/health. Load the sample repository from Overview or Repositories. Import a public repository and choose Analyze to fetch its source and save a snapshot.

### Environment

| Variable        | Default / purpose                   |
| --------------- | ----------------------------------- |
| PORT            | 4000                                |
| MONGODB_URI     | mongodb://127.0.0.1:27017/traceflow |
| CLIENT_ORIGIN   | http://localhost:5173               |
| GITHUB_TOKEN    | Optional backend-only GitHub token  |
| MAX_FILES       | 150                                 |
| MAX_FILE_BYTES  | 150000                              |
| MAX_TOTAL_BYTES | 5000000                             |

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

For isolated MongoDB integration tests and an opt-in live GitHub smoke test, see [Testing](docs/TESTING.md). Database tests require an explicit loopback `TEST_MONGODB_URI`.

## Production

Run the server with `npm run start -w server` after building. Serve `client/dist` through a static web server with a reverse proxy from /api to the backend. Set CLIENT_ORIGIN to your frontend origin and supply a MongoDB connection string. This is a single-user local application. Public deployment requires authentication, ownership, and stronger abuse controls.

## Structure

- client/src: workspace UI, layouts, hooks, feature components, API client, data types
- server/src: app, routes, controllers, analysis contracts, services, models, middleware, validators, configuration, tests
- docs: reference material and Code0 templates

## Limitations and next steps

The four analysis modules are implemented. Real analysis uses static ES module imports and re-exports, including type-only imports. Package imports, aliases, dynamic imports and CommonJS `require` are outside its analysis scope. Invalid or unsupported syntax fails the snapshot with the source path. Only supported JS/TS files within configured limits are retrieved. Graphs exceeding 10,000 edges, 1,000 cycles, 1,000,000 cycle-search edge inspections or the cycle output budget fail with an explicit limit message. Static analysis cannot guarantee runtime behavior or failures. See [remaining tasks](docs/REMAINING_TASKS.md).

## Screenshots

- Overview: [capture pending]
- Dependency graph: [capture pending]
- Impact analysis: [capture pending]
