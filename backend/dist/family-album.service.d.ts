import { AuthenticatedUser } from './auth.types';
export interface FamilyAlbumEntry {
    fileId: string;
    ownerId: string;
    ownerName: string;
    caption?: string;
    addedAt: string;
}
export declare class FamilyAlbumService {
    private readonly root;
    private readonly systemRoot;
    private readonly albumPath;
    private readonly auditPath;
    constructor();
    listEntries(): FamilyAlbumEntry[];
    isInFamilyAlbum(fileId: string): boolean;
    canReadViaFamilyAlbum(user: AuthenticatedUser, fileId: string): boolean;
    addEntry(user: AuthenticatedUser, fileId: string, caption?: string): FamilyAlbumEntry;
    removeEntry(user: AuthenticatedUser, fileId: string): void;
    private audit;
}
