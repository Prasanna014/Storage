# Low Requirements Enhancements

## Prometheus and OpenTelemetry Interoperability

Feature Name: Standards-Based Metrics and Tracing Export.

Reason Requirement Should Be Added: Observability is required, but integration protocols for external monitoring are not specified.

Business Benefit: Lets advanced customers and support teams integrate appliances with existing monitoring systems.

Recommended Requirement Text: "The appliance should optionally expose authenticated Prometheus-compatible metrics and OpenTelemetry traces/log exports. These endpoints must be disabled by default for remote access and must not expose customer filenames, tokens, or filesystem paths."

Priority: LOW.

Category: Monitoring.

## Snapshot and Version History Abstraction

Feature Name: Storage Snapshot and File Version History Abstraction.

Reason Requirement Should Be Added: Recovery/trash are covered, but point-in-time protection from accidental overwrite is not specified.

Business Benefit: Improves recovery of edited or ransomware-affected files when compatible storage is available.

Recommended Requirement Text: "The storage abstraction should support optional snapshots and file version history. Implementations must declare availability by filesystem/device capability and must never claim snapshot protection when the selected storage cannot provide it."

Priority: LOW.

Category: Recovery.

## S3-Compatible Gateway Preparation

Feature Name: S3-Compatible Object Gateway Preparation.

Reason Requirement Should Be Added: Future integrations are mentioned, but object API compatibility is not defined.

Business Benefit: Enables integrations with backup clients and developer tools without changing customer file ownership.

Recommended Requirement Text: "Future object-storage support should be implemented as an isolated, disabled-by-default S3-compatible gateway with separate credentials, scope-limited buckets, audit logging, and no direct exposure of internal NAS paths."

Priority: LOW.

Category: Storage.

## Cluster and Multi-Node Readiness

Feature Name: Multi-Node/Cluster Readiness Boundaries.

Reason Requirement Should Be Added: Additional NAS nodes are mentioned as future integrations but no data-consistency boundary is specified.

Business Benefit: Prevents future scale-out work from requiring a destructive redesign.

Recommended Requirement Text: "The architecture should document device ownership, metadata partitioning, conflict resolution, and replication boundaries before multi-node or cluster functionality is introduced. V1 must remain single-writer per storage device."

Priority: LOW.

Category: Performance.