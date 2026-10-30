import { Controller, Get } from '@nestjs/common';
import { Roles } from './auth.decorators';
import { Role } from './auth.types';
import { DatabaseService } from './database.service';

@Controller('database')
@Roles(Role.ADMIN)
export class DatabaseController {
  constructor(private readonly database: DatabaseService) {}

  @Get('health')
  health() {
    return this.database.health();
  }
}