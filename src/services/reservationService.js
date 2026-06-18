import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { redis } from '../config/redis.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  checkoutLockKey,
  productLockKey,
  reservationKey,
  reservationPattern,
} from '../utils/redisKeys.js';

const RESERVATION_TTL_SECONDS = 600;
const LOCK_TTL_MS = 10000;
const LOCK_RETRY_DELAY_MS = 50;
const LOCK_RETRY_ATTEMPTS = 20;

const releaseLockScript = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

const buildReservationId = (userId, productId) => `${userId}:${productId}`;

const sleep = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const withRedisLock = async (key, callback) => {
  const token = randomUUID();

  for (let attempt = 1; attempt <= LOCK_RETRY_ATTEMPTS; attempt += 1) {
    const acquired = await redis.set(key, token, 'PX', LOCK_TTL_MS, 'NX');

    if (acquired === 'OK') {
      try {
        return await callback();
      } finally {
        await redis.eval(releaseLockScript, 1, key, token);
      }
    }

    if (attempt < LOCK_RETRY_ATTEMPTS) {
      await sleep(LOCK_RETRY_DELAY_MS);
    }
  }

  throw new AppError(429, 'Resource is busy, please retry');
};

const parseReservationId = (reservationId) => {
  const separatorIndex = reservationId.lastIndexOf(':');

  if (separatorIndex <= 0 || separatorIndex === reservationId.length - 1) {
    throw new AppError(400, 'Invalid reservation ID');
  }

  const userId = reservationId.slice(0, separatorIndex);
  const productId = reservationId.slice(separatorIndex + 1);

  if (!mongoose.Types.ObjectId.isValid(productId)) {
    throw new AppError(400, 'Invalid product ID');
  }

  return { userId, productId };
};

const scanReservationKeys = async (productId) => {
  const keys = [];
  let cursor = '0';

  do {
    const [nextCursor, batchKeys] = await redis.scan(
      cursor,
      'MATCH',
      reservationPattern(productId),
      'COUNT',
      100
    );

    cursor = nextCursor;
    keys.push(...batchKeys);
  } while (cursor !== '0');

  return keys;
};

export const getTotalReserved = async (productId) => {
  const keys = await scanReservationKeys(productId);

  if (keys.length === 0) {
    return 0;
  }

  const quantities = await redis.mget(keys);

  return quantities.reduce((sum, quantity) => {
    const parsedQuantity = Number(quantity);
    return Number.isFinite(parsedQuantity) ? sum + parsedQuantity : sum;
  }, 0);
};

export const reserve = async ({ userId, productId, quantity }) => {
  return withRedisLock(productLockKey(productId), async () => {
    const product = await Product.findById(productId);

    if (!product) {
      throw new AppError(404, 'Product not found');
    }

    const key = reservationKey(userId, productId);
    const existingReservation = await redis.exists(key);

    if (existingReservation === 1) {
      throw new AppError(409, 'Already reserved');
    }

    const totalReserved = await getTotalReserved(productId);
    const availableStock = product.totalStock - product.soldStock - totalReserved;

    if (quantity > availableStock) {
      throw new AppError(400, 'Insufficient stock');
    }

    const result = await redis.set(
      key,
      String(quantity),
      'EX',
      RESERVATION_TTL_SECONDS,
      'NX'
    );

    if (result === null) {
      throw new AppError(409, 'Already reserved');
    }

    return {
      reservationId: buildReservationId(userId, productId),
      expiresIn: RESERVATION_TTL_SECONDS,
    };
  });
};

export const checkout = async (reservationId) => {
  return withRedisLock(checkoutLockKey(reservationId), async () => {
    const { userId, productId } = parseReservationId(reservationId);
    const key = reservationKey(userId, productId);
    const reservationQuantity = await redis.get(key);

    if (reservationQuantity === null) {
      throw new AppError(404, 'Reservation not found or expired');
    }

    const quantity = Number(reservationQuantity);

    if (!Number.isInteger(quantity) || quantity < 1) {
      await redis.del(key);
      throw new AppError(400, 'Invalid reservation quantity');
    }

    const session = await mongoose.startSession();
    let order;

    try {
      await session.withTransaction(async () => {
        const product = await Product.findOneAndUpdate(
          {
            _id: productId,
            $expr: {
              $lte: [{ $add: ['$soldStock', quantity] }, '$totalStock'],
            },
          },
          { $inc: { soldStock: quantity } },
          { new: true, session }
        );

        if (!product) {
          throw new AppError(400, 'Insufficient stock');
        }

        const orders = await Order.create(
          [{ userId, productId, quantity }],
          { session }
        );

        order = orders[0];
      });
    } finally {
      await session.endSession();
    }

    await redis.del(key);

    return order;
  });
};

export const cancelReservation = async (reservationId) => {
  const { userId, productId } = parseReservationId(reservationId);
  const deletedCount = await redis.del(reservationKey(userId, productId));

  if (deletedCount === 0) {
    throw new AppError(404, 'No active reservation found');
  }

  return { message: 'Reservation cancelled' };
};

export const batchReserve = async ({ userId, items }) => {
  const settledReservations = await Promise.allSettled(
    items.map((item) => reserve({ userId, ...item }))
  );

  const hasFailure = settledReservations.some(
    (reservation) => reservation.status === 'rejected'
  );

  if (hasFailure) {
    const rollbackKeys = settledReservations
      .filter((reservation) => reservation.status === 'fulfilled')
      .map((reservation) => {
        const { productId } = parseReservationId(reservation.value.reservationId);
        return reservationKey(userId, productId);
      });

    if (rollbackKeys.length > 0) {
      await redis.del(...rollbackKeys);
    }
  }

  const results = settledReservations.map((reservation, index) => {
    const item = items[index];

    if (reservation.status === 'fulfilled' && !hasFailure) {
      return {
        productId: item.productId,
        success: true,
        reservation: reservation.value,
      };
    }

    if (reservation.status === 'fulfilled') {
      return {
        productId: item.productId,
        success: false,
        message: 'Rolled back because another reservation failed',
      };
    }

    return {
      productId: item.productId,
      success: false,
      message: reservation.reason.message,
    };
  });

  return {
    statusCode: hasFailure ? 207 : 200,
    results,
  };
};
