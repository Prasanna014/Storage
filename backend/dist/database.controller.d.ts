import { DatabaseService } from './database.service';
export declare class DatabaseController {
    private readonly database;
    constructor(database: DatabaseService);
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
}
