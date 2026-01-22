import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { EventsProducer } from './events.producer';
import { EventsConsumer } from './events.consumer';
import { ClickHouseService } from '../../config/clickhouse.config';

@Module({
  imports: [ConfigModule],
  controllers: [EventsController],
  providers: [EventsService, EventsProducer, EventsConsumer, ClickHouseService],
  exports: [EventsService, EventsProducer],
})
export class EventsModule {}
