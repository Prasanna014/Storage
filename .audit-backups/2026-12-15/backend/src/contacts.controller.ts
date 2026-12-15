import { Body, Controller, Get, Header, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Request, Response } from 'express';
import { Roles } from './auth.decorators';
import { AuthenticatedUser, Role } from './auth.types';
import { ContactsService } from './contacts.service';

class ContactItemDto {
  @IsString() @MaxLength(140) name!: string;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) phones?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) emails?: string[];
  @IsOptional() @IsString() @MaxLength(120) organization?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

class BackupContactsDto {
  @IsOptional() @IsString() @MaxLength(80) deviceName?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10000) @ValidateNested({ each: true }) @Type(() => ContactItemDto) contacts?: ContactItemDto[];
  @IsOptional() @IsString() @MaxLength(10_000_000) vcfContent?: string;
  @IsOptional() @IsBoolean() mergeExisting?: boolean;
}

type AuthenticatedRequest = Request & { user?: AuthenticatedUser };

@Controller('contacts')
@Roles(Role.ADMIN, Role.FAMILY_USER)
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Get('summary')
  summary(@Req() request: AuthenticatedRequest) {
    return this.contactsService.summary(this.user(request));
  }

  @Get('list')
  list(@Req() request: AuthenticatedRequest, @Query('q') q?: string) {
    return this.contactsService.list(this.user(request), q);
  }

  @Post('backup')
  backup(@Req() request: AuthenticatedRequest, @Body() body: BackupContactsDto) {
    return this.contactsService.backupContacts(this.user(request), body);
  }

  @Get('export.vcf')
  @Header('Content-Type', 'text/vcard; charset=utf-8')
  exportVcf(@Req() request: AuthenticatedRequest, @Res() response: Response) {
    const out = this.contactsService.exportVcf(this.user(request));
    response.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    response.send(out.vcf);
  }

  private user(request: AuthenticatedRequest) {
    if (!request.user) throw new UnauthorizedException('Session is invalid');
    return request.user;
  }
}
