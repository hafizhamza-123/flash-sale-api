import * as reservationService from '../services/reservationService.js';

export const reserveProduct = async (req, res, next) => {
  try {
    const reservation = await reservationService.reserve({
      productId: req.params.productId,
      ...req.body,
    });

    return res.status(201).json(reservation);
  } catch (error) {
    return next(error);
  }
};

export const checkoutReservation = async (req, res, next) => {
  try {
    const order = await reservationService.checkout(req.params.reservationId);
    return res.json(order);
  } catch (error) {
    return next(error);
  }
};

export const cancelReservation = async (req, res, next) => {
  try {
    const result = await reservationService.cancelReservation(
      req.params.reservationId
    );

    return res.json(result);
  } catch (error) {
    return next(error);
  }
};

export const batchReserve = async (req, res, next) => {
  try {
    const result = await reservationService.batchReserve(req.body);
    return res.status(result.statusCode).json({ results: result.results });
  } catch (error) {
    return next(error);
  }
};
