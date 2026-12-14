import { OnModuleDestroy } from '@nestjs/common';
export declare class DatabaseService implements OnModuleDestroy {
    readonly required: boolean;
    private client?;
    private getClient;
    health(): Promise<{
        configured: boolean;
        connected: boolean;
        mode: string;
        error?: undefined;
    } | {
        configured: boolean;
        connected: boolean;
        mode: string;
        error: string;
    }>;
    onModuleDestroy(): Promise<void>;
}
