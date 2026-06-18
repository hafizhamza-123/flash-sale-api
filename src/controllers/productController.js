import * as productService from '../services/productService.js';

export const createProduct = async (req, res, next) => {
  try {
    const product = await productService.createProduct(req.body);
    return res.status(201).json(product);
  } catch (error) {
    return next(error);
  }
};

export const getProductStatus = async (req, res, next) => {
  try {
    const status = await productService.getProductStatus(req.params.productId);
    return res.json(status);
  } catch (error) {
    return next(error);
  }
};
