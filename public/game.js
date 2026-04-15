const socket = io();
const canvas = document.getElementById('tetris');
const context = canvas.getContext('2d');
const currentScoreElement = document.getElementById('currentScore');
const bestScoreElement = document.getElementById('bestScore');
const opponentScoreElement = document.getElementById('opponentScore');
const restartBtn = document.getElementById('restartBtn');
const lobbyOverlay = document.getElementById('lobbyOverlay');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const roomInput = document.getElementById('roomInput');
const roomCodeDisplay = document.getElementById('roomCodeDisplay');
const copyCodeBtn = document.getElementById('copyCodeBtn');
const lobbyMessage = document.getElementById('lobbyMessage');
const timeLimitSelect = document.getElementById('timeLimit');
const timerDisplay = document.getElementById('timerDisplay');
const levelDisplay = document.getElementById('levelDisplay');
const nextCanvas = document.getElementById('nextCanvas');
const nextContext = nextCanvas.getContext('2d');
const opponentCanvas = document.getElementById('opponentCanvas');
const opponentContext = opponentCanvas.getContext('2d');
const opponentBoardContainer = document.getElementById('opponentBoardContainer');
const garbageRatioSelect = document.getElementById('garbageRatio');
const garbageRatioContainer = document.getElementById('garbageRatioContainer');
const attackMessage = document.getElementById('attackMessage');
const infiniteModeRules = document.getElementById('infiniteModeRules');
const infiniteLevelSystem = document.getElementById('infiniteLevelSystem');
const infiniteFixedLevel = document.getElementById('infiniteFixedLevel');
const infiniteFixedLevelContainer = document.getElementById('infiniteFixedLevelContainer');
const holdCanvas = document.getElementById('holdCanvas');
const holdContext = holdCanvas.getContext('2d');
const settingsBtn = document.getElementById('settingsBtn');
const settingsModal = document.getElementById('settingsModal');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const ruleHoldCheckbox = document.getElementById('ruleHold');
const ruleGarbageCheckbox = document.getElementById('ruleGarbage');

const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 25;
const OPP_BLOCK_SIZE = 10;
let currentDropInterval = 1000;

const colors = {
  I: '#00ffff', J: '#0000ff', L: '#ff7f00', O: '#ffff00',
  S: '#00ff00', T: '#aa00ff', Z: '#ff0000',
};

const tetrominoes = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  O: [[1, 1], [1, 1]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
};

const board = createMatrix(COLS, ROWS);
let activePiece = createPiece();
let nextPiece = createPiece();
let holdPiece = null;
let canHold = true;
let currentRules = { ruleHold: true, ruleGarbage: true, garbageRatio: 2 };
let dropCounter = 0;
let lastTime = 0;
let score = 0;
let highScore = parseInt(localStorage.getItem('tetrisHighScore'), 10) || 0;
let isGameOver = false;
let isLobbyOpen = true;
let animationFrameId = null;
let currentRoomCode = '';
let timerInterval = null;
let timeRemaining = 0;
let currentTimeLimit = 0;
let rematchMessage = '';
let level = 1;
let linesClearedTotal = 0;
let particles = [];
// Añadida la variable lastIsTie para recordar el estado al pedir revancha
let lastIsWinner, lastIsTie, lastReason, lastYourScore, lastOpponentScore;

