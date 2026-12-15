import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { BackupProgressController } from './backup-progress.controller';
import { BackupProgressService } from './backup-progress.service';
import { ContactsController } from './contacts.controller';
import { ContactsService } from './contacts.service';
import { DatabaseService } from './database.service';
import { DatabaseController } from './database.controller';
import { DeviceGuardianController } from './device-guardian.controller';
import { DeviceGuardianService } from './device-guardian.service';
import { DriveLockController } from './drive-lock.controller';
import { DriveLockGuard } from './drive-lock.guard';
import { DriveLockService } from './drive-lock.service';
import { FamilyAlbumController } from './family-album.controller';
import { FamilyAlbumService } from './family-album.service';
import { FamilyStorageController } from './family-storage.controller';
import { FamilyStorageService } from './family-storage.service';
import { HardwareHealthController } from './hardware-health.controller';
import { HardwareHealthService } from './hardware-health.service';
import { NasController } from './nas.controller';
import { NasService } from './nas.service';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { RecoveryController } from './recovery.controller';
import { RecoveryService } from './recovery.service';
import { SecurityMonitorController } from './security-monitor.controller';
import { SecurityMonitorService } from './security-monitor.service';
import { SoftwareUpdateController } from './software-update.controller';
import { SoftwareUpdateService } from './software-update.service';
import { StorageSecurityController } from './storage-security.controller';
import { StorageSecurityService } from './storage-security.service';
import { StorageManagerController } from './storage-manager.controller';
import { StorageManagerService } from './storage-manager.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { UserVaultController } from './user-vault.controller';
import { UserVaultService } from './user-vault.service';
import { UsersController } from './users.controller';
import { WifiController } from './wifi.controller';
import { WifiService } from './wifi.service';

@Module({
  imports: [JwtModule.registerAsync({ useFactory: () => ({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '1h' } }) })],
  controllers: [
    NasController,
    AuthController,
    UsersController,
    StorageSecurityController,
    StorageManagerController,
    FamilyStorageController,
    NotificationsController,
    DatabaseController,
    RecoveryController,
    OnboardingController,
    HardwareHealthController,
    BackupProgressController,
    DriveLockController,
    UserVaultController,
    WifiController,
    ContactsController,
    FamilyAlbumController,
    SecurityMonitorController,
    DeviceGuardianController,
    SoftwareUpdateController,
  ],
  providers: [
    DatabaseService,
    UserVaultService,
    RecoveryService,
    FamilyAlbumService,
    NasService,
    AuthService,
    FamilyStorageService,
    StorageSecurityService,
    StorageManagerService,
    NotificationsService,
    OnboardingService,
    HardwareHealthService,
    BackupProgressService,
    ContactsService,
    DriveLockService,
    WifiService,
    SecurityMonitorService,
    DeviceGuardianService,
    SoftwareUpdateService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: DriveLockGuard },
  ],
})
export class AppModule {}
