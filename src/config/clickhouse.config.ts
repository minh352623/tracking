import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, ClickHouseClient } from '@clickhouse/client';

@Injectable()
export class ClickHouseService implements OnModuleInit {
  private readonly logger = new Logger(ClickHouseService.name);
  private client: ClickHouseClient;

  constructor(private configService: ConfigService) {
    this.initializeClient();
  }

  private initializeClient() {
    const host = this.configService.get<string>('CLICKHOUSE_HOST', 'localhost');
    const port = this.configService.get<number>('CLICKHOUSE_PORT', 8123);
    const database = this.configService.get<string>('CLICKHOUSE_DB', 'observability');
    const username = this.configService.get<string>('CLICKHOUSE_USER', 'default');
    const password = this.configService.get<string>('CLICKHOUSE_PASSWORD', 'test');
    const protocol = this.configService.get<string>('CLICKHOUSE_PROTOCOL', 'http');

    // Debug: Log environment variables
    console.log('🔍 ClickHouse Config Debug:');
    console.log('  CLICKHOUSE_HOST from env:', process.env.CLICKHOUSE_HOST);
    console.log('  CLICKHOUSE_HOST resolved:', host);
    console.log('  CLICKHOUSE_PORT resolved:', port);
    console.log('  CLICKHOUSE_DB resolved:', database);
    console.log('  CLICKHOUSE_PROTOCOL resolved:', protocol);

    const url = `${protocol}://${host}:${port}`;

    this.client = createClient({
      host: url,
      database,
      username,
      password,
      compression: {
        request: true,
        response: true,
      },
      clickhouse_settings: {
        // Disable async insert for immediate visibility
        async_insert: 0,
        // wait_for_async_insert: 1,
      },
    });

    this.logger.log(`ClickHouse client initialized for ${url}/${database}`);
  }

  async onModuleInit() {
    // Don't block app startup - ping in background
    this.ping().catch((error) => {
      this.logger.warn(`ClickHouse initial ping failed: ${error.message}`);
      this.logger.warn('App will continue, but ClickHouse operations may fail');
    });
  }

  async ping(): Promise<boolean> {
    try {
      // Add timeout to prevent hanging
      const pingPromise = this.client.ping();
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Ping timeout after 5s')), 5000)
      );

      const result = await Promise.race([pingPromise, timeoutPromise]) as any;

      if (result.success) {
        this.logger.log('✅ ClickHouse connection successful');
        return true;
      }
      return false;
    } catch (error) {
      this.logger.error(`❌ ClickHouse ping failed: ${error.message}`);
      // Don't throw - let app continue
      return false;
    }
  }

  async query<T = any>(sql: string, params?: Record<string, any>): Promise<T[]> {
    try {
      const resultSet = await this.client.query({
        query: sql,
        format: 'JSONEachRow',
        query_params: params,
      });

      const data = await resultSet.json<T>();
      return data as T[];
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`ClickHouse query failed: ${errorMessage}`);

      // Log extra details if available (ClickHouse client errors often have detailed properties)
      if (error && typeof error === 'object') {
        try {
          this.logger.error(`Error details: ${JSON.stringify(error)}`);
        } catch (e) {
          this.logger.error(`Could not stringify error: ${e.message}`);
        }
      }

      if (error.stack) {
        this.logger.error(`Stack trace: ${error.stack}`);
      }

      throw error;
    }
  }

  async insert(table: string, values: any[]): Promise<void> {
    try {
      if (values.length === 0) {
        this.logger.warn('Attempted to insert empty array');
        return;
      }

      await this.client.insert({
        table,
        values,
        format: 'JSONEachRow',
      });

      this.logger.debug(`Inserted ${values.length} rows into ${table}`);
    } catch (error) {
      this.logger.error(`ClickHouse insert failed: ${error.message}`);
      throw error;
    }
  }

  async execute(sql: string): Promise<void> {
    try {
      await this.client.exec({ query: sql });
      this.logger.debug(`Executed: ${sql.substring(0, 100)}...`);
    } catch (error) {
      this.logger.error(`ClickHouse execute failed: ${error.message}`);
      throw error;
    }
  }

  getClient(): ClickHouseClient {
    return this.client;
  }

  async close(): Promise<void> {
    await this.client.close();
    this.logger.log('ClickHouse connection closed');
  }
}
