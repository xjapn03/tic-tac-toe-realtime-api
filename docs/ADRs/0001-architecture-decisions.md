# ADR 0001: Architecture Decisions

## Status
Accepted

## Context
We are building a real-time multiplayer Tic-Tac-Toe game using Node.js for the capstone project of "Redes de Computadoras 2". The system needs to support real-time interactions, WebSocket connections, secure data transfer, and persistent storage of games and users.

## Decision
1. **Monolithic Architecture**: We will build a single Node.js Express server to handle both REST API endpoints (auth, history) and WebSocket connections (Socket.IO).
2. **WebSocket over TCP/IP**: Socket.IO will be used for real-time bidirectional event-based communication.
3. **Database**: PostgreSQL will be used as the persistent relational database, mapped with Prisma ORM.
4. **Authentication**: Stateless JWT (JSON Web Tokens) will be used to secure both REST endpoints and WebSocket handshakes.
5. **Event-Driven Internals**: An internal Pub/Sub mechanism (EventBus) will be used to decouple socket handlers from business logic modules.

## Consequences
- Simplifies deployment (a single backend container).
- Easy to share state (like in-memory online users) across the application.
- Requires careful handling of Socket.IO connections to avoid memory leaks.
