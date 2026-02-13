import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsEnum, IsNumber, Min, Max, IsArray } from 'class-validator';

export enum DlqRetryStrategy {
    REINSERT_CLICKHOUSE = 'reinsert_clickhouse',
    REPUBLISH_KAFKA = 'republish_kafka',
}

export enum DlqFileStatus {
    PENDING = 'pending',
    RETRYING = 'retrying',
    COMPLETED = 'completed',
    PARTIALLY_COMPLETED = 'partially_completed',
    FAILED = 'failed',
}

// ==================== Request DTOs ====================

export class RetryDlqFileDto {
    @ApiProperty({
        description: 'DLQ filename to retry',
        example: 'dlq-1737610823000.json',
    })
    @IsString()
    filename: string;

    @ApiProperty({
        description: 'Retry strategy',
        enum: DlqRetryStrategy,
        example: DlqRetryStrategy.REINSERT_CLICKHOUSE,
    })
    @IsEnum(DlqRetryStrategy)
    strategy: DlqRetryStrategy;

    @ApiPropertyOptional({
        description: 'Batch size for retry processing',
        example: 100,
        default: 100,
    })
    @IsNumber()
    @IsOptional()
    @Min(1)
    @Max(5000)
    batchSize?: number;
}

export class RetryAllDlqDto {
    @ApiProperty({
        description: 'Retry strategy',
        enum: DlqRetryStrategy,
        example: DlqRetryStrategy.REINSERT_CLICKHOUSE,
    })
    @IsEnum(DlqRetryStrategy)
    strategy: DlqRetryStrategy;

    @ApiPropertyOptional({
        description: 'Batch size for retry processing',
        example: 100,
        default: 100,
    })
    @IsNumber()
    @IsOptional()
    @Min(1)
    @Max(5000)
    batchSize?: number;

    @ApiPropertyOptional({
        description: 'Maximum number of files to process in one request',
        example: 10,
        default: 10,
    })
    @IsNumber()
    @IsOptional()
    @Min(1)
    @Max(100)
    maxFiles?: number;
}

export class DeleteDlqFilesDto {
    @ApiProperty({
        description: 'List of DLQ filenames to delete',
        example: ['dlq-1737610823000.json', 'dlq-1737610824000.json'],
        type: [String],
    })
    @IsArray()
    @IsString({ each: true })
    filenames: string[];
}

// ==================== Response DTOs ====================

export class DlqFileInfo {
    @ApiProperty({ example: 'dlq-1737610823000.json' })
    filename: string;

    @ApiProperty({ example: 1500 })
    sizeBytes: number;

    @ApiProperty({ example: '1.46 KB' })
    sizeHuman: string;

    @ApiProperty({ example: 25 })
    eventCount: number;

    @ApiProperty({ example: '2026-01-23T10:00:23.000Z' })
    createdAt: string;

    @ApiProperty({ example: 'pending', enum: DlqFileStatus })
    status: DlqFileStatus;

    @ApiPropertyOptional({ example: 'Invalid event schema: missing required fields' })
    errorReason?: string;
}

export class DlqStatsResponse {
    @ApiProperty({ example: 5 })
    totalFiles: number;

    @ApiProperty({ example: 125 })
    totalEvents: number;

    @ApiProperty({ example: '45.2 KB' })
    totalSizeHuman: string;

    @ApiProperty({ example: 46200 })
    totalSizeBytes: number;

    @ApiProperty({ example: '2026-01-23T10:00:23.000Z' })
    oldestFile: string;

    @ApiProperty({ example: '2026-01-23T15:30:00.000Z' })
    newestFile: string;
}

export class DlqListResponse {
    @ApiProperty({ type: [DlqFileInfo] })
    files: DlqFileInfo[];

    @ApiProperty()
    stats: DlqStatsResponse;
}

export class DlqRetryResult {
    @ApiProperty({ example: 'dlq-1737610823000.json' })
    filename: string;

    @ApiProperty({ example: 'completed', enum: DlqFileStatus })
    status: DlqFileStatus;

    @ApiProperty({ example: 25 })
    totalEvents: number;

    @ApiProperty({ example: 23 })
    successCount: number;

    @ApiProperty({ example: 2 })
    failedCount: number;

    @ApiProperty({ example: 1250 })
    durationMs: number;

    @ApiPropertyOptional({
        description: 'Error details for failed events',
        type: [String],
    })
    errors?: string[];
}

export class DlqRetryAllResponse {
    @ApiProperty({ example: 5 })
    totalFilesProcessed: number;

    @ApiProperty({ example: 3 })
    successFiles: number;

    @ApiProperty({ example: 2 })
    failedFiles: number;

    @ApiProperty({ example: 125 })
    totalEventsProcessed: number;

    @ApiProperty({ example: 120 })
    totalEventsSuccess: number;

    @ApiProperty({ example: 5 })
    totalEventsFailed: number;

    @ApiProperty({ example: 5200 })
    totalDurationMs: number;

    @ApiProperty({ type: [DlqRetryResult] })
    results: DlqRetryResult[];
}

export class DlqDeleteResponse {
    @ApiProperty({ example: 3 })
    deletedCount: number;

    @ApiProperty({ example: ['dlq-1737610823000.json'] })
    deletedFiles: string[];

    @ApiProperty({ example: [] })
    failedFiles: string[];
}

export class DlqFileDetailResponse {
    @ApiProperty()
    fileInfo: DlqFileInfo;

    @ApiProperty({
        description: 'Preview of events in the DLQ file (first 10)',
        type: [Object],
    })
    eventsPreview: any[];

    @ApiProperty({ example: 25 })
    totalEvents: number;
}
