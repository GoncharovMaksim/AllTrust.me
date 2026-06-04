import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { redisClient } from '../config/db.js';
import { Invoice } from '../models/invoice.js';
import { Merchant } from '../models/merchant.js';

interface AuthenticatedRequest extends Request {
  rawBody?: string;
  invoice?: any;
}

const WINDOW_SECONDS = parseInt(process.env.SIGNATURE_VALIDITY_WINDOW_SECONDS || '300', 10);

function safeCompare(a: string, b: string): boolean {
  try {
    const aBuf = Buffer.from(a, 'hex');
    const bBuf = Buffer.from(b, 'hex');
    if (aBuf.length !== bBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
}

export async function validateWebhookSignature(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const signature = req.header('X-Signature');
  const timestampStr = req.header('X-Timestamp');
  const nonce = req.header('X-Nonce');

  if (!signature || !timestampStr || !nonce) {
    return res.status(400).json({ error: 'Missing security headers' });
  }

  const timestamp = parseInt(timestampStr, 10);
  if (isNaN(timestamp)) {
    return res.status(400).json({ error: 'Invalid timestamp format' });
  }

  const now = Math.floor(Date.now() / 1000);
  // Support both seconds and milliseconds timestamps
  const timestampInSeconds = timestamp > 9999999999 ? Math.floor(timestamp / 1000) : timestamp;

  if (Math.abs(now - timestampInSeconds) > WINDOW_SECONDS) {
    return res.status(400).json({ error: 'Request expired (timestamp out of window)' });
  }

  // Check nonce uniqueness in Redis
  if (redisClient.isOpen) {
    const nonceKey = `nonce:${nonce}`;
    const isUsed = await redisClient.get(nonceKey);
    if (isUsed) {
      return res.status(400).json({ error: 'Duplicate request (nonce already processed)' });
    }
    // Store nonce with expiration equal to the validity window
    await redisClient.set(nonceKey, '1', { EX: WINDOW_SECONDS });
  }

  const body = req.body;
  if (!body || !body.invoiceId || !body.status) {
    return res.status(400).json({ error: 'Invalid request body' });
  }

  const invoice = await Invoice.findOne({ invoiceId: body.invoiceId });
  if (!invoice) {
    return res.status(404).json({ error: 'Invoice not found' });
  }

  const merchant = await Merchant.findOne({ merchantId: invoice.merchantId });
  if (!merchant) {
    return res.status(404).json({ error: 'Merchant not found' });
  }

  const expectedSignature = crypto
    .createHmac('sha256', merchant.secretKey)
    .update(req.rawBody || '')
    .digest('hex');

  if (!safeCompare(signature, expectedSignature)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  // Attach invoice to request to avoid querying it again in the controller
  req.invoice = invoice;
  next();
}
