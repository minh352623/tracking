import { Controller, Get, Param, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBasicAuth, ApiParam, ApiQuery } from '@nestjs/swagger';
import { TracingService } from '../../common/tracing/tracing.service';

@ApiTags('Tracing')
@ApiBasicAuth('basic-auth')
@Controller('api/v1/tracing')
export class TracingController {
    constructor(private readonly tracingService: TracingService) { }

    /**
     * Get tracing system statistics
     */
    @Get('stats')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get tracing statistics',
        description: 'Returns tracing system status: active spans, completed spans count, and configuration.',
    })
    @ApiResponse({ status: 200, description: 'Tracing statistics' })
    getStats() {
        return this.tracingService.getStats();
    }

    /**
     * Get recent completed spans
     */
    @Get('spans')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get recent spans',
        description: 'Returns the most recent completed spans for debugging. Useful for monitoring event processing.',
    })
    @ApiQuery({
        name: 'limit',
        required: false,
        type: Number,
        description: 'Number of recent spans to return (max 100)',
        example: 20,
    })
    @ApiResponse({ status: 200, description: 'Recent completed spans' })
    getRecentSpans(@Query('limit') limit?: number) {
        const spanLimit = Math.min(limit || 20, 100);
        const spans = this.tracingService.getRecentSpans(spanLimit);

        return {
            count: spans.length,
            spans: spans.map((s) => ({
                traceId: s.traceId,
                spanId: s.spanId,
                parentSpanId: s.parentSpanId,
                operation: s.operationName,
                status: s.status,
                durationMs: s.durationMs,
                startTime: new Date(s.startTime).toISOString(),
                endTime: s.endTime ? new Date(s.endTime).toISOString() : null,
                attributes: s.attributes,
                eventsCount: s.events.length,
            })),
        };
    }

    /**
     * Get active (in-progress) spans
     */
    @Get('spans/active')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get active spans',
        description: 'Returns currently in-progress spans. Useful for detecting stuck or slow operations.',
    })
    @ApiResponse({ status: 200, description: 'Active spans' })
    getActiveSpans() {
        const spans = this.tracingService.getActiveSpans();

        return {
            count: spans.length,
            spans: spans.map((s) => ({
                traceId: s.traceId,
                spanId: s.spanId,
                parentSpanId: s.parentSpanId,
                operation: s.operationName,
                status: s.status,
                runningForMs: Date.now() - s.startTime,
                startTime: new Date(s.startTime).toISOString(),
                attributes: s.attributes,
            })),
        };
    }

    /**
     * Get all spans for a specific trace (end-to-end trace view)
     */
    @Get('traces/:traceId')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Get trace by ID',
        description:
            'Returns all spans for a specific traceId, ordered by start time. ' +
            'This provides the end-to-end view of an event flowing through: ' +
            'HTTP Request → EventsService → Kafka Producer → Kafka Consumer → ClickHouse Insert.',
    })
    @ApiParam({
        name: 'traceId',
        description: 'The trace ID (32 hex characters)',
        example: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
    })
    @ApiResponse({ status: 200, description: 'Trace with all spans' })
    getTraceById(@Param('traceId') traceId: string) {
        const spans = this.tracingService.getSpansByTraceId(traceId);

        if (spans.length === 0) {
            return {
                traceId,
                found: false,
                message: 'No spans found for this traceId. It may have expired from the in-memory buffer.',
                spans: [],
            };
        }

        // Build a timeline view
        const firstSpan = spans[0];
        const lastSpan = spans[spans.length - 1];
        const totalDurationMs = (lastSpan.endTime || Date.now()) - firstSpan.startTime;

        return {
            traceId,
            found: true,
            spanCount: spans.length,
            totalDurationMs,
            startTime: new Date(firstSpan.startTime).toISOString(),
            endTime: lastSpan.endTime ? new Date(lastSpan.endTime).toISOString() : 'in-progress',
            timeline: spans.map((s) => ({
                spanId: s.spanId,
                parentSpanId: s.parentSpanId,
                operation: s.operationName,
                service: s.serviceName,
                status: s.status,
                durationMs: s.durationMs,
                startTime: new Date(s.startTime).toISOString(),
                endTime: s.endTime ? new Date(s.endTime).toISOString() : 'in-progress',
                offsetMs: s.startTime - firstSpan.startTime,
                attributes: s.attributes,
                events: s.events.map((e) => ({
                    name: e.name,
                    timestamp: new Date(e.timestamp).toISOString(),
                    offsetMs: e.timestamp - firstSpan.startTime,
                    attributes: e.attributes,
                })),
            })),
        };
    }
}
