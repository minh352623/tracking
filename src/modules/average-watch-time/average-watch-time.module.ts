import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AverageWatchTimeService } from './average-watch-time.service';
import { AverageWatchTime, AverageWatchTimeSchema } from './schemas/average-watch-time.schema';
import { ClickHouseService } from '../../config/clickhouse.config';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: AverageWatchTime.name, schema: AverageWatchTimeSchema },
    ]),
  ],
  providers: [AverageWatchTimeService, ClickHouseService],
  exports: [AverageWatchTimeService],
})
export class AverageWatchTimeModule {}
