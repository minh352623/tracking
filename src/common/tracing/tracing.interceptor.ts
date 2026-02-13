import {
    Injectable,
    NestInterceptor,
    ExecutionContext,
    CallHandler,
    Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { TracingService, Span } from './tracing.service';
import { TracedRequest } from './tracing.middleware';

/**
 * NestJS Interceptor that automatically creates spans for controller methods.
 * It wraps each handler execution with a span, recording duration, status, and errors.
 */
@Injectable()
export class TracingInterceptor implements NestInterceptor {
    private readonly logger = new Logger(TracingInterceptor.name);

    constructor(private readonly tracingService: TracingService) { }

    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
        const request = context.switchToHttp().getRequest<TracedRequest>();
        const handler = context.getHandler().name;
        const controller = context.getClass().name;
        const operationName = `${controller}.${handler}`;

        // Use trace context from middleware
        const traceId = request.traceId || this.tracingService.generateTraceId();
        const parentSpanId = request.spanId;

        // Start a span for this controller handler
        const span: Span = this.tracingService.startSpan(
            traceId,
            operationName,
            parentSpanId,
            {
                'http.method': request.method,
                'http.url': request.originalUrl,
                'http.route': request.route?.path || request.path,
                'controller': controller,
                'handler': handler,
            },
        );

        return next.handle().pipe(
            tap((response) => {
                const httpResponse = context.switchToHttp().getResponse();
                this.tracingService.addSpanAttributes(span, {
                    'http.status_code': httpResponse.statusCode,
                });

                // Add trace info to response if it's an object
                if (response && typeof response === 'object') {
                    response._trace = {
                        traceId: span.traceId,
                        spanId: span.spanId,
                    };
                }

                this.tracingService.endSpan(span, 'OK');
            }),
            catchError((error) => {
                this.tracingService.addSpanAttributes(span, {
                    'error.type': error.constructor?.name || 'Error',
                    'http.status_code': error.status || 500,
                });

                this.tracingService.endSpan(span, 'ERROR', error.message);
                throw error;
            }),
        );
    }
}
