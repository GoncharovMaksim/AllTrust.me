import { Router, Request, Response, NextFunction } from 'express';
import { LockService } from '../services/lock.service.js';
import { PaymentService } from '../services/payment.service.js';
import { validateWebhookSignature } from '../middleware/signature.js';

const router = Router();

router.post(
  '/webhook',
  validateWebhookSignature,
  async (req: Request, res: Response, next: NextFunction) => {
    const { invoiceId, status } = req.body;
    const lockKey = `lock:invoice:${invoiceId}`;

    const token = await LockService.acquire(lockKey, 5000);
    if (!token) {
      return res.status(423).json({ error: 'Concurrent request is being processed' });
    }

    try {
      const result = await PaymentService.processWebhook(invoiceId, status);
      return res.status(200).json({
        success: true,
        processed: result.processed,
        invoiceId: result.invoice.invoiceId,
        status: result.invoice.status,
      });
    } catch (error) {
      return next(error);
    } finally {
      await LockService.release(lockKey, token);
    }
  }
);

export const webhookRouter = router;
