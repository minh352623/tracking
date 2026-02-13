import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TracingService } from './tracing.service';
import { TracingMiddleware } from './tracing.middleware';
import { TracingInterceptor } from './tracing.interceptor';

/**
 * Global tracing module.
 * Provides TracingService and TracingInterceptor globally.
 * Applies TracingMiddleware to all HTTP routes.
 */
@Global()
@Module({
    imports: [ConfigModule],
    providers: [TracingService, TracingInterceptor],
    exports: [TracingService, TracingInterceptor],
})
export class TracingModule implements NestModule {
    configure(consumer: MiddlewareConsumer) {
        consumer.apply(TracingMiddleware).forRoutes('*');
    }
}
