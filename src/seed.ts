import { connectDB, disconnectDB } from './config/db.js';
import { Merchant } from './models/merchant.js';

const SEED_MERCHANT = {
  merchantId: 'merchant_test_123',
  feePercent: 0.025, // 2.5% fee
  secretKey: 'merchant_secret_hash_abc_123',
};

async function run() {
  try {
    await connectDB();
    await Merchant.deleteOne({ merchantId: SEED_MERCHANT.merchantId });
    const merchant = new Merchant(SEED_MERCHANT);
    await merchant.save();
  } catch (err) {
    process.exit(1);
  } finally {
    await disconnectDB();
    process.exit(0);
  }
}

run();
