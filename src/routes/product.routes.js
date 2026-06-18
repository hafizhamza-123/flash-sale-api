import { Router } from 'express';
import { body, param } from 'express-validator';
import * as productController from '../controllers/productController.js';
import validate from '../middleware/validate.js';

const router = Router();

router.post(
  '/',
  [
    body('name').notEmpty().withMessage('Product name is required'),
    body('sku').notEmpty().withMessage('Product SKU is required'),
    body('totalStock')
      .isInt({ min: 1 })
      .withMessage('Total stock must be an integer greater than 0')
      .toInt(),
  ],
  validate,
  productController.createProduct
);

router.get(
  '/:productId/status',
  [
    param('productId')
      .isMongoId()
      .withMessage('Product ID must be a valid MongoDB ObjectId'),
  ],
  validate,
  productController.getProductStatus
);

export default router;
