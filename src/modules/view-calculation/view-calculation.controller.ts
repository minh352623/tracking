import { Controller, Get, Query, Param, HttpCode, HttpStatus } from '@nestjs/common';
import {ApiTags, ApiOperation, ApiResponse, ApiParam, ApiQuery, ApiBasicAuth} from '@nestjs/swagger';
import { ViewCalculationService } from './view-calculation.service';

@ApiTags('Video Views')
@Controller('api/v1/views')
@ApiBasicAuth('basic-auth')
export class ViewCalculationController {
  constructor(private readonly viewCalculationService: ViewCalculationService) {}

  @Get('video/:videoId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get qualified view count for a video' })
  @ApiParam({ name: 'videoId', description: 'Video ID' })
  @ApiQuery({ name: 'timeRange', required: false, description: 'Time range filter (e.g., 24h, 7d, 30d)' })
  @ApiResponse({ status: 200, description: 'View count retrieved successfully', schema: {
    type: 'object',
    properties: {
      video_id: { type: 'string', example: 'video_123' },
      qualified_views: { type: 'number', example: 1247 }
    }
  }})
  async getVideoViews(
    @Param('videoId') videoId: string,
    @Query('timeRange') timeRange?: string,
  ): Promise<{ video_id: string; qualified_views: number }> {
    const views = await this.viewCalculationService.getVideoViews(videoId, timeRange);
    return { video_id: videoId, qualified_views: views };
  }

  @Get('video/:videoId/stats')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get comprehensive statistics for a video' })
  @ApiParam({ name: 'videoId', description: 'Video ID' })
  @ApiResponse({ status: 200, description: 'Video statistics retrieved successfully', schema: {
    type: 'object',
    properties: {
      total_views: { type: 'number', example: 1500 },
      qualified_views: { type: 'number', example: 1247 },
      engaged_views: { type: 'number', example: 856 },
      avg_watch_time_ms: { type: 'number', example: 4500 },
      max_watch_time_ms: { type: 'number', example: 30000 },
      engaged_sessions: { type: 'number', example: 234 },
      completed_views: { type: 'number', example: 567 },
      paused_sessions: { type: 'number', example: 89 },
      seeked_sessions: { type: 'number', example: 45 }
    }
  }})
  async getVideoStats(@Param('videoId') videoId: string): Promise<any> {
    return await this.viewCalculationService.getVideoStats(videoId);
  }

  @Get('top')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get top videos by qualified views' })
  @ApiQuery({ name: 'limit', required: false, description: 'Number of videos to return', example: 10 })
  @ApiQuery({ name: 'timeRange', required: false, description: 'Time range filter (e.g., 24h, 7d, 30d)' })
  @ApiResponse({ status: 200, description: 'Top videos retrieved successfully', schema: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        video_id: { type: 'string', example: 'video_001' },
        qualified_views: { type: 'number', example: 5432 },
        total_sessions: { type: 'number', example: 6000 },
        avg_watch_time_ms: { type: 'number', example: 5200 },
        engaged_sessions: { type: 'number', example: 1200 },
        completed_views: { type: 'number', example: 2340 }
      }
    }
  }})
  async getTopVideos(
    @Query('limit') limit: number = 10,
    @Query('timeRange') timeRange?: string,
  ): Promise<any[]> {
    return await this.viewCalculationService.getTopVideosByViews(limit, timeRange);
  }

  @Get('batch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get view counts for multiple videos' })
  @ApiQuery({ name: 'videoIds', description: 'Comma-separated video IDs', example: 'video_123,video_456,video_789' })
  @ApiResponse({ status: 200, description: 'Batch view counts retrieved successfully', schema: {
    type: 'object',
    example: {
      'video_123': 1247,
      'video_456': 892,
      'video_789': 2341
    }
  }})
  async getBatchViews(@Query('videoIds') videoIds: string): Promise<any> {
    const ids = videoIds.split(',').map(id => id.trim());
    const viewCounts = await this.viewCalculationService.batchUpdateViewCounts(ids);
    return Object.fromEntries(viewCounts);
  }

  @Get('stats')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get overall view calculation statistics' })
  @ApiResponse({ status: 200, description: 'Overall statistics retrieved successfully', schema: {
    type: 'object',
    properties: {
      total_videos: { type: 'number', example: 1250 },
      total_sessions: { type: 'number', example: 15420 },
      qualified_views: { type: 'number', example: 12350 },
      unqualified_views: { type: 'number', example: 3070 },
      avg_watch_time_ms: { type: 'number', example: 4500 },
      engaged_sessions: { type: 'number', example: 2340 }
    }
  }})
  async getOverallStats(): Promise<any> {
    return await this.viewCalculationService.getViewCalculationStats();
  }

  @Get('threshold')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get the current view qualification threshold' })
  @ApiResponse({ status: 200, description: 'Threshold information retrieved successfully', schema: {
    type: 'object',
    properties: {
      threshold_ms: { type: 'number', example: 3000 },
      threshold_seconds: { type: 'number', example: 3 },
      description: { type: 'string', example: 'Views are qualified after watching for 3 seconds' }
    }
  }})
  async getThreshold(): Promise<any> {
    const threshold = this.viewCalculationService.getViewThreshold();
    return {
      threshold_ms: threshold,
      threshold_seconds: threshold / 1000,
      description: `Views are qualified after watching for ${threshold / 1000} seconds`
    };
  }
}
