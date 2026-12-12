import { Controller, Get } from '@nestjs/common';

@Controller('api/health')
export class HealthController {
  /** GET /api/health: answers { ok: true }, a quick check that the server is up. */
  @Get()
  check() {
    return { ok: true };
  }
}
