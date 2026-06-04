import app from './app.js';
import { connectDB, connectRedis, disconnectDB, disconnectRedis } from './config/db.js';

const PORT = parseInt(process.env.PORT || '3000', 10);

async function startServer() {
  try {
    await connectDB();
    await connectRedis();

    const server = app.listen(PORT, () => {
      // Clean startup log
    });

    const shutdown = async () => {
      server.close(async () => {
        try {
          await disconnectDB();
          await disconnectRedis();
          process.exit(0);
        } catch {
          process.exit(1);
        }
      });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  } catch {
    process.exit(1);
  }
}

startServer();
