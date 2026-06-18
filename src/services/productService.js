import Product from '../models/Product.js';
import { AppError } from '../middleware/errorHandler.js';
import { getTotalReserved } from './reservationService.js';

export const createProduct = async ({ name, sku, totalStock }) => {
  try {
    return await Product.create({ name, sku, totalStock });
  } catch (error) {
    if (error.code === 11000) {
      throw new AppError(409, 'Product SKU already exists');
    }

    throw error;
  }
};

export const getProductStatus = async (productId) => {
  const product = await Product.findById(productId);

  if (!product) {
    throw new AppError(404, 'Product not found');
  }

  const reservedStock = await getTotalReserved(productId);
  const availableStock = product.totalStock - product.soldStock - reservedStock;

  return {
    totalStock: product.totalStock,
    soldStock: product.soldStock,
    reservedStock,
    availableStock,
  };
};
