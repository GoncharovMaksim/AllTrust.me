import { jest } from '@jest/globals';

let merchants: any[] = [];
let invoices: any[] = [];
const redisStore = new Map<string, string>();

jest.mock('../src/config/db.js', () => {
  const mockRedis = {
    isOpen: true,
    connect: (jest.fn() as any).mockResolvedValue(undefined),
    disconnect: (jest.fn() as any).mockResolvedValue(undefined),
    get: (jest.fn() as any).mockImplementation(async (key: string) => {
      return redisStore.get(key) || null;
    }),
    set: (jest.fn() as any).mockImplementation(async (key: string, val: string, options: any) => {
      redisStore.set(key, val);
      if (options && options.PX) {
        setTimeout(() => redisStore.delete(key), options.PX);
      } else if (options && options.EX) {
        setTimeout(() => redisStore.delete(key), options.EX * 1000);
      }
      return 'OK';
    }),
    eval: (jest.fn() as any).mockImplementation(async (script: string, config: any) => {
      const key = config.keys[0];
      const token = config.arguments[0];
      if (redisStore.get(key) === token) {
        redisStore.delete(key);
        return 1;
      }
      return 0;
    }),
    flushAll: (jest.fn() as any).mockImplementation(async () => {
      redisStore.clear();
      return 'OK';
    }),
    on: jest.fn() as any,
  };
  return {
    redisClient: mockRedis,
    connectDB: (jest.fn() as any).mockResolvedValue(undefined),
    disconnectDB: (jest.fn() as any).mockResolvedValue(undefined),
    connectRedis: (jest.fn() as any).mockResolvedValue(undefined),
    disconnectRedis: (jest.fn() as any).mockResolvedValue(undefined),
  };
});

jest.mock('../src/models/merchant.js', () => {
  const MockMerchant = {
    findOne: (jest.fn() as any).mockImplementation(async (query: any) => {
      return merchants.find((m) => m.merchantId === query.merchantId) || null;
    }),
    create: (jest.fn() as any).mockImplementation(async (doc: any) => {
      const m = {
        ...doc,
        save: async () => {
          const idx = merchants.findIndex((x) => x.merchantId === doc.merchantId);
          if (idx !== -1) {
            merchants[idx] = m;
          } else {
            merchants.push(m);
          }
          return m;
        },
      };
      const idx = merchants.findIndex((x) => x.merchantId === doc.merchantId);
      if (idx !== -1) {
        merchants[idx] = m;
      } else {
        merchants.push(m);
      }
      return m;
    }),
    deleteMany: (jest.fn() as any).mockImplementation(async () => {
      merchants = [];
      return { deletedCount: 0 };
    }),
  };
  return { Merchant: MockMerchant };
});

jest.mock('../src/models/invoice.js', () => {
  const MockInvoice: any = jest.fn().mockImplementation((doc: any) => {
    const inv = {
      ...doc,
      save: async () => {
        const idx = invoices.findIndex((i) => i.invoiceId === doc.invoiceId);
        if (idx !== -1) {
          invoices[idx] = inv;
        } else {
          invoices.push(inv);
        }
        return inv;
      },
      toJSON: () => {
        return {
          invoiceId: inv.invoiceId,
          merchantId: inv.merchantId,
          amount: inv.amount.toString(),
          currency: inv.currency,
          fee: inv.fee.toString(),
          amountToReceive: inv.amountToReceive.toString(),
          status: inv.status,
        };
      },
    };
    return inv;
  });

  MockInvoice.findOne = (jest.fn() as any).mockImplementation(async (query: any) => {
    return invoices.find((i) => i.invoiceId === query.invoiceId) || null;
  });

  MockInvoice.findOneAndUpdate = (jest.fn() as any).mockImplementation(async (query: any, update: any, options: any) => {
    const invoice = invoices.find(
      (i) => i.invoiceId === query.invoiceId && (!query.status || i.status === query.status)
    );
    if (!invoice) return null;

    if (update.$set) {
      Object.assign(invoice, update.$set);
    }
    return invoice;
  });

  MockInvoice.deleteMany = (jest.fn() as any).mockImplementation(async () => {
    invoices = [];
    return { deletedCount: 0 };
  });

  MockInvoice.create = (jest.fn() as any).mockImplementation(async (doc: any) => {
    const inv = new MockInvoice(doc);
    await inv.save();
    return inv;
  });

  return { Invoice: MockInvoice };
});
