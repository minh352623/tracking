import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs/promises';
import * as path from 'path';
import { ClickHouseService } from '../../config/clickhouse.config';
import { EventsProducer } from '../events/events.producer';
import {
    DlqFileInfo,
    DlqFileStatus,
    DlqStatsResponse,
    DlqListResponse,
    DlqRetryResult,
    DlqRetryAllResponse,
    DlqRetryStrategy,
    DlqDeleteResponse,
    DlqFileDetailResponse,
} from './dto/dlq.dto';

interface DlqEvent {
    event_id?: string;
    user_id?: string;
    video_id?: string;
    session_id?: string;
    event_type?: string;
    position_index?: number;
    impression_timestamp?: string;
    scroll_speed_ms?: number;
    device_type?: string;
    network_type?: string;
    geo_location?: string;
    time_of_day?: number;
    day_of_week?: number;
    // DLQ metadata fields
    original_message?: string;
    error_reason?: string;
    timestamp?: string;
}

@Injectable()
export class DlqService {
    private readonly logger = new Logger(DlqService.name);
    private readonly dlqPath: string;
    private readonly TOPIC_VIDEO_EVENTS: string;

    constructor(
        private readonly configService: ConfigService,
        private readonly clickhouseService: ClickHouseService,
        private readonly eventsProducer: EventsProducer,
    ) {
        this.dlqPath = path.join(process.cwd(), 'dlq');
        this.TOPIC_VIDEO_EVENTS = this.configService.get<string>(
            'KAFKA_TOPIC_VIDEO_EVENTS',
            'video-events',
        );
    }

    /**
     * List all DLQ files with metadata
     */
    async listDlqFiles(): Promise<DlqListResponse> {
        await this.ensureDlqDirectory();

        const files = await fs.readdir(this.dlqPath);
        const dlqFiles = files.filter(
            (f) => f.startsWith('dlq-') && f.endsWith('.json'),
        );

        const fileInfos: DlqFileInfo[] = [];
        let totalSizeBytes = 0;

        for (const filename of dlqFiles) {
            const info = await this.getFileInfo(filename);
            if (info) {
                fileInfos.push(info);
                totalSizeBytes += info.sizeBytes;
            }
        }

        // Sort by creation time descending (newest first)
        fileInfos.sort(
            (a, b) =>
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );

        const stats: DlqStatsResponse = {
            totalFiles: fileInfos.length,
            totalEvents: fileInfos.reduce((sum, f) => sum + f.eventCount, 0),
            totalSizeHuman: this.formatBytes(totalSizeBytes),
            totalSizeBytes,
            oldestFile:
                fileInfos.length > 0
                    ? fileInfos[fileInfos.length - 1].createdAt
                    : 'N/A',
            newestFile: fileInfos.length > 0 ? fileInfos[0].createdAt : 'N/A',
        };

        return { files: fileInfos, stats };
    }

    /**
     * Get detailed info of a single DLQ file with event preview
     */
    async getDlqFileDetail(filename: string): Promise<DlqFileDetailResponse> {
        this.validateFilename(filename);

        const filepath = path.join(this.dlqPath, filename);
        await this.ensureFileExists(filepath);

        const fileInfo = await this.getFileInfo(filename);
        if (!fileInfo) {
            throw new NotFoundException(`DLQ file not found: ${filename}`);
        }

        const events = await this.readDlqFile(filename);

        return {
            fileInfo,
            eventsPreview: events.slice(0, 10), // First 10 events for preview
            totalEvents: events.length,
        };
    }

