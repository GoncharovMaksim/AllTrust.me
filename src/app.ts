import express from 'express';
import cors from 'cors';
import { invoiceRouter } from './routes/invoice.js';
import { webhookRouter } from './routes/webhook.js';

const app = express();

app.use(cors());

app.use(
  express.json({
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf-8');
    },
  })
);

app.use(invoiceRouter);
app.use(webhookRouter);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';
  return res.status(statusCode).json({ error: message });
});

export default app;
