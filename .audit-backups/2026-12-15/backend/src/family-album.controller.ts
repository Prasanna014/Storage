import { Body, Controller, Delete, Get, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Request } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { FamilyAlbumService } from './family-album.service';
import { NasService } from './nas.service';

class AddToFamilyAlbumDto {
  @IsUUID('4') fileId!: string;
  @IsOptional() @IsString() @MaxLength(200) caption?: string;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('family-album')
@Roles(Role.ADMIN, Role.FAMILY_USER)
export class FamilyAlbumController {
  constructor(
    private readonly familyAlbum: FamilyAlbumService,
    private readonly nasService: NasService,
  ) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.nasService.listFamilyAlbumItems(this.user(request));
  }

  @Post('add')
  add(@Req() request: AuthenticatedRequest, @Body() body: AddToFamilyAlbumDto) {
    const actor = this.user(request);
    this.nasService.assertOwnsFileForFamilyAlbum(actor, body.fileId);
    return this.familyAlbum.addEntry(actor, body.fileId, body.caption);
  }

  @Delete(':fileId')
  @HttpCode(204)
  remove(@Req() request: AuthenticatedRequest, @Param('fileId') fileId: string) {
    this.familyAlbum.removeEntry(this.user(request), fileId);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
