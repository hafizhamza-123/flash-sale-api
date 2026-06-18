import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import connectDB from './src/config/db.js';
import {
  connectRedis,
  initRedisSubscriber,
  redis,
  redisSubscriber,
} from './src/config/redis.js';

const PORT = process.env.PORT || 3000;
let server;

const startServer = async () => {
  await connectDB();
  await connectRedis();
  await initRedisSubscriber();

  server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down gracefully.`);

  if (server) {
    server.close(async () => {
      await Promise.all([
        mongoose.connection.close(),
        redis.quit(),
        redisSubscriber.quit(),
      ]);

      process.exit(0);
    });
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
