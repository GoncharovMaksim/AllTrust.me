import { Router, Request, Response, NextFunction } from 'express';
import { PaymentService } from '../services/payment.service.js';
import { Invoice } from '../models/invoice.js';

const router = Router();

router.post('/invoice', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { amount, currency, merchantId } = req.body;

    if (!amount || !currency || !merchantId) {
      return res.status(400).json({ error: 'Missing required fields: amount, currency, merchantId' });
    }

    const invoice = await PaymentService.createInvoice(merchantId, amount, currency);

    return res.status(201).json({
      invoiceId: invoice.invoiceId,
      amount: invoice.amount.toString(),
      currency: invoice.currency,
      fee: invoice.fee.toString(),
      amountToReceive: invoice.amountToReceive.toString(),
      status: invoice.status,
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/invoice/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const invoice = await Invoice.findOne({ invoiceId: id });

    if (!invoice) {
      return res.status(404).json({ error: 'Invoice not found' });
    }

    return res.json(invoice);
  } catch (error) {
    return next(error);
  }
});

export const invoiceRouter = router;
