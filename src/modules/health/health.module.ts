import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { EventsModule } from '../events/events.module';
import { ClickHouseService } from '../../config/clickhouse.config';

@Module({
    imports: [EventsModule],
    controllers: [HealthController],
    providers: [HealthService, ClickHouseService],
})
export class HealthModule { }
