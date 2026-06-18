import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { body, param } from 'express-validator';
import * as reservationController from '../controllers/reservationController.js';
import validate from '../middleware/validate.js';

const router = Router();

const reservationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many reservation requests, please try again later',
  },
});

router.use(reservationLimiter);

router.post(
  '/batch',
  [
    body('userId').notEmpty().withMessage('User ID is required'),
    body('items')
      .isArray({ min: 1 })
      .withMessage('Items must be a non-empty array'),
    body('items.*.productId')
      .isMongoId()
      .withMessage('Product ID must be a valid MongoDB ObjectId'),
    body('items.*.quantity')
      .isInt({ min: 1 })
      .withMessage('Quantity must be an integer greater than 0')
      .toInt(),
  ],
  validate,
  reservationController.batchReserve
);

router.post(
  '/:productId',
  [
    param('productId')
      .isMongoId()
      .withMessage('Product ID must be a valid MongoDB ObjectId'),
    body('userId').notEmpty().withMessage('User ID is required'),
    body('quantity')
      .isInt({ min: 1 })
      .withMessage('Quantity must be an integer greater than 0')
      .toInt(),
  ],
  validate,
  reservationController.reserveProduct
);

router.post(
  '/:reservationId/checkout',
  [
    param('reservationId')
      .notEmpty()
      .withMessage('Reservation ID is required'),
  ],
  validate,
  reservationController.checkoutReservation
);

router.delete(
  '/:reservationId',
  [
    param('reservationId')
      .notEmpty()
      .withMessage('Reservation ID is required'),
  ],
  validate,
  reservationController.cancelReservation
);

export default router;
