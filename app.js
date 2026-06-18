import express from 'express';
import productRoutes from './src/routes/product.routes.js';
import reservationRoutes from './src/routes/reservation.routes.js';
import { AppError, errorHandler } from './src/middleware/errorHandler.js';

const app = express();

app.disable('x-powered-by');

app.use(express.json({ limit: '10kb' }));

app.get('/health', (req, res) => {
  res.json({ success: true, message: 'Flash Sale API is running' });
});

app.use('/api/products', productRoutes);
app.use('/api/reservations', reservationRoutes);

app.use((req, res, next) => {
  next(new AppError(404, 'Route not found'));
});

app.use(errorHandler);

export default app;
