import request from 'supertest';
import crypto from 'crypto';
import app from '../src/app.js';
import { connectDB, disconnectDB, connectRedis, disconnectRedis, redisClient } from '../src/config/db.js';
import { Merchant } from '../src/models/merchant.js';
import { Invoice } from '../src/models/invoice.js';

describe('Webhook API', () => {
  const merchantId = 'merchant_test_123';
  const secretKey = 'merchant_secret_hash_abc_123';
  let invoiceId: string;

  function signPayload(bodyStr: string, secret: string): string {
    return crypto.createHmac('sha256', secret).update(bodyStr).digest('hex');
  }

  beforeAll(async () => {
    process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/payment-service-test';
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    await connectDB();
    await connectRedis();
  });

  afterAll(async () => {
    await disconnectDB();
    await disconnectRedis();
  });

  beforeEach(async () => {
    await Merchant.deleteMany({});
    await Invoice.deleteMany({});
    if (redisClient.isOpen) {
      await redisClient.flushAll();
    }

    await Merchant.create({
      merchantId,
      feePercent: 0.02,
      secretKey,
    });

    const invoice = await Invoice.create({
      invoiceId: 'inv_webhook_test_999',
      merchantId,
      amount: 100.0,
      currency: 'USD',
      fee: 2.0,
      amountToReceive: 98.0,
      status: 'pending',
    });
    invoiceId = invoice.invoiceId;
  });

  it('should accept valid webhook and update status to paid', async () => {
    const payload = JSON.stringify({ invoiceId, status: 'paid' });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = crypto.randomUUID();
    const signature = signPayload(payload, secretKey);

    const response = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .set('Content-Type', 'application/json')
      .send(payload);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.processed).toBe(true);
    expect(response.body.status).toBe('paid');

    const updatedInvoice = await Invoice.findOne({ invoiceId });
    expect(updatedInvoice!.status).toBe('paid');
  });

  it('should reject webhook with invalid signature', async () => {
    const payload = JSON.stringify({ invoiceId, status: 'paid' });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = crypto.randomUUID();
    const signature = signPayload(payload, 'wrong_secret_key');

    const response = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .set('Content-Type', 'application/json')
      .send(payload);

    expect(response.status).toBe(401);
    expect(response.body).toHaveProperty('error', 'Invalid signature');
  });

  it('should reject expired request (timestamp difference too large)', async () => {
    const payload = JSON.stringify({ invoiceId, status: 'paid' });
    const timestamp = (Math.floor(Date.now() / 1000) - 600).toString(); // 10 minutes ago
    const nonce = crypto.randomUUID();
    const signature = signPayload(payload, secretKey);

    const response = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .set('Content-Type', 'application/json')
      .send(payload);

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('Request expired');
  });

  it('should reject replay request with the same nonce', async () => {
    const payload = JSON.stringify({ invoiceId, status: 'paid' });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const nonce = crypto.randomUUID();
    const signature = signPayload(payload, secretKey);

    // First request
    const response1 = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .set('Content-Type', 'application/json')
      .send(payload);
    expect(response1.status).toBe(200);

    // Replayed request with the same nonce
    const response2 = await request(app)
      .post('/webhook')
      .set('X-Signature', signature)
      .set('X-Timestamp', timestamp)
      .set('X-Nonce', nonce)
      .set('Content-Type', 'application/json')
      .send(payload);

    expect(response2.status).toBe(400);
    expect(response2.body.error).toContain('Duplicate request');
  });

  it('should process webhook idempotently (second delivery returns processed: false)', async () => {
    const payload = JSON.stringify({ invoiceId, status: 'paid' });
    const timestamp1 = Math.floor(Date.now() / 1000).toString();
    const nonce1 = crypto.randomUUID();
    const signature1 = signPayload(payload, secretKey);

    // Delivery 1
    const res1 = await request(app)
      .post('/webhook')
      .set('X-Signature', signature1)
      .set('X-Timestamp', timestamp1)
      .set('X-Nonce', nonce1)
      .set('Content-Type', 'application/json')
      .send(payload);
    expect(res1.status).toBe(200);
    expect(res1.body.processed).toBe(true);

    // Delivery 2 (different nonce & timestamp, but same invoice state paid)
    const timestamp2 = (Math.floor(Date.now() / 1000) + 1).toString();
    const nonce2 = crypto.randomUUID();
    const signature2 = signPayload(payload, secretKey);

    const res2 = await request(app)
      .post('/webhook')
      .set('X-Signature', signature2)
      .set('X-Timestamp', timestamp2)
      .set('X-Nonce', nonce2)
      .set('Content-Type', 'application/json')
      .send(payload);

    expect(res2.status).toBe(200);
    expect(res2.body.processed).toBe(false); // already paid
    expect(res2.body.status).toBe('paid');
  });

  it('should handle concurrent webhook requests safely', async () => {
    const payload = JSON.stringify({ invoiceId, status: 'paid' });
    const timestamp = Math.floor(Date.now() / 1000).toString();

    // Send 5 webhook requests in parallel, each with unique nonce
    const requests = Array.from({ length: 5 }).map(() => {
      const nonce = crypto.randomUUID();
      const signature = signPayload(payload, secretKey);
      return request(app)
        .post('/webhook')
        .set('X-Signature', signature)
        .set('X-Timestamp', timestamp)
        .set('X-Nonce', nonce)
        .set('Content-Type', 'application/json')
        .send(payload);
    });

    const responses = await Promise.all(requests);

    // Verify how they were processed
    const successProcessed = responses.filter(
      (r) => r.status === 200 && r.body.processed === true
    );
    const successAlreadyProcessed = responses.filter(
      (r) => r.status === 200 && r.body.processed === false
    );
    const lockedRequests = responses.filter((r) => r.status === 423);

    // Exactly one request should have successfully moved the status to 'paid'
    expect(successProcessed.length).toBe(1);
    
    // The other requests should either have returned:
    // - 423 (Locked) due to the Redis lock
    // - 200 with processed: false (if they hit the DB check after the lock of the first one was released)
    expect(successProcessed.length + successAlreadyProcessed.length + lockedRequests.length).toBe(5);

    const finalInvoice = await Invoice.findOne({ invoiceId });
    expect(finalInvoice!.status).toBe('paid');
  });
});
