import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { env, isAiConfigured, isSupabaseConfigured } from './config/env.js';
import { resolveActorMiddleware } from './middleware/auth.js';
import { realitiesRouter } from './routes/realities.js';
import { getStorageMode } from './services/storage.js';
import type { HealthStatus } from '../shared/types.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(resolveActorMiddleware);

  app.get('/api/health', (_req, res) => {
    const payload: HealthStatus = {
      ok: true,
      aiConfigured: isAiConfigured(),
      supabaseConfigured: isSupabaseConfigured(),
      model: env.openAiModel,
      storageMode: getStorageMode(),
    };
    res.json(payload);
  });

  app.use('/api', realitiesRouter);

  // Serve built frontend in production
  const distPath = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

const isDirectExecution =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const app = createApp();
  app.listen(env.port, () => {
    console.log(
      `[SplitReality API] Listening on http://localhost:${env.port} | AI=${isAiConfigured() ? env.openAiModel : 'MISSING_KEY'} | DB=${getStorageMode()}`
    );
  });
}
