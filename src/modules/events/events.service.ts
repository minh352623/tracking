import { Injectable, Logger } from '@nestjs/common';
import { EventsProducer } from './events.producer';
import { TrackEventDto } from './dto/track-event.dto';
import { TracingService, Span } from '../../common/tracing/tracing.service';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  private readonly TOPIC_VIDEO_EVENTS: string;

  constructor(
    private readonly eventsProducer: EventsProducer,
    private readonly tracingService: TracingService,
  ) {
    this.TOPIC_VIDEO_EVENTS = process.env.KAFKA_TOPIC_VIDEO_EVENTS || 'video-events';
  }

  async publishEvent(event: TrackEventDto, traceId?: string): Promise<void> {
    const currentTraceId = traceId || this.tracingService.generateTraceId();

    const span: Span = this.tracingService.startSpan(
      currentTraceId,
      'events.publish',
      undefined,
      {
        'event.id': event.event_id,
        'event.type': event.event_type,
        'event.user_id': event.user_id,
        'event.video_id': event.video_id,
      },
    );

    try {
      await this.eventsProducer.sendEvent(
        this.TOPIC_VIDEO_EVENTS,
        event,
        event.user_id + '' + event.video_id,
        currentTraceId,
      );

      this.tracingService.endSpan(span, 'OK');
      this.logger.log(
        `[TRACE:${currentTraceId}] Event ${event.event_id} published successfully`,
      );
    } catch (error) {
      this.tracingService.endSpan(span, 'ERROR', error.message);
      this.logger.error(
        `[TRACE:${currentTraceId}] Failed to publish event ${event.event_id}: ${error.message}`,
      );
      throw error;
    }
  }

  async publishBatchEvents(events: TrackEventDto[], traceId?: string): Promise<void> {
    const currentTraceId = traceId || this.tracingService.generateTraceId();

    const span: Span = this.tracingService.startSpan(
      currentTraceId,
      'events.publish_batch',
      undefined,
      {
        'batch.size': events.length,
      },
    );

    try {
      if (events.length === 0) {
        this.logger.warn(`[TRACE:${currentTraceId}] Attempted to publish empty batch`);
        this.tracingService.endSpan(span, 'OK');
        return;
      }

      await this.eventsProducer.sendBatch(
        this.TOPIC_VIDEO_EVENTS,
        events,
        currentTraceId,
      );

      this.tracingService.endSpan(span, 'OK');
      this.logger.log(
        `[TRACE:${currentTraceId}] Batch of ${events.length} events published successfully`,
      );
    } catch (error) {
      this.tracingService.endSpan(span, 'ERROR', error.message);
      this.logger.error(
        `[TRACE:${currentTraceId}] Failed to publish batch events: ${error.message}`,
      );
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
