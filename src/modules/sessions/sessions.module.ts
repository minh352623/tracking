import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SessionsService } from './sessions.service';
import { ClickHouseService } from '../../config/clickhouse.config';

@Module({
  imports: [ConfigModule],
  providers: [SessionsService, ClickHouseService],
  exports: [SessionsService],
})
export class SessionsModule { }
