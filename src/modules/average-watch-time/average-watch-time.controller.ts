import { Controller, Post, Body, HttpCode, HttpStatus, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBasicAuth } from '@nestjs/swagger';
import { AverageWatchTimeService } from './average-watch-time.service';
import { AverageWatchTimeDto, AverageWatchTimeResponseDto } from './dto/average-watch-time.dto';

@ApiTags('Average Watch Time')
@ApiBasicAuth('basic-auth')
@Controller('api/v1/average-watch-time')
export class AverageWatchTimeController {
	constructor(private readonly eventsService: AverageWatchTimeService) { }

	@Get(':userId')
	@HttpCode(HttpStatus.ACCEPTED)
	@ApiOperation({ summary: 'Get average watch time' })
	@ApiResponse({
		status: 200,
		description: 'Get average watch time',
	})
	@ApiResponse({ status: 400, description: 'Invalid event data' })
	@ApiResponse({ status: 500, description: 'Internal server error' })
	async calculateAverageWatchTime(@Param('userId') userId: string): Promise<AverageWatchTimeResponseDto> {
		try {
			const [result, error] = await this.eventsService.getAverageWatchTimeNyUserId(userId);
			if (error) {
				return {
					status: 'error',
					data: null,
					message: error.message,
					success: false,
					statusCode: 400
				}
			}
			return {
				status: 'success',
				data: result,
				message: 'Success',
				success: true,
				statusCode: 200
			}
		} catch (error) {
			return {
				status: 'error',
				data: null,
				message: 'Internal server error',
				success: false,
				statusCode: 500
			}
		}
	}
}
