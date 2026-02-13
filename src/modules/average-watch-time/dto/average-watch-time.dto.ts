import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AverageWatchTimeDocument = AverageWatchTime & Document;

@Schema({
	collection: 'average-watch-time',
	timestamps: true,
})
export class AverageWatchTime {
	@Prop({ required: true, index: true, unique: true })
	userId: string;

	@Prop({ required: true, default: 0 })
	averageWatchTimeMs: number;

	@Prop({ required: true, default: 0 })
	totalDays: number;
}

export const AverageWatchTimeSchema = SchemaFactory.createForClass(AverageWatchTime);

export type AverageWatchTimeDto = {
	userId: string;
	averageWatchTimeMs: number;
	totalDays: number;
	totalAnalysisDays: number;
}

export type AverageWatchTimeResponseDto = {
	status: string;
	data: AverageWatchTimeDto;
	message: string;
	success: boolean;
	statusCode: number;
}

export type AverageWatchTimeResponseDtoArray = {
	status: string;
	data: AverageWatchTimeDto[];
	message: string;
	success: boolean;
	statusCode: number;
}
