"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const jwt_1 = require("@nestjs/jwt");
const auth_controller_1 = require("./auth.controller");
const auth_guard_1 = require("./auth.guard");
const auth_service_1 = require("./auth.service");
const backup_progress_controller_1 = require("./backup-progress.controller");
const backup_progress_service_1 = require("./backup-progress.service");
const contacts_controller_1 = require("./contacts.controller");
const contacts_service_1 = require("./contacts.service");
const database_service_1 = require("./database.service");
const database_controller_1 = require("./database.controller");
const device_guardian_controller_1 = require("./device-guardian.controller");
const device_guardian_service_1 = require("./device-guardian.service");
const drive_lock_controller_1 = require("./drive-lock.controller");
const drive_lock_guard_1 = require("./drive-lock.guard");
const drive_lock_service_1 = require("./drive-lock.service");
const family_album_controller_1 = require("./family-album.controller");
const family_album_service_1 = require("./family-album.service");
const family_storage_controller_1 = require("./family-storage.controller");
const family_storage_service_1 = require("./family-storage.service");
const hardware_health_controller_1 = require("./hardware-health.controller");
const hardware_health_service_1 = require("./hardware-health.service");
const nas_controller_1 = require("./nas.controller");
const nas_service_1 = require("./nas.service");
const onboarding_controller_1 = require("./onboarding.controller");
const onboarding_service_1 = require("./onboarding.service");
const recovery_controller_1 = require("./recovery.controller");
const recovery_service_1 = require("./recovery.service");
const security_monitor_controller_1 = require("./security-monitor.controller");
const security_monitor_service_1 = require("./security-monitor.service");
const software_update_controller_1 = require("./software-update.controller");
const software_update_service_1 = require("./software-update.service");
const storage_security_controller_1 = require("./storage-security.controller");
const storage_security_service_1 = require("./storage-security.service");
const storage_manager_controller_1 = require("./storage-manager.controller");
const storage_manager_service_1 = require("./storage-manager.service");
const notifications_controller_1 = require("./notifications.controller");
const notifications_service_1 = require("./notifications.service");
const user_vault_controller_1 = require("./user-vault.controller");
const user_vault_service_1 = require("./user-vault.service");
const users_controller_1 = require("./users.controller");
const wifi_controller_1 = require("./wifi.controller");
const wifi_service_1 = require("./wifi.service");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [jwt_1.JwtModule.registerAsync({ useFactory: () => ({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '1h' } }) })],
        controllers: [
            nas_controller_1.NasController,
            auth_controller_1.AuthController,
            users_controller_1.UsersController,
            storage_security_controller_1.StorageSecurityController,
            storage_manager_controller_1.StorageManagerController,
            family_storage_controller_1.FamilyStorageController,
            notifications_controller_1.NotificationsController,
            database_controller_1.DatabaseController,
            recovery_controller_1.RecoveryController,
            onboarding_controller_1.OnboardingController,
            hardware_health_controller_1.HardwareHealthController,
            backup_progress_controller_1.BackupProgressController,
            drive_lock_controller_1.DriveLockController,
            user_vault_controller_1.UserVaultController,
            wifi_controller_1.WifiController,
            contacts_controller_1.ContactsController,
            family_album_controller_1.FamilyAlbumController,
            security_monitor_controller_1.SecurityMonitorController,
            device_guardian_controller_1.DeviceGuardianController,
            software_update_controller_1.SoftwareUpdateController,
        ],
        providers: [
            database_service_1.DatabaseService,
            user_vault_service_1.UserVaultService,
            recovery_service_1.RecoveryService,
            family_album_service_1.FamilyAlbumService,
            nas_service_1.NasService,
            auth_service_1.AuthService,
            family_storage_service_1.FamilyStorageService,
            storage_security_service_1.StorageSecurityService,
            storage_manager_service_1.StorageManagerService,
            notifications_service_1.NotificationsService,
            onboarding_service_1.OnboardingService,
            hardware_health_service_1.HardwareHealthService,
            backup_progress_service_1.BackupProgressService,
            contacts_service_1.ContactsService,
            drive_lock_service_1.DriveLockService,
            wifi_service_1.WifiService,
            security_monitor_service_1.SecurityMonitorService,
            device_guardian_service_1.DeviceGuardianService,
            software_update_service_1.SoftwareUpdateService,
            { provide: core_1.APP_GUARD, useClass: auth_guard_1.AuthGuard },
            { provide: core_1.APP_GUARD, useClass: drive_lock_guard_1.DriveLockGuard },
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map