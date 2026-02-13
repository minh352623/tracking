import { Injectable, Logger } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { ClickHouseService } from "../../config/clickhouse.config";
import { getReelDuration } from "src/utils/reels";
import { CronJob } from 'cron';

interface SessionAggregation {
  session_id: string;
  user_id: string;
  video_id: string;
  started_at: Date;
  ended_at: Date;
  total_watch_time_ms: number;
  num_pauses: number;
  num_resumes: number;
  num_seeks: number;
  scrolled_in: boolean;
  scrolled_out: boolean;
  exit_reason: string;
  has_engagement: boolean;
}

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);
  private isAggregating = false;
  private sesionCronTime = process.env.SESSION_CRON_TIME || "*/5 * * * *";
  private sessionAggregationLookback = process.env.AGGREGATE_SESSION_INTERVAL_MINUTE || "10";
  private getSessionStatsIntervalHour = process.env.GET_SESSION_STATS_INTERVAL_HOUR || "24";
  constructor(private clickhouseService: ClickHouseService) { }

  onModuleInit() {
    const job = new CronJob(this.sesionCronTime, () => {
      this.aggregateSessions();
    });
    job.start();
  }


  async aggregateSessions() {
    if (this.isAggregating) {
      this.logger.warn("Session aggregation already in progress, skipping...");
      return;
    }

    this.isAggregating = true;
    const startTime = Date.now();

    try {
      this.logger.log("Starting session aggregation...");

      // Query to aggregate sessions from last 10 minutes (overlap to catch late events)
      const query = `
        SELECT
          session_id,
          user_id,
          video_id,
          min(impression_timestamp) as started_at,
          max(impression_timestamp) as ended_at,
          dateDiff('millisecond', min(impression_timestamp), max(impression_timestamp)) as total_watch_time_ms,
          countIf(event_type = 'pause') as num_pauses,
          countIf(event_type = 'resume') as num_resumes,
          countIf(event_type = 'seek') as num_seeks,
          countIf(event_type = 'scroll_pass') > 0 as scrolled_in,
          countIf(event_type = 'scroll_pass') > 0 as scrolled_out,
          argMax(event_type, impression_timestamp) as last_event,
          countIf(event_type IN ('like', 'share', 'comment')) > 0 as has_engagement
        FROM playback_events
        WHERE impression_timestamp >= now() - INTERVAL ${this.sessionAggregationLookback} MINUTE
          AND impression_timestamp < now()
        GROUP BY session_id, user_id, video_id
        HAVING countIf(event_type IN ('view_start', 'view_end')) > 0
      `;

      const results = await this.clickhouseService.query<any>(query);

      if (results.length === 0) {
        this.logger.log("No sessions to aggregate");
        return;
      }

      this.logger.log(`Processing ${results.length} sessions...`);

      // Transform and prepare sessions for insertion
      const sessions: any[] = [];

      for (const row of results) {
        const totalWatchTimeMs = parseInt(row.total_watch_time_ms || "0");
        const videoStarted = Boolean(row.last_event);

        // Determine exit reason
        let exitReason = "close_app";
        if (row.last_event === "view_end") {
          exitReason = "end_video";
        } else if (row.last_event === "scroll_pass") {
          exitReason = "scroll";
        }

        // Calculate effective watch time (simplified: total - pauses)
        const effectiveWatchTimeMs = Math.max(0, totalWatchTimeMs);

        // Updated from 300ms to align with view calculation module requirements
        const isValidView = totalWatchTimeMs >= 3000;

        // For now, we don't have video duration, so we can't calculate exact completion
        // These will be estimated or left as 0 until video metadata is available
        let videoDurationMs = 0; // Would come from video metadata
        if (row.video_id) {
          const reelDuration = await getReelDuration(row.video_id);
          videoDurationMs = reelDuration || 0;
        }
        const watchTimeRatio =
          videoDurationMs > 0 ? totalWatchTimeMs / videoDurationMs : 0;
        const isFinished = watchTimeRatio >= 0.9;

        // Transform timestamps from ClickHouse format
        // ClickHouse returns: "2026-01-21 09:30:00.000" or similar
        // We need format: "2026-01-21 09:30:00" (without milliseconds for DateTime type)
        const transformTimestamp = (ts: any): string => {
          if (!ts)
            return new Date().toISOString().slice(0, 19).replace("T", " ");
          const tsStr = String(ts);
          // If it has ISO format (with T), convert to YYYY-MM-DD HH:MM:SS
          if (tsStr.includes("T")) {
            return tsStr.slice(0, 19).replace("T", " ");
          }
          // Remove milliseconds if present (e.g., "2026-01-21 09:30:00.000" -> "2026-01-21 09:30:00")
          return tsStr.replace(/\.\d{3}$/, "");
        };

        sessions.push({
          session_id: row.session_id,
          user_id: row.user_id,
          video_id: row.video_id,
          started_at: transformTimestamp(row.started_at),
          ended_at: transformTimestamp(row.ended_at),
          total_watch_time_ms: totalWatchTimeMs,
          is_finished: isFinished,
          video_duration_ms: videoDurationMs,
          effective_watch_time_ms: effectiveWatchTimeMs,
          num_pauses: parseInt(row.num_pauses || "0"),
          num_resumes: parseInt(row.num_resumes || "0"),
          num_seeks: parseInt(row.num_seeks || "0"),
          num_replays: 0, // Would need separate tracking
          scrolled_in: Boolean(row.scrolled_in),
          scrolled_out: Boolean(row.scrolled_out),
          exit_reason: exitReason,
          watch_time_ratio: watchTimeRatio,
          is_valid_view: isValidView,
          has_engagement: Boolean(row.has_engagement),
          created_at: transformTimestamp(new Date().toISOString()),
        });
      }

      // Filter out sessions that already exist
      if (sessions.length > 0) {
        // Get list of existing session IDs
        const sessionIds = sessions.map((s) => s.session_id);
        const placeholders = sessionIds
          .map((_, i) => `{id_${i}:String}`)
          .join(",");
        const params = sessionIds.reduce(
          (acc, id, i) => {
            acc[`id_${i}`] = id;
            return acc;
          },
          {} as Record<string, string>,
        );

        const existingSessionsQuery = `
          SELECT DISTINCT session_id 
          FROM watch_sessions 
          WHERE session_id IN (${placeholders})
        `;

        const existingSessions = await this.clickhouseService.query<{
          session_id: string;
        }>(existingSessionsQuery, params);

        const existingSessionIds = new Set(
          existingSessions.map((s) => s.session_id),
        );
        const newSessions = sessions.filter(
          (s) => !existingSessionIds.has(s.session_id),
        );

        if (newSessions.length === 0) {
          this.logger.log("All sessions already exist, skipping insert");
          return;
        }

        if (existingSessionIds.size > 0) {
          this.logger.log(
            `Filtered out ${existingSessionIds.size} existing sessions, inserting ${newSessions.length} new sessions`,
          );
        }

        // Insert only new sessions
        await this.clickhouseService.insert("watch_sessions", newSessions);

        const duration = Date.now() - startTime;
        this.logger.log(
          `Successfully aggregated ${newSessions.length} new sessions in ${duration}ms`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Session aggregation failed: ${error.message}`,
        error.stack,
      );
    } finally {
      this.isAggregating = false;
    }
  }

  async getSessionStats(): Promise<any> {
    try {
      const query = `
        SELECT
          count() as total_sessions,
          countDistinct(user_id) as unique_users,
          countDistinct(video_id) as unique_videos,
          avg(total_watch_time_ms) as avg_watch_time_ms,
          countIf(is_valid_view = true) as valid_views,
          countIf(has_engagement = true) as engaged_sessions
        FROM watch_sessions
        WHERE created_at >= now() - INTERVAL ${this.getSessionStatsIntervalHour} HOUR
      `;

      const result = await this.clickhouseService.query(query);
      return result[0] || {};
    } catch (error) {
      this.logger.error(`Failed to get session stats: ${error.message}`);
      return {};
    }
  }
}
