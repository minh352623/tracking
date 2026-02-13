import { Controller, Get, HttpCode, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
    constructor(private readonly healthService: HealthService) { }

    /**
     * Liveness probe - Check if the application is running
     * Used by K8s livenessProbe / Load Balancer health check
     */
    @Get()
    @Public()
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Liveness check - Is the application running?' })
    @ApiResponse({ status: 200, description: 'Application is alive' })
    async liveness() {
        return {
            status: 'ok',
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
        };
    }

    /**
     * Readiness probe - Check if all dependencies are healthy
     * Used by K8s readinessProbe to know when the app can accept traffic
     */
    @Get('ready')
    @Public()
    @ApiOperation({ summary: 'Readiness check - Are all dependencies healthy?' })
    @ApiResponse({ status: 200, description: 'All dependencies are healthy' })
    @ApiResponse({ status: 503, description: 'One or more dependencies are unhealthy' })
    async readiness() {
        const health = await this.healthService.checkAll();

        const httpStatus = health.status === 'ok'
            ? HttpStatus.OK
            : HttpStatus.SERVICE_UNAVAILABLE;

        return {
            statusCode: httpStatus,
            ...health,
        };
    }
}
