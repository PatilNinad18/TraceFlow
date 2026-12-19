# Implementation decisions

- A single Express application and MongoDB keep local setup straightforward.
- Each source file is a separate document to avoid oversized repository documents. Graph generation has a 10,000-edge cap, an 8 MB serialized graph budget, and cycle limits of 1,000 results, 1,000,000 inspected edges and 4 MB of serialized cycles.
- GitHub source is fetched from a commit-specific tree, with a 15-second request timeout, a 120-second source-retrieval budget and limits on decoded source sizes. Repository visibility and default branch are checked again before analysis.
- Demo results are explicit fixtures. Real snapshots contain actual parsed dependencies and cycle results, or a diagnostic status when a limit or parsing problem prevents completion.
- Tests require a dedicated local database URI and use a cryptographically unique test database name, verified before cleanup. The live smoke test uses the same isolation.
- Reverse traversal results should identify potential investigation targets. No predictive risk score is provided.
