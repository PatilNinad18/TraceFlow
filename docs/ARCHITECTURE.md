# Architecture

```mermaid
flowchart LR
  UI[React workspace] --> API[Express REST API]
  API --> S[Repository and analysis services]
  S --> GH[GitHub REST API]
  S --> E[Analysis engine]
  S --> D[(MongoDB)]
  API --> D
```

Repositories contain GitHub identity and branch. Analyses reference repositories and store commit, status and bounded graph metadata. Source documents reference analysis IDs and are individually bounded. Issues reference repositories and source paths. Source files are retrieved by immutable commit tree and never executed. Edges are directed importer → imported file. Demo snapshots use predetermined source and graph fixtures. Real analysis calls the Babel parser and relative import resolver for each file, deduplicates edges, then detects cycles. Impact analysis runs reverse BFS against the persisted graph on request. Completed snapshots expose graph and impact endpoints. Unavailable snapshots retain their status and diagnostic message.

The cycle detector first finds strongly connected components and enumerates simple directed cycles within them. Cycle enumeration has exponential worst-case output, so it stops with an explicit failed snapshot if the count, traversal or byte budget is exceeded. This preserves the meaning of a complete cycle list.