    /**
     * Retry a single DLQ file
     */
    async retryDlqFile(
        filename: string,
        strategy: DlqRetryStrategy,
        batchSize: number = 100,
    ): Promise<DlqRetryResult> {
        this.validateFilename(filename);
        const startTime = Date.now();

        this.logger.log(
            `🔄 Starting DLQ retry for ${filename} with strategy: ${strategy}`,
        );

        const events = await this.readDlqFile(filename);

        if (events.length === 0) {
            return {
                filename,
                status: DlqFileStatus.COMPLETED,
                totalEvents: 0,
                successCount: 0,
                failedCount: 0,
                durationMs: Date.now() - startTime,
            };
        }

        let successCount = 0;
        let failedCount = 0;
        const errors: string[] = [];

        // Process events in batches
        for (let i = 0; i < events.length; i += batchSize) {
            const batch = events.slice(i, i + batchSize);
            const normalizedBatch = batch.map((e) => this.normalizeEvent(e));

            try {
                if (strategy === DlqRetryStrategy.REINSERT_CLICKHOUSE) {
                    await this.reinsertToClickHouse(normalizedBatch);
                } else {
                    await this.republishToKafka(normalizedBatch);
                }
                successCount += normalizedBatch.length;
                this.logger.debug(
                    `✅ Batch ${Math.floor(i / batchSize) + 1}: ${normalizedBatch.length} events processed`,
                );
            } catch (error) {
                failedCount += normalizedBatch.length;
                const errMsg = `Batch ${Math.floor(i / batchSize) + 1} failed: ${error.message}`;
                errors.push(errMsg);
                this.logger.error(`❌ ${errMsg}`);
            }
        }

        const status =
            failedCount === 0
                ? DlqFileStatus.COMPLETED
                : successCount === 0
                    ? DlqFileStatus.FAILED
                    : DlqFileStatus.PARTIALLY_COMPLETED;

        // Move processed file to archive (if fully completed)
        if (status === DlqFileStatus.COMPLETED) {
            await this.archiveDlqFile(filename);
        } else if (status === DlqFileStatus.PARTIALLY_COMPLETED) {
            // Save only failed events back to DLQ
            await this.saveFailedEvents(filename, events, successCount);
        }

        const result: DlqRetryResult = {
            filename,
            status,
            totalEvents: events.length,
            successCount,
            failedCount,
            durationMs: Date.now() - startTime,
            errors: errors.length > 0 ? errors : undefined,
        };

        this.logger.log(
            `🏁 DLQ retry completed for ${filename}: ${successCount}/${events.length} events succeeded in ${result.durationMs}ms`,
        );

        return result;
    }

    /**
     * Retry all pending DLQ files
     */
    async retryAll(
        strategy: DlqRetryStrategy,
        batchSize: number = 100,
        maxFiles: number = 10,
    ): Promise<DlqRetryAllResponse> {
        const startTime = Date.now();
        const list = await this.listDlqFiles();

        const filesToProcess = list.files
            .filter(
                (f) =>
                    f.status === DlqFileStatus.PENDING ||
                    f.status === DlqFileStatus.PARTIALLY_COMPLETED,
            )
            .slice(0, maxFiles);

        this.logger.log(
            `🔄 Starting DLQ retry for ${filesToProcess.length} files with strategy: ${strategy}`,
        );

        const results: DlqRetryResult[] = [];
        let totalEventsSuccess = 0;
        let totalEventsFailed = 0;

        for (const file of filesToProcess) {
            const result = await this.retryDlqFile(
                file.filename,
                strategy,
                batchSize,
            );
            results.push(result);
            totalEventsSuccess += result.successCount;
            totalEventsFailed += result.failedCount;
        }

        return {
            totalFilesProcessed: filesToProcess.length,
            successFiles: results.filter(
                (r) => r.status === DlqFileStatus.COMPLETED,
            ).length,
            failedFiles: results.filter((r) => r.status === DlqFileStatus.FAILED)
                .length,
            totalEventsProcessed: totalEventsSuccess + totalEventsFailed,
            totalEventsSuccess,
            totalEventsFailed,
            totalDurationMs: Date.now() - startTime,
            results,
        };
    }

    /**
     * Delete specific DLQ files
     */
    async deleteDlqFiles(filenames: string[]): Promise<DlqDeleteResponse> {
        const deletedFiles: string[] = [];
        const failedFiles: string[] = [];

        for (const filename of filenames) {
            try {
                this.validateFilename(filename);
                const filepath = path.join(this.dlqPath, filename);
                await fs.unlink(filepath);
                deletedFiles.push(filename);
                this.logger.log(`🗑️ Deleted DLQ file: ${filename}`);
            } catch (error) {
                failedFiles.push(filename);
                this.logger.error(
                    `❌ Failed to delete DLQ file ${filename}: ${error.message}`,
                );
            }
        }

        return {
            deletedCount: deletedFiles.length,
            deletedFiles,
            failedFiles,
        };
    }

