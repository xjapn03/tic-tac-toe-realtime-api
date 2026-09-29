# REST API Contract

This document outlines the available REST endpoints in the Tic-Tac-Toe Capstone Backend.

## Authentication

### `POST /api/auth/register`
Creates a new user.
*   **Body:** `{ "username": "playerX", "password": "secretpassword" }`
*   **Success Response (201):** `{ "token": "jwt.token.string", "user": { "id": "uuid", "username": "playerX" } }`
*   **Error Responses:** 
    *   `400` Bad Request (missing fields, username taken)

### `POST /api/auth/login`
Authenticates a user and returns a JWT.
*   **Body:** `{ "username": "playerX", "password": "secretpassword" }`
*   **Success Response (200):** `{ "token": "jwt.token.string", "user": { "id": "uuid", "username": "playerX" } }`
*   **Error Responses:** 
    *   `401` Unauthorized (invalid credentials)

### `GET /api/auth/me`
Retrieves the currently authenticated user's profile. Requires JWT in `Authorization: Bearer <token>` header.
*   **Success Response (200):** `{ "user": { "id": "uuid", "username": "playerX" } }`
*   **Error Responses:** 
    *   `401` Unauthorized

## Users

### `GET /api/users/online`
Retrieves the list of currently online users.
*(Note: Implementation pending)*
*   **Success Response (200):** `{ "users": [{ "id": "uuid", "username": "playerX" }] }`

## Games

### `GET /api/games/history`
Retrieves the match history for the authenticated user.
*(Note: Implementation pending)*
*   **Success Response (200):** `{ "games": [...] }`

### `GET /api/games/:id`
Retrieves the details and final state of a specific game.
*(Note: Implementation pending)*
*   **Success Response (200):** `{ "game": { "id": "uuid", "board": [...], ... } }`

## Scoreboard

### `GET /api/scoreboard`
Retrieves the global leaderboard.
*(Note: Implementation pending)*
*   **Success Response (200):** `{ "leaderboard": [{ "username": "playerX", "wins": 10 }] }`
