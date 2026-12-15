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
exports.AuthGuard = void 0;
const common_1 = require("@nestjs/common");
const jwt_1 = require("@nestjs/jwt");
const core_1 = require("@nestjs/core");
const auth_service_1 = require("./auth.service");
const auth_decorators_1 = require("./auth.decorators");
const auth_types_1 = require("./auth.types");
const device_guardian_service_1 = require("./device-guardian.service");
let AuthGuard = class AuthGuard {
    reflector;
    jwtService;
    authService;
    deviceGuardian;
    constructor(reflector, jwtService, authService, deviceGuardian) {
        this.reflector = reflector;
        this.jwtService = jwtService;
        this.authService = authService;
        this.deviceGuardian = deviceGuardian;
    }
    async canActivate(context) {
        if (this.reflector.getAllAndOverride(auth_decorators_1.IS_PUBLIC, [context.getHandler(), context.getClass()]))
            return true;
        const request = context.switchToHttp().getRequest();
        const authorization = request.headers.authorization;
        if (!authorization?.startsWith('Bearer '))
            throw new common_1.UnauthorizedException('Bearer token is required');
        try {
            const payload = await this.jwtService.verifyAsync(authorization.slice(7));
            if (payload.type && payload.type !== 'access') {
                throw new common_1.UnauthorizedException('Scoped media tickets cannot be used as API session tokens');
            }
            const user = await this.authService.authenticate(payload);
            this.deviceGuardian?.assertRequestAuthorized(payload.did, user, request.ip ?? 'unknown', request.method, request.path);
            const passwordSetupRoute = request.path === '/api/auth/me' || request.path === '/api/auth/password/setup' || request.path === '/api/auth/logout';
            if (user.passwordSetupRequired && !passwordSetupRoute)
                throw new common_1.ForbiddenException('Set a new password before accessing MyNAS');
            const recoveryExemptRoute = request.path === '/api/auth/me'
                || request.path === '/api/auth/logout'
                || request.path.startsWith('/api/auth/recovery-codes');
            if (user.role === auth_types_1.Role.ADMIN && !recoveryExemptRoute && this.authService.isMandatoryRecoveryRegenerationRequired(user.id)) {
                throw new common_1.ForbiddenException('RECOVERY_CODES_REGENERATION_REQUIRED: Only 1 Emergency Recovery Code remains. You must regenerate a fresh set of 8 Recovery Codes before continuing.');
            }
            const requiredRoles = this.reflector.getAllAndOverride(auth_decorators_1.ROLES, [context.getHandler(), context.getClass()]);
            if (requiredRoles?.length && !requiredRoles.includes(user.role))
                throw new common_1.ForbiddenException('Your role cannot access this resource');
            request.user = user;
            request.token = { jti: payload.jti, exp: payload.exp, did: payload.did };
            return true;
        }
        catch (error) {
            if (error instanceof common_1.ForbiddenException || error instanceof common_1.UnauthorizedException)
                throw error;
            throw new common_1.UnauthorizedException('Invalid or expired access token');
        }
    }
};
exports.AuthGuard = AuthGuard;
exports.AuthGuard = AuthGuard = __decorate([
    (0, common_1.Injectable)(),
    __param(3, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [core_1.Reflector,
        jwt_1.JwtService,
        auth_service_1.AuthService,
        device_guardian_service_1.DeviceGuardianService])
], AuthGuard);
//# sourceMappingURL=auth.guard.js.map