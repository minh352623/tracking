import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DlqController } from './dlq.controller';
import { DlqService } from './dlq.service';
import { EventsModule } from '../events/events.module';
import { ClickHouseService } from '../../config/clickhouse.config';

@Module({
    imports: [ConfigModule, EventsModule],
    controllers: [DlqController],
    providers: [DlqService, ClickHouseService],
    exports: [DlqService],
})
export class DlqModule { }
