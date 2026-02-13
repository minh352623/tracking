import { Module } from '@nestjs/common';
import { ViewCalculationService } from './view-calculation.service';
import { ViewCalculationController } from './view-calculation.controller';
import {ClickHouseService} from "../../config/clickhouse.config";

@Module({
  controllers: [ViewCalculationController],
  providers: [ViewCalculationService, ClickHouseService],
  exports: [ViewCalculationService],
})
export class ViewCalculationModule {}
