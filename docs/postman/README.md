# Postman — Redes2 Capstone Backend

Colección de pruebas manuales del backend (Express + Socket.IO) del capstone de
*Redes de Computadoras 2*. Cubre **completo el flujo de autenticación (T-02B, ya
implementado)** y deja preparados, con el contrato ya escrito, los endpoints que
todavía son stubs.

## Ficheros

| Fichero | Contenido |
|---|---|
| `capstone-backend.postman_collection.json` | 18 requests en 6 carpetas + 32 aserciones activas (`pm.test`) y 9 desactivadas (`pm.test.skip`) |
| `capstone-backend.postman_environment.json` | Environment `Capstone Backend · Local` (URL base y credenciales de prueba) |

## Requisitos

- Postman (o cualquier runner compatible con colecciones v2.1.0).
- API levantada en local:

      cp .env.example .env
      npm install
      npm run prisma:deploy     # aplica la migración inicial (o prisma:migrate en desarrollo)
      npm run dev               # http://localhost:3000

## Importar

1. Postman → **File → Import** → selecciona los dos `.json` de esta carpeta.
2. Selecciona el environment **Capstone Backend · Local** (selector de la esquina superior derecha).
3. Si tu API no escucha en `http://localhost:3000`, cambia `baseUrl` en el environment.

## Variables

| Variable | Vive en | La escribe | Para qué |
|---|---|---|---|
| `baseUrl` | environment | tú | URL base de la API |
| `password` | environment | tú | Password válido de prueba (`secretpassword`, cumple la regla 6-72) |
| `wrongPassword` | environment | tú | Password incorrecto para el caso `401` |
| `gameId` | environment | tú | Id de partida real para los placeholders de games |
| `registerUsername` | colección | request 01 | Username único por ejecución (`px{{$timestamp}}`, 12 caracteres) |
| `token` | colección | requests 01 y 06 | JWT que usan `/me` y los placeholders |
| `userId`, `username` | colección | requests 01 y 06 | Trazabilidad del usuario autenticado |
| `tamperedToken` | colección | request 12 | Copia del token con la firma alterada |

> **No muevas `token`, `registerUsername` ni `tamperedToken` al environment.**
> Postman resuelve el environment con prioridad sobre las variables de colección:
> si `token` existiese (aunque estuviese vacío) en el environment, el
> `pm.collectionVariables.set(...)` del request 01 quedaría tapado y `/me`
> respondería `401`.

## Orden de ejecución

La carpeta `01 · Auth` está encadenada: `01 · Register (201)` crea el usuario y guarda
`token`, `userId` y `username`; los requests `02`-`12` los reutilizan para probar el
happy path y los errores. Ejecuta la carpeta completa con el **Collection Runner**
(todas las aserciones deben pasar) o los requests en orden.

El username se genera con `{{$timestamp}}` porque las reglas de T-02B exigen
`^[A-Za-z0-9_]{3,20}$`: `px` + 10 dígitos = 12 caracteres válidos y únicos por corrida.

## Cobertura actual

| Carpeta | Issue | Requests | Estado |
|---|---|---|---|
| `00 · Sanity` | — | 1 | ✅ `GET /health` implementado |
| `01 · Auth (T-02B)` | #3 | 12 | ✅ implementado y verificado (register, login, me, 400/401) |
| `02 · Users` | #6 / #7 | 1 | ⏳ stub → hoy responde `500`, aserciones desactivadas |
| `03 · Games` | #9 | 2 | ⏳ stub → hoy responde `500` (`404` si `gameId` está vacío) |
| `04 · Scoreboard` | #12 (T-11A) | 1 | ⏳ stub → hoy responde `500` |
| `05 · Realtime Socket.IO` | #5 (T-05) | 1 | ⏳ Socket.IO no está montado → hoy responde `404` |

Casos de `01 · Auth`: registro válido (`201`), username duplicado (`400`), sin password
(`400`), username con formato inválido (`400`), body vacío (`400`), login válido (`200`),
password incorrecto (`401`), usuario inexistente (`401`), `/me` con Bearer válido (`200`),
`/me` sin token / token inválido / token alterado (`401`). En `01`, `06` y `09` se verifica
explícitamente que `passwordHash` **nunca** aparece en la respuesta.

## Cómo se verificó esta colección

Además de revisarse a mano, la colección se validó automáticamente:

1. **Estructura**: JSON válido, `info.schema` = colección v2.1.0, `description` como string en
   carpetas y requests, y **sintaxis JavaScript correcta en todos los scripts** (`test` y
   `prerequest`). Resultado: 18 requests, 32 aserciones activas, 9 desactivadas, 0 problemas.
2. **En vivo**: se levantó la API contra PostgreSQL y se ejecutaron los 18 requests desde la
   colección, comparando cada respuesta real con las aserciones activas del propio script
   (`to.have.status(...)` y `to.eql({ error: ... })`). Resultado: **13/13 requests
   implementadas cumplen sus aserciones** y los 5 placeholders devuelven exactamente lo que
   documentan (`500` en users/games/scoreboard, `404` en `/api/games/` con `gameId` vacío y
   `404` en el handshake de engine.io).

## Mantenimiento al implementar un issue pendiente

1. Quita `PENDING T-xx` del nombre de la carpeta y actualiza su descripción.
2. En cada request, reemplaza `pm.test.skip(` por `pm.test(` y borra el comentario
   `// PENDING ...`.
3. Añade los casos nuevos (por ejemplo la protección `401` si el endpoint queda detrás de
   `requireAuth`) y actualiza la tabla de cobertura de este README.
4. Vuelve a ejecutar la colección con el Collection Runner.

## Notas de seguridad

- Las credenciales del environment son ficticias y solo sirven en local.
- No guardes tokens reales: `token` está vacío por diseño y los scripts lo sobrescriben en
  cada corrida.
- El caso "token expirado" no se prueba aquí porque Postman no tiene el `JWT_SECRET`; está
  cubierto por los tests unitarios del repo (`tests/unit/auth/auth.middleware.test.js`).

## Referencias

- [`../API.md`](../API.md) — contrato REST (auth, users, games, scoreboard).
- [`../EVENTS.md`](../EVENTS.md) — contrato de eventos WebSocket y códigos de error.
