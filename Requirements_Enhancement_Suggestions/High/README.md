# High Requirements Enhancements

## Software Supply Chain Security

Feature Name: Software Supply Chain Security.

Reason Requirement Should Be Added: The installer/update requirements mention verification but do not specify provenance, SBOM, or vulnerability response.

Business Benefit: Reduces the risk of compromised packages reaching customer appliances.

Recommended Requirement Text: "Release artifacts must include signed checksums, an SBOM, provenance metadata, dependency vulnerability review, and a documented critical-vulnerability response process. The installer must verify artifact signatures before activation."

Priority: HIGH.

Category: Security.

## Time Synchronization Validation

Feature Name: Time Synchronization Validation.

Reason Requirement Should Be Added: Audit ordering, JWT expiry, OTP expiry, temporary-user expiry, and share expiry depend on correct appliance time.

Business Benefit: Prevents incorrect access decisions and unreliable forensic records.

Recommended Requirement Text: "The appliance must monitor time synchronization and clock drift. When authoritative time is unavailable or drift exceeds a configured threshold, it must warn administrators and apply a documented safe policy for time-sensitive authentication and sharing actions."

Priority: HIGH.

Category: Operations.

## Recovery Objectives

Feature Name: Recovery Point Objective and Recovery Time Objective.

Reason Requirement Should Be Added: Recovery capabilities are listed but target data-loss and restoration time are not measurable.

Business Benefit: Lets customers choose an appropriate backup level and makes support commitments testable.

Recommended Requirement Text: "The product must define configurable RPO and RTO targets for configuration, metadata, and optional customer-data backups. Backup schedules, retention, verification frequency, and recovery procedures must be documented against those targets."

Priority: HIGH.

Category: Recovery.

## UPS and Power-Loss Integration

Feature Name: UPS Monitoring and Graceful Shutdown.

Reason Requirement Should Be Added: Raspberry Pi appliances are vulnerable to power interruption; the source asks for failure testing but does not define UPS behavior.

Business Benefit: Reduces metadata corruption and interrupted-write damage.

Recommended Requirement Text: "Where a supported UPS is connected, the appliance must monitor battery state, alert administrators, pause nonessential processing, flush active metadata safely, and perform an orderly shutdown before battery exhaustion. Abrupt power-loss behavior during upload and indexing must be tested."

Priority: HIGH.

Category: Operations.

## SMART Disk Health and Failure Prediction

Feature Name: SMART Disk Health Monitoring.

Reason Requirement Should Be Added: The source requires storage health but does not specify SMART telemetry, trend analysis, or early-failure alerts.

Business Benefit: Gives customers time to replace a degrading HDD before data becomes unavailable.

Recommended Requirement Text: "For compatible storage devices, the appliance must collect SMART attributes, self-test results, temperature, reallocated-sector indicators, and predictive failure status. It must display historical trends and issue actionable alerts without exposing low-level device details to unprivileged users."

Priority: HIGH.

Category: Storage.

## Application and Worker Monitoring

Feature Name: Application, Worker, and Queue Monitoring.

Reason Requirement Should Be Added: Health endpoints are required but no measurable monitoring of worker liveness, stuck jobs, or backlog is defined.

Business Benefit: Operators can detect failed indexing, backups, scans, and media processing before users report missing functionality.

Recommended Requirement Text: "The appliance must expose service liveness/readiness, job backlog, retry counts, failed-job age, active upload/download counts, storage capacity, CPU, memory, and temperature. It must alert on configurable unhealthy thresholds."

Priority: HIGH.

Category: Monitoring.

## Configuration Backup and Restore

Feature Name: Automatic Configuration Backup and Restore.

Reason Requirement Should Be Added: Configuration backup is mentioned in update flow but a complete encrypted export/import and restoration requirement is absent.

Business Benefit: Speeds replacement-Pi recovery without copying customer files to system storage.

Recommended Requirement Text: "The appliance must create encrypted, versioned configuration backups containing no plaintext secrets. Administrators must be able to validate, export, and restore configuration on replacement hardware with explicit device-identity rotation."

Priority: HIGH.

Category: Backup.