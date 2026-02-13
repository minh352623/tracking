import { Injectable, Logger } from '@nestjs/common';
import { ClickHouseService } from '../../config/clickhouse.config';

@Injectable()
export class ViewCalculationService {
  private readonly logger = new Logger(ViewCalculationService.name);
  private readonly VIEW_THRESHOLD_MS = 3000; // 3 seconds as per document specification

  constructor(private clickhouseService: ClickHouseService) {}

  async getVideoViews(videoId: string, timeRange?: string): Promise<number> {
    const timeFilter = timeRange ? `AND ws.created_at >= ${timeRange}` : '';
    
    const query = `
      SELECT count(DISTINCT session_id) as view_count
      FROM watch_sessions
      WHERE video_id = {videoId:String}
        AND total_watch_time_ms >= ${this.VIEW_THRESHOLD_MS}
        ${timeFilter}
    `;

    try {
      const result = await this.clickhouseService.query<{ view_count: string }>(
        query, 
        { videoId }
      );
      
      const viewCount = parseInt(result[0]?.view_count || '0');
      this.logger.log(`Calculated ${viewCount} qualified views for video ${videoId}`);
      return viewCount;
    } catch (error) {
      this.logger.error(`Failed to calculate views for video ${videoId}: ${error.message}`);
      return 0;
    }
  }

  async getVideoStats(videoId: string): Promise<any> {
    const query = `
      SELECT
        count(DISTINCT session_id) as total_views,
        count(DISTINCT session_id) FILTER (WHERE total_watch_time_ms >= ${this.VIEW_THRESHOLD_MS}) as qualified_views,
        count(DISTINCT session_id) FILTER (WHERE total_watch_time_ms >= 10000) as engaged_views,
        avg(total_watch_time_ms) as avg_watch_time_ms,
        max(total_watch_time_ms) as max_watch_time_ms,
        countIf(has_engagement = true) as engaged_sessions,
        countIf(is_finished = true) as completed_views,
        countIf(num_pauses > 0) as paused_sessions,
        countIf(num_seeks > 0) as seeked_sessions
      FROM watch_sessions
      WHERE video_id = {videoId:String}
    `;

    try {
      const result = await this.clickhouseService.query(query, { videoId });
      const stats = result[0] || {};
      
      // Convert string values to numbers
      Object.keys(stats).forEach(key => {
        if (typeof stats[key] === 'string' && !isNaN(parseFloat(stats[key]))) {
          stats[key] = parseFloat(stats[key]);
        }
      });

      this.logger.log(`Retrieved stats for video ${videoId}: ${stats.qualified_views} qualified views`);
      return stats;
    } catch (error) {
      this.logger.error(`Failed to get stats for video ${videoId}: ${error.message}`);
      return {};
    }
  }

  async getTopVideosByViews(limit: number = 10, timeRange?: string): Promise<any[]> {
    const timeFilter = timeRange ? `AND ws.created_at >= ${timeRange}` : '';
    
    const query = `
      SELECT
        video_id,
        count(DISTINCT session_id) FILTER (WHERE total_watch_time_ms >= ${this.VIEW_THRESHOLD_MS}) as qualified_views,
        count(DISTINCT session_id) as total_sessions,
        avg(total_watch_time_ms) as avg_watch_time_ms,
        countIf(has_engagement = true) as engaged_sessions,
        countIf(is_finished = true) as completed_views
      FROM watch_sessions ws
      WHERE 1=1 ${timeFilter}
      GROUP BY video_id
      ORDER BY qualified_views DESC
      LIMIT {limit:UInt32}
    `;

    try {
      const results = await this.clickhouseService.query(query, { limit });
      
      // Convert string values to numbers
      const processedResults = results.map(row => {
        const processed = { ...row };
        Object.keys(processed).forEach(key => {
          if (typeof processed[key] === 'string' && !isNaN(parseFloat(processed[key]))) {
            processed[key] = parseFloat(processed[key]);
          }
        });
        return processed;
      });

      this.logger.log(`Retrieved top ${limit} videos by qualified views`);
      return processedResults;
    } catch (error) {
      this.logger.error(`Failed to get top videos: ${error.message}`);
      return [];
    }
  }

  async batchUpdateViewCounts(videoIds: string[]): Promise<Map<string, number>> {
    if (videoIds.length === 0) {
      return new Map();
    }

    const placeholders = videoIds.map((_, i) => `{id_${i}:String}`).join(',');
    const params = videoIds.reduce((acc, id, i) => {
      acc[`id_${i}`] = id;
      return acc;
    }, {} as Record<string, string>);

    const query = `
      SELECT
        video_id,
        count(DISTINCT session_id) FILTER (WHERE total_watch_time_ms >= ${this.VIEW_THRESHOLD_MS}) as qualified_views
      FROM watch_sessions
      WHERE video_id IN (${placeholders})
      GROUP BY video_id
    `;

    try {
      const results = await this.clickhouseService.query(query, params);
      
      const viewCounts = new Map<string, number>();
      results.forEach(row => {
        viewCounts.set(row.video_id, parseInt(row.qualified_views));
      });

      // Ensure all video IDs are present in the result (with 0 if no views)
      videoIds.forEach(videoId => {
        if (!viewCounts.has(videoId)) {
          viewCounts.set(videoId, 0);
        }
      });

      this.logger.log(`Batch updated view counts for ${videoIds.length} videos`);
      return viewCounts;
    } catch (error) {
      this.logger.error(`Failed to batch update view counts: ${error.message}`);
      return new Map();
    }
  }

  async getViewCalculationStats(): Promise<any> {
    const query = `
      SELECT
        count(DISTINCT video_id) as total_videos,
        count(DISTINCT session_id) as total_sessions,
        count(DISTINCT session_id) FILTER (WHERE total_watch_time_ms >= ${this.VIEW_THRESHOLD_MS}) as qualified_views,
        count(DISTINCT session_id) FILTER (WHERE total_watch_time_ms < ${this.VIEW_THRESHOLD_MS}) as unqualified_views,
        avg(total_watch_time_ms) as avg_watch_time_ms,
        countIf(has_engagement = true) as engaged_sessions
      FROM watch_sessions
      WHERE created_at >= now() - INTERVAL 24 HOUR
    `;

    try {
      const result = await this.clickhouseService.query(query);
      const stats = result[0] || {};
      
      // Convert string values to numbers
      Object.keys(stats).forEach(key => {
        if (typeof stats[key] === 'string' && !isNaN(parseFloat(stats[key]))) {
          stats[key] = parseFloat(stats[key]);
        }
      });

      return stats;
    } catch (error) {
      this.logger.error(`Failed to get view calculation stats: ${error.message}`);
      return {};
    }
  }


  isQualifiedView(totalWatchTimeMs: number): boolean {
    return totalWatchTimeMs >= this.VIEW_THRESHOLD_MS;
  }

  getViewThreshold(): number {
    return this.VIEW_THRESHOLD_MS;
  }
}
