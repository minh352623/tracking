import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer, ProducerRecord, RecordMetadata } from 'kafkajs';

@Injectable()
export class EventsProducer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsProducer.name);
  private kafka: Kafka;
  private producer: Producer;
  private isConnected = false;

  constructor(private configService: ConfigService) {
    const brokers = this.configService.get<string>('KAFKA_BROKER', 'localhost:9092').split(',');
    const clientId = this.configService.get<string>('KAFKA_CLIENT_ID', 'video-recommendation-service');

    this.kafka = new Kafka({
      clientId,
      brokers,
      retry: {
        initialRetryTime: 100,
        retries: 8,
      },
    });

    this.producer = this.kafka.producer({
      allowAutoTopicCreation: true,
      transactionTimeout: 30000,
    });
  }

  async onModuleInit() {
    try {
      await this.producer.connect();
      this.isConnected = true;
      this.logger.log('Kafka producer connected successfully');
    } catch (error) {
      this.logger.error(`Failed to connect Kafka producer: ${error.message}`);
      throw error;
    }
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
      throw new Error('Kafka producer is not connected');
    }

    try {
      // Use user_id + video_id as key to ensure same user-video events go to same partition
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
            },
          },
        ],
      });

      this.logger.debug(`Event sent to topic ${topic}: ${message.event_id || 'unknown'} with key: ${messageKey}`);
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
        // Use user_id + video_id as key for partition routing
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
          // Use user_id + video_id as key for partition routing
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
