import { Router } from 'express';
import { profiles } from '../../profiles/drying-oven.js';
import { notFound } from '../../lib/errors.js';
import { buildReportData } from './report-data.js';
import { renderReportHtml } from './render-report.js';

/**
 * GET /api/jobs/:id/report        the calibration report as a printable web page
 * GET /api/jobs/:id/report-text   the method/results text it will print, and its warnings
 */
export function reportRoutes(store) {
  const router = Router();

  router.get('/:id/report', async (req, res) => {
    const job = await store.getJob(req.params.id);
    if (!job) throw notFound(`Job ${req.params.id} not found.`);
    const data = await buildReportData(store, job, profiles[job.profile]);
    res.type('html').send(renderReportHtml(data));
  });

  // The method and results text the report will print, and its warnings (for the job page).
  router.get('/:id/report-text', async (req, res) => {
    const job = await store.getJob(req.params.id);
    if (!job) throw notFound(`Job ${req.params.id} not found.`);
    const data = await buildReportData(store, job, profiles[job.profile]);
    res.json({
      methodParagraphs: data.methodParagraphs,
      resultsParagraphs: data.resultsParagraphs,
      methodIsGenerated: !job.methodText,
      resultsAreGenerated: !job.resultsText,
      warnings: data.warnings,
    });
  });

  return router;
}
