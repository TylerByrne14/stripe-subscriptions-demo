import { Logger, StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { env } from './config/env.js';

/** Starts the Nest app: raw bodies for webhooks, cookies, global validation, then listens on PORT. */
async function bootstrap() {
  // rawBody keeps the unparsed request body on req.rawBody.
  // Stripe webhook signature checks need the exact bytes Stripe sent.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Reads cookies and checks signed ones against COOKIE_SECRET (the customer cookie).
  app.use(cookieParser(env.COOKIE_SECRET));

  // Validates any @Body/@Query/@Param that declares a { schema } (Zod here).
  app.useGlobalPipes(new StandardSchemaValidationPipe());

  await app.listen(env.PORT);

  // BASE_URL so the log is right both locally and on Render, where the host differs.
  new Logger('Bootstrap').log(`Sightline is running at ${env.BASE_URL}`);
}
await bootstrap();
