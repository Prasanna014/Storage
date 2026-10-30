import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { DatabaseService } from './database.service';
import { DatabaseController } from './database.controller';
import { FamilyStorageController } from './family-storage.controller';
import { FamilyStorageService } from './family-storage.service';
import { NasController } from './nas.controller';
import { NasService } from './nas.service';
import { StorageSecurityController } from './storage-security.controller';
import { StorageSecurityService } from './storage-security.service';
import { StorageManagerController } from './storage-manager.controller';
import { StorageManagerService } from './storage-manager.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { UsersController } from './users.controller';

@Module({
  imports: [JwtModule.registerAsync({ useFactory: () => ({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '1h' } }) })],
  controllers: [NasController, AuthController, UsersController, StorageSecurityController, StorageManagerController, FamilyStorageController, NotificationsController, DatabaseController],
  providers: [DatabaseService, NasService, AuthService, FamilyStorageService, StorageSecurityService, StorageManagerService, NotificationsService, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}