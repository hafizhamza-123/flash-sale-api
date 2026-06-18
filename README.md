# Flash Sale Reservation API

A production-ready backend API for flash sale inventory reservations. Users can temporarily reserve limited-stock products with Redis-backed TTL locks, then finalize purchases into MongoDB orders without deducting stock before checkout.

## Tech Stack

- Node.js with ES Modules: modern JavaScript runtime and native `import`/`export` syntax.
- Express.js: lightweight HTTP API framework.
- MongoDB with Mongoose: durable product and order records with schema validation and transactions.
- Redis with ioredis: fast temporary reservation storage, atomic `SET NX`, TTL expiration, and keyspace notifications.
- express-validator: request validation before controller execution.
- express-rate-limit: request throttling on reservation routes.
- dotenv: environment variable loading.
- nodemon: local development reloads.

## Getting Started

Create a local `.env` file from `.env.example`, then start everything with one command:

```bash
cp .env.example .env
docker-compose up --build
```

The API runs on `http://localhost:3000`.

## Endpoints

### Health Check

```http
GET /health
```

Response:

```json
{
  "success": true,
  "message": "Flash Sale API is running"
}
```

### Create Product

```http
POST /api/products
Content-Type: application/json
```

Request:

```json
{
  "name": "Limited Edition Sneakers",
  "sku": "SNEAKER-001",
  "totalStock": 100
}
```

Response:

```json
{
  "_id": "665f2b3a6f7d9f0012a11111",
  "name": "Limited Edition Sneakers",
  "sku": "SNEAKER-001",
  "totalStock": 100,
  "soldStock": 0,
  "createdAt": "2026-06-18T10:00:00.000Z",
  "__v": 0
}
```

### Reserve Product

```http
POST /api/reservations/:productId
Content-Type: application/json
```

Request:

```json
{
  "userId": "user-123",
  "quantity": 2
}
```

Response:

```json
{
  "reservationId": "user-123:665f2b3a6f7d9f0012a11111",
  "expiresIn": 600
}
```

Error responses:

```json
{
  "success": false,
  "message": "Already reserved"
}
```

```json
{
  "success": false,
  "message": "Insufficient stock"
}
```

### Checkout Reservation

```http
POST /api/reservations/:reservationId/checkout
```

Example:

```http
POST /api/reservations/user-123:665f2b3a6f7d9f0012a11111/checkout
```

Response:

```json
{
  "_id": "665f2c2a6f7d9f0012a22222",
  "userId": "user-123",
  "productId": "665f2b3a6f7d9f0012a11111",
  "quantity": 2,
  "status": "completed",
  "createdAt": "2026-06-18T10:05:00.000Z",
  "__v": 0
}
```

Expired or missing reservation response:

```json
{
  "success": false,
  "message": "Reservation not found or expired"
}
```

### Cancel Reservation

```http
DELETE /api/reservations/:reservationId
```

Example:

```http
DELETE /api/reservations/user-123:665f2b3a6f7d9f0012a11111
```

Response:

```json
{
  "message": "Reservation cancelled"
}
```

### Product Stock Status

```http
GET /api/products/:productId/status
```

Response:

```json
{
  "totalStock": 100,
  "soldStock": 10,
  "reservedStock": 5,
  "availableStock": 85
}
```

### Batch Reservation

```http
POST /api/reservations/batch
Content-Type: application/json
```

Request:

```json
{
  "userId": "user-123",
  "items": [
    {
      "productId": "665f2b3a6f7d9f0012a11111",
      "quantity": 1
    },
    {
      "productId": "665f2b3a6f7d9f0012a33333",
      "quantity": 2
    }
  ]
}
```

Success response:

```json
{
  "results": [
    {
      "productId": "665f2b3a6f7d9f0012a11111",
      "success": true,
      "reservation": {
        "reservationId": "user-123:665f2b3a6f7d9f0012a11111",
        "expiresIn": 600
      }
    }
  ]
}
```

Partial failure response uses HTTP `207`:

```json
{
  "results": [
    {
      "productId": "665f2b3a6f7d9f0012a11111",
      "success": false,
      "message": "Rolled back because another reservation failed"
    },
    {
      "productId": "665f2b3a6f7d9f0012a33333",
      "success": false,
      "message": "Insufficient stock"
    }
  ]
}
```

## How Reservation Locks Work

When a user reserves a product, the API calculates available stock as:

```text
availableStock = totalStock - soldStock - reservedStock
```

If enough stock is available, Redis stores a temporary key:

```text
reservation:userId:productId
```

The key is written with `SET key quantity EX 600 NX`. `NX` means Redis only creates the key if it does not already exist, so the same user cannot reserve the same product twice while a reservation is active. `EX 600` gives the reservation a 10-minute lifetime.

## How Expiration Works

Reservations live only in Redis until checkout. Redis automatically removes each reservation key when its TTL expires. The app enables keyspace notifications with `notify-keyspace-events Ex` and subscribes to `__keyevent@0__:expired`, logging every auto-released reservation. No MongoDB update is needed on expiration because stock is only incremented when checkout succeeds.

## How Overselling Is Prevented

Before creating a reservation, the service reads the product from MongoDB and calculates currently reserved stock by scanning Redis reservation keys for that product. It uses Redis `SCAN` with a product-specific pattern and `MGET` to sum quantities, avoiding production-unsafe `KEYS *`.

Reservation creation is wrapped in a short Redis product lock, so concurrent requests for the same product do not all calculate availability from the same stale snapshot. The reservation write itself uses Redis `SET NX EX`, making the per-user reservation lock atomic. Checkout uses a reservation-level Redis lock plus a Mongoose session and transaction so `soldStock` increment and `Order` creation commit together.

## Batch Reservation Rollback

Batch reservations run each item with `Promise.allSettled`. If every item succeeds, the API returns all reservation IDs. If any item fails, the service deletes every Redis key created by successful items in that batch and returns HTTP `207` with a per-item success or failure result.
