import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApiApp } from './server/app';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp();

  if (!IS_PRODUCTION) {
    // Load Vite dynamically only in development so production builds never require Vite at runtime.
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexPath)) {
      console.error('Production frontend bundle not found at dist/index.html. Run "npm run build" first.');
      process.exit(1);
    }

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      }),
    );

    // SPA fallback for client routes (never shadows /api/* which are already handled above)
    app.get('*', (_req, res) => {
      res.sendFile(indexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `HealthTrack server (${IS_PRODUCTION ? 'production' : 'development'}) listening on http://localhost:${PORT}`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start HealthTrack server:', err);
  process.exit(1);
});
