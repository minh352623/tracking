import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * Represents a single span within a trace.
 * A span tracks the execution of a specific operation.
 */
export interface Span {
    traceId: string;
    spanId: string;
    parentSpanId?: string;
    operationName: string;
    serviceName: string;
    startTime: number;
    endTime?: number;
    durationMs?: number;
    status: 'OK' | 'ERROR' | 'IN_PROGRESS';
    attributes: Record<string, string | number | boolean>;
    events: SpanEvent[];
}

export interface SpanEvent {
    name: string;
    timestamp: number;
    attributes?: Record<string, string | number | boolean>;
}

/**
 * Context propagation headers used across services and Kafka messages.
 */
export interface TraceContext {
    traceId: string;
    spanId: string;
    parentSpanId?: string;
    sampled: boolean;
}

// W3C Trace Context header name
export const TRACE_HEADER = 'traceparent';
export const TRACE_STATE_HEADER = 'tracestate';
// Custom header for simplified trace propagation
export const X_TRACE_ID = 'x-trace-id';
export const X_SPAN_ID = 'x-span-id';
export const X_PARENT_SPAN_ID = 'x-parent-span-id';

@Injectable()
export class TracingService {
    private readonly logger = new Logger(TracingService.name);
    private readonly serviceName: string;
    private readonly activeSpans = new Map<string, Span>();
    private readonly completedSpans: Span[] = [];
    private readonly MAX_COMPLETED_SPANS = 1000;
    private readonly tracingEnabled: boolean;

    constructor(private readonly configService: ConfigService) {
        this.serviceName = this.configService.get<string>(
            'TRACING_SERVICE_NAME',
            'video-tracking-service',
        );
        this.tracingEnabled =
            this.configService.get<string>('TRACING_ENABLED', 'true') === 'true';
    }

    /**
     * Generate a new unique Trace ID (W3C format: 32 hex chars)
     */
    generateTraceId(): string {
        return crypto.randomBytes(16).toString('hex');
    }

    /**
     * Generate a new Span ID (W3C format: 16 hex chars)
     */
    generateSpanId(): string {
        return crypto.randomBytes(8).toString('hex');
    }

    /**
     * Start a new root span (beginning of a new trace)
     */
    startTrace(operationName: string, attributes?: Record<string, string | number | boolean>): Span {
        const traceId = this.generateTraceId();
        return this.startSpan(traceId, operationName, undefined, attributes);
    }

    /**
     * Start a new child span within an existing trace
     */
    startSpan(
        traceId: string,
        operationName: string,
        parentSpanId?: string,
        attributes?: Record<string, string | number | boolean>,
    ): Span {
        if (!this.tracingEnabled) {
            return this.createNoopSpan(traceId, operationName);
        }

        const span: Span = {
            traceId,
            spanId: this.generateSpanId(),
            parentSpanId,
            operationName,
            serviceName: this.serviceName,
            startTime: Date.now(),
            status: 'IN_PROGRESS',
            attributes: {
                ...attributes,
                'service.name': this.serviceName,
            },
            events: [],
        };

        this.activeSpans.set(span.spanId, span);

        this.logger.debug(
            `[TRACE] ▶ START span=${span.spanId} trace=${traceId} op=${operationName}`,
        );

        return span;
    }

    /**
     * End a span and calculate duration
     */
    endSpan(span: Span, status: 'OK' | 'ERROR' = 'OK', errorMessage?: string): void {
        if (!this.tracingEnabled) return;

        span.endTime = Date.now();
        span.durationMs = span.endTime - span.startTime;
        span.status = status;

        if (errorMessage) {
            span.attributes['error.message'] = errorMessage;
            this.addSpanEvent(span, 'error', { message: errorMessage });
        }

        this.activeSpans.delete(span.spanId);

        // Store completed span
        this.completedSpans.push(span);
        if (this.completedSpans.length > this.MAX_COMPLETED_SPANS) {
            this.completedSpans.shift();
        }

        const statusIcon = status === 'OK' ? '✅' : '❌';
        this.logger.debug(
            `[TRACE] ${statusIcon} END span=${span.spanId} trace=${span.traceId} op=${span.operationName} duration=${span.durationMs}ms`,
        );
    }

    /**
     * Add an event to a span (e.g., log an important occurrence)
     */
    addSpanEvent(
        span: Span,
        name: string,
        attributes?: Record<string, string | number | boolean>,
    ): void {
        if (!this.tracingEnabled) return;

        span.events.push({
            name,
            timestamp: Date.now(),
            attributes,
        });
    }

    /**
     * Add attributes to a span
     */
    addSpanAttributes(span: Span, attributes: Record<string, string | number | boolean>): void {
        if (!this.tracingEnabled) return;
        Object.assign(span.attributes, attributes);
    }

