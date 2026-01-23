import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer, ProducerRecord, RecordMetadata } from 'kafkajs';

@Injectable()
export class EventsProducer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsProducer.name);
  private kafka: Kafka;
  private producer: Producer;
  private isConnected = false;
  private reconnectAttempts = 0;
  private readonly MAX_RECONNECT_ATTEMPTS: number;

  constructor(private configService: ConfigService) {
    const brokers = this.configService.get<string>('KAFKA_BROKER', 'localhost:9092').split(',');
    const clientId = this.configService.get<string>('KAFKA_CLIENT_ID', 'video-recommendation-service');

    this.MAX_RECONNECT_ATTEMPTS = parseInt(this.configService.get<string>('KAFKA_MAX_RETRIES', '5'));

    this.kafka = new Kafka({
      clientId,
      brokers,
      retry: {
        initialRetryTime: 100,
        retries: 8,
        multiplier: 2,
        maxRetryTime: 30000,
      },
      connectionTimeout: parseInt(this.configService.get<string>('KAFKA_CONNECTION_TIMEOUT', '10000')),
      requestTimeout: parseInt(this.configService.get<string>('KAFKA_REQUEST_TIMEOUT', '30000')),
    });

    this.producer = this.kafka.producer({
      allowAutoTopicCreation: this.configService.get<string>('KAFKA_ALLOW_AUTO_TOPIC_CREATION', 'false') === 'true',
      transactionTimeout: 30000,
      maxInFlightRequests: 5,
      idempotent: true, // ✅ Prevent duplicates on retry
    });
  }

  async onModuleInit() {
    await this.connectWithRetry();
    this.setupEventHandlers();
  }

  /**
   * ✅ FIX #1: Auto-reconnection với exponential backoff
   */
  private async connectWithRetry(): Promise<void> {
    const baseDelay = 1000; // 1 second

    while (this.reconnectAttempts < this.MAX_RECONNECT_ATTEMPTS) {
      try {
        await this.producer.connect();
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.logger.log('✅ Kafka producer connected successfully');
        return;
      } catch (error) {
        this.reconnectAttempts++;
        const delay = Math.min(baseDelay * Math.pow(2, this.reconnectAttempts), 30000);
        
        this.logger.warn(
          `Failed to connect Kafka producer (attempt ${this.reconnectAttempts}/${this.MAX_RECONNECT_ATTEMPTS}): ${error.message}`
        );

        if (this.reconnectAttempts >= this.MAX_RECONNECT_ATTEMPTS) {
          this.logger.error('❌ Max retries reached. Producer will not be available.');
          this.isConnected = false;
          // Don't throw - allow app to start without Kafka
          return;
        }

        this.logger.log(`⏳ Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  /**
   * ✅ FIX #1: Event handlers for auto-reconnection
   */
  private setupEventHandlers(): void {
    this.producer.on(this.producer.events.DISCONNECT, async () => {
      this.logger.warn('⚠️ Kafka producer disconnected. Attempting to reconnect...');
      this.isConnected = false;
      this.reconnectAttempts = 0;
      await this.connectWithRetry();
    });

    this.producer.on(this.producer.events.CONNECT, () => {
      this.logger.log('✅ Kafka producer reconnected');
      this.isConnected = true;
    });

    this.producer.on(this.producer.events.REQUEST_TIMEOUT, (payload) => {
      this.logger.error(`⏱️ Kafka request timeout: ${JSON.stringify(payload)}`);
    });
  }

  async onModuleDestroy() {
    try {
      await this.producer.disconnect();
      this.isConnected = false;
      this.logger.log('Kafka producer disconnected');
    } catch (error) {
      this.logger.error(`Error disconnecting Kafka producer: ${error.message}`);
    }
  }

  async sendEvent(topic: string, message: any, key?: string): Promise<RecordMetadata[]> {
    if (!this.isConnected) {
      throw new Error('Kafka producer is not connected. Event cannot be sent.');
    }

    try {
      const messageKey = key || (message.user_id && message.video_id ? `${message.user_id}:${message.video_id}` : message.user_id || null);
      
      const result = await this.producer.send({
        topic,
        messages: [
          {
            key: messageKey,
            value: JSON.stringify(message),
            timestamp: Date.now().toString(),
            headers: {
              'content-type': 'application/json',
              'event-type': message.event_type || 'unknown',
              'producer-id': this.configService.get<string>('KAFKA_CLIENT_ID'),
            },
          },
        ],
        timeout: parseInt(this.configService.get<string>('KAFKA_REQUEST_TIMEOUT', '30000')),
      });

      this.logger.debug(`Event sent to topic ${topic}: ${message.event_id || 'unknown'}`);
      return result;
    } catch (error) {
      this.logger.error(`Failed to send event to ${topic}: ${error.message}`);
      throw error;
    }
  }

  async sendBatch(topic: string, messages: any[]): Promise<RecordMetadata[]> {
    if (!this.isConnected) {
      throw new Error('Kafka producer is not connected');
    }

    if (messages.length === 0) {
      this.logger.warn('Attempted to send empty batch');
      return [];
    }

    try {
      const kafkaMessages = messages.map((msg) => ({
        key: msg.user_id && msg.video_id ? `${msg.user_id}:${msg.video_id}` : msg.user_id || null,
        value: JSON.stringify(msg),
        timestamp: Date.now().toString(),
        headers: {
          'content-type': 'application/json',
          'event-type': msg.event_type || 'unknown',
        },
      }));

      const result = await this.producer.send({
        topic,
        messages: kafkaMessages,
        timeout: parseInt(this.configService.get<string>('KAFKA_REQUEST_TIMEOUT', '30000')),
      });

      this.logger.log(`Batch of ${messages.length} events sent to topic ${topic}`);
      return result;
    } catch (error) {
      this.logger.error(`Failed to send batch to ${topic}: ${error.message}`);
      throw error;
    }
  }

  async sendWithTransaction(topic: string, messages: any[]): Promise<void> {
    if (!this.isConnected) {
      throw new Error('Kafka producer is not connected');
    }

    const transaction = await this.producer.transaction();

    try {
      await transaction.send({
        topic,
        messages: messages.map((msg) => ({
          key: msg.user_id && msg.video_id ? `${msg.user_id}:${msg.video_id}` : msg.user_id || null,
          value: JSON.stringify(msg),
        })),
      });

      await transaction.commit();
      this.logger.log(`Transaction committed: ${messages.length} messages to ${topic}`);
    } catch (error) {
      await transaction.abort();
      this.logger.error(`Transaction aborted: ${error.message}`);
      throw error;
    }
  }

  isProducerConnected(): boolean {
    return this.isConnected;
  }
}
