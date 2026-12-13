import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { CUSTOMER_COOKIE, customerCookieOptions } from './customer-cookie.js';
import { SessionService, type SessionView } from './session.service.js';

/** Only Checkout Session IDs get as far as Stripe; anything else is a 400. */
const sessionQuery = z.object({ id: z.string().regex(/^cs_[A-Za-z0-9_]+$/) });

@Controller('api/session')
export class SessionController {
  constructor(private readonly sessions: SessionService) {}

  /**
   * GET /api/session?id=cs_…: what the return page should show for this Checkout Session.
   * Once the session is complete, also sets the signed customer cookie for the account page.
   */
  @Get()
  async get(
    @Query({ schema: sessionQuery }) query: z.infer<typeof sessionQuery>,
    // passthrough: Nest still sends the returned value; res is only used to set the cookie.
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionView> {
    const { view, customerId } = await this.sessions.get(query.id);
    if (customerId) res.cookie(CUSTOMER_COOKIE, customerId, customerCookieOptions());
    return view;
  }
}
