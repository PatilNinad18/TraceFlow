# REST API

Base /api. Success responses use {data}; errors use {error:{message}}. IDs are MongoDB ObjectIds. Pagination uses page and limit.

| Method             | Path                          | Purpose                           |
| ------------------ | ----------------------------- | --------------------------------- |
| GET                | /health                       | Database readiness                |
| GET                | /dashboard                    | Persisted statistics and activity |
| POST               | /repositories                 | Import {url}                      |
| POST               | /repositories/archive?name=repo.zip | Import raw ZIP (application/zip, 20 MB maximum) |
| POST               | /repositories/demo            | Load sample                       |
| GET                | /repositories                 | List                              |
| GET, DELETE        | /repositories/:id             | Detail, cascade delete            |
| POST               | /repositories/:id/analyze     | Create snapshot                   |
| POST               | /repositories/:id/analyses/start | Start persisted snapshot (202) |
| GET                | /repositories/:id/analyses    | History                           |
| GET                | /analyses/:id                 | Metadata                          |
| GET                | /analyses/:id/status          | Lightweight progress and status   |
| GET                | /analyses/:id/files           | File metadata                     |
| GET                | /analyses/:id/file?path=...   | Source and neighbors              |
| GET                | /analyses/:id/dependencies    | Edges                             |
| GET                | /analyses/:id/impact?path=... | Potential impact                  |
| GET                | /analyses/:id/cycles          | Circular paths                    |
| POST, GET          | /issues                       | Create/list                       |
| GET, PATCH, DELETE | /issues/:id                   | Read/update/delete                |

Issue create fields: repositoryId, title, description, priority (Low, Medium, High, Critical), status (Open, In Progress, Resolved), files array. List supports repositoryId, search, status, priority, page, limit. Invalid input returns 400, missing resources 404, unavailable analysis 409, rate limit 429, GitHub failures 502, readiness failure 503.

The analyze endpoint creates a snapshot (201). The start endpoint returns a running snapshot (202) and processes it in the same server process. Clients can poll the status endpoint for `stage`, `scannedFiles`, `totalFiles`, `status` and `message`. The stage values correspond to actual work (fetching, scanning, extracting, building, cycles, preparing, complete). Completed snapshots expose dependency, cycle and impact results. An unavailable snapshot returns 409 from those result endpoints. Previously imported GitHub repositories are rechecked for public visibility before source retrieval. Archive repositories retain their supported source files and can be analyzed again. Issue category is optional and defaults to General for existing and new issues.