// Audio setup
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function resumeAudio() {
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playSound(type, freq, duration, vol = 0.1) {
  if (audioCtx.state !== 'running') return;
  const oscillator = audioCtx.createOscillator();
  const gainNode = audioCtx.createGain();
  
  oscillator.connect(gainNode);
  gainNode.connect(audioCtx.destination);
  
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gainNode.gain.setValueAtTime(vol, audioCtx.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  
  oscillator.start(audioCtx.currentTime);
  oscillator.stop(audioCtx.currentTime + duration);
}

function playMoveSound() {
  playSound('triangle', 300, 0.05, 0.05);
}

function playRotateSound() {
  playSound('triangle', 400, 0.05, 0.05);
}

function playHardDropSound() {
  if (!audioCtx) return;
  const t = audioCtx.currentTime;

  // CAPA 1: El peso del bloque (Un "thump" grave y muy corto)
  const osc = audioCtx.createOscillator();
  const oscGain = audioCtx.createGain();
  osc.type = 'triangle'; // Onda triangular da un tono más a madera/tierra
  osc.frequency.setValueAtTime(120, t);
  osc.frequency.exponentialRampToValueAtTime(30, t + 0.08); // Cae a muy grave rápido
  
  oscGain.gain.setValueAtTime(0.4, t);
  oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.08);
  
  osc.connect(oscGain);
  oscGain.connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + 0.1);

  // CAPA 2: La textura del bloque (Ruido blanco filtrado para sonar a tierra)
  const bufferSize = audioCtx.sampleRate * 0.1; // 0.1 segundos de duración
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1; // Genera estática
  }
  
  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;

  // Filtro pasa-bajos: Esto es vital, ahoga la estática para que suene suave y opaco
  const noiseFilter = audioCtx.createBiquadFilter();
  noiseFilter.type = 'lowpass';
  noiseFilter.frequency.setValueAtTime(400, t); 

  const noiseGain = audioCtx.createGain();
  noiseGain.gain.setValueAtTime(0.5, t); // Volumen de la textura
  noiseGain.gain.exponentialRampToValueAtTime(0.01, t + 0.08);

  noise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(audioCtx.destination);
  
  noise.start(t);
}

function playLockSound() {
  playSound('sine', 150, 0.1, 0.08);
}

function playClearLineSound() {
  if (audioCtx.state !== 'running') return;
  const notes = [800, 1000, 1200, 1500];
  notes.forEach((freq, index) => {
    setTimeout(() => playSound('square', freq, 0.1, 0.05), index * 50);
  });
}

function playEpicClearSound() {
  if (audioCtx.state !== 'running') return;
  const notes = [600, 800, 1000, 1200, 1500, 1800];
  notes.forEach((freq, index) => {
    setTimeout(() => playSound('square', freq, 0.15, 0.06), index * 60);
  });
}

function playGameOverSound() {
  if (audioCtx.state !== 'running') return;
  const notes = [400, 350, 300, 250, 200];
  notes.forEach((freq, index) => {
    setTimeout(() => playSound('sawtooth', freq, 0.2, 0.08), index * 150);
  });
}

function emitBoardState() {
  if (currentRoomCode) {
    socket.emit('sendBoardState', {
      board: board,
      activePiece: {
        matrix: activePiece.matrix,
        color: activePiece.color,
        pos: activePiece.pos
      }
    });
  }
}

function createMatrix(cols, rows) {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}

function createPiece() {
  const pieces = Object.keys(tetrominoes);
  const type = pieces[Math.floor(Math.random() * pieces.length)];
  const matrix = tetrominoes[type];
  const width = matrix[0].length;
  const x = Math.floor(Math.random() * (COLS - width + 1));
  return { matrix, color: colors[type], pos: { x, y: 0 } };
}

function triggerScoreAnimation(element) {
  element.classList.add('score-animate');
  setTimeout(() => {
    element.classList.remove('score-animate');
  }, 300);
}

function updateScore() {
  const previousScore = parseInt(currentScoreElement.textContent.split(': ')[1]) || 0;
  currentScoreElement.textContent = `Score: ${score}`;
  bestScoreElement.textContent = `Best: ${highScore}`;
  if (currentRoomCode) {
    socket.emit('updateScore', score);
  }
  if (score > previousScore) {
    triggerScoreAnimation(currentScoreElement);
  }
}

function saveHighScore() {
  if (score > highScore) {
    highScore = score;
    localStorage.setItem('tetrisHighScore', highScore);
  }
}

function resetBoard() {
  board.forEach(row => row.fill(0));
}

function showLobbyMessage(message, isError = false) {
  lobbyMessage.textContent = message;
  lobbyMessage.style.color = isError ? '#ff6262' : '#f0f0f0';
}

