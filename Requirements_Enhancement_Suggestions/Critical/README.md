# Critical Requirements Enhancements

## Backup Integrity Verification

Feature Name: Backup Integrity Verification and Restore Drill.

Reason Requirement Should Be Added: The source requires backup/recovery architecture but does not require automated verification that a produced backup can actually be restored.

Business Benefit: Detects unusable backup media before a customer needs disaster recovery.

Recommended Requirement Text: "Every completed metadata or configuration backup must record a cryptographic manifest. The appliance must periodically restore a backup into an isolated verification location, validate the manifest, record the outcome, and alert the administrator when verification fails."

Priority: CRITICAL.

Category: Backup.

## Database Corruption Detection

Feature Name: Database Corruption Detection and Safe Recovery Mode.

Reason Requirement Should Be Added: Metadata integrity is central to files, shares, accounts, and recovery, but corruption detection and a write-safe degraded mode are not explicit.

Business Benefit: Prevents a corrupt metadata store from causing unsafe writes or misleading file state.

Recommended Requirement Text: "The appliance must perform scheduled database integrity checks. On an integrity failure, it must enter a documented degraded mode, block unsafe metadata mutations, preserve customer originals, expose recovery guidance, and support restoration from a verified backup."

Priority: CRITICAL.

Category: Recovery.

## Anti-Ransomware Behavioral Protection

Feature Name: Anti-Ransomware Change Anomaly Protection.

Reason Requirement Should Be Added: Malware scanning is covered, but mass rename/delete/encryption-like behavior across customer files is not.

Business Benefit: Limits blast radius when a compromised client account or synced device performs destructive bulk changes.

Recommended Requirement Text: "The appliance must detect configurable abnormal file-change rates per account/device, temporarily pause destructive bulk operations, retain recoverable versions or snapshots where enabled, and notify administrators with an audit trail."

Priority: CRITICAL.

Category: Security.

## Emergency Administrator Recovery

Feature Name: Offline Emergency Administrator Recovery.

Reason Requirement Should Be Added: Email OTP recovery is required, but an owner can lose email access while the home NAS remains local-only or offline.

Business Benefit: Gives the physical appliance owner a controlled recovery path without weakening normal authentication.

Recommended Requirement Text: "During first setup, the appliance must generate single-use offline recovery codes. Recovery code use must require local-network or physical-console access, revoke active sessions, be audited, and require replacement codes after successful recovery."

Priority: CRITICAL.

Category: Security.

## Safe Update Rollback Gate

Feature Name: Verified Update Rollback Gate.

Reason Requirement Should Be Added: Updates and rollback are described conceptually, but no measurable rollback acceptance condition exists.

Business Benefit: Prevents a failed update from leaving the customer unable to access local files.

Recommended Requirement Text: "Before an update is activated, the appliance must preserve the prior runnable release and configuration backup. If post-update health checks fail within a defined window, it must automatically restore the prior release while preserving customer data and record the event."

Priority: CRITICAL.

Category: Deployment.