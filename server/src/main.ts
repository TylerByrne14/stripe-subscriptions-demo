import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  // rawBody keeps the unparsed request body on req.rawBody.
  // Stripe webhook signature checks need the exact bytes Stripe sent.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  // Logged after listen() resolves, so the URL only appears once the port is bound.
  // Hard-coded host rather than app.getUrl(), which reports http://[::1]:3000 on IPv6
  // and isn't clickable in most terminals.
  new Logger('Bootstrap').log(`Sightline is running at http://localhost:${port}`);
}
await bootstrap();
