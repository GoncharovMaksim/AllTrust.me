import { redisClient } from '../config/db.js';

export class LockService {
  public static async acquire(key: string, ttlMs: number = 5000): Promise<string | null> {
    if (!redisClient.isOpen) {
      return 'noop-token'; // Graceful fallback if Redis is not connected (e.g. in single-process test environment without Redis mock)
    }
    const token = Math.random().toString(36).substring(2) + Date.now();
    try {
      const result = await redisClient.set(key, token, {
        PX: ttlMs,
        NX: true,
      });
      return result === 'OK' ? token : null;
    } catch (err) {
      return null;
    }
  }

  public static async release(key: string, token: string): Promise<boolean> {
    if (!redisClient.isOpen || token === 'noop-token') {
      return true;
    }
    const luaScript = `
      if redis.call('get', KEYS[1]) == ARGV[1] then
        return redis.call('del', KEYS[1])
      else
        return 0
      end
    `;
    try {
      const result = await redisClient.eval(luaScript, {
        keys: [key],
        arguments: [token],
      });
      return result === 1;
    } catch (err) {
      return false;
    }
  }
}
