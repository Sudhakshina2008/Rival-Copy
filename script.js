(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const ui = {
    status: document.getElementById("statusPill"),
    hud: document.getElementById("hud"),
    score: document.getElementById("scoreValue"),
    speed: document.getElementById("speedValue"),
    best: document.getElementById("bestValue"),
    nitroMeter: document.getElementById("nitroMeter"),
    nitroFill: document.getElementById("nitroFill"),
    menu: document.getElementById("menuOverlay"),
    pause: document.getElementById("pauseOverlay"),
    gameOver: document.getElementById("gameOverOverlay"),
    finalScore: document.getElementById("finalScore"),
    finalBest: document.getElementById("finalBest"),
    start: document.getElementById("startButton"),
    instructions: document.getElementById("instructionsButton"),
    closeInstructions: document.getElementById("closeInstructions"),
    instructionsPanel: document.getElementById("instructionsOverlay"),
    sound: document.getElementById("soundButton"),
    soundIcon: document.getElementById("soundIcon"),
    soundState: document.getElementById("soundState"),
    resume: document.getElementById("resumeButton"),
    restart: document.getElementById("restartButton"),
    restartPause: document.getElementById("restartFromPause"),
    left: document.getElementById("leftButton"),
    right: document.getElementById("rightButton"),
    nitro: document.getElementById("nitroButton")
  };

  const WIDTH = 900;
  const HEIGHT = 1200;
  const LANES = [-180, 0, 180];
  const TRACK_LENGTH = 12000;
  const CHECKPOINTS = [3000, 6000, 9000];
  const ROUTE_SCALE = 4;
  const COLORS = ["#ff3158", "#00d9ff", "#dfff00", "#ff9e00", "#9d5cff", "#f3f5f7"];
  const keys = { left: false, right: false, forward: false, backward: false, nitro: false };
  const mouse = {
    active: false,
    targetOffset: 0,
    forward: false,
    backward: false,
    buttonForward: false,
    buttonBackward: false
  };
  let state = "menu";
  let lastTime = 0;
  let roadOffset = 0;
  let score = 0;
  let best = Number(localStorage.getItem("rivalCopyBest") || 0);
  let speed = 440;
  let targetSpeed = 440;
  let spawnTimer = 0;
  let difficultyTimer = 0;
  let progress = 0;
  let lap = 1;
  let checkpointIndex = 0;
  let shake = 0;
  let traffic = [];
  let particles = [];
  let player;
  let soundEnabled = false;
  let audioContext;
  let engineOscillator;
  let engineGain;

  function createPlayer() {
    return {
      x: WIDTH / 2,
      y: HEIGHT - 190,
      width: 82,
      height: 146,
      vx: 0,
      yVelocity: 0,
      routeOffset: 0,
      nitro: 100,
      invulnerable: 0
    };
  }

  function resetGame() {
    player = createPlayer();
    traffic = [];
    particles = [];
    score = 0;
    speed = 440;
    targetSpeed = 440;
    roadOffset = 0;
    spawnTimer = .7;
    difficultyTimer = 0;
    progress = 0;
    lap = 1;
    checkpointIndex = 0;
    shake = 0;
    updateHud();
  }

  function setState(next) {
    state = next;
    ui.menu.hidden = next !== "menu";
    ui.pause.hidden = next !== "paused";
    ui.gameOver.hidden = next !== "gameover";
    ui.hud.hidden = next === "menu";
    ui.nitroMeter.hidden = next === "menu";
    ui.status.className = "status-pill";
    if (next === "playing") {
      ui.status.classList.add("live");
      ui.status.innerHTML = "<i></i> RACING";
    } else if (next === "paused") {
      ui.status.innerHTML = "<i></i> PAUSED";
    } else if (next === "gameover") {
      ui.status.classList.add("danger");
      ui.status.innerHTML = "<i></i> WRECKED";
    } else {
      ui.status.innerHTML = "<i></i> READY";
    }
    if (next === "playing") canvas.focus();
  }

  function startGame() {
    resetGame();
    setState("playing");
    lastTime = performance.now();
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    ui.sound.setAttribute("aria-pressed", String(soundEnabled));
    ui.soundState.textContent = soundEnabled ? "ON" : "OFF";
    ui.soundIcon.textContent = soundEnabled ? "♫" : "♪";
    if (soundEnabled) startEngineAudio();
    else stopEngineAudio();
  }

  function startEngineAudio() {
    if (!audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      audioContext = new AudioContextClass();
      engineOscillator = audioContext.createOscillator();
      engineGain = audioContext.createGain();
      engineOscillator.type = "sawtooth";
      engineOscillator.frequency.value = 54;
      engineGain.gain.value = .025;
      engineOscillator.connect(engineGain);
      engineGain.connect(audioContext.destination);
      engineOscillator.start();
    }
    audioContext.resume();
    engineGain.gain.setTargetAtTime(.025, audioContext.currentTime, .08);
  }

  function stopEngineAudio() {
    if (!audioContext || !engineGain) return;
    engineGain.gain.setTargetAtTime(0, audioContext.currentTime, .06);
  }

  function togglePause() {
    if (state === "playing") setState("paused");
    else if (state === "paused") {
      setState("playing");
      lastTime = performance.now();
    }
  }

  function endGame(reason = "crash") {
    best = Math.max(best, Math.floor(score));
    localStorage.setItem("rivalCopyBest", String(best));
    const overTitle = ui.gameOver.querySelector("h2");
    overTitle.textContent = reason === "finish" ? "FINISHED" : "WRECKED";
    ui.finalScore.textContent = Math.floor(score).toLocaleString();
    ui.finalBest.textContent = best.toLocaleString();
    setState("gameover");
    if (reason === "finish") {
      ui.status.innerHTML = "<i></i> FINISH";
      ui.status.className = "status-pill live";
    }
  }

  function spawnTraffic() {
    const laneIndex = Math.floor(Math.random() * LANES.length);
    const lane = LANES[laneIndex];
    const sameLaneNear = traffic.some(car => car.lane === lane && car.y < 280);
    if (sameLaneNear) return;
    const sizeScale = .88 + Math.random() * .14;
    traffic.push({
      lane,
      laneIndex,
      x: 450 + lane,
      y: -180,
      width: 76 * sizeScale,
      height: 136 * sizeScale,
      speedOffset: 20 + Math.random() * 95,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      passed: false,
      wobble: Math.random() * Math.PI * 2
    });
  }

  function update(dt) {
    const boosting = keys.nitro && player.nitro > 0;
    const forward = keys.forward || mouse.forward || mouse.buttonForward;
    const backward = keys.backward || mouse.backward || mouse.buttonBackward;
    const opposing = forward && backward;
    const playerWorldDistance = progress + (HEIGHT - player.y) * ROUTE_SCALE;
    const upcomingCenter = routeCenter(playerWorldDistance + 130);
    const currentCenter = routeCenter(playerWorldDistance);
    const turnDelta = Math.abs(upcomingCenter - currentCenter);
    const turnSeverity = Math.max(0, Math.min(1, (turnDelta - .12) / .8));
    const offTrack = Math.abs(player.routeOffset) > 270;
    const offTrackFactor = offTrack ? .58 : 1;
    const turnFactor = 1 - turnSeverity * .34;
    targetSpeed = boosting ? 690 : forward && !backward ? 610 : backward || opposing ? 160 : 440 + Math.min(difficultyTimer * 3.2, 190);
    targetSpeed *= offTrackFactor * turnFactor;
    const speedDelta = targetSpeed - speed;
    if (speedDelta > 0) {
      const acceleration = boosting ? 150 : forward ? 115 : 72;
      speed += Math.min(speedDelta, acceleration * dt);
    } else {
      const braking = backward || opposing ? 245 : offTrack ? 215 : turnSeverity > .35 ? 185 : 92;
      speed += Math.max(speedDelta, -braking * dt);
    }
    if (boosting) {
      player.nitro = Math.max(0, player.nitro - 25 * dt);
      createNitroParticles();
    } else {
      player.nitro = Math.min(100, player.nitro + 8 * dt);
    }

    const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const steeringPower = 1400 - Math.min(speed, 690) * .55;
    if (steer !== 0) {
      player.vx += steer * steeringPower * dt;
    } else if (mouse.active) {
      player.vx += (mouse.targetOffset - player.routeOffset) * 4.2 * dt;
    }
    player.vx *= Math.pow(.001, dt);
    player.routeOffset += player.vx * dt;
    player.routeOffset = Math.max(-360, Math.min(360, player.routeOffset));
    if (player.routeOffset <= -360 || player.routeOffset >= 360) player.vx *= -.25;
    player.x = Math.max(145, Math.min(WIDTH - 145, routeCenter(playerWorldDistance) + player.routeOffset));

    if (opposing) {
      const force = player.yVelocity > 0 ? 1500 : 850;
      player.yVelocity -= Math.sign(player.yVelocity || 1) * force * dt;
    } else if (forward) {
      const force = player.yVelocity > 0 ? 1500 : 850;
      player.yVelocity -= force * dt;
    } else if (backward) {
      const force = player.yVelocity < 0 ? 1500 : 850;
      player.yVelocity += force * dt;
    } else {
      player.yVelocity *= Math.pow(.045, dt);
    }
    player.yVelocity = Math.max(-360, Math.min(360, player.yVelocity));
    player.y += player.yVelocity * dt;
    player.y = Math.max(740, Math.min(1080, player.y));
    if (player.y <= 740 || player.y >= 1080) player.yVelocity *= -.18;

    roadOffset = (roadOffset + speed * dt) % 140;
    progress += speed * dt * .35;
    if (progress >= CHECKPOINTS[checkpointIndex]) {
      checkpointIndex++;
    }
    if (progress >= TRACK_LENGTH) {
      progress -= TRACK_LENGTH;
      if (lap >= 2) {
        endGame("finish");
        return;
      }
      lap++;
      checkpointIndex = 0;
    }
    score += speed * dt * .035;
    difficultyTimer += dt;
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnTraffic();
      const pressure = Math.min(difficultyTimer / 55, .65);
      spawnTimer = .74 + Math.random() * .42 - pressure;
    }

    for (let i = traffic.length - 1; i >= 0; i--) {
      const car = traffic[i];
      car.y += (speed - car.speedOffset) * dt;
      car.wobble += dt * 1.2;
      const trafficWorldDistance = progress + (HEIGHT - car.y) * ROUTE_SCALE;
      car.x = routeCenter(trafficWorldDistance) + car.lane + Math.sin(car.wobble) * 3;
      if (!car.passed && car.y > player.y + player.height / 2) {
        car.passed = true;
        score += 75;
      }
      if (car.y > HEIGHT + 180) {
        traffic.splice(i, 1);
        continue;
      }
      if (collides(player, car)) {
        shake = 16;
        createCrashParticles();
        endGame();
        return;
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (shake > 0) shake *= .86;
    updateHud();
  }

  function collides(a, b) {
    const ax = a.x - a.width * .37;
    const ay = a.y - a.height * .42;
    const aw = a.width * .74;
    const ah = a.height * .84;
    const bx = b.x - b.width * .38;
    const by = b.y - b.height * .42;
    const bw = b.width * .76;
    const bh = b.height * .84;
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function createNitroParticles() {
    if (Math.random() > .55) return;
    particles.push({
      x: player.x + (Math.random() - .5) * 34,
      y: player.y + player.height * .48,
      vx: (Math.random() - .5) * 40,
      vy: 160 + Math.random() * 140,
      life: .22 + Math.random() * .25,
      maxLife: .47,
      color: Math.random() > .5 ? "#00d9ff" : "#dfff00"
    });
  }

  function createCrashParticles() {
    for (let i = 0; i < 38; i++) {
      const angle = Math.random() * Math.PI * 2;
      const force = 90 + Math.random() * 260;
      particles.push({
        x: player.x,
        y: player.y,
        vx: Math.cos(angle) * force,
        vy: Math.sin(angle) * force,
        life: .35 + Math.random() * .65,
        maxLife: 1,
        color: ["#ff3158", "#ff9e00", "#f3f5f7"][i % 3]
      });
    }
  }

  function updateHud() {
    ui.score.textContent = Math.floor(score).toString().padStart(6, "0");
    ui.speed.textContent = Math.round(speed * .36);
    ui.best.textContent = Math.max(best, Math.floor(score)).toString().padStart(6, "0");
    ui.nitroFill.style.width = `${player ? player.nitro : 100}%`;
    if (state === "playing") {
      ui.status.className = "status-pill live";
      ui.status.innerHTML = `<i></i> LAP ${lap}/2`;
    }
  }

  function routeCenter(distance) {
    const centers = [450, 270, 625, 245, 655, 450];
    const segmentLength = 2000;
    const wrapped = ((distance % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
    const segment = Math.floor(wrapped / segmentLength);
    const local = (wrapped % segmentLength) / segmentLength;
    const turnAmount = local < .92 ? 0 : (local - .92) / .08;
    const eased = turnAmount * turnAmount * (3 - 2 * turnAmount);
    const from = centers[segment];
    const to = centers[(segment + 1) % centers.length];
    const curve = Math.sin(wrapped * .0017) * 18 + Math.sin(wrapped * .00041) * 28;
    return from + (to - from) * eased + curve;
  }

  function draw() {
    ctx.save();
    if (shake > .2) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
    drawRoad();
    drawTraffic();
    drawPlayer();
    drawParticles();
    ctx.restore();
  }

  function drawRoad() {
    drawArenaBackground();
    drawTrackSurface();
    drawTrackBoundaries();
    drawTrackDetails();
  }

  function drawArenaBackground() {
    const background = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    background.addColorStop(0, "#07090c");
    background.addColorStop(.5, "#12171d");
    background.addColorStop(1, "#07090c");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.strokeStyle = "rgba(0,217,255,.055)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= HEIGHT; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }

    drawArenaDetails();
  }

  function drawTrackSurface() {
    const left = [];
    const right = [];
    for (let y = -15; y <= HEIGHT + 15; y += 12) {
      const worldDistance = progress + (HEIGHT - y) * ROUTE_SCALE;
      const center = routeCenter(worldDistance);
      left.push({ x: center - 315, y });
      right.push({ x: center + 315, y });
    }
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    left.forEach(p => ctx.lineTo(p.x, p.y));
    right.slice().reverse().forEach(p => ctx.lineTo(p.x, p.y));
    ctx.closePath();
    const asphalt = ctx.createLinearGradient(120, 0, 780, 0);
    asphalt.addColorStop(0, "#22272d");
    asphalt.addColorStop(.12, "#30363d");
    asphalt.addColorStop(.5, "#383d43");
    asphalt.addColorStop(.88, "#30363d");
    asphalt.addColorStop(1, "#22272d");
    ctx.fillStyle = asphalt;
    ctx.fill();

    ctx.globalAlpha = .15;
    ctx.fillStyle = "#05070a";
    for (let y = -60 + roadOffset * .25; y < HEIGHT; y += 54) {
      const center = routeCenter(progress + (HEIGHT - y) * ROUTE_SCALE);
      for (let x = center - 295; x < center + 295; x += 62) {
        ctx.fillRect(x + ((x * 17 + y * 31) % 9), y, 2, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawTrackBoundaries() {
    for (let y = -20; y < HEIGHT + 20; y += 14) {
      const nextY = y + 14;
      const center = routeCenter(progress + (HEIGHT - y) * ROUTE_SCALE);
      const nextCenter = routeCenter(progress + (HEIGHT - nextY) * ROUTE_SCALE);
      const checker = Math.floor((y + roadOffset) / 58) % 2;
      ctx.fillStyle = checker ? "#e9edf0" : "#dfff00";
      ctx.beginPath();
      ctx.moveTo(center - 335, y);
      ctx.lineTo(center - 315, y);
      ctx.lineTo(nextCenter - 315, nextY);
      ctx.lineTo(nextCenter - 335, nextY);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(center + 315, y);
      ctx.lineTo(center + 335, y);
      ctx.lineTo(nextCenter + 335, nextY);
      ctx.lineTo(nextCenter + 315, nextY);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawTrackDetails() {
    ctx.fillStyle = "rgba(220,229,235,.58)";
    for (let y = -55 + roadOffset; y < HEIGHT + 55; y += 145) {
      const center = routeCenter(progress + (HEIGHT - y) * ROUTE_SCALE);
      ctx.fillRect(center - 183, y, 7, 68);
      ctx.fillRect(center + 176, y, 7, 68);
    }

    ctx.fillStyle = "rgba(0,217,255,.18)";
    for (let y = -20; y < HEIGHT + 20; y += 14) {
      const center = routeCenter(progress + (HEIGHT - y) * ROUTE_SCALE);
      ctx.fillRect(center - 305, y, 2, 14);
      ctx.fillRect(center + 303, y, 2, 14);
    }
    ctx.fillStyle = "rgba(223,255,0,.12)";
    for (let y = -20; y < HEIGHT + 20; y += 14) {
      const center = routeCenter(progress + (HEIGHT - y) * ROUTE_SCALE);
      ctx.fillRect(center - 292, y, 3, 14);
      ctx.fillRect(center + 289, y, 3, 14);
    }

    ctx.fillStyle = "#11161c";
    ctx.fillRect(155, 70, 205, 48);
    ctx.fillRect(540, 70, 205, 48);
    ctx.strokeStyle = "#39434d";
    ctx.lineWidth = 2;
    ctx.strokeRect(155, 70, 205, 48);
    ctx.strokeRect(540, 70, 205, 48);
    ctx.fillStyle = "#dfff00";
    ctx.fillRect(165, 81, 16, 5);
    ctx.fillRect(550, 81, 16, 5);

    drawLiveFinishLine();
    drawCheckpointGates();
    if (state === "menu" || difficultyTimer < 2) drawStartingGrid();
  }

  function drawLiveFinishLine() {
    if (progress < 30) {
      const startCenter = routeCenter(0);
      ctx.save();
      const block = 24;
      for (let row = 0; row < 2; row++) {
        for (let x = startCenter - 315; x < startCenter + 315; x += block) {
          ctx.fillStyle = (Math.floor((x - startCenter + 315) / block) + row) % 2 ? "#f3f5f7" : "#090b10";
          ctx.fillRect(x, HEIGHT + row * block - 48, block, block);
        }
      }
      ctx.fillStyle = "#dfff00";
      ctx.fillRect(startCenter - 315, HEIGHT - 51, 630, 3);
      ctx.restore();
    }
    const distanceToFinish = TRACK_LENGTH - progress;
    const y = HEIGHT - distanceToFinish / ROUTE_SCALE;
    if (y < -30 || y > HEIGHT + 30) return;
    const center = routeCenter(progress + (HEIGHT - y) * ROUTE_SCALE);
    ctx.save();
    const block = 24;
    for (let row = 0; row < 2; row++) {
      for (let x = center - 315; x < center + 315; x += block) {
        ctx.fillStyle = (Math.floor((x - center + 315) / block) + row) % 2 ? "#f3f5f7" : "#090b10";
        ctx.fillRect(x, y + row * block, block, block);
      }
    }
    ctx.fillStyle = "#dfff00";
    ctx.fillRect(center - 315, y - 3, 630, 3);
    ctx.restore();
  }

  function drawCheckpointGates() {
    CHECKPOINTS.forEach((distance, index) => {
      if (index < checkpointIndex) return;
      const y = HEIGHT - (distance - progress) / ROUTE_SCALE;
      if (y < 40 || y > HEIGHT - 40) return;
      const center = routeCenter(distance);
      ctx.save();
      ctx.fillStyle = "#00d9ff";
      ctx.fillRect(center - 315, y - 18, 630, 7);
      ctx.fillStyle = "#090b10";
      ctx.fillRect(center - 320, y - 25, 12, 50);
      ctx.fillRect(center + 308, y - 25, 12, 50);
      ctx.fillStyle = "#dfff00";
      ctx.font = "700 18px Inter";
      ctx.textAlign = "center";
      ctx.fillText(`CHECKPOINT ${index + 1}`, center, y - 25);
      ctx.restore();
    });
  }

  function drawStartingGrid() {
    const y = 930;
    const block = 30;
    ctx.save();
    ctx.globalAlpha = .86;
    for (let row = 0; row < 2; row++) {
      for (let x = 120; x < 780; x += block) {
        const checker = (Math.floor((x - 120) / block) + row) % 2;
        ctx.fillStyle = checker ? "#e9edf0" : "#11151a";
        ctx.fillRect(x, y + row * block, block, block);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(223,255,0,.28)";
    ctx.fillRect(120, y - 3, 660, 3);
    ctx.restore();
  }

  function drawArenaDetails() {
    ctx.fillStyle = "#1a2026";
    ctx.fillRect(20, 150, 65, 260);
    ctx.fillRect(815, 150, 65, 260);
    ctx.fillStyle = "#2a323a";
    for (let y = 170; y < 390; y += 38) {
      ctx.fillRect(25, y, 55, 5);
      ctx.fillRect(820, y, 55, 5);
    }

    ctx.fillStyle = "#222931";
    for (let y = 530; y < 920; y += 125) {
      ctx.beginPath();
      ctx.arc(54, y, 22, 0, Math.PI * 2);
      ctx.arc(846, y, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0d1115";
      ctx.fillRect(48, y + 18, 12, 34);
      ctx.fillRect(840, y + 18, 12, 34);
      ctx.fillStyle = "#222931";
    }

    ctx.fillStyle = "#00d9ff";
    ctx.shadowBlur = 18;
    ctx.shadowColor = "#00d9ff";
    for (let y = 110; y < HEIGHT; y += 300) {
      ctx.fillRect(25, y, 4, 18);
      ctx.fillRect(871, y, 4, 18);
    }
    ctx.shadowBlur = 0;
  }

  function drawPlayer() {
    const x = player.x;
    const y = player.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0,0,0,.52)";
    ctx.beginPath();
    ctx.ellipse(7, 15, 49, 76, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 18;
    ctx.shadowColor = "rgba(0,217,255,.7)";
    ctx.fillStyle = "#00d9ff";
    ctx.fillRect(-32, 58, 64, 7);
    ctx.shadowBlur = 0;

    drawPlayerWheel(-39, -42);
    drawPlayerWheel(39, -42);
    drawPlayerWheel(-39, 43);
    drawPlayerWheel(39, 43);

    ctx.fillStyle = "#090d11";
    ctx.strokeStyle = "#dfff00";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-31, 70);
    ctx.lineTo(-42, 52);
    ctx.lineTo(-39, -47);
    ctx.lineTo(-27, -66);
    ctx.lineTo(-15, -73);
    ctx.lineTo(15, -73);
    ctx.lineTo(27, -66);
    ctx.lineTo(39, -47);
    ctx.lineTo(42, 52);
    ctx.lineTo(31, 70);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const bodyGradient = ctx.createLinearGradient(-42, 0, 42, 0);
    bodyGradient.addColorStop(0, "#96ad00");
    bodyGradient.addColorStop(.22, "#dfff00");
    bodyGradient.addColorStop(.5, "#efff72");
    bodyGradient.addColorStop(.78, "#dfff00");
    bodyGradient.addColorStop(1, "#849800");
    ctx.fillStyle = bodyGradient;
    ctx.beginPath();
    ctx.moveTo(-28, 66);
    ctx.lineTo(-37, 48);
    ctx.lineTo(-34, -44);
    ctx.lineTo(-23, -62);
    ctx.lineTo(-13, -69);
    ctx.lineTo(13, -69);
    ctx.lineTo(23, -62);
    ctx.lineTo(34, -44);
    ctx.lineTo(37, 48);
    ctx.lineTo(28, 66);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#111820";
    ctx.beginPath();
    ctx.moveTo(-22, -39);
    ctx.lineTo(-15, -59);
    ctx.lineTo(15, -59);
    ctx.lineTo(22, -39);
    ctx.lineTo(19, -13);
    ctx.lineTo(-19, -13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#35515a";
    ctx.beginPath();
    ctx.moveTo(-18, -38);
    ctx.lineTo(-12, -55);
    ctx.lineTo(12, -55);
    ctx.lineTo(18, -38);
    ctx.lineTo(15, -17);
    ctx.lineTo(-15, -17);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(195,246,255,.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-13, -52);
    ctx.lineTo(12, -52);
    ctx.stroke();

    ctx.fillStyle = "#080b0e";
    ctx.beginPath();
    ctx.moveTo(-19, -7);
    ctx.lineTo(19, -7);
    ctx.lineTo(22, 31);
    ctx.lineTo(-22, 31);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#1e2d34";
    ctx.beginPath();
    ctx.moveTo(-15, -3);
    ctx.lineTo(15, -3);
    ctx.lineTo(18, 25);
    ctx.lineTo(-18, 25);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#090d11";
    ctx.fillRect(-19, 34, 38, 19);

    ctx.fillStyle = "#00d9ff";
    ctx.fillRect(-5, -64, 10, 126);
    ctx.fillStyle = "#10161b";
    ctx.fillRect(-2, -64, 4, 126);
    ctx.fillStyle = "#f4f7f8";
    ctx.fillRect(-20, -65, 13, 5);
    ctx.fillRect(7, -65, 13, 5);
    ctx.fillStyle = "#c9ffff";
    ctx.shadowBlur = 12;
    ctx.shadowColor = "#c9ffff";
    ctx.fillRect(-24, -61, 17, 7);
    ctx.fillRect(7, -61, 17, 7);
    ctx.shadowBlur = 0;

    ctx.fillStyle = "#ff3158";
    ctx.fillRect(-25, 58, 17, 7);
    ctx.fillRect(8, 58, 17, 7);
    ctx.fillStyle = "#ff8aa0";
    ctx.fillRect(-23, 59, 13, 2);
    ctx.fillRect(10, 59, 13, 2);

    ctx.fillStyle = "#090d11";
    ctx.fillRect(-31, 67, 62, 7);
    ctx.fillStyle = "#dfff00";
    ctx.fillRect(-25, 65, 50, 4);
    ctx.fillStyle = "#6e7d00";
    ctx.fillRect(-42, 72, 84, 5);

    ctx.fillStyle = "#00d9ff";
    ctx.fillRect(-32, 45, 9, 5);
    ctx.fillRect(23, 45, 9, 5);
    ctx.restore();
  }

  function drawPlayerWheel(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#050607";
    ctx.fillRect(-7, -13, 14, 26);
    ctx.fillStyle = "#1d2429";
    ctx.fillRect(-5, -10, 10, 20);
    ctx.fillStyle = "#59636b";
    ctx.fillRect(-2, -8, 4, 16);
    ctx.restore();
  }

  function drawTraffic() {
    traffic.forEach(car => {
      ctx.save();
      ctx.translate(car.x, car.y);
      drawCarBody(0, 0, car.width, car.height, car.color, "#11151d", false);
      ctx.restore();
    });
  }

  function drawCarBody(x, y, w, h, color, glass, isPlayer) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.fillRect(-w * .48 + 7, -h * .47 + 10, w * .96, h * .94);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-w * .42, h * .46);
    ctx.lineTo(-w * .48, h * .20);
    ctx.lineTo(-w * .39, -h * .38);
    ctx.lineTo(-w * .22, -h * .48);
    ctx.lineTo(w * .22, -h * .48);
    ctx.lineTo(w * .39, -h * .38);
    ctx.lineTo(w * .48, h * .20);
    ctx.lineTo(w * .42, h * .46);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(-w * .25, -h * .24);
    ctx.lineTo(-w * .18, -h * .38);
    ctx.lineTo(w * .18, -h * .38);
    ctx.lineTo(w * .25, -h * .24);
    ctx.lineTo(w * .21, h * .05);
    ctx.lineTo(-w * .21, h * .05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#090b10";
    ctx.fillRect(-w * .44, -h * .20, w * .09, h * .14);
    ctx.fillRect(w * .35, -h * .20, w * .09, h * .14);
    ctx.fillRect(-w * .44, h * .20, w * .09, h * .14);
    ctx.fillRect(w * .35, h * .20, w * .09, h * .14);
    ctx.fillStyle = isPlayer ? "#00d9ff" : "#ff3158";
    ctx.fillRect(-w * .27, h * .40, w * .16, h * .045);
    ctx.fillRect(w * .11, h * .40, w * .16, h * .045);
    ctx.fillStyle = "#f3f5f7";
    ctx.fillRect(-w * .25, -h * .42, w * .14, h * .035);
    ctx.fillRect(w * .11, -h * .42, w * .14, h * .035);
    ctx.restore();
  }

  function drawParticles() {
    particles.forEach(p => {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    });
    ctx.globalAlpha = 1;
  }

  function frame(time) {
    const dt = Math.min(.033, (time - lastTime) / 1000 || 0);
    lastTime = time;
    if (state === "playing") update(dt);
    if (state === "menu") {
      roadOffset = (roadOffset + 2.2) % 140;
      progress = (progress + 1.35) % TRACK_LENGTH;
      player.x = routeCenter(progress + (HEIGHT - player.y) * ROUTE_SCALE);
    }
    if (state === "gameover") {
      particles.forEach(p => {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
      });
      particles = particles.filter(p => p.life > 0);
    }
    draw();
    requestAnimationFrame(frame);
  }

  function bindHold(button, key) {
    const down = e => {
      e.preventEvent?.();
      e.preventDefault();
      keys[key] = true;
    };
    const up = e => {
      e.preventDefault();
      keys[key] = false;
    };
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointerup", up);
    button.addEventListener("pointercancel", up);
    button.addEventListener("pointerleave", up);
  }

  window.addEventListener("keydown", e => {
    const key = e.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "w", "s"].includes(key)) e.preventDefault();
    if (key === "arrowleft" || key === "a") keys.left = true;
    if (key === "arrowright" || key === "d") keys.right = true;
    if (key === "arrowup" || key === "w") keys.forward = true;
    if (key === "arrowdown" || key === "s") keys.backward = true;
    if (key === "shift" || key === "n") keys.nitro = true;
    if (key === "p" || key === "escape") togglePause();
  });
  window.addEventListener("keyup", e => {
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") keys.left = false;
    if (key === "arrowright" || key === "d") keys.right = false;
    if (key === "arrowup" || key === "w") keys.forward = false;
    if (key === "arrowdown" || key === "s") keys.backward = false;
    if (key === "shift" || key === "n") keys.nitro = false;
  });
  window.addEventListener("blur", () => {
    keys.left = keys.right = keys.forward = keys.backward = keys.nitro = false;
    if (state === "playing") setState("paused");
  });

  canvas.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || state !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    mouse.active = true;
    mouse.targetOffset = (x * 2 - 1) * 245;
    mouse.forward = y < .35;
    mouse.backward = y > .65;
  });

  canvas.addEventListener("pointerleave", e => {
    if (e.pointerType === "mouse") {
      mouse.active = false;
      mouse.forward = false;
      mouse.backward = false;
      mouse.buttonForward = false;
      mouse.buttonBackward = false;
    }
  });

  canvas.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || state !== "playing") return;
    if (e.button === 0) mouse.buttonForward = true;
    if (e.button === 2) mouse.buttonBackward = true;
  });

  window.addEventListener("pointerup", e => {
    if (e.pointerType !== "mouse") return;
    if (e.button === 0) mouse.buttonForward = false;
    if (e.button === 2) mouse.buttonBackward = false;
  });

  canvas.addEventListener("contextmenu", e => e.preventDefault());

  ui.start.addEventListener("click", startGame);
  ui.instructions.addEventListener("click", () => {
    ui.instructionsPanel.hidden = false;
  });
  ui.closeInstructions.addEventListener("click", () => {
    ui.instructionsPanel.hidden = true;
  });
  ui.sound.addEventListener("click", toggleSound);
  ui.restart.addEventListener("click", startGame);
  ui.restartPause.addEventListener("click", startGame);
  ui.resume.addEventListener("click", togglePause);
  bindHold(ui.left, "left");
  bindHold(ui.right, "right");
  bindHold(ui.nitro, "nitro");

  player = createPlayer();
  updateHud();
  setState("menu");
  requestAnimationFrame(frame);
})();
