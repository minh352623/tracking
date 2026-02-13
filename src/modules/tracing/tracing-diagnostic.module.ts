import { Module } from '@nestjs/common';
import { TracingController } from './tracing.controller';

/**
 * Module for tracing diagnostic API endpoints.
 * TracingService is already provided globally by TracingModule.
 */
@Module({
    controllers: [TracingController],
})
export class TracingDiagnosticModule { }
