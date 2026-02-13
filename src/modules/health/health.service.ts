import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { ClickHouseService } from '../../config/clickhouse.config';
import { EventsProducer } from '../events/events.producer';

export interface DependencyStatus {
    status: 'up' | 'down';
    responseTimeMs?: number;
    error?: string;
}

export interface HealthCheckResult {
    status: 'ok' | 'degraded';
    timestamp: string;
    uptime: number;
    dependencies: {
        clickhouse: DependencyStatus;
        kafka: DependencyStatus;
        mongodb: DependencyStatus;
    };
}

@Injectable()
export class HealthService {
    private readonly logger = new Logger(HealthService.name);

    constructor(
        private readonly clickhouseService: ClickHouseService,
        private readonly eventsProducer: EventsProducer,
        @InjectConnection() private readonly mongoConnection: Connection,
    ) { }

    async checkAll(): Promise<HealthCheckResult> {
        const [clickhouse, kafka, mongodb] = await Promise.all([
            this.checkClickHouse(),
            this.checkKafka(),
            this.checkMongoDB(),
        ]);

        const allUp = clickhouse.status === 'up'
            && kafka.status === 'up'
            && mongodb.status === 'up';

        return {
            status: allUp ? 'ok' : 'degraded',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
            dependencies: {
                clickhouse,
                kafka,
                mongodb,
            },
        };
    }

    private async checkClickHouse(): Promise<DependencyStatus> {
        const start = Date.now();
        try {
            const isAlive = await this.clickhouseService.ping();
            return {
                status: isAlive ? 'up' : 'down',
                responseTimeMs: Date.now() - start,
            };
        } catch (error) {
            this.logger.warn(`ClickHouse health check failed: ${error.message}`);
            return {
                status: 'down',
                responseTimeMs: Date.now() - start,
                error: error.message,
            };
        }
    }

    private async checkKafka(): Promise<DependencyStatus> {
        const start = Date.now();
        try {
            const isConnected = this.eventsProducer.isProducerConnected();
            return {
                status: isConnected ? 'up' : 'down',
                responseTimeMs: Date.now() - start,
                ...(!isConnected && { error: 'Producer is not connected' }),
            };
        } catch (error) {
            this.logger.warn(`Kafka health check failed: ${error.message}`);
            return {
                status: 'down',
                responseTimeMs: Date.now() - start,
                error: error.message,
            };
        }
    }

    private async checkMongoDB(): Promise<DependencyStatus> {
        const start = Date.now();
        try {
            // readyState: 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
            const isConnected = this.mongoConnection.readyState === 1;
            return {
                status: isConnected ? 'up' : 'down',
                responseTimeMs: Date.now() - start,
                ...(!isConnected && { error: `Connection state: ${this.mongoConnection.readyState}` }),
            };
        } catch (error) {
            this.logger.warn(`MongoDB health check failed: ${error.message}`);
            return {
                status: 'down',
                responseTimeMs: Date.now() - start,
                error: error.message,
            };
        }
    }
}
