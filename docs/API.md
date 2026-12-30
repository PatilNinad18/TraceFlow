# REST API

Base /api. Success responses use {data}; errors use {error:{message}}. IDs are MongoDB ObjectIds. Pagination uses page and limit.

Only health and authentication entry points are public. All workspace requests require the access cookie. State-changing requests, including auth and ZIP uploads, require the exact `CLIENT_ORIGIN` in `Origin` and `X-Tracelyt-Request: 1`. Use same-origin `/api` requests. Browser sessions are stored in HttpOnly cookies. Responses use `private, no-store`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /auth/signup | Send name, email, password and confirmPassword. Returns the profile and sets session cookies (201). |
| POST | /auth/login | Send email and password. Returns the profile and sets session cookies (200). |
| GET | /auth/me | Current profile with _id, name and email. |
| POST | /auth/refresh | Rotate the refresh cookie and issue a new access cookie. |
| POST | /auth/logout | Revoke the session and clear both cookies. |

Invalid credentials return 401. Duplicate registration returns 409. Missing or mismatched CSRF headers return 403. Workspace lookup of another user's resource returns 404. Ownership comes exclusively from the verified session. Client-supplied user IDs have no authority.

### Password policy

Signup accepts 8 to 1,024 Unicode code points. Passwords are case-sensitive and spaces count. Confirmation must match exactly. Short, oversized, common and compromised passwords return 400.

The server screens common choices locally, then uses the [Pwned Passwords range API](https://haveibeenpwned.com/API/v3#PwnedPasswords). It sends the first five hexadecimal characters of a SHA-1 digest and checks the returned suffixes locally. Zero-count padded entries are ignored. A failed or malformed check returns 503 and leaves the account uncreated.

Password storage uses bcrypt with cost 12. For inputs exceeding 72 UTF-8 bytes, Tracelyt first hashes the full password with the unique bcrypt salt using SHA-384 and encodes the result as Base64. A version prefix identifies this format. Existing bcrypt hashes continue to work without a reset. Login checks the stored hash locally and skips signup screening.

### Workspace endpoints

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
