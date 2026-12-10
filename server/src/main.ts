import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  // rawBody keeps the unparsed request body on req.rawBody.
  // Stripe webhook signature checks need the exact bytes Stripe sent.
  const app = await NestFactory.create(AppModule, { rawBody: true });
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