    /**
     * Purge all completed/archived DLQ files
     */
    async purgeArchived(): Promise<DlqDeleteResponse> {
        await this.ensureDlqDirectory();

        const archivePath = path.join(this.dlqPath, 'archived');
        try {
            const archivedFiles = await fs.readdir(archivePath);
            const filenames = archivedFiles.filter(
                (f) => f.startsWith('dlq-') && f.endsWith('.json'),
            );

            const deletedFiles: string[] = [];
            const failedFiles: string[] = [];

            for (const filename of filenames) {
                try {
                    await fs.unlink(path.join(archivePath, filename));
                    deletedFiles.push(filename);
                } catch (error) {
                    failedFiles.push(filename);
                }
            }

            this.logger.log(`🧹 Purged ${deletedFiles.length} archived DLQ files`);

            return {
                deletedCount: deletedFiles.length,
                deletedFiles,
                failedFiles,
            };
        } catch {
            // Archive directory doesn't exist
            return { deletedCount: 0, deletedFiles: [], failedFiles: [] };
        }
    }

    /**
     * Get DLQ statistics
     */
    async getStats(): Promise<DlqStatsResponse> {
        const list = await this.listDlqFiles();
        return list.stats;
    }

    // ==================== Private Methods ====================

    /**
     * Normalize DLQ event back to playback event format
     * Handles both direct events and wrapped DLQ events (with original_message)
     */
    private normalizeEvent(event: DlqEvent): any {
        // If event was wrapped with DLQ metadata, extract original message
        if (event.original_message) {
            try {
                const originalEvent = JSON.parse(event.original_message);
                return this.sanitizeEvent(originalEvent);
            } catch {
                this.logger.warn(
                    `Failed to parse original_message, using event as-is`,
                );
                return this.sanitizeEvent(event);
            }
        }

        return this.sanitizeEvent(event);
    }

