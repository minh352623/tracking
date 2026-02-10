import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { MongooseModule } from '@nestjs/mongoose';
import { EventsModule } from './modules/events/events.module';
import { SessionsModule } from './modules/sessions/sessions.module';
import { AverageWatchTimeModule } from './modules/average-watch-time/average-watch-time.module';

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
        const uri = configService.get<string>('MONGO_URL');
        console.log('🔍 MongoDB URI:', uri ? 'Found' : 'NOT FOUND (undefined)');
        return {
          uri,
          dbName: 'analytics-watch-time',
        };
      },
      inject: [ConfigService],
    }),
    ScheduleModule.forRoot(),
    EventsModule,
    SessionsModule,
    AverageWatchTimeModule,
  ],
})
export class AppModule {}

