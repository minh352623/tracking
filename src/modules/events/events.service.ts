import { Injectable, Logger } from '@nestjs/common';
import { EventsProducer } from './events.producer';
import { TrackEventDto } from './dto/track-event.dto';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private readonly TOPIC_VIDEO_EVENTS: string;

  constructor(private readonly eventsProducer: EventsProducer) {
    this.TOPIC_VIDEO_EVENTS = process.env.KAFKA_TOPIC_VIDEO_EVENTS || 'video-events';
  }

  async publishEvent(event: TrackEventDto): Promise<void> {
    try {
      await this.eventsProducer.sendEvent(this.TOPIC_VIDEO_EVENTS, event, event.user_id + '' + event.video_id);
      this.logger.log(`Event ${event.event_id} published successfully`);
    } catch (error) {
      this.logger.error(`Failed to publish event ${event.event_id}: ${error.message}`);
      throw error;
    }
  }

  async publishBatchEvents(events: TrackEventDto[]): Promise<void> {
    try {
      if (events.length === 0) {
        this.logger.warn('Attempted to publish empty batch');
        return;
      }

      await this.eventsProducer.sendBatch(this.TOPIC_VIDEO_EVENTS, events);
      this.logger.log(`Batch of ${events.length} events published successfully`);
    } catch (error) {
      this.logger.error(`Failed to publish batch events: ${error.message}`);
      throw error;
    }
  }

  async getEventStats(): Promise<{
    producer_connected: boolean;
    topic: string;
  }> {
    return {
      producer_connected: this.eventsProducer.isProducerConnected(),
      topic: this.TOPIC_VIDEO_EVENTS,
    };
  }
}
