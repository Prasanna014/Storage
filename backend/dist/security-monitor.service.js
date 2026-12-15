"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SecurityMonitorService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const auth_service_1 = require("./auth.service");
const auth_types_1 = require("./auth.types");
const durable_fs_1 = require("./durable-fs");
const family_storage_service_1 = require("./family-storage.service");
const hardware_health_service_1 = require("./hardware-health.service");
const nas_service_1 = require("./nas.service");
const recovery_service_1 = require("./recovery.service");
let SecurityMonitorService = class SecurityMonitorService {
    authService;
    familyStorage;
    hardwareHealth;
    nasService;
    recoveryService;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    chainPath = (0, path_1.join)(this.systemRoot, 'security-chain.jsonl');
    bootsPath = (0, path_1.join)(this.systemRoot, 'service-boots.json');
    monitorTimer;
    lastSweepAt = null;
    autoProtectEnabled = true;
    constructor(authService, familyStorage, hardwareHealth, nasService, recoveryService) {
        this.authService = authService;
        this.familyStorage = familyStorage;
        this.hardwareHealth = hardwareHealth;
        this.nasService = nasService;
        this.recoveryService = recoveryService;
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
    }
    onModuleInit() {
        this.recordServiceBoot();
        this.appendChain('security-agent', 'agent.started', 'readOnlyDefault=true;externalAi=false');
        this.monitorTimer = setInterval(() => {
            this.runSweep('scheduled');
        }, 5 * 60_000);
        this.monitorTimer.unref();
    }
    onModuleDestroy() {
        if (this.monitorTimer)
            clearInterval(this.monitorTimer);
    }
    setAutoProtect(actorId, enabled) {
        this.autoProtectEnabled = enabled;
        this.appendChain(actorId, 'agent.auto_protect_toggled', `enabled=${enabled}`);
        return { autoProtectEnabled: this.autoProtectEnabled };
    }
    manualUnblockIp(actorId, ipAddress) {
        const res = this.authService.unblockIp(ipAddress, actorId);
        this.appendChain(actorId, 'agent.manual_unblock_ip', `ip=${ipAddress}`);
        return res;
    }
    runSweep(trigger = 'manual') {
        const now = new Date().toISOString();
        this.lastSweepAt = now;
        const alerts = this.collectAllAlerts();
        const highCount = alerts.filter((a) => a.severity === 'critical' || a.severity === 'high').length;
        this.appendChain('security-agent', 'agent.sweep_completed', `trigger=${trigger};totalAlerts=${alerts.length};highOrCritical=${highCount}`);
        return {
            sweptAt: now,
            totalAlerts: alerts.length,
            highOrCriticalCount: highCount,
            alerts,
        };
    }
    status() {
        const alerts = this.collectAllAlerts();
        const chainCheck = this.verifyAuditChain();
        const boots = this.readBoots();
        const blockedIps = this.authService.listBlockedIps();
        const recentRestartsLastHour = boots.filter((b) => Date.now() - new Date(b.startedAt).getTime() <= 3600_000).length;
        return {
            agent: {
                active: true,
                mode: this.autoProtectEnabled ? 'read-only-monitor+reversible-ip-block' : 'read-only-monitor',
                autoProtectEnabled: this.autoProtectEnabled,
                externalAiDataSharing: false,
                canModifyPermissions: false,
                canCreateUsers: false,
                canDeleteUserFiles: false,
                protectsOwnerAccess: true,
                lastSweepAt: this.lastSweepAt ?? new Date().toISOString(),
            },
            auditChain: chainCheck,
            serviceStability: {
                totalRecordedStarts: boots.length,
                startsInLastHour: recentRestartsLastHour,
                unexpectedRestartAlert: recentRestartsLastHour >= 4,
                latestStartedAt: boots[0]?.startedAt ?? null,
            },
            blockedIps,
            alertCounts: {
                critical: alerts.filter((a) => a.severity === 'critical').length,
                high: alerts.filter((a) => a.severity === 'high').length,
                warning: alerts.filter((a) => a.severity === 'warning').length,
                info: alerts.filter((a) => a.severity === 'info').length,
            },
            alerts: alerts.slice(0, 80),
        };
    }
    collectAllAlerts() {
        const events = this.readAllAuditEvents();
        const nowMs = Date.now();
        const alerts = [];
        const mkId = (prefix, idx, at) => `${prefix}-${idx}-${at || nowMs}`;
        const failedLogins = events.filter((e) => e.event === 'auth.login_failed');
        const recentFailed = failedLogins.filter((e) => e.at && nowMs - new Date(e.at).getTime() <= 24 * 3600_000);
        const failuresByIp = new Map();
        for (const f of recentFailed) {
            const ip = f.ipAddress || 'unknown';
            failuresByIp.set(ip, (failuresByIp.get(ip) ?? 0) + 1);
        }
        for (const [ip, count] of failuresByIp.entries()) {
            if (count >= 5) {
                alerts.push({
                    id: mkId('net-spray', count, ip),
                    severity: count >= 10 ? 'high' : 'warning',
                    category: 'network_security',
                    title: `Suspicious login burst from ${ip}`,
                    detail: `${count} failed sign-in attempts in the last 24 hours from IP ${ip}.`,
                    at: new Date(nowMs).toISOString(),
                });
            }
        }
        recentFailed.slice(-10).reverse().forEach((e, idx) => {
            alerts.push({
                id: mkId('fail-login', idx, e.at),
                severity: 'warning',
                category: 'failed_login',
                title: 'Failed sign-in attempt',
                detail: `Identifier: ${e.subject ?? 'unknown'}${e.ipAddress ? ` · IP: ${e.ipAddress}` : ''}`,
                at: e.at ?? new Date(nowMs).toISOString(),
            });
        });
        const userEvents = events
            .filter((e) => ['user.created', 'user.temp_created', 'user.updated', 'user.deleted', 'user.password_reset'].includes(e.event ?? ''))
            .filter((e) => e.at && nowMs - new Date(e.at).getTime() <= 7 * 86400_000)
            .slice(-12)
            .reverse();
        userEvents.forEach((e, idx) => {
            const isPermOrAdmin = e.event === 'user.created' || (e.result || '').includes('role=ADMIN');
            alerts.push({
                id: mkId('user-ev', idx, e.at),
                severity: isPermOrAdmin ? 'high' : 'info',
                category: e.event === 'user.updated' ? 'permission_change' : 'user_lifecycle',
                title: e.event === 'user.created'
                    ? 'New permanent user account created'
                    : e.event === 'user.temp_created'
                        ? 'Temporary guest account created'
                        : e.event === 'user.updated'
                            ? 'User role or permissions changed'
                            : `Account event: ${e.event}`,
                detail: `${e.result ?? ''}${e.ipAddress ? ` · IP: ${e.ipAddress}` : ''}`,
                at: e.at ?? new Date(nowMs).toISOString(),
            });
        });
        try {
            for (const u of this.authService.listUsers()) {
                if (u.role !== auth_types_1.Role.TEMPORARY_USER || !u.expiresAt)
                    continue;
                const expMs = new Date(u.expiresAt).getTime();
                if (u.enabled && expMs <= nowMs) {
                    alerts.push({
                        id: mkId('temp-exp', 0, u.id),
                        severity: 'info',
                        category: 'user_lifecycle',
                        title: `Temporary guest expired: @${u.username}`,
                        detail: `Access expired automatically at ${u.expiresAt}. Account is blocked from sign-in.`,
                        at: u.expiresAt,
                    });
                }
                else if (u.enabled && expMs - nowMs <= 24 * 3600_000) {
                    alerts.push({
                        id: mkId('temp-soon', 1, u.id),
                        severity: 'info',
                        category: 'user_lifecycle',
                        title: `Temporary guest expiring soon: @${u.username}`,
                        detail: `Expires at ${u.expiresAt}.`,
                        at: new Date(nowMs).toISOString(),
                    });
                }
            }
        }
        catch {
        }
        const newDevices = events
            .filter((e) => e.event === 'auth.new_device_seen')
            .filter((e) => e.at && nowMs - new Date(e.at).getTime() <= 7 * 86400_000)
            .slice(-10)
            .reverse();
        newDevices.forEach((e, idx) => {
            alerts.push({
                id: mkId('new-dev', idx, e.at),
                severity: 'warning',
                category: 'unknown_device',
                title: 'New / unrecognized device signed in',
                detail: `${e.result ?? 'Device'} · User: ${e.subject ?? 'unknown'}${e.ipAddress ? ` · IP: ${e.ipAddress}` : ''}`,
                at: e.at ?? new Date(nowMs).toISOString(),
            });
        });
        const recentDenials = events.filter((e) => e.event === 'file.access_denied' && e.at && nowMs - new Date(e.at).getTime() <= 15 * 60_000);
        if (recentDenials.length >= 5) {
            alerts.push({
                id: mkId('denied-burst', recentDenials.length),
                severity: 'high',
                category: 'access_anomaly',
                title: 'Unusual unauthorized file access burst',
                detail: `${recentDenials.length} denied file access attempts detected in the last 15 minutes.`,
                at: recentDenials[recentDenials.length - 1]?.at ?? new Date(nowMs).toISOString(),
            });
        }
        const recentDeletes = events.filter((e) => (e.event === 'file.trashed' || e.event === 'file.permanently_deleted') && e.at && nowMs - new Date(e.at).getTime() <= 5 * 60_000);
        if (recentDeletes.length >= 10) {
            alerts.push({
                id: mkId('mass-del', recentDeletes.length),
                severity: 'critical',
                category: 'mass_deletion',
                title: 'Mass file deletion activity detected!',
                detail: `${recentDeletes.length} file deletions occurred within 5 minutes. Inspect Trash & Audit Logs immediately.`,
                at: recentDeletes[recentDeletes.length - 1]?.at ?? new Date(nowMs).toISOString(),
            });
        }
        try {
            const hw = this.hardwareHealth?.health();
            if (hw) {
                for (const w of hw.warnings) {
                    alerts.push({
                        id: mkId('hw-warn', alerts.length),
                        severity: w.toLowerCase().includes('failed') ? 'critical' : 'warning',
                        category: w.toLowerCase().includes('drive') || w.toLowerCase().includes('sector') ? 'storage_health' : 'hardware_telemetry',
                        title: 'Appliance hardware warning',
                        detail: w,
                        at: hw.checkedAt,
                    });
                }
                if (hw.memory.usedPercent >= 90) {
                    alerts.push({
                        id: mkId('ram-high', hw.memory.usedPercent),
                        severity: 'warning',
                        category: 'hardware_telemetry',
                        title: 'High Raspberry Pi RAM usage',
                        detail: `Memory usage is at ${hw.memory.usedPercent}%.`,
                        at: hw.checkedAt,
                    });
                }
            }
        }
        catch {
        }
        const recentDiskFull = events.filter((e) => e.event === 'storage.disk_full_blocked' && e.at && nowMs - new Date(e.at).getTime() <= 24 * 3600_000);
        if (recentDiskFull.length > 0) {
            alerts.push({
                id: mkId('disk-full', recentDiskFull.length),
                severity: 'critical',
                category: 'storage_health',
                title: 'Storage drive nearly full — uploads paused safely',
                detail: `${recentDiskFull.length} upload(s) blocked to prevent filesystem corruption.`,
                at: recentDiskFull[recentDiskFull.length - 1]?.at ?? new Date(nowMs).toISOString(),
            });
        }
        const recentBackupFails = events
            .filter((e) => e.event === 'backup.failed' && e.at && nowMs - new Date(e.at).getTime() <= 7 * 86400_000)
            .slice(-5)
            .reverse();
        recentBackupFails.forEach((e, idx) => {
            alerts.push({
                id: mkId('bak-fail', idx, e.at),
                severity: 'high',
                category: 'backup_status',
                title: 'Backup job failed',
                detail: `${e.name ?? 'Backup failed'} (Job: ${e.fileId ?? 'unknown'})`,
                at: e.at ?? new Date(nowMs).toISOString(),
            });
        });
        try {
            const recStatus = this.recoveryService?.status();
            if (recStatus && !recStatus.inSync) {
                alerts.push({
                    id: mkId('mirror-drift', 0),
                    severity: 'warning',
                    category: 'backup_status',
                    title: 'Dual-resident metadata mirrors out of sync',
                    detail: 'External HDD mirror and Raspberry Pi local mirror differ. Run Sync in Storage & Recovery.',
                    at: new Date(nowMs).toISOString(),
                });
            }
        }
        catch {
        }
        const boots = this.readBoots();
        const startsLastHour = boots.filter((b) => nowMs - new Date(b.startedAt).getTime() <= 3600_000);
        if (startsLastHour.length >= 4) {
            alerts.push({
                id: mkId('restart-loop', startsLastHour.length),
                severity: 'high',
                category: 'service_restart',
                title: 'Frequent unexpected service restarts detected',
                detail: `MyNAS started ${startsLastHour.length} times in the past hour. Check power supply stability and systemd logs.`,
                at: startsLastHour[0]?.startedAt ?? new Date(nowMs).toISOString(),
            });
        }
        try {
            for (const { user, usage } of this.familyStorage.familySummary().users) {
                if (usage.quotaBytes !== null && usage.remainingBytes !== null && usage.quotaBytes > 0 && usage.remainingBytes / usage.quotaBytes <= 0.1) {
                    alerts.push({
                        id: mkId('quota', 0, user.id),
                        severity: 'warning',
                        category: 'quota',
                        title: 'Member storage quota nearly full',
                        detail: `${user.displayName} (@${user.username}) has ${usage.remainingBytes} bytes remaining.`,
                        at: new Date(nowMs).toISOString(),
                    });
                }
            }
        }
        catch {
        }
        for (const blk of this.authService.listBlockedIps()) {
            alerts.push({
                id: mkId('ip-blk', 0, blk.ipAddress),
                severity: 'high',
                category: 'network_security',
                title: `IP temporarily blocked: ${blk.ipAddress}`,
                detail: `${blk.reason} · Expires ${blk.expiresAt} (manual override available).`,
                at: blk.blockedAt,
            });
        }
        try {
            for (const u of this.authService.listUsers()) {
                if (u.role !== auth_types_1.Role.ADMIN || !u.enabled)
                    continue;
                const rc = this.authService.getOwnerRecoveryCodesStatus(u.id);
                if (!rc.initialized)
                    continue;
                if (rc.remainingCount <= 1) {
                    alerts.push({
                        id: mkId('rc-crit', rc.remainingCount, u.id),
                        severity: 'critical',
                        category: 'user_lifecycle',
                        title: `Only ${rc.remainingCount} Admin Recovery Code left — Mandatory regeneration!`,
                        detail: `You have used ${rc.usedCount} of 8 Emergency Recovery Codes. Regenerate 8 new codes immediately — if you use the last code and forget your password, recovery will not be possible.`,
                        at: rc.lastUsedAt ?? new Date(nowMs).toISOString(),
                    });
                }
                else if (rc.remainingCount === 2) {
                    alerts.push({
                        id: mkId('rc-low', rc.remainingCount, u.id),
                        severity: 'warning',
                        category: 'user_lifecycle',
                        title: 'Reminder: Only 2 Admin Recovery Codes remaining (6 of 8 used)',
                        detail: 'Regenerate a fresh set of 8 Emergency Recovery Codes soon in Device Guardian so you never lose offline password recovery.',
                        at: rc.lastUsedAt ?? new Date(nowMs).toISOString(),
                    });
                }
            }
        }
        catch {
        }
        const weight = { critical: 4, high: 3, warning: 2, info: 1 };
        return alerts.sort((a, b) => (weight[b.severity] - weight[a.severity]) || String(b.at).localeCompare(String(a.at)));
    }
    appendChain(actor, action, detail) {
        try {
            const existing = this.readChainEntries();
            const prev = existing[existing.length - 1];
            const seq = prev ? prev.seq + 1 : 1;
            const prevHash = prev ? prev.entryHash : 'GENESIS';
            const at = new Date().toISOString();
            const body = `${seq}|${at}|${actor}|${action}|${detail}|${prevHash}`;
            const entryHash = (0, crypto_1.createHash)('sha256').update(body, 'utf8').digest('hex');
            const entry = { seq, at, actor, action, detail, prevHash, entryHash };
            (0, fs_1.writeFileSync)(this.chainPath, `${JSON.stringify(entry)}\n`, { mode: 0o600, flag: 'a' });
        }
        catch {
        }
    }
    verifyAuditChain() {
        const entries = this.readChainEntries();
        let expectedPrev = 'GENESIS';
        for (let i = 0; i < entries.length; i += 1) {
            const e = entries[i];
            const expectedSeq = i + 1;
            const body = `${e.seq}|${e.at}|${e.actor}|${e.action}|${e.detail}|${e.prevHash}`;
            const computed = (0, crypto_1.createHash)('sha256').update(body, 'utf8').digest('hex');
            if (e.seq !== expectedSeq || e.prevHash !== expectedPrev || e.entryHash !== computed) {
                return { intact: false, entryCount: entries.length, latestHash: entries[entries.length - 1]?.entryHash ?? null, brokenAtSeq: e.seq };
            }
            expectedPrev = e.entryHash;
        }
        return {
            intact: true,
            entryCount: entries.length,
            latestHash: entries[entries.length - 1]?.entryHash ?? null,
            brokenAtSeq: null,
        };
    }
    recordServiceBoot() {
        try {
            const prev = this.readBoots();
            const next = [{ startedAt: new Date().toISOString(), pid: process.pid }, ...prev].slice(0, 50);
            (0, durable_fs_1.durableWriteJson)(this.bootsPath, next, 0o600);
        }
        catch {
        }
    }
    readBoots() {
        if (!(0, fs_1.existsSync)(this.bootsPath))
            return [];
        try {
            return JSON.parse((0, fs_1.readFileSync)(this.bootsPath, 'utf8'));
        }
        catch {
            return [];
        }
    }
    readChainEntries() {
        if (!(0, fs_1.existsSync)(this.chainPath))
            return [];
        try {
            return (0, fs_1.readFileSync)(this.chainPath, 'utf8')
                .split('\n')
                .filter(Boolean)
                .map((line) => JSON.parse(line));
        }
        catch {
            return [];
        }
    }
    readAllAuditEvents() {
        const paths = [
            (0, path_1.join)(this.root, '.mynas-auth-audit.jsonl'),
            (0, path_1.join)(this.root, '.mynas-audit.jsonl'),
            (0, path_1.join)(this.systemRoot, 'storage-security-audit.jsonl'),
        ];
        const events = [];
        for (const p of paths) {
            if (!(0, fs_1.existsSync)(p))
                continue;
            try {
                for (const line of (0, fs_1.readFileSync)(p, 'utf8').split('\n')) {
                    if (!line.trim())
                        continue;
                    try {
                        events.push(JSON.parse(line));
                    }
                    catch {
                    }
                }
            }
            catch {
            }
        }
        return events;
    }
};
exports.SecurityMonitorService = SecurityMonitorService;
exports.SecurityMonitorService = SecurityMonitorService = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __param(3, (0, common_1.Optional)()),
    __param(4, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [auth_service_1.AuthService,
        family_storage_service_1.FamilyStorageService,
        hardware_health_service_1.HardwareHealthService,
        nas_service_1.NasService,
        recovery_service_1.RecoveryService])
], SecurityMonitorService);
//# sourceMappingURL=security-monitor.service.js.map