function startGame(timeLimit) {
  isLobbyOpen = false;
  isGameOver = false;
  score = 0;
  level = 1;
  linesClearedTotal = 0;
  currentDropInterval = 1000;
  holdPiece = null;
  canHold = true;
  resetBoard();
  activePiece = createPiece();
  nextPiece = createPiece();
  dropCounter = 0;
  lastTime = 0;
  
  restartBtn.style.display = 'none';
  lobbyOverlay.style.display = 'none';
  copyCodeBtn.style.display = 'none';
  timerDisplay.style.display = 'block';
  
  updateScore();
  levelDisplay.textContent = 'Level: 1';
  currentTimeLimit = timeLimit;
  
  if (timeLimit === 'infinity') {
    startTimer('infinity');
    // Handle infinite mode leveling
    if (currentRules.infiniteLevelSystem === 'fixed') {
      level = parseInt(currentRules.infiniteFixedLevel) || 1;
      currentDropInterval = Math.max(100, 1000 - ((level - 1) * 100));
      levelDisplay.textContent = `Level: ${level}`;
    }
  } else {
    startTimer(parseInt(timeLimit));
  }
  
  drawNextPiece();
  drawHoldPiece();
  
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  animationFrameId = requestAnimationFrame(update);
  emitBoardState();
}

function startTimer(limit) {
  // Limpiamos cualquier reloj anterior por si acaso
  if (timerInterval) clearInterval(timerInterval);
  
  if (limit === 'infinity') {
    // Modo Infinito: Cuenta hacia ARRIBA
    timeRemaining = 0;
    updateTimerDisplay();
    timerInterval = setInterval(() => {
      timeRemaining++;
      updateTimerDisplay();
    }, 1000);
  } else {
    // Modo Normal: Cuenta hacia ABAJO
    timeRemaining = limit * 60;
    updateTimerDisplay();
    timerInterval = setInterval(() => {
      timeRemaining--;
      updateTimerDisplay();
      if (timeRemaining <= 0) {
        clearInterval(timerInterval);
        socket.emit('timeUp');
      }
    }, 1000);
  }
}

