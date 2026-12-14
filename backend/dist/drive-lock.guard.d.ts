import { CanActivate, ExecutionContext } from '@nestjs/common';
import { DriveLockService } from './drive-lock.service';
export declare class DriveLockGuard implements CanActivate {
    private readonly driveLock;
    constructor(driveLock: DriveLockService);
    canActivate(context: ExecutionContext): boolean;
}
