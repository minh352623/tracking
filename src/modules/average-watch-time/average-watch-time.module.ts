import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";
import { AverageWatchTimeService } from "./average-watch-time.service";
import {
	AverageWatchTime,
	AverageWatchTimeSchema,
} from "./dto/average-watch-time.dto";
import { ClickHouseService } from "../../config/clickhouse.config";
import { AverageWatchTimeController } from "./average-watch-time.controller";

@Module({
	imports: [
		ConfigModule,
		MongooseModule.forFeature([
			{ name: AverageWatchTime.name, schema: AverageWatchTimeSchema },
		]),
	],
	providers: [AverageWatchTimeService, ClickHouseService],
	controllers: [AverageWatchTimeController],
	exports: [AverageWatchTimeService],
})
export class AverageWatchTimeModule { }
