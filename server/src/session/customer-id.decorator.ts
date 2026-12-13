import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { CUSTOMER_COOKIE } from './customer-cookie.js';

/**
 * Route parameter decorator: the Stripe customer ID from the signed cookie set after Checkout.
 * Throws 401 when the cookie is missing or its signature doesn't match (cookie-parser turns a
 * forged value into `false`), so the browser can never choose which customer it acts as.
 */
export const CustomerId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const value: unknown = req.signedCookies?.[CUSTOMER_COOKIE];
  if (typeof value !== 'string' || !value.startsWith('cus_')) {
    throw new UnauthorizedException('No subscription on this browser.');
  }
  return value;
});
