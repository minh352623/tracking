import { Controller, Post, Body, HttpCode, HttpStatus, Get, Param, Query, HttpException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBasicAuth } from '@nestjs/swagger';
import { AverageWatchTimeService } from './average-watch-time.service';
import { AverageWatchTimeDto, AverageWatchTimeResponseDto, AverageWatchTimeResponseDtoArray } from './dto/average-watch-time.dto';

@ApiTags('Average Watch Time')
@ApiBasicAuth('basic-auth')
@Controller('api/v1/average-watch-time')
export class AverageWatchTimeController {
	constructor(private readonly eventsService: AverageWatchTimeService) { }

	@Get('users')
	@ApiOperation({ summary: 'Get average watch time' })
	@ApiResponse({
		status: 200,
		description: 'Get average watch time',
	})
	@ApiResponse({ status: 400, description: 'Invalid event data' })
	@ApiResponse({ status: 500, description: 'Internal server error' })
	async getAverageWatchTimeUsers(@Query('userIds') userIds: string): Promise<AverageWatchTimeResponseDtoArray> {
		try {
			const userIdsArray = JSON.parse(userIds);
			const [result, error] = await this.eventsService.getAllAverageWatchTimeUsers(userIdsArray);
			if (error) {
				throw new HttpException({
					status: 'error',
					data: null,
					message: error.message,
					success: false,
					statusCode: 400
				}, HttpStatus.BAD_REQUEST)
			}
			return {
				status: 'success',
				data: result,
				message: 'Success',
				success: true,
				statusCode: 200
			}
		} catch (error) {
			throw new HttpException({
				status: 'error',
				data: null,
				message: 'Internal server error',
				success: false,
				statusCode: 500
			}, HttpStatus.INTERNAL_SERVER_ERROR)
		}
	}

	@Get(':userId')
	@ApiOperation({ summary: 'Get average watch time' })
	@ApiResponse({
		status: 200,
		description: 'Get average watch time',
	})
	@ApiResponse({ status: 400, description: 'Invalid event data' })
	@ApiResponse({ status: 500, description: 'Internal server error' })
	async getAverageWatchTime(@Param('userId') userId: string): Promise<AverageWatchTimeResponseDto> {
		try {
			const [result, error] = await this.eventsService.getAverageWatchTimeByUserId(userId);
			if (error) {
				throw new HttpException({
					status: 'error',
					data: null,
					message: error.message,
					success: false,
					statusCode: 400
				}, HttpStatus.BAD_REQUEST)
			}
			return {
				status: 'success',
				data: result,
				message: 'Success',
				success: true,
				statusCode: 200
			}
		} catch (error) {
			throw new HttpException({
				status: 'error',
				data: null,
				message: 'Internal server error',
				success: false,
				statusCode: 500
			}, HttpStatus.INTERNAL_SERVER_ERROR)
		}
	}
}
