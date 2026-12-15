import { Request } from 'express';
import { AuthenticatedUser } from './auth.types';
import { FamilyAlbumService } from './family-album.service';
import { NasService } from './nas.service';
declare class AddToFamilyAlbumDto {
    fileId: string;
    caption?: string;
}
type AuthenticatedRequest = Request & {
    user?: AuthenticatedUser;
};
export declare class FamilyAlbumController {
    private readonly familyAlbum;
    private readonly nasService;
    constructor(familyAlbum: FamilyAlbumService, nasService: NasService);
    list(request: AuthenticatedRequest): (import("./nas.service").NasFile & {
        albumCaption?: string;
        sharedByName: string;
        addedToAlbumAt: string;
    })[];
    add(request: AuthenticatedRequest, body: AddToFamilyAlbumDto): import("./family-album.service").FamilyAlbumEntry;
    remove(request: AuthenticatedRequest, fileId: string): void;
    private user;
}
export {};
