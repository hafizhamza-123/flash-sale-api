export const reservationKey = (userId, productId) =>
  `reservation:${userId}:${productId}`;

export const reservationPattern = (productId) =>
  `reservation:*:${productId}`;

export const productLockKey = (productId) =>
  `lock:product:${productId}`;

export const checkoutLockKey = (reservationId) =>
  `lock:checkout:${reservationId}`;
