import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { MongooseModule } from '@nestjs/mongoose';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { EventsModule } from './modules/events/events.module';
import { SessionsModule } from './modules/sessions/sessions.module';
import { AverageWatchTimeModule } from './modules/average-watch-time/average-watch-time.module';
import { HealthModule } from './modules/health/health.module';
import { DlqModule } from './modules/dlq/dlq.module';
import { TracingModule } from './common/tracing/tracing.module';
import { TracingDiagnosticModule } from './modules/tracing/tracing-diagnostic.module';
import { TracingInterceptor } from './common/tracing/tracing.interceptor';
import { ViewCalculationModule } from './modules/view-calculation/view-calculation.module';
import { BasicAuthGuard } from './common/guards/basic-auth.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      expandVariables: true,
      cache: false, // Disable cache during development
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const uri = configService.get<string>('MONGO_URI');
        const dbName = configService.get<string>('MONGO_DB_NAME');
        if (!uri) {
          throw new Error('MONGO_URL is not defined');
        }
        if (!dbName) {
          throw new Error('MONGO_DB_NAME is not defined');
        }
        console.log('🔍 MongoDB URI:', uri ? 'Found' : 'NOT FOUND (undefined)');
        return {
          uri,
          dbName,
        };
      },
      inject: [ConfigService],
    }),
    ScheduleModule.forRoot(),
    TracingModule,
    EventsModule,
    SessionsModule,
    AverageWatchTimeModule,
    HealthModule,
    DlqModule,
    TracingDiagnosticModule,
    ViewCalculationModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: BasicAuthGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TracingInterceptor,
    },
  ],
})
export class AppModule { }