function updateTimerDisplay() {
  const minutes = Math.floor(timeRemaining / 60);
  const seconds = timeRemaining % 60;
  timerDisplay.textContent = `Time: ${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function drawCell(x, y, color) {
  context.fillStyle = color;
  context.fillRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
  context.strokeStyle = '#111';
  context.lineWidth = 1;
  context.strokeRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
}

function drawBoard() {
  context.fillStyle = '#050505';
  context.fillRect(0, 0, canvas.width, canvas.height);
  
  // Draw faint grid for visible columns
  context.strokeStyle = '#1a1a1a';
  context.lineWidth = 1;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      context.strokeRect(x * BLOCK_SIZE, y * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
    }
  }
  
  // Draw placed pieces
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (board[y][x] !== 0) {
        drawCell(x, y, board[y][x]);
      }
    }
  }
}

function drawPiece(piece) {
  piece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (value !== 0) {
        drawCell(piece.pos.x + x, piece.pos.y + y, piece.color);
      }
    });
  });
}

function drawGhostPiece() {
  // Create a copy of the active piece
  const ghostPiece = {
    matrix: activePiece.matrix,
    color: activePiece.color,
    pos: { x: activePiece.pos.x, y: activePiece.pos.y }
  };
  
  // Simulate falling until collision
  while (!collide(board, ghostPiece)) {
    ghostPiece.pos.y++;
  }
  
  // Step back up one cell to find final resting place
  ghostPiece.pos.y--;
  
  // Draw ghost piece with transparency
  context.globalAlpha = 0.2;
  ghostPiece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (value !== 0) {
        context.fillStyle = ghostPiece.color;
        context.fillRect(
          (ghostPiece.pos.x + x) * BLOCK_SIZE,
          (ghostPiece.pos.y + y) * BLOCK_SIZE,
          BLOCK_SIZE,
          BLOCK_SIZE
        );
        context.strokeStyle = ghostPiece.color;
        context.lineWidth = 1;
        context.strokeRect(
          (ghostPiece.pos.x + x) * BLOCK_SIZE,
          (ghostPiece.pos.y + y) * BLOCK_SIZE,
          BLOCK_SIZE,
          BLOCK_SIZE
        );
      }
    });
  });
  context.globalAlpha = 1.0;
}

function drawNextPiece() {
  nextContext.fillStyle = '#000';
  nextContext.fillRect(0, 0, nextCanvas.width, nextCanvas.height);
  const blockSize = 20;
  const offsetX = (nextCanvas.width - nextPiece.matrix[0].length * blockSize) / 2;
  const offsetY = (nextCanvas.height - nextPiece.matrix.length * blockSize) / 2;
  
  nextPiece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (value !== 0) {
        nextContext.fillStyle = nextPiece.color;
        nextContext.fillRect(offsetX + x * blockSize, offsetY + y * blockSize, blockSize, blockSize);
        nextContext.strokeStyle = '#111';
        nextContext.lineWidth = 1;
        nextContext.strokeRect(offsetX + x * blockSize, offsetY + y * blockSize, blockSize, blockSize);
      }
    });
  });
}

function drawOpponent(data) {
  opponentContext.fillStyle = '#050505';
  opponentContext.fillRect(0, 0, opponentCanvas.width, opponentCanvas.height);
  
  // Draw placed pieces
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (data.board[y][x] !== 0) {
        opponentContext.fillStyle = data.board[y][x];
        opponentContext.fillRect(x * OPP_BLOCK_SIZE, y * OPP_BLOCK_SIZE, OPP_BLOCK_SIZE, OPP_BLOCK_SIZE);
        opponentContext.strokeStyle = '#111';
        opponentContext.lineWidth = 1;
        opponentContext.strokeRect(x * OPP_BLOCK_SIZE, y * OPP_BLOCK_SIZE, OPP_BLOCK_SIZE, OPP_BLOCK_SIZE);
      }
    }
  }
  
  // Draw active piece
  if (data.activePiece) {
    data.activePiece.matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value !== 0) {
          opponentContext.fillStyle = data.activePiece.color;
          opponentContext.fillRect(
            (data.activePiece.pos.x + x) * OPP_BLOCK_SIZE,
            (data.activePiece.pos.y + y) * OPP_BLOCK_SIZE,
            OPP_BLOCK_SIZE,
            OPP_BLOCK_SIZE
          );
          opponentContext.strokeStyle = '#111';
          opponentContext.lineWidth = 1;
          opponentContext.strokeRect(
            (data.activePiece.pos.x + x) * OPP_BLOCK_SIZE,
            (data.activePiece.pos.y + y) * OPP_BLOCK_SIZE,
            OPP_BLOCK_SIZE,
            OPP_BLOCK_SIZE
          );
        }
      });
    });
  }
}

function drawOverlay() {
  context.fillStyle = 'rgba(0, 0, 0, 0.75)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#ffcc00';
  context.font = '16px "Press Start 2P"'; // <-- Cambiado
  context.textAlign = 'center';
  context.fillText('GAME OVER', canvas.width / 2, canvas.height / 2);
}

function drawMatchEndOverlay(isWinner, isTie, reason, yourScore, opponentScore) {
  context.fillStyle = 'rgba(0, 0, 0, 0.9)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textAlign = 'center';
  
  let mainText = isWinner ? 'YOU WIN!' : 'YOU LOSE!';
  let mainColor = isWinner ? '#00ff00' : '#ff0000';

  if (isTie) {
    mainText = yourScore > 0 ? 'TIE!' : 'YOU LOSE!';
    mainColor = yourScore > 0 ? '#ffff00' : '#ff0000';
  }

  context.fillStyle = mainColor;
  context.font = '18px "Press Start 2P"'; // <-- Cambiado y ajustado tamaño
  context.fillText(mainText, canvas.width / 2, canvas.height / 2 - 40);
  
  context.font = '8px "Press Start 2P"'; // <-- Cambiado
  context.fillStyle = '#ffffff';
  context.fillText(`SCORE: ${yourScore} | OPP: ${opponentScore}`, canvas.width / 2, canvas.height / 2);
  
  context.font = '7px "Press Start 2P"'; // <-- Cambiado
  context.fillText(reason.toUpperCase(), canvas.width / 2, canvas.height / 2 + 30);
  
  if (rematchMessage) {
    context.fillStyle = '#ffff00';
    context.fillText(rematchMessage.toUpperCase(), canvas.width / 2, canvas.height / 2 + 60);
  }
}

function collide(board, piece) {
  for (let y = 0; y < piece.matrix.length; y++) {
    for (let x = 0; x < piece.matrix[y].length; x++) {
      if (piece.matrix[y][x] !== 0) {
        const boardX = piece.pos.x + x;
        const boardY = piece.pos.y + y;
        if (boardX < 0 || boardX >= COLS || boardY >= ROWS) return true;
        if (boardY >= 0 && board[boardY][boardX] !== 0) return true;
      }
    }
  }
  return false;
}

function rotate(matrix, direction = 1) {
  const rotated = matrix.map((_, index) => matrix.map(row => row[index]));
  return direction > 0 ? rotated.map(row => row.reverse()) : rotated.reverse();
}

function playerMove(offset) {
  if (isLobbyOpen || isGameOver) return;
  activePiece.pos.x += offset;
  if (collide(board, activePiece)) activePiece.pos.x -= offset;
  playMoveSound();
  emitBoardState();
}

function playerDrop() {
  if (isLobbyOpen || isGameOver) return;
  activePiece.pos.y += 1;
  if (collide(board, activePiece)) {
    activePiece.pos.y -= 1;
    playLockSound();
    lockPiece();
    if (!isGameOver) resetPiece();
  }
  dropCounter = 0;
  emitBoardState();
}

function playerHardDrop() {
  if (isLobbyOpen || isGameOver) return;
  
  // Drop piece and accumulate hard drop bonus
  while (!collide(board, activePiece)) {
    activePiece.pos.y++;
    score += 2; // 2 points per cell dropped
  }
  
  // Step back up and lock
  activePiece.pos.y -= 1;
  playHardDropSound();
  lockPiece();
  updateScore();
  
  if (!isGameOver) resetPiece();
  dropCounter = 0;
  emitBoardState();
}

function playerRotate() {
  if (isLobbyOpen || isGameOver) return;
  const originalX = activePiece.pos.x;
  const originalMatrix = activePiece.matrix;
  activePiece.matrix = rotate(activePiece.matrix);

  let offset = 1;
  while (collide(board, activePiece)) {
    activePiece.pos.x += offset;
    offset = -(offset + (offset > 0 ? 1 : -1));
    if (Math.abs(offset) > activePiece.matrix[0].length) {
      activePiece.matrix = originalMatrix;
      activePiece.pos.x = originalX;
      return;
    }
  }
  playRotateSound();
  emitBoardState();
}

function mergePiece(piece) {
  piece.matrix.forEach((row, y) => {
    row.forEach((value, x) => {
      if (value !== 0) {
        board[piece.pos.y + y][piece.pos.x + x] = piece.color;
      }
    });
  });
}

function clearLines() {
  let linesCleared = 0;
  outer: for (let y = ROWS - 1; y >= 0; y--) {
    for (let x = 0; x < COLS; x++) {
      if (board[y][x] === 0) continue outer;
    }
    
    // Spawn particles for each filled cell in this row before clearing
    for (let x = 0; x < COLS; x++) {
      if (board[y][x] !== 0) {
        const numParticles = Math.floor(Math.random() * 4) + 5; // 5-8 particles
        for (let i = 0; i < numParticles; i++) {
          particles.push({
            x: x * BLOCK_SIZE + BLOCK_SIZE / 2,
            y: y * BLOCK_SIZE + BLOCK_SIZE / 2,
            vx: (Math.random() - 0.5) * 4, // -2 to 2
            vy: -Math.random() * 4 - 1, // -5 to -1
            life: 1.0,
            size: Math.floor(Math.random() * 2) + 3, // 3-4 pixels
            color: board[y][x]
          });
        }
      }
    }
    
    board.splice(y, 1);
    board.unshift(Array(COLS).fill(0));
    linesCleared += 1;
    y += 1;
  }
  if (linesCleared > 0) {
    linesClearedTotal += linesCleared;
    score += linesCleared * 10;
    updateScore();
    
    // Handle leveling based on mode
    if (currentTimeLimit === 'infinity') {
      if (currentRules.infiniteLevelSystem === 'shared') {
        socket.emit('sharedLinesCleared', linesCleared);
      }
      // For fixed level, do nothing - level stays constant
    } else {
      updateLevel();
    }
    
    if (linesCleared === 1) {
      playClearLineSound();
    } else if (linesCleared > 1) {
      playEpicClearSound();
    }
    
    if (currentRules.ruleGarbage === true && currentRoomCode) {
      const ratio = parseFloat(currentRules.garbageRatio) || 2;
      const garbageToSend = Math.floor(linesCleared / ratio);
      if (garbageToSend > 0) {
        socket.emit('sendGarbage', garbageToSend);
        showAttackMessage(`Sent ${garbageToSend} Garbage!`);
      }
    }
  }
}

function updateLevel() {
  level = Math.floor(linesClearedTotal / 5) + 1;
  currentDropInterval = Math.max(100, 1000 - ((level - 1) * 100));
  levelDisplay.textContent = `Level: ${level}`;
}

function updateAndDrawParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const particle = particles[i];
    
    // Apply gravity
    particle.vy += 0.2;
    
    // Update position
    particle.x += particle.vx;
    particle.y += particle.vy;
    
    // Decrease life
    particle.life -= 0.02;
    
    // Draw particle
    if (particle.life > 0) {
      context.globalAlpha = Math.max(0, particle.life);
      context.fillStyle = particle.color;
      context.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
      context.globalAlpha = 1.0;
    } else {
      // Remove dead particles
      particles.splice(i, 1);
    }
  }
}

function lockPiece() {
  mergePiece(activePiece);
  clearLines();
  activePiece = nextPiece;
  nextPiece = createPiece();
  canHold = true;
  drawNextPiece();
  emitBoardState();
}

function playerHold() {
  if (isLobbyOpen || isGameOver) return;
  if (!canHold || currentRules.ruleHold === false) return;
  
  if (holdPiece === null) {
    // Store current piece, bring next to active
    holdPiece = JSON.parse(JSON.stringify(activePiece));
    activePiece = JSON.parse(JSON.stringify(nextPiece));
    nextPiece = createPiece();
  } else {
    // Swap active and hold
    let temp = JSON.parse(JSON.stringify(activePiece));
    activePiece = JSON.parse(JSON.stringify(holdPiece));
    holdPiece = temp;
  }
  
  // Reset position to top center
  const width = activePiece.matrix[0].length;
  activePiece.pos.y = 0;
  activePiece.pos.x = Math.floor((COLS - width) / 2);
  
  // Check if piece can fit, else game over
  if (collide(board, activePiece)) {
    gameOver();
    return;
  }
  
  canHold = false;
  drawHoldPiece();
  drawNextPiece();
  emitBoardState();
}

function drawHoldPiece() {
  holdContext.fillStyle = '#000';
  holdContext.fillRect(0, 0, holdCanvas.width, holdCanvas.height);
  
  if (holdPiece === null) return;
  
  const pieceMatrix = holdPiece.matrix;
  const color = holdPiece.color;
  const blockSize = 16; // Smaller blocks for hold preview
  const offsetX = (holdCanvas.width - pieceMatrix[0].length * blockSize) / 2;
  const offsetY = (holdCanvas.height - pieceMatrix.length * blockSize) / 2;
  
  holdContext.fillStyle = color;
  for (let y = 0; y < pieceMatrix.length; y++) {
    for (let x = 0; x < pieceMatrix[0].length; x++) {
      if (pieceMatrix[y][x] !== 0) {
        holdContext.fillRect(
          offsetX + x * blockSize,
          offsetY + y * blockSize,
          blockSize - 1,
          blockSize - 1
        );
      }
    }
  }
}

function gameOver() {
  isGameOver = true;
  saveHighScore();
  updateScore();
  restartBtn.textContent = 'Restart';
  restartBtn.style.display = 'block';
  stopTimer();
  playGameOverSound();
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  drawBoard();
  drawOverlay();
  
  if (currentRoomCode) {
    socket.emit('playerLost');
  }
}

function resetPiece() {
  if (collide(board, activePiece)) gameOver();
}

function restartGame() {
  isGameOver = false;
  score = 0;
  resetBoard();
  updateScore();
  restartBtn.style.display = 'none';
  
  bestScoreElement.style.display = 'block';
  opponentScoreElement.style.display = 'none';
  opponentBoardContainer.style.display = 'none';
  
  activePiece = createPiece();
  nextPiece = createPiece();
  dropCounter = 0;
  lastTime = 0;
  drawNextPiece();
  animationFrameId = requestAnimationFrame(update);
}

function update(time = 0) {
  if (isLobbyOpen || isGameOver) {
    if (isGameOver && !currentRoomCode) drawOverlay();
    return;
  }

  const deltaTime = time - lastTime;
  lastTime = time;
  dropCounter += deltaTime;

  if (dropCounter > currentDropInterval) {
    playerDrop();
  }

  drawBoard();
  updateAndDrawParticles();
  drawGhostPiece();
  drawPiece(activePiece);
  animationFrameId = requestAnimationFrame(update);
}

function handleKeydown(event) {
  resumeAudio();
  if (isLobbyOpen) return;
  if (event.key === 'ArrowLeft') { event.preventDefault(); playerMove(-1); }
  else if (event.key === 'ArrowRight') { event.preventDefault(); playerMove(1); }
  else if (event.key === 'ArrowDown') { event.preventDefault(); playerDrop(); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); playerRotate(); }
  else if (event.code === 'Space') { event.preventDefault(); playerHardDrop(); }
  else if (event.key === 'c' || event.key === 'C') { event.preventDefault(); playerHold(); }
  else if (event.key === 'Shift') { event.preventDefault(); playerHold(); }
}

function createRoom() {
  resumeAudio();
  // Solución: Si no es infinito, lo pasamos a número. Si es infinito, lo dejamos como texto.
  let timeLimit = timeLimitSelect.value;
  if (timeLimit !== 'infinity') {
    timeLimit = parseInt(timeLimit);
  }
  
  const rules = {
    ruleHold: ruleHoldCheckbox.checked,
    ruleGarbage: ruleGarbageCheckbox.checked,
    garbageRatio: parseFloat(garbageRatioSelect.value) || 2,
    infiniteLevelSystem: infiniteLevelSystem.value,
    infiniteFixedLevel: infiniteFixedLevel.value
  };
  socket.emit('createRoom', { timeLimit, rules });
  showLobbyMessage('Creating room...');
}

function joinRoom() {
  resumeAudio();
  const code = roomInput.value.trim().toUpperCase();
  if (!code) { showLobbyMessage('Enter a room code to join.', true); return; }
  socket.emit('joinRoom', code);
  showLobbyMessage('Joining room...');
}

socket.on('connect', () => { showLobbyMessage('Connected. Create or join a room.'); });
socket.on('lobbyError', (msg) => { showLobbyMessage(msg, true); });
socket.on('roomCreated', (data) => {
  currentRoomCode = data.roomCode;
  roomCodeDisplay.textContent = currentRoomCode;
  copyCodeBtn.style.display = 'inline-block';
  showLobbyMessage('Room created. Waiting for second player...');
});

socket.on('roomJoined', (data) => {
  currentRoomCode = data.roomCode;
  roomCodeDisplay.textContent = currentRoomCode;
  showLobbyMessage('Player joined. Starting soon...');
});

socket.on('gameReady', (data) => {
  currentRoomCode = data.roomCode;
  roomCodeDisplay.textContent = currentRoomCode;
  showLobbyMessage('Game ready. Starting...');
  
  currentRules = data.rules || { ruleHold: true, ruleGarbage: true, garbageRatio: 2 };
  if (!currentRules.garbageRatio) currentRules.garbageRatio = 2;
  
  lobbyOverlay.style.display = 'none';
  bestScoreElement.style.display = 'none';
  opponentScoreElement.style.display = 'block';
  opponentBoardContainer.style.display = 'block';
  
  startGame(data.timeLimit);
});

socket.on('matchEnded', (data) => {
  rematchMessage = '';
  isGameOver = true;
  stopTimer();
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  
  const isWinner = data.winnerId === socket.id;
  const isTie = data.isTie; // Recibimos el estado de empate del servidor
  const reasonText = data.reason === 'survival' ? (isWinner ? 'Opponent topped out!' : 'You topped out!') : isTie ? 'Time\'s up! It\'s a tie!' : 'Time\'s up!';
  
  lastIsWinner = isWinner;
  lastIsTie = isTie; // Guardamos para la revancha
  lastReason = reasonText;
  lastYourScore = data.yourScore;
  lastOpponentScore = data.opponentScore;
  
  drawMatchEndOverlay(isWinner, isTie, reasonText, data.yourScore, data.opponentScore);
  
  restartBtn.textContent = 'Rematch';
  restartBtn.style.display = 'block';
});

socket.on('rematchRequested', () => {
  rematchMessage = 'Opponent wants a rematch!';
  drawMatchEndOverlay(lastIsWinner, lastIsTie, lastReason, lastYourScore, lastOpponentScore);
});

socket.on('startRematch', () => {
  rematchMessage = '';
  isGameOver = false;
  score = 0;
  level = 1;
  linesClearedTotal = 0;
  currentDropInterval = 1000;
  holdPiece = null;
  canHold = true;
  resetBoard();
  activePiece = createPiece();
  nextPiece = createPiece();
  dropCounter = 0;
  lastTime = 0;
  
  restartBtn.textContent = 'Restart';
  restartBtn.style.display = 'none';
  timerDisplay.style.display = 'block';
  levelDisplay.textContent = 'Level: 1';
  
  updateScore();
  
  if (currentTimeLimit === 'infinity') {
    startTimer('infinity');
    // Handle infinite mode leveling
    if (currentRules.infiniteLevelSystem === 'fixed') {
      level = parseInt(currentRules.infiniteFixedLevel) || 1;
      currentDropInterval = Math.max(100, 1000 - ((level - 1) * 100));
      levelDisplay.textContent = `Level: ${level}`;
    }
  } else {
    startTimer(parseInt(currentTimeLimit));
  }
  
  drawNextPiece();
  drawHoldPiece();
  
  opponentBoardContainer.style.display = 'block';
  
  if (animationFrameId) cancelAnimationFrame(animationFrameId);
  animationFrameId = requestAnimationFrame(update);
});

socket.on('opponentScoreUpdated', (score) => {
  opponentScoreElement.textContent = `Opponent: ${score}`;
  triggerScoreAnimation(opponentScoreElement);
});

socket.on('receiveGarbage', (lines) => {
  if (isGameOver || isLobbyOpen) return;
  
  for (let i = 0; i < lines; i++) {
    board.shift();
  }
  
  for (let i = 0; i < lines; i++) {
    const newLine = Array(COLS).fill('#555555');
    const emptyCol = Math.floor(Math.random() * COLS);
    newLine[emptyCol] = 0;
    board.push(newLine);
  }
  
  if (activePiece.pos.y < 0) {
    gameOver();
  }
});

socket.on('syncSharedLevel', (newLevel) => {
  level = newLevel;
  currentDropInterval = Math.max(100, 1000 - ((level - 1) * 100));
  levelDisplay.textContent = `Level: ${level}`;
  showAttackMessage('SPEED UP!');
});

canvas.width = COLS * BLOCK_SIZE;
canvas.height = ROWS * BLOCK_SIZE;

// Settings modal event listeners
settingsBtn.addEventListener('click', () => {
  settingsModal.classList.remove('hidden');
});

closeSettingsBtn.addEventListener('click', () => {
  settingsModal.classList.add('hidden');
});

// Close modal when clicking outside (optional - you can remove this if not desired)
settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) {
    settingsModal.classList.add('hidden');
  }
});

function updateGarbageRatioVisibility() {
  if (ruleGarbageCheckbox.checked) {
    garbageRatioContainer.classList.remove('hidden-sm');
    garbageRatioSelect.disabled = false;
  } else {
    garbageRatioContainer.classList.add('hidden-sm');
    garbageRatioSelect.disabled = true;
  }
}

ruleGarbageCheckbox.addEventListener('change', updateGarbageRatioVisibility);
updateGarbageRatioVisibility();

timeLimitSelect.addEventListener('change', () => {
  if (timeLimitSelect.value === 'infinity') {
    infiniteModeRules.style.display = 'block';
  } else {
    infiniteModeRules.style.display = 'none';
  }
});

infiniteLevelSystem.addEventListener('change', () => {
  if (infiniteLevelSystem.value === 'fixed') {
    infiniteFixedLevelContainer.style.display = 'block';
  } else {
    infiniteFixedLevelContainer.style.display = 'none';
  }
});

let attackMessageTimeout = null;
function showAttackMessage(message) {
  if (!attackMessage) return;
  attackMessage.textContent = message;
  attackMessage.style.opacity = '1';
  if (attackMessageTimeout) clearTimeout(attackMessageTimeout);
  attackMessageTimeout = setTimeout(() => {
    attackMessage.style.opacity = '0';
  }, 2000);
}

restartBtn.addEventListener('click', () => {
  if (currentRoomCode) {
    socket.emit('requestRematch');
    restartBtn.textContent = 'Waiting for opponent...';
  } else {
    restartGame();
  }
});
createRoomBtn.addEventListener('click', createRoom);
joinRoomBtn.addEventListener('click', joinRoom);
copyCodeBtn.addEventListener('click', () => {
  navigator.clipboard.writeText(currentRoomCode).then(() => {
    copyCodeBtn.textContent = '✅ Copied!';
    setTimeout(() => {
      copyCodeBtn.textContent = '📋 Copy';
    }, 2000);
  });
});
window.addEventListener('keydown', handleKeydown);

socket.on('opponentBoardUpdate', (data) => { drawOpponent(data); });