import { IsString, IsEnum, IsNumber, IsUUID, IsOptional, IsDateString, Min, Max, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';



export enum EventType {
  VIEW_START = 'view_start',
  VIEW_END = 'view_end',
  SCROLL_PASS = 'scroll_pass',
  LIKE = 'like',
  COMMENT = 'comment',
  SHARE = 'share',
  FOLLOW_CREATOR = 'follow_creator',
  SAVE = 'save',
  REPORT = 'report',
}

export enum DeviceType {
  IOS = 'ios',
  ANDROID = 'android',
  WEB = 'web',
}

export enum NetworkType {
  WIFI = 'wifi',
  FOUR_G = '4g',
  FIVE_G = '5g',
  OTHER = 'other',
}

export class TrackEventDto {
  @ApiProperty({
    description: 'Unique event identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID(4)
  event_id: string;

  @ApiProperty({
    description: 'User identifier',
    example: 'user_123',
  })
  @IsString()
  user_id: string;

  @ApiProperty({
    description: 'Video identifier',
    example: 'video_456',
  })
  @IsString()
  video_id: string;

  @ApiProperty({
    description: 'Session identifier',
    example: 'session_789',
  })
  @IsString()
  session_id: string;

  @ApiProperty({
    description: 'Type of event',
    enum: EventType,
    example: EventType.VIEW_START,
  })
  @IsEnum(EventType)
  event_type: EventType;

  @ApiProperty({
    description: 'Position in feed (0-based index)',
    example: 5,
  })
  @IsNumber()
  @Min(0)
  position_index: number;

  @ApiProperty({
    description: 'Timestamp when video was displayed',
    example: '2026-01-21T15:00:00.000Z',
  })
  @IsDateString()
  impression_timestamp: string;

  @ApiPropertyOptional({
    description: 'Scroll speed between videos in milliseconds',
    example: 850.5,
  })
  @IsNumber()
  @IsOptional()
  scroll_speed_ms?: number;

  @ApiProperty({
    description: 'Device type',
    enum: DeviceType,
    example: DeviceType.IOS,
  })
  @IsEnum(DeviceType)
  device_type: DeviceType;

  @ApiProperty({
    description: 'Network type',
    enum: NetworkType,
    example: NetworkType.WIFI,
  })
  @IsEnum(NetworkType)
  network_type: NetworkType;

  @ApiPropertyOptional({
    description: 'Coarse geographical location',
    example: 'Ho Chi Minh City, Vietnam',
  })
  @IsString()
  @IsOptional()
  geo_location?: string;

  @ApiProperty({
    description: 'Hour of day (0-23)',
    example: 15,
  })
  @IsNumber()
  @Min(0)
  @Max(23)
  time_of_day: number;

  @ApiProperty({
    description: 'Day of week (1-7, Monday=1)',
    example: 2,
  })
  @IsNumber()
  @Min(1)
  @Max(7)
  day_of_week: number;
}

export class TrackEventResponseDto {
  @ApiProperty({ example: 'success' })
  status: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  event_id: string;

  @ApiProperty({ example: 'Event queued for processing' })
  message: string;
}

export class TrackBatchEventsDto {
  @ApiProperty({
    description: 'Array of events to track',
    type: [TrackEventDto],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TrackEventDto)
  events: TrackEventDto[];
}

export class TrackBatchEventsResponseDto {
  @ApiProperty({ example: 'success' })
  status: string;

  @ApiProperty({ example: 10 })
  count: number;

  @ApiProperty({ example: 'Events queued for processing' })
  message: string;
}
