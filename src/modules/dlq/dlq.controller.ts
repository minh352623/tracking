import {
    Controller,
    Get,
    Post,
    Delete,
    Param,
    Body,
    HttpCode,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import {
    ApiTags,
    ApiOperation,
    ApiResponse,
    ApiBasicAuth,
    ApiParam,
} from '@nestjs/swagger';
import { DlqService } from './dlq.service';
import {
    RetryDlqFileDto,
    RetryAllDlqDto,
    DeleteDlqFilesDto,
    DlqListResponse,
    DlqRetryResult,
    DlqRetryAllResponse,
    DlqDeleteResponse,
    DlqFileDetailResponse,
    DlqStatsResponse,
} from './dto/dlq.dto';

@ApiTags('DLQ Management')
@ApiBasicAuth('basic-auth')
@Controller('api/v1/dlq')
export class DlqController {
    private readonly logger = new Logger(DlqController.name);

    constructor(private readonly dlqService: DlqService) { }

    /**
     * List all DLQ files with metadata and statistics
     */
    @Get()
    @ApiOperation({
        summary: 'List all DLQ files',
        description:
            'Returns a list of all DLQ files with metadata (size, event count, creation time) and overall statistics.',
    })
    @ApiResponse({
        status: 200,
        description: 'List of DLQ files with stats',
        type: DlqListResponse,
    })
    async listDlqFiles(): Promise<DlqListResponse> {
        this.logger.log('📋 Listing DLQ files');
        return this.dlqService.listDlqFiles();
    }

    /**
     * Get DLQ statistics summary
     */
    @Get('stats')
    @ApiOperation({
        summary: 'Get DLQ statistics',
        description:
            'Returns aggregated statistics of all DLQ files: total count, events, size.',
    })
    @ApiResponse({
        status: 200,
        description: 'DLQ statistics',
        type: DlqStatsResponse,
    })
    async getDlqStats(): Promise<DlqStatsResponse> {
        return this.dlqService.getStats();
    }

    /**
     * Get detailed info of a specific DLQ file
     */
    @Get(':filename')
    @ApiOperation({
        summary: 'Get DLQ file detail',
        description:
            'Returns detailed information about a specific DLQ file including a preview of its events.',
    })
    @ApiParam({
        name: 'filename',
        description: 'DLQ filename (e.g., dlq-1737610823000.json)',
        example: 'dlq-1737610823000.json',
    })
    @ApiResponse({
        status: 200,
        description: 'DLQ file detail with event preview',
        type: DlqFileDetailResponse,
    })
    @ApiResponse({ status: 404, description: 'DLQ file not found' })
    async getDlqFileDetail(
        @Param('filename') filename: string,
    ): Promise<DlqFileDetailResponse> {
        this.logger.log(`🔍 Getting detail for DLQ file: ${filename}`);
        return this.dlqService.getDlqFileDetail(filename);
    }

    /**
     * Retry a single DLQ file
     */
    @Post('retry')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Retry a single DLQ file',
        description:
            'Reprocess events from a specific DLQ file. Supports two strategies: reinsert directly to ClickHouse or republish to Kafka.',
    })
    @ApiResponse({
        status: 200,
        description: 'Retry result',
        type: DlqRetryResult,
    })
    @ApiResponse({ status: 404, description: 'DLQ file not found' })
    async retryDlqFile(
        @Body() retryDto: RetryDlqFileDto,
    ): Promise<DlqRetryResult> {
        this.logger.log(
            `🔄 Retry requested for DLQ file: ${retryDto.filename} with strategy: ${retryDto.strategy}`,
        );
        return this.dlqService.retryDlqFile(
            retryDto.filename,
            retryDto.strategy,
            retryDto.batchSize || 100,
        );
    }

    /**
     * Retry all pending DLQ files
     */
    @Post('retry-all')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Retry all pending DLQ files',
        description:
            'Reprocess events from all pending DLQ files. Files are processed in order from oldest to newest.',
    })
    @ApiResponse({
        status: 200,
        description: 'Retry results for all files',
        type: DlqRetryAllResponse,
    })
    async retryAllDlqFiles(
        @Body() retryAllDto: RetryAllDlqDto,
    ): Promise<DlqRetryAllResponse> {
        this.logger.log(
            `🔄 Retry ALL requested with strategy: ${retryAllDto.strategy}`,
        );
        return this.dlqService.retryAll(
            retryAllDto.strategy,
            retryAllDto.batchSize || 100,
            retryAllDto.maxFiles || 10,
        );
    }

    /**
     * Delete specific DLQ files
     */
    @Delete()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Delete specific DLQ files',
        description: 'Permanently delete specified DLQ files from disk.',
    })
    @ApiResponse({
        status: 200,
        description: 'Deletion result',
        type: DlqDeleteResponse,
    })
    async deleteDlqFiles(
        @Body() deleteDto: DeleteDlqFilesDto,
    ): Promise<DlqDeleteResponse> {
        this.logger.warn(
            `🗑️ Delete requested for ${deleteDto.filenames.length} DLQ files`,
        );
        return this.dlqService.deleteDlqFiles(deleteDto.filenames);
    }

    /**
     * Purge all archived DLQ files
     */
    @Delete('archived')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Purge archived DLQ files',
        description:
            'Permanently delete all archived (already retried) DLQ files to free disk space.',
    })
    @ApiResponse({
        status: 200,
        description: 'Purge result',
        type: DlqDeleteResponse,
    })
    async purgeArchived(): Promise<DlqDeleteResponse> {
        this.logger.warn('🧹 Purge archived DLQ files requested');
        return this.dlqService.purgeArchived();
    }
}
