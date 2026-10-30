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
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsService = void 0;
const common_1 = require("@nestjs/common");
const fs_1 = require("fs");
const path_1 = require("path");
const family_storage_service_1 = require("./family-storage.service");
let NotificationsService = class NotificationsService {
    familyStorage;
    root = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
    systemRoot = (0, path_1.join)(this.root, '.nas-system');
    constructor(familyStorage) {
        this.familyStorage = familyStorage;
    }
    securitySummary() {
        const events = this.readEvents();
        const failedLogins = events.filter((event) => event.event === 'auth.login_failed').slice(-20).reverse();
        const alerts = [...failedLogins.map((event) => ({ severity: 'warning', title: 'Failed sign-in attempt', detail: event.subject ?? 'Unknown account', at: event.at })), ...this.quotaWarnings()];
        return {
            recentLogins: events.filter((event) => event.event === 'auth.login_succeeded').slice(-20).reverse(),
            failedLogins,
            storageEvents: events.filter((event) => event.event?.startsWith('storage.')).slice(-20).reverse(),
            shareActivity: events.filter((event) => event.event?.includes('share')).slice(-20).reverse(),
            alerts: alerts.slice(0, 50),
        };
    }
    notifications() {
        return this.securitySummary().alerts;
    }
    quotaWarnings() {
        return this.familyStorage.familySummary().users.filter(({ usage }) => usage.quotaBytes !== null && usage.remainingBytes !== null && usage.remainingBytes / usage.quotaBytes <= 0.1)
            .map(({ user, usage }) => ({ severity: 'warning', title: 'Quota nearly full', detail: `${user.displayName} has ${usage.remainingBytes} bytes remaining`, at: new Date().toISOString() }));
    }
    readEvents() {
        const paths = [(0, path_1.join)(this.root, '.mynas-auth-audit.jsonl'), (0, path_1.join)(this.root, '.mynas-audit.jsonl'), (0, path_1.join)(this.systemRoot, 'storage-security-audit.jsonl')];
        return paths.flatMap((path) => !(0, fs_1.existsSync)(path) ? [] : (0, fs_1.readFileSync)(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)));
    }
};
exports.NotificationsService = NotificationsService;
exports.NotificationsService = NotificationsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [family_storage_service_1.FamilyStorageService])
], NotificationsService);
//# sourceMappingURL=notifications.service.js.map