import { Controller, Post, Body, HttpCode, HttpStatus, Get, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBasicAuth } from '@nestjs/swagger';
import { EventsService } from './events.service';
import {
  TrackEventDto,
  TrackEventResponseDto,
  TrackBatchEventsDto,
  TrackBatchEventsResponseDto,
} from './dto/track-event.dto';
import { TracedRequest } from '../../common/tracing/tracing.middleware';

@ApiTags('Events')
@ApiBasicAuth('basic-auth')
@Controller('api/v1/events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) { }

  @Post('track')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Track a single user event' })
  @ApiResponse({
    status: 202,
    description: 'Event accepted for processing',
    type: TrackEventResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid event data' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  async trackEvent(
    @Body() trackEventDto: TrackEventDto,
    @Req() req: TracedRequest,
  ): Promise<TrackEventResponseDto> {
    await this.eventsService.publishEvent(trackEventDto, req.traceId);

    return {
      status: 'success',
      event_id: trackEventDto.event_id,
      message: 'Event queued for processing',
    };
  }

  @Post('track-batch')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Track multiple events in a single batch' })
  @ApiResponse({
    status: 202,
    description: 'Events accepted for processing',
    type: TrackBatchEventsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid event data' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  async trackBatchEvents(
    @Body() trackBatchEventsDto: TrackBatchEventsDto,
    @Req() req: TracedRequest,
  ): Promise<TrackBatchEventsResponseDto> {
    await this.eventsService.publishBatchEvents(trackBatchEventsDto.events, req.traceId);

    return {
      status: 'success',
      count: trackBatchEventsDto.events.length,
      message: 'Events queued for processing',
    };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get event tracking statistics' })
  @ApiResponse({ status: 200, description: 'Event tracking stats' })
  async getStats() {
    return await this.eventsService.getEventStats();
  }
}
