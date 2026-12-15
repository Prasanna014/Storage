import { CanActivate, ExecutionContext, HttpException, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { DriveLockService } from './drive-lock.service';

const PROTECTED_DATA_PREFIXES = [
  '/api/files',
  '/api/folders',
  '/api/uploads',
  '/api/trash',
  '/api/favorites',
  '/api/shares',
  '/api/family-shares',
  '/api/public/shares',
  '/api/contacts',
  '/api/family-album',
  '/api/export',
];

@Injectable()
export class DriveLockGuard implements CanActivate {
  constructor(private readonly driveLock: DriveLockService) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.driveLock.isLocked()) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const path = request.path || '';
    if (PROTECTED_DATA_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
      const status = this.driveLock.status();
      throw new HttpException(
        {
          statusCode: 423,
          code: 'DRIVE_LOCKED',
          message: `${status.driveLabel} is locked. Only the Family Admin needs to unlock it once — all family members will then get automatic access.`,
          driveLabel: status.driveLabel,
          hasSavedPassword: status.hasSavedPassword,
          adminUnlockOnly: true,
        },
        423,
      );
    }
    return true;
  }
}