    /**
     * Create W3C Trace Context traceparent header value
     * Format: version-traceId-spanId-traceFlags
     */
    createTraceparent(traceId: string, spanId: string, sampled = true): string {
        const flags = sampled ? '01' : '00';
        return `00-${traceId}-${spanId}-${flags}`;
    }

    /**
     * Parse W3C Trace Context traceparent header
     */
    parseTraceparent(traceparent: string): TraceContext | null {
        if (!traceparent) return null;

        const parts = traceparent.split('-');
        if (parts.length !== 4) return null;

        return {
            traceId: parts[1],
            spanId: parts[2],
            sampled: parts[3] === '01',
        };
    }

    /**
     * Extract TraceContext from HTTP headers
     */
    extractFromHeaders(headers: Record<string, string | string[]>): TraceContext | null {
        // Try W3C traceparent first
        const traceparent = this.getHeader(headers, TRACE_HEADER);
        if (traceparent) {
            return this.parseTraceparent(traceparent);
        }

        // Fallback to custom headers
        const traceId = this.getHeader(headers, X_TRACE_ID);
        if (traceId) {
            return {
                traceId,
                spanId: this.getHeader(headers, X_SPAN_ID) || this.generateSpanId(),
                parentSpanId: this.getHeader(headers, X_PARENT_SPAN_ID),
                sampled: true,
            };
        }

        return null;
    }

    /**
     * Extract TraceContext from Kafka message headers
     */
    extractFromKafkaHeaders(headers?: Record<string, Buffer | string | undefined>): TraceContext | null {
        if (!headers) return null;

        const traceId = this.bufferToString(headers[X_TRACE_ID]);
        if (traceId) {
            return {
                traceId,
                spanId: this.bufferToString(headers[X_SPAN_ID]) || this.generateSpanId(),
                parentSpanId: this.bufferToString(headers[X_PARENT_SPAN_ID]),
                sampled: true,
            };
        }

        // Try W3C traceparent
        const traceparent = this.bufferToString(headers[TRACE_HEADER]);
        if (traceparent) {
            return this.parseTraceparent(traceparent);
        }

        return null;
    }

    /**
     * Inject TraceContext into Kafka message headers
     */
    injectToKafkaHeaders(
        span: Span,
        existingHeaders?: Record<string, string>,
    ): Record<string, string> {
        const headers = { ...existingHeaders };

        headers[X_TRACE_ID] = span.traceId;
        headers[X_SPAN_ID] = span.spanId;
        if (span.parentSpanId) {
            headers[X_PARENT_SPAN_ID] = span.parentSpanId;
        }
        headers[TRACE_HEADER] = this.createTraceparent(span.traceId, span.spanId);

        return headers;
    }

    /**
     * Create structured log entry with trace context
     */
    createTracedLog(
        span: Span,
        message: string,
        extra?: Record<string, any>,
    ): Record<string, any> {
        return {
            timestamp: new Date().toISOString(),
            traceId: span.traceId,
            spanId: span.spanId,
            parentSpanId: span.parentSpanId,
            service: this.serviceName,
            operation: span.operationName,
            message,
            durationMs: span.durationMs,
            ...extra,
        };
    }

    /**
     * Get all active spans (for debugging)
     */
    getActiveSpans(): Span[] {
        return Array.from(this.activeSpans.values());
    }

    /**
     * Get recent completed spans (for diagnostic API)
     */
    getRecentSpans(limit = 50): Span[] {
        return this.completedSpans.slice(-limit);
    }

    /**
     * Get spans by traceId (for end-to-end trace visualization)
     */
    getSpansByTraceId(traceId: string): Span[] {
        const active = Array.from(this.activeSpans.values()).filter(
            (s) => s.traceId === traceId,
        );
        const completed = this.completedSpans.filter(
            (s) => s.traceId === traceId,
        );
        return [...active, ...completed].sort((a, b) => a.startTime - b.startTime);
    }

    /**
     * Get tracing statistics
     */
    getStats(): {
        activeSpans: number;
        completedSpans: number;
        tracingEnabled: boolean;
        serviceName: string;
    } {
        return {
            activeSpans: this.activeSpans.size,
            completedSpans: this.completedSpans.length,
            tracingEnabled: this.tracingEnabled,
            serviceName: this.serviceName,
        };
    }

    // ==================== Private Helpers ====================

    private getHeader(headers: Record<string, any>, key: string): string | null {
        const value = headers[key] || headers[key.toLowerCase()];
        if (!value) return null;
        return Array.isArray(value) ? value[0] : value;
    }

    private bufferToString(value: Buffer | string | undefined): string | null {
        if (!value) return null;
        if (Buffer.isBuffer(value)) return value.toString('utf-8');
        return value;
    }

    private createNoopSpan(traceId: string, operationName: string): Span {
        return {
            traceId: traceId || 'noop',
            spanId: 'noop',
            operationName,
            serviceName: this.serviceName,
            startTime: Date.now(),
            status: 'OK',
            attributes: {},
            events: [],
        };
    }
}
