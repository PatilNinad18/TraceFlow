# Implementation decisions

- A single Express application and MongoDB keep local setup straightforward.
- Each source file is a separate document to avoid oversized repository documents; graph metadata is bounded by file count and total source bytes.
- GitHub source is fetched from a commit-specific tree, with timeouts and size limits.
- Demo results are explicit fixtures and real analysis reports incomplete status when reserved contracts throw.
- Reverse traversal results should identify potential investigation targets. No predictive risk score is provided.
