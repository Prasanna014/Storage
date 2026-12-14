"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseService = void 0;
const common_1 = require("@nestjs/common");
let DatabaseService = class DatabaseService {
    required = process.env.MYNAS_DATABASE_REQUIRED === 'true';
    client;
    getClient() {
        if (!this.client) {
            const { PrismaClient: PrismaClientCtor } = require('@prisma/client');
            this.client = new PrismaClientCtor();
        }
        return this.client;
    }
    async health() {
        if (!process.env.DATABASE_URL)
            return { configured: false, connected: false, mode: 'json-compatibility' };
        try {
            await this.getClient().$queryRaw `SELECT 1`;
            return { configured: true, connected: true, mode: 'postgresql' };
        }
        catch (error) {
            if (this.required)
                throw error;
            return { configured: true, connected: false, mode: 'json-compatibility', error: error instanceof Error ? error.message : 'database unavailable' };
        }
    }
    async onModuleDestroy() {
        await this.client?.$disconnect();
    }
};
exports.DatabaseService = DatabaseService;
exports.DatabaseService = DatabaseService = __decorate([
    (0, common_1.Injectable)()
], DatabaseService);
//# sourceMappingURL=database.service.js.map