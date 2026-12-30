# Architecture

```mermaid
flowchart LR
  UI[React workspace] --> Proxy[Same-origin API proxy]
  Proxy --> API[Express REST API]
  API --> Auth[JWT verification and session check]
  Auth --> D
  API --> S[Repository and analysis services]
  S --> GH[GitHub REST API]
  S --> E[Analysis engine]
  S --> D[(MongoDB)]
  API --> D
```

Each account has a separate workspace. Access JWTs identify a stored, revocable session. Every owned document carries an immutable User reference. Indexes constrain URLs per user, and background analyses retain the authenticated identity that created them. Repository queries and child lookups include that identity. Records without an owner remain quarantined. The client replaces its workspace cache and resets open selections on account changes. Repositories contain GitHub identity and branch. Analyses reference repositories and store commit, status and bounded graph metadata. Source documents reference analysis IDs and are individually bounded. Issues reference repositories and source paths. Source files and resolution configuration are retrieved by immutable commit tree and never executed. Edges are directed importer → imported file. Demo snapshots use predetermined source and graph fixtures. Real analysis uses the Babel parser for JavaScript and TypeScript, and precompiled Tree-sitter grammars for Python, Java, Go, Rust and C/C++. Language-specific resolution maps declarations to internal file targets using the captured repository inventory. The engine deduplicates these edges and applies the same DFS cycle detection and reverse BFS impact traversal across languages. Configuration files are used for resolution without becoming graph nodes. Completed snapshots expose graph and impact endpoints. Unavailable snapshots retain their status and diagnostic message.

The cycle detector first finds strongly connected components and enumerates simple directed cycles within them. Cycle enumeration has exponential worst-case output, so it stops with an explicit failed snapshot if the count, traversal or byte budget is exceeded. This preserves the meaning of a complete cycle list.

Repository onboarding supports both GitHub and ZIP archives. The archive reader uses bounded, lazy ZIP entry streams without extracting files to disk. Validated source is stored in separate archive source documents linked to the repository. Existing GitHub records continue to use their current source retrieval path.

The background start endpoint creates an analysis record before the analysis runs. The shared engine persists real stages between source discovery, scanning, import extraction, edge construction, cycle detection and result preparation. An in-process guard prevents simultaneous analyses or deletion of a repository while it is processing. This is a single-server workflow. A durable job queue would be appropriate for public multi-instance deployment.

Both frontend graph styles consume the same persisted edges and file metadata. Architecture View maps each visible source file to its actual parent directory. Collapsed modules show aggregated cross-directory relationships and internal import counts. Expanded modules display child files and the corresponding directed dependencies.
