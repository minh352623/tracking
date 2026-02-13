import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { TracingService, X_TRACE_ID, X_SPAN_ID } from './tracing.service';

/**
 * Extend Express Request to include trace context.
 */
export interface TracedRequest extends Request {
    traceId?: string;
    spanId?: string;
    parentSpanId?: string;
}

/**
 * Middleware that injects TraceID into every incoming HTTP request.
 * If the request already contains a trace header (from upstream service),
 * it will be propagated. Otherwise, a new trace is generated.
 */
@Injectable()
export class TracingMiddleware implements NestMiddleware {
    private readonly logger = new Logger(TracingMiddleware.name);

    constructor(private readonly tracingService: TracingService) { }

    use(req: TracedRequest, res: Response, next: NextFunction): void {
        // Extract existing trace context from incoming headers
        const existingContext = this.tracingService.extractFromHeaders(
            req.headers as Record<string, string | string[]>,
        );

        let traceId: string;
        let parentSpanId: string | undefined;

        if (existingContext) {
            // Propagate existing trace from upstream
            traceId = existingContext.traceId;
            parentSpanId = existingContext.spanId;
        } else {
            // Generate a new trace for this request
            traceId = this.tracingService.generateTraceId();
        }

        const spanId = this.tracingService.generateSpanId();

        // Attach trace context to request object (accessible in controllers/services)
        req.traceId = traceId;
        req.spanId = spanId;
        req.parentSpanId = parentSpanId;

        // Set trace headers on the response (for client correlation)
        res.setHeader(X_TRACE_ID, traceId);
        res.setHeader(X_SPAN_ID, spanId);

        // Record request start time
        const startTime = Date.now();

        // Log incoming request with trace context
        this.logger.log(
            `[TRACE:${traceId}] ➡️ ${req.method} ${req.originalUrl} span=${spanId}`,
        );

        // Hook into response finish to log completion
        res.on('finish', () => {
            const durationMs = Date.now() - startTime;
            const statusCode = res.statusCode;
            const statusIcon = statusCode >= 400 ? '❌' : '✅';

            this.logger.log(
                `[TRACE:${traceId}] ${statusIcon} ${req.method} ${req.originalUrl} status=${statusCode} duration=${durationMs}ms`,
            );
        });

        next();
    }
}
