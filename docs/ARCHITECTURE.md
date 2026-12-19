# Architecture

```mermaid
flowchart LR
  UI[React workspace] --> API[Express REST API]
  API --> S[Repository and analysis services]
  S --> GH[GitHub REST API]
  S --> E[Analysis engine contracts]
  S --> D[(MongoDB)]
  API --> D
```

Repositories contain GitHub identity and branch. Analyses reference repositories and store commit, status and bounded graph metadata. Source documents reference analysis IDs and are individually bounded. Issues reference repositories and source paths. Source files are retrieved by immutable commit tree and never executed. Edges are directed importer → imported file. Demo snapshots use predetermined source and graph fixtures. Real snapshots are marked incomplete when a reserved contract throws NotImplementedError.
