import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { referenceRoutes } from './modules/references/routes.js';
import { employeeRoutes } from './modules/employees/routes.js';
import { jobRoutes } from './modules/jobs/routes.js';
import { pmRoutes } from './modules/pm/routes.js';
import { serviceReportRoutes } from './modules/service-reports/routes.js';
import { reportRoutes } from './modules/reports/routes.js';
import { equipmentRoutes } from './modules/equipment/routes.js';
import { profiles } from './profiles/index.js';
import { adapters } from './modules/import/adapters/index.js';
import { errorHandler, notFound } from './lib/errors.js';
import { sessionMiddleware, requireLogin, authRoutes } from './modules/auth/auth.js';

/**
 * Build the Express app. Kept separate from server.js so scripts and tests can start it
 * with their own store (database connection).
 */
export function createApp({ store, maxUploadBytes = 20 * 1024 * 1024 }) {
  const app = express();

  app.set('trust proxy', 1); // behind Render's proxy: lets secure cookies work
  app.use(express.json({ limit: '2mb' }));
  app.use(sessionMiddleware(store.pool));
  app.use(requireLogin);
  app.use('/api', authRoutes(store));

  // Index: lists every address, so opening /api in a browser shows what is available.
  app.get('/api', (req, res) => {
    res.json({
      name: 'Asia GMP calibration API (prototype)',
      routes: [
        'GET  /api/health',
        'POST /api/login',
        'POST /api/logout',
        'GET  /api/me',
        'GET  /api/profiles',
        'GET  /api/import-formats',
        'GET  /api/equipment',
        'POST /api/equipment',
        'GET  /api/equipment/:id',
        'PUT  /api/equipment/:id',
        'GET  /api/references',
        'POST /api/references',
        'GET  /api/references/:id',
        'PUT  /api/references/:id',
        'POST /api/references/:id/images',
        'GET  /api/employees',
        'POST /api/employees',
        'POST /api/employees/:id/signature',
        'POST /api/jobs/:id/signatures/:role',
        'DEL  /api/jobs/:id/signatures/:role',
        'GET  /api/references/:id/images/:file',
        'DEL  /api/references/:id/images/:file',
        'GET  /api/jobs',
        'POST /api/jobs',
        'GET  /api/jobs/:id',
        'PUT  /api/jobs/:id',
        'GET  /api/jobs/:id/results',
        'GET  /api/jobs/:id/report   (printable report page)',
        'GET  /api/jobs/:id/report-text',
        'POST /api/jobs/:id/set-points',
        'PUT  /api/jobs/:id/set-points/:spId',
        'DEL  /api/jobs/:id/set-points/:spId',
        'POST /api/jobs/:id/set-points/:spId/file',
        'PUT  /api/jobs/:id/set-points/:spId/manual',
        'GET  /api/jobs/:id/set-points/:spId/readings',
        'PUT  /api/jobs/:id/set-points/:spId/window',
        'GET  /api/jobs/:id/set-points/:spId/results',
      ],
    });
  });

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.get('/api/profiles', (req, res) => res.json(Object.values(profiles)));

  app.get('/api/import-formats', (req, res) => {
    res.json(Object.entries(adapters).map(([code, a]) => ({ code, label: a.label, extensions: a.extensions, needsRecordingDate: a.needsRecordingDate })));
  });

  // Logo and other fixed files used by the report page.
  app.use('/api/assets', express.static(fileURLToPath(new URL('../assets', import.meta.url))));

  app.use('/api/equipment', equipmentRoutes(store));
  app.use('/api/references', referenceRoutes(store, { maxUploadBytes }));
  app.use('/api/employees', employeeRoutes(store, { maxUploadBytes }));
  app.use('/api/jobs', reportRoutes(store));
  app.use('/api/jobs', serviceReportRoutes(store, { maxUploadBytes }));
  app.use('/api/jobs', pmRoutes(store));
  app.use('/api/jobs', jobRoutes(store, { maxUploadBytes }));

  // The screens, once built with "npm run build -w @agmp/web", are served from the same address.
  // During development they run separately on port 5173 instead.
  const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));
  if (existsSync(webDist)) app.use(express.static(webDist));

  app.use((req, res, next) => next(notFound(`No route for ${req.method} ${req.path}`)));
  app.use(errorHandler);

  return app;
}
