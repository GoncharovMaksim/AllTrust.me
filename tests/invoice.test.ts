import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB, connectRedis, disconnectRedis, redisClient } from '../src/config/db.js';
import { Merchant } from '../src/models/merchant.js';
import { Invoice } from '../src/models/invoice.js';

describe('Invoice API', () => {
  const merchantId = 'merchant_test_123';
  const secretKey = 'merchant_secret_hash_abc_123';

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

    // Create test merchant
    await Merchant.create({
      merchantId,
      feePercent: 0.025, // 2.5% fee
      secretKey,
    });
  });

  describe('POST /invoice', () => {
    it('should create an invoice with correct fee and amountToReceive calculations', async () => {
      const response = await request(app)
        .post('/invoice')
        .send({
          amount: '100.00',
          currency: 'USD',
          merchantId,
        });

      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('invoiceId');
      expect(response.body.amount).toBe('100.00');
      expect(response.body.currency).toBe('USD');
      expect(response.body.fee).toBe('2.50'); // 100 * 0.025 = 2.50
      expect(response.body.amountToReceive).toBe('97.50');
      expect(response.body.status).toBe('pending');

      const savedInvoice = await Invoice.findOne({ invoiceId: response.body.invoiceId });
      expect(savedInvoice).not.toBeNull();
      expect(savedInvoice!.status).toBe('pending');
    });

    it('should return 404 for a non-existent merchant', async () => {
      const response = await request(app)
        .post('/invoice')
        .send({
          amount: '100.00',
          currency: 'USD',
          merchantId: 'non_existent_merchant',
        });

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'Merchant not found');
    });

    it('should return 400 for negative amount', async () => {
      const response = await request(app)
        .post('/invoice')
        .send({
          amount: '-5.00',
          currency: 'USD',
          merchantId,
        });

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error', 'Amount must be greater than zero');
    });

    it('should handle zero decimal currency like JPY correctly', async () => {
      const response = await request(app)
        .post('/invoice')
        .send({
          amount: '1000',
          currency: 'JPY',
          merchantId,
        });

      expect(response.status).toBe(201);
      expect(response.body.fee).toBe('25'); // 1000 * 0.025 = 25
      expect(response.body.amountToReceive).toBe('975');
    });

    it('should round fee correctly using Bankers rounding (half up)', async () => {
      const response = await request(app)
        .post('/invoice')
        .send({
          amount: '10.05', // 10.05 * 0.025 = 0.25125 => 0.25
          currency: 'USD',
          merchantId,
        });

      expect(response.status).toBe(201);
      expect(response.body.fee).toBe('0.25');
      expect(response.body.amountToReceive).toBe('9.80');
    });
  });

  describe('GET /invoice/:id', () => {
    it('should retrieve a created invoice by id', async () => {
      const invoice = await Invoice.create({
        invoiceId: 'inv_123',
        merchantId,
        amount: 100,
        currency: 'USD',
        fee: 2.5,
        amountToReceive: 97.5,
        status: 'pending',
      });

      const response = await request(app).get(`/invoice/${invoice.invoiceId}`);

      expect(response.status).toBe(200);
      expect(response.body.invoiceId).toBe('inv_123');
      expect(response.body.amount).toBe('100');
      expect(response.body.status).toBe('pending');
    });

    it('should return 404 for non-existent invoice id', async () => {
      const response = await request(app).get('/invoice/non_existent_id');

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error', 'Invoice not found');
    });
  });
});