    /**
     * Sanitize and validate event fields for ClickHouse insertion
     */
    private sanitizeEvent(event: any): any {
        let timestamp = event.impression_timestamp || new Date().toISOString();

        // Convert ISO format to ClickHouse format
        if (timestamp.endsWith('Z')) {
            timestamp = timestamp.slice(0, -1).replace('T', ' ');
        }

        return {
            event_id: event.event_id || `retry-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            user_id: event.user_id || 'unknown',
            video_id: event.video_id || 'unknown',
            session_id: event.session_id || 'unknown',
            event_type: event.event_type || 'unknown',
            position_index: event.position_index || 0,
            impression_timestamp: timestamp,
            scroll_speed_ms: event.scroll_speed_ms || 0,
            device_type: event.device_type || 'unknown',
            network_type: event.network_type || 'other',
            geo_location: event.geo_location || '',
            time_of_day: event.time_of_day || new Date().getHours(),
            day_of_week: event.day_of_week || new Date().getDay() || 7,
        };
    }

    /**
     * Reinsert events directly to ClickHouse
     */
    private async reinsertToClickHouse(events: any[]): Promise<void> {
        if (events.length === 0) return;

        await this.clickhouseService.insert('playback_events', events);
        this.logger.debug(
            `✅ Reinserted ${events.length} events to ClickHouse`,
        );
    }

    /**
     * Republish events to Kafka topic for normal processing
     */
    private async republishToKafka(events: any[]): Promise<void> {
        if (events.length === 0) return;

        // Restore original timestamp format for Kafka
        const kafkaEvents = events.map((e) => ({
            ...e,
            impression_timestamp: e.impression_timestamp.includes('T')
                ? e.impression_timestamp
                : e.impression_timestamp.replace(' ', 'T') + 'Z',
        }));

        await this.eventsProducer.sendBatch(this.TOPIC_VIDEO_EVENTS, kafkaEvents);
        this.logger.debug(
            `✅ Republished ${events.length} events to Kafka topic: ${this.TOPIC_VIDEO_EVENTS}`,
        );
    }

    /**
     * Read and parse DLQ file
     */
    private async readDlqFile(filename: string): Promise<DlqEvent[]> {
        const filepath = path.join(this.dlqPath, filename);
        await this.ensureFileExists(filepath);

        const content = await fs.readFile(filepath, 'utf-8');

        try {
            const parsed = JSON.parse(content);
            return Array.isArray(parsed) ? parsed : [parsed];
        } catch (error) {
            this.logger.error(
                `Failed to parse DLQ file ${filename}: ${error.message}`,
            );
            throw new Error(`Invalid JSON in DLQ file: ${filename}`);
        }
    }

    /**
     * Get file metadata
     */
    private async getFileInfo(filename: string): Promise<DlqFileInfo | null> {
        try {
            const filepath = path.join(this.dlqPath, filename);
            const stat = await fs.stat(filepath);

            // Quick parse to count events
            let eventCount = 0;
            let errorReason: string | undefined;
            try {
                const content = await fs.readFile(filepath, 'utf-8');
                const parsed = JSON.parse(content);
                const events = Array.isArray(parsed) ? parsed : [parsed];
                eventCount = events.length;

                // Extract error reason from first event
                if (events[0]?.error_reason) {
                    errorReason = events[0].error_reason;
                }
            } catch {
                eventCount = 0;
            }

            // Derive timestamp from filename pattern: dlq-{timestamp}.json
            const timestampMatch = filename.match(/dlq-(\d+)\.json/);
            const createdAt = timestampMatch
                ? new Date(parseInt(timestampMatch[1])).toISOString()
                : stat.mtime.toISOString();

            return {
                filename,
                sizeBytes: stat.size,
                sizeHuman: this.formatBytes(stat.size),
                eventCount,
                createdAt,
                status: DlqFileStatus.PENDING,
                errorReason,
            };
        } catch {
            return null;
        }
    }

    /**
     * Archive completed DLQ file
     */
    private async archiveDlqFile(filename: string): Promise<void> {
        try {
            const archivePath = path.join(this.dlqPath, 'archived');
            await fs.mkdir(archivePath, { recursive: true });

            const source = path.join(this.dlqPath, filename);
            const dest = path.join(archivePath, filename);
            await fs.rename(source, dest);

            this.logger.log(`📦 Archived DLQ file: ${filename}`);
        } catch (error) {
            this.logger.error(
                `Failed to archive DLQ file ${filename}: ${error.message}`,
            );
        }
    }

    /**
     * Save only failed events back to DLQ file
     */
    private async saveFailedEvents(
        filename: string,
        allEvents: DlqEvent[],
        successCount: number,
    ): Promise<void> {
        try {
            // Keep only the events that weren't successfully processed
            const failedEvents = allEvents.slice(successCount);
            const filepath = path.join(this.dlqPath, filename);
            await fs.writeFile(filepath, JSON.stringify(failedEvents, null, 2));
            this.logger.log(
                `📝 Updated DLQ file ${filename}: ${failedEvents.length} events remaining`,
            );
        } catch (error) {
            this.logger.error(
                `Failed to update DLQ file ${filename}: ${error.message}`,
            );
        }
    }

    /**
     * Utility: Format bytes to human-readable
     */
    private formatBytes(bytes: number): string {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    /**
     * Validate filename to prevent path traversal
     */
    private validateFilename(filename: string): void {
        if (!filename.match(/^dlq-\d+\.json$/)) {
            throw new NotFoundException(
                `Invalid DLQ filename format: ${filename}. Expected: dlq-{timestamp}.json`,
            );
        }
    }

    /**
     * Ensure DLQ directory exists
     */
    private async ensureDlqDirectory(): Promise<void> {
        await fs.mkdir(this.dlqPath, { recursive: true });
    }

    /**
     * Ensure file exists
     */
    private async ensureFileExists(filepath: string): Promise<void> {
        try {
            await fs.access(filepath);
        } catch {
            throw new NotFoundException(`DLQ file not found: ${path.basename(filepath)}`);
        }
    }
}
