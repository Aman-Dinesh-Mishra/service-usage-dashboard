import express from 'express';
import cors from 'cors';
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { buildDataset, summarize } from './usage.js';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const sourcePath = resolve(process.cwd(), 'public/service-usage.json');
  const raw = JSON.parse(readFileSync(sourcePath, 'utf8'));
  const dataset = buildDataset(raw);

  app.get('/api/health', (_req, res) =>
    res.json({ status: 'ok', records: dataset.records.length, validRecords: dataset.canonical.length }),
  );

  app.get('/api/usage', (req, res) => {
    const from = String(req.query.from || '2026-10-01');
    const to = String(req.query.to || '2026-10-30');
    const service = String(req.query.service || 'all').toLowerCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      return res.status(400).json({ error: 'Invalid date range' });
    }
    const rows = dataset.canonical.filter(
      (row) => row.date >= from && row.date <= to && (service === 'all' || row.normalizedService === service),
    );
    res.json({ records: rows, quality: dataset.quality, range: { from, to, service } });
  });

  app.get('/api/usage/summary', (req, res) => {
    const from = String(req.query.from || '2026-10-01');
    const to = String(req.query.to || '2026-10-30');
    const service = String(req.query.service || 'all').toLowerCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      return res.status(400).json({ error: 'Invalid date range' });
    }
    const rows = dataset.canonical.filter(
      (row) => row.date >= from && row.date <= to && (service === 'all' || row.normalizedService === service),
    );
    res.json(summarize(rows, from, to, dataset, service));
  });

  const distPath = resolve(process.cwd(), 'dist');
  const indexPath = resolve(distPath, 'index.html');
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || extname(req.path) || !existsSync(indexPath)) {
      return next();
    }
    res.sendFile(indexPath, (error) => {
      if (error) next(error);
    });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Unable to process usage data' });
  });

  return app;
}
