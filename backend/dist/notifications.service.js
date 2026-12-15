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
exports.NotificationsService = void 0;
const common_1 = require("@nestjs/common");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = require("path");
const auth_types_1 = require("./auth.types");
const durable_fs_1 = require("./durable-fs");
const family_storage_service_1 = require("./family-storage.service");
const security_monitor_service_1 = require("./security-monitor.service");
let NotificationsService = class NotificationsService {
    familyStorage;
    securityMonitor;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    statePath = (0, path_1.join)(this.systemRoot, 'notification-state.json');
    constructor(familyStorage, securityMonitor) {
        this.familyStorage = familyStorage;
        this.securityMonitor = securityMonitor;
        (0, fs_1.mkdirSync)(this.systemRoot, { recursive: true, mode: 0o700 });
        if (!(0, fs_1.existsSync)(this.statePath))
            (0, durable_fs_1.durableWriteJson)(this.statePath, {}, 0o600);
    }
    securitySummary() {
        const events = this.readEvents();
        const failedLogins = events.filter((event) => event.event === 'auth.login_failed').slice(-20).reverse();
        const alerts = this.securityMonitor
            ? this.securityMonitor.collectAllAlerts().slice(0, 60)
            : [
                ...failedLogins.map((event) => ({ severity: 'warning', category: 'failed_login', title: 'Failed sign-in attempt', detail: event.subject ?? 'Unknown account', at: event.at ?? new Date().toISOString() })),
                ...this.quotaWarnings(),
            ];
        return {
            recentLogins: events.filter((event) => event.event === 'auth.login_succeeded').slice(-20).reverse(),
            failedLogins,
            storageEvents: events.filter((event) => event.event?.startsWith('storage.')).slice(-20).reverse(),
            shareActivity: events.filter((event) => event.event?.includes('share')).slice(-20).reverse(),
            alerts,
        };
    }
    notificationsForUser(actor) {
        const raw = this.rawNotificationsForUser(actor);
        const state = this.getUserState(actor.id);
        const readSet = new Set(state.readIds);
        const dismissedSet = new Set(state.dismissedIds);
        return raw
            .map((item) => {
            const id = this.stableNotificationId(item);
            return {
                id,
                severity: item.severity || 'info',
                category: item.category || 'system',
                title: item.title,
                detail: item.detail,
                at: item.at || new Date().toISOString(),
                read: readSet.has(id),
            };
        })
            .filter((item) => !dismissedSet.has(item.id));
    }
    markRead(actor, input) {
        const store = this.readStateStore();
        const state = store[actor.id] ?? { readIds: [], dismissedIds: [] };
        const readSet = new Set(state.readIds);
        if (input.all) {
            for (const item of this.notificationsForUser(actor)) {
                readSet.add(item.id);
            }
        }
        else if (input.id) {
            readSet.add(input.id);
        }
        store[actor.id] = {
            readIds: [...readSet].slice(-500),
            dismissedIds: state.dismissedIds.slice(-500),
        };
        (0, durable_fs_1.durableWriteJson)(this.statePath, store, 0o600);
        return { updated: true, unreadCount: this.notificationsForUser(actor).filter((n) => !n.read).length };
    }
    dismissOne(actor, id) {
        const store = this.readStateStore();
        const state = store[actor.id] ?? { readIds: [], dismissedIds: [] };
        const dismissedSet = new Set(state.dismissedIds);
        dismissedSet.add(id);
        store[actor.id] = {
            readIds: state.readIds.filter((r) => r !== id).slice(-500),
            dismissedIds: [...dismissedSet].slice(-500),
        };
        (0, durable_fs_1.durableWriteJson)(this.statePath, store, 0o600);
        return { removed: true, id };
    }
    clearNotifications(actor, mode) {
        const visible = this.notificationsForUser(actor);
        const store = this.readStateStore();
        const state = store[actor.id] ?? { readIds: [], dismissedIds: [] };
        const dismissedSet = new Set(state.dismissedIds);
        let removedCount = 0;
        for (const item of visible) {
            if (mode === 'all' || item.read) {
                dismissedSet.add(item.id);
                removedCount += 1;
            }
        }
        store[actor.id] = {
            readIds: state.readIds.filter((r) => !dismissedSet.has(r)).slice(-500),
            dismissedIds: [...dismissedSet].slice(-500),
        };
        (0, durable_fs_1.durableWriteJson)(this.statePath, store, 0o600);
        return { cleared: true, mode, removedCount };
    }
    rawNotificationsForUser(actor) {
        if (actor.role === auth_types_1.Role.ADMIN) {
            return this.securitySummary().alerts;
        }
        if (actor.role === auth_types_1.Role.TEMPORARY_USER) {
            if (actor.expiresAt) {
                return [{
                        severity: 'info',
                        category: 'user_lifecycle',
                        title: 'Temporary Guest Access',
                        detail: `Your shared folder access expires at ${actor.expiresAt}.`,
                        at: new Date().toISOString(),
                    }];
            }
            return [];
        }
        const usage = this.familyStorage.usage(actor.id);
        if (usage.quotaBytes !== null && usage.remainingBytes !== null && usage.quotaBytes > 0 && usage.remainingBytes / usage.quotaBytes <= 0.1) {
            return [{
                    severity: 'warning',
                    category: 'quota',
                    title: 'Your storage quota is nearly full',
                    detail: `You have ${usage.remainingBytes} bytes remaining in your personal quota.`,
                    at: new Date().toISOString(),
                }];
        }
        return [];
    }
    stableNotificationId(item) {
        return (0, crypto_1.createHash)('sha256')
            .update(`${item.severity}|${item.category ?? ''}|${item.title}|${item.detail}`, 'utf8')
            .digest('hex')
            .slice(0, 20);
    }
    getUserState(userId) {
        const store = this.readStateStore();
        return store[userId] ?? { readIds: [], dismissedIds: [] };
    }
    readStateStore() {
        if (!(0, fs_1.existsSync)(this.statePath))
            return {};
        try {
            return JSON.parse((0, fs_1.readFileSync)(this.statePath, 'utf8'));
        }
        catch {
            return {};
        }
    }
    quotaWarnings() {
        return this.familyStorage.familySummary().users
            .filter(({ usage }) => usage.quotaBytes !== null && usage.remainingBytes !== null && usage.quotaBytes > 0 && usage.remainingBytes / usage.quotaBytes <= 0.1)
            .map(({ user, usage }) => ({ severity: 'warning', category: 'quota', title: 'Quota nearly full', detail: `${user.displayName} has ${usage.remainingBytes} bytes remaining`, at: new Date().toISOString() }));
    }
    readEvents() {
        const paths = [(0, path_1.join)(this.root, '.mynas-auth-audit.jsonl'), (0, path_1.join)(this.root, '.mynas-audit.jsonl'), (0, path_1.join)(this.systemRoot, 'storage-security-audit.jsonl')];
        return paths.flatMap((path) => !(0, fs_1.existsSync)(path) ? [] : (0, fs_1.readFileSync)(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)));
    }
};
exports.NotificationsService = NotificationsService;
exports.NotificationsService = NotificationsService = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [family_storage_service_1.FamilyStorageService,
        security_monitor_service_1.SecurityMonitorService])
], NotificationsService);
//# sourceMappingURL=notifications.service.js.map