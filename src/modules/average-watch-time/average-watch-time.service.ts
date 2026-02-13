import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ClickHouseService } from '../../config/clickhouse.config';
import { AverageWatchTime, AverageWatchTimeDocument, AverageWatchTimeDto } from './dto/average-watch-time.dto';
import { CronJob } from 'cron';

@Injectable()
export class AverageWatchTimeService {
	private readonly logger = new Logger(AverageWatchTimeService.name);
	private isProcessing = false;
	private averageWatchTimeCronTime = process.env.AVERAGE_WATCH_TIME_CRON_TIME || "*/5 * * * *";
	private totalAnalysisDays = parseInt(process.env.TOTAL_ANALYSIS_DAYS || "7");

	constructor(
		private readonly clickhouseService: ClickHouseService,
		@InjectModel(AverageWatchTime.name)
		private readonly averageWatchTimeModel: Model<AverageWatchTimeDocument>,
	) { }

	onModuleInit() {
		const now = new Date();
		const defaultEnd = now.toISOString().slice(0, 10);
		const defaultStart = new Date(now.getTime() - this.totalAnalysisDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
		const job = new CronJob(this.averageWatchTimeCronTime, () => {
			this.calculateAverageWatchTime(defaultStart, defaultEnd);
		});
		job.start();
	}

	async calculateAverageWatchTime(startDate: string, endDate: string) {
		if (this.isProcessing) {
			this.logger.warn('Average watch time calculation already in progress, skipping...');
			return;
		}

		this.isProcessing = true;
		const startTime = Date.now();

		try {
			// Default: last 30 days if no dates provided
			const now = new Date();
			const defaultEnd = endDate || now.toISOString().slice(0, 10);
			const defaultStart = startDate || new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

			this.logger.log(`Starting average daily watch time calculation from ${defaultStart} to ${defaultEnd}...`);

			// Query ClickHouse: calculate total watch time and number of active days per user
			const query = `
        SELECT
          user_id,
          sum(total_watch_time_ms) as total_watch_time_ms,
          count(DISTINCT toDate(started_at)) as total_days
        FROM watch_sessions
        WHERE toDate(started_at) >= '${defaultStart}'
          AND toDate(started_at) <= '${defaultEnd}'
        GROUP BY user_id
        HAVING total_days > 0
      `;

			const results = await this.clickhouseService.query<any>(query);

			if (results.length === 0) {
				this.logger.log('No watch session data found');
				return;
			}

			// Upsert each user into MongoDB
			const bulkOps = results.map((row) => {
				const totalWatchTimeMs = parseInt(row.total_watch_time_ms) || 0;
				const totalDays = parseInt(row.total_days) || 1;
				const averageWatchTimeMs = Math.round(totalWatchTimeMs / totalDays);

				return {
					updateOne: {
						filter: { userId: row.user_id },
						update: {
							$set: {
								userId: row.user_id,
								averageWatchTimeMs,
								totalDays,
							},
						},
						upsert: true,
					},
				};
			});

			if (bulkOps.length > 0) {
				const result = await this.averageWatchTimeModel.bulkWrite(bulkOps);
				const duration = Date.now() - startTime;

				this.logger.log(
					`Average daily watch time saved to MongoDB in ${duration}ms: ` +
					`${result.upsertedCount} created, ${result.modifiedCount} updated, ` +
					`total ${results.length} users`,
				);
			}
		} catch (error) {
			this.logger.error(`Average daily watch time calculation failed: ${error.message}`, error.stack);
		} finally {
			this.isProcessing = false;
		}
	}

	/**
	 * Get average daily watch time of a specific user from MongoDB
	 */
	async getUserAverageWatchTime(userId: string): Promise<AverageWatchTimeDocument | null> {
		return this.averageWatchTimeModel.findOne({ userId }).exec();
	}

	/**
	 * Get all average daily watch times, sorted by highest average descending
	 */
	async getAllAverageWatchTimes(
		page = 1,
		limit = 20,
	): Promise<{ data: AverageWatchTimeDocument[]; total: number }> {
		const skip = (page - 1) * limit;
		const [data, total] = await Promise.all([
			this.averageWatchTimeModel
				.find()
				.sort({ averageWatchTimeMs: -1 })
				.skip(skip)
				.limit(limit)
				.exec(),
			this.averageWatchTimeModel.countDocuments().exec(),
		]);

		return { data, total };
	}

	async getAverageWatchTimeByUserId(userId: string): Promise<[AverageWatchTimeDto | null, Error | null]> {
		const result = await this.averageWatchTimeModel.findOne({ userId }).exec();
		if (!result) {
			return [null, new Error('User not found')];
		}
		return [
			{
				userId: result.userId,
				averageWatchTimeMs: result.averageWatchTimeMs,
				totalDays: result.totalDays,
				totalAnalysisDays: this.totalAnalysisDays,
			},
			null
		]
	}

	async getAllAverageWatchTimeUsers(userIds: string[]): Promise<[AverageWatchTimeDto[], Error | null]> {
		try {
			const results = await this.averageWatchTimeModel.find({ userId: { $in: userIds } }).exec();
			if (!results) {
				return [null, new Error('Users not found')];
			}
			const filteredResults = results.map((result) => {
				return {
					userId: result.userId,
					averageWatchTimeMs: result.averageWatchTimeMs,
					totalDays: result.totalDays,
					totalAnalysisDays: this.totalAnalysisDays,
				};
			});
			return [filteredResults, null];
		} catch (error) {
			return [null, error];
		}
	}
}
