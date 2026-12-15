"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const helmet_1 = require("helmet");
const child_process_1 = require("child_process");
const path_1 = require("path");
const app_module_1 = require("./app.module");
async function bootstrap() {
    if (!process.env.JWT_SECRET) {
        throw new Error('JWT_SECRET must be set');
    }
    if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 32) {
        throw new Error('JWT_SECRET must be at least 32 characters in production');
    }
    if (process.env.MYNAS_REQUIRE_MOUNTED_STORAGE === 'true') {
        if (process.platform !== 'linux')
            throw new Error('Mounted storage enforcement is available only on Linux appliances');
        const dataRoot = (0, path_1.resolve)(process.env.MYNAS_DATA_ROOT ?? (0, path_1.join)(process.cwd(), 'data'));
        const mountCheck = (0, child_process_1.spawnSync)('mountpoint', ['--quiet', dataRoot], { timeout: 5_000, windowsHide: true });
        if (mountCheck.error || mountCheck.status !== 0) {
            throw new Error('Configured MyNAS data root is not mounted; refusing to initialize application data on system storage');
        }
    }
    const app = await core_1.NestFactory.create(app_module_1.AppModule);
    app.set('trust proxy', 1);
    app.use((req, res, next) => {
        const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
        const isHttps = req.secure || forwardedProto === 'https';
        if (isHttps) {
            res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }
        else if (process.env.MYNAS_ENFORCE_HTTPS_REMOTE === 'true') {
            const host = String(req.headers.host || '').toLowerCase();
            const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('10.') || host.startsWith('192.168.') || host.includes('.local');
            if (!isLocal) {
                res.status(426).json({ statusCode: 426, message: 'HTTPS is required for remote access to MyNAS' });
                return;
            }
        }
        next();
    });
    app.use((0, helmet_1.default)({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                fontSrc: ["'self'", 'https:', 'data:'],
                formAction: ["'self'"],
                frameAncestors: ["'self'"],
                frameSrc: ["'self'", 'blob:'],
                imgSrc: ["'self'", 'data:', 'blob:'],
                mediaSrc: ["'self'", 'blob:'],
                objectSrc: ["'self'", 'blob:'],
                scriptSrc: ["'self'"],
                scriptSrcAttr: ["'none'"],
                styleSrc: ["'self'", 'https:', "'unsafe-inline'"],
                upgradeInsecureRequests: null,
            },
        },
        crossOriginEmbedderPolicy: false,
    }));
    const corsOrigins = process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()).filter(Boolean);
    if (corsOrigins?.length)
        app.enableCors({ origin: corsOrigins, credentials: true });
    app.useGlobalPipes(new common_1.ValidationPipe({ transform: true, whitelist: true }));
    app.useStaticAssets(process.env.MYNAS_WEB_ROOT ?? (0, path_1.join)(process.cwd(), '..', 'frontend', 'web'));
    app.setGlobalPrefix('api');
    await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
//# sourceMappingURL=main.js.map