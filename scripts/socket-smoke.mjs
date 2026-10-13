/**
 * Demo end-to-end del backend por Socket.IO.
 *
 * Simula dos jugadores reales: se registran por REST, abren una conexión
 * Socket.IO cada uno con su JWT, se retan en el lobby, aceptan y juegan una
 * partida hasta el `game:over` (X gana). Al final consulta el scoreboard.
 *
 * Uso:
 *     node scripts/socket-smoke.mjs
 *     BASE_URL=http://localhost:3000 node scripts/socket-smoke.mjs
 *
 * Requiere el backend levantado (`npm run dev`) y la migración aplicada.
 */
import { io } from 'socket.io-client';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const TIMEOUT_MS = 8000;

/** Genera un sufijo único para no chocar con usernames ya usados. */
const suffix = () => Math.random().toString(36).slice(2, 8);

/**
 * Crea un usuario por REST y devuelve su token y datos.
 * @param {string} prefix - Prefijo legible del username.
 * @returns {Promise<{token: string, user: {id: string, username: string}}>}
 */
const register = async (prefix) => {
  const username = `${prefix}_${suffix()}`;
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: 'secret123' }),
  });

  if (!res.ok) {
    throw new Error(`register falló (${res.status}); ¿está el backend arriba?`);
  }
  return res.json();
};

/**
 * Abre un cliente Socket.IO autenticado.
 *
 * El JWT viaja en `auth.token`, exactamente igual que en el handshake real: es
 * el dato que el servidor valida ANTES de aceptar la conexión WebSocket.
 * @param {{token: string}} session - Sesión devuelta por `register`.
 * @returns {import('socket.io-client').Socket} El cliente conectado.
 */
const connect = (session) =>
  io(BASE_URL, {
    auth: { token: session.token },
    transports: ['websocket'],
    reconnection: false,
  });

/** Espera a que ocurra un evento una sola vez. */
const once = (emitter, event) => new Promise((resolve) => emitter.once(event, resolve));

/** Imprime un paso numerado para seguir la traza por consola. */
let step = 0;
const log = (msg) => console.log(`${String(++step).padStart(2, '0')}. ${msg}`);

const run = async () => {
  console.log(`Backend: ${BASE_URL}\n`);

  // 1. Alta de dos jugadores por REST (HTTP/TCP en el puerto 3000).
  const playerX = await register('smoke_x');
  const playerO = await register('smoke_o');
  log(`Jugadores registrados: X=${playerX.user.username}  O=${playerO.user.username}`);

  // 2. Handshake Socket.IO con JWT para cada jugador.
  const socketX = connect(playerX);
  const socketO = connect(playerO);
  await Promise.all([once(socketX, 'connect'), once(socketO, 'connect')]);
  log('Dos conexiones WebSocket autenticadas establecidas.');

  // 3. El servidor difunde la lista de presencia a todos (incluido uno mismo).
  const online = await once(socketX, 'users:online');
  log(`users:online -> ${online.users.map((u) => u.username).join(', ')}`);

  // 4. X reta a O; el servidor enruta la invitación solo a O.
  const receiveInvite = once(socketO, 'lobby:invite:received');
  socketX.emit('lobby:invite', { toUserId: playerO.user.id });
  const invite = await receiveInvite;
  log(`lobby:invite:received en O -> de ${invite.fromUsername}`);

  // 5. O acepta; el lobby empareja y arranca la partida (game:started + game:state).
  const started = once(socketX, 'game:started');
  const initialState = once(socketX, 'game:state');
  socketO.emit('lobby:invite:accept', { inviteId: invite.inviteId });
  const game = await started;
  const firstState = await initialState;
  log(`game:started -> gameId=${game.gameId} (X=${game.playerX}, O=${game.playerO})`);
  log(`game:state inicial, turno de ${firstState.currentTurn}`);

  // 6. Jugadas alternadas. X gana con la fila superior (0,1,2).
  const move = async (socket, position) => {
    const state = once(socketX, 'game:state');
    socket.emit('game:move', { gameId: game.gameId, position });
    return state;
  };

  const clientOf = { [playerX.user.username]: socketX, [playerO.user.username]: socketO };
  const script = [
    [playerX.user.username, 0],
    [playerO.user.username, 3],
    [playerX.user.username, 1],
    [playerO.user.username, 4],
  ];

  for (const [username, position] of script) {
    const state = await move(clientOf[username], position);
    log(`game:state -> [${state.board.map((c) => c ?? '_').join(' ')}] turno ${state.currentTurn}`);
  }

  const finalBoard = once(socketX, 'game:state');
  const gameOver = once(socketX, 'game:over');
  socketX.emit('game:move', { gameId: game.gameId, position: 2 });
  const wonBoard = await finalBoard;
  log(`game:state -> [${wonBoard.board.map((c) => c ?? '_').join(' ')}]`);
  const over = await gameOver;
  log(`game:over -> result=${over.result} winner=${over.winner}`);

  // 7. El resultado quedó persistido: el scoreboard lo refleja.
  const scoreboard = await fetch(`${BASE_URL}/api/scoreboard`).then((r) => r.json());
  log(`scoreboard -> ${JSON.stringify(scoreboard.leaderboard)}`);

  socketX.close();
  socketO.close();
  console.log('\nOK: flujo completo verificado.');
  process.exit(0);
};

const timeout = setTimeout(() => {
  console.error(`\nTIMEOUT: no se completó el flujo en ${TIMEOUT_MS} ms.`);
  process.exit(1);
}, TIMEOUT_MS);
timeout.unref();

run().catch((error) => {
  console.error(`\nERROR: ${error.message}`);
  process.exit(1);
});
