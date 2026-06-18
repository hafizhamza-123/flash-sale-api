import Redis from 'ioredis';

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error('REDIS_URL is required');
}

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
});

export const redisSubscriber = new Redis(redisUrl, {
  maxRetriesPerRequest: null,
});

export const connectRedis = async () => {
  await redis.ping();
  console.log('Redis connected');
};

export const initRedisSubscriber = async () => {
  await redis.config('SET', 'notify-keyspace-events', 'Ex');

  redisSubscriber.on('message', (channel, expiredKey) => {
    if (expiredKey.startsWith('reservation:')) {
      console.log(`Auto-released: ${expiredKey}`);
    }
  });

  await redisSubscriber.subscribe('__keyevent@0__:expired');
  console.log('Redis keyspace subscriber connected');
};
