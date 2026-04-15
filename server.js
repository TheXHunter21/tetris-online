const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});
const PORT = process.env.PORT || 3000;

app.use(express.static('public'));

const rooms = {};

function generateRoomCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code;
  do {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (io.sockets.adapter.rooms.has(code));
  return code;
}

io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);

  socket.on('createRoom', (data) => {
    const roomCode = generateRoomCode();
    socket.join(roomCode);
    
    // Handle both legacy (timeLimit as number) and new format (object with timeLimit and rules)
    const timeLimit = typeof data === 'number' ? data : data.timeLimit;
    const rules = typeof data === 'number' ? { ruleHold: true, ruleGarbage: true } : (data.rules || { ruleHold: true, ruleGarbage: true });
    
    rooms[roomCode] = {
      timeLimit,
      rules,
      players: { [socket.id]: { score: 0 } },
      rematchRequests: 0,
      sharedLines: 0,
      currentLevel: 1,
    };
    console.log(`Room created: ${roomCode} by ${socket.id} with timeLimit ${timeLimit} and rules`, rules);
    socket.emit('roomCreated', { roomCode });
  });

  socket.on('joinRoom', (roomCode) => {
    const code = String(roomCode).trim().toUpperCase();
    const room = io.sockets.adapter.rooms.get(code);

    if (!room) {
      socket.emit('lobbyError', 'Room not found.');
      return;
    }

    if (room.size !== 1) {
      socket.emit('lobbyError', 'Room is full or unavailable.');
      return;
    }

    socket.join(code);
    rooms[code].players[socket.id] = { score: 0 };
    console.log(`${socket.id} joined room ${code}`);
    io.to(code).emit('roomJoined', { roomCode: code });
    io.to(code).emit('gameReady', { roomCode: code, timeLimit: rooms[code].timeLimit, rules: rooms[code].rules });
  });

  socket.on('updateScore', (score) => {
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        rooms[roomCode].players[socket.id].score = score;
        const otherPlayerId = Object.keys(rooms[roomCode].players).find(id => id !== socket.id);
        if (otherPlayerId) {
          socket.to(roomCode).emit('opponentScoreUpdated', score);
        }
        break;
      }
    }
  });

  socket.on('sendBoardState', (data) => {
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        socket.to(roomCode).emit('opponentBoardUpdate', data);
        break;
      }
    }
  });

  socket.on('sendGarbage', (lines) => {
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        socket.to(roomCode).emit('receiveGarbage', lines);
        break;
      }
    }
  });

  socket.on('sharedLinesCleared', (lines) => {
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        const room = rooms[roomCode];
        room.sharedLines += lines;
        const newLevel = Math.floor(room.sharedLines / 5) + 1;
        if (newLevel > room.currentLevel) {
          room.currentLevel = newLevel;
          io.to(roomCode).emit('syncSharedLevel', newLevel);
        }
        break;
      }
    }
  });

  socket.on('playerLost', () => {
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        const room = rooms[roomCode];
        const winnerId = Object.keys(room.players).find(id => id !== socket.id);
        const loserScore = room.players[socket.id].score;
        const winnerScore = room.players[winnerId].score;
        const winnerSocket = io.sockets.sockets.get(winnerId);
        
        winnerSocket.emit('matchEnded', { winnerId, reason: 'survival', yourScore: winnerScore, opponentScore: loserScore });
        socket.emit('matchEnded', { winnerId, reason: 'survival', yourScore: loserScore, opponentScore: winnerScore });
        
        console.log(`Match ended in room ${roomCode} by survival`);
        // ELIMINADO: delete rooms[roomCode]; para permitir revanchas
        break;
      }
    }
  });

  socket.on('timeUp', () => {
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        const room = rooms[roomCode];
        const players = Object.entries(room.players);
        const [player1, player2] = players;
        const score1 = player1[1].score;
        const score2 = player2[1].score;
        let winnerId = null;
        let isTie = false;
        
        if (score1 > score2) {
          winnerId = player1[0];
        } else if (score2 > score1) {
          winnerId = player2[0];
        } else {
          isTie = true;
        }
        
        const player1Socket = io.sockets.sockets.get(player1[0]);
        const player2Socket = io.sockets.sockets.get(player2[0]);
        
        player1Socket.emit('matchEnded', { winnerId, reason: 'score', isTie, yourScore: score1, opponentScore: score2 });
        player2Socket.emit('matchEnded', { winnerId, reason: 'score', isTie, yourScore: score2, opponentScore: score1 });
        
        console.log(`Match ended in room ${roomCode} by time`);
        // ELIMINADO: delete rooms[roomCode]; para permitir revanchas
        break;
      }
    }
  });

  socket.on('requestRematch', () => {
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        const room = rooms[roomCode];
        room.rematchRequests += 1;
        if (room.rematchRequests === 1) {
          socket.to(roomCode).emit('rematchRequested');
        } else if (room.rematchRequests === 2) {
          // Reset scores
          Object.keys(room.players).forEach(id => {
            room.players[id].score = 0;
          });
          room.rematchRequests = 0;
          room.sharedLines = 0;
          room.currentLevel = 1;
          io.to(roomCode).emit('startRematch');
        }
        break;
      }
    }
  });

  socket.on('disconnect', () => {
    console.log('A user disconnected:', socket.id);
    for (const roomCode in rooms) {
      if (rooms[roomCode].players[socket.id]) {
        delete rooms[roomCode].players[socket.id];
        if (Object.keys(rooms[roomCode].players).length === 0) {
          delete rooms[roomCode];
        }
        break;
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
