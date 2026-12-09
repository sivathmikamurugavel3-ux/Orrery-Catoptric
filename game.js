(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const ui = {
    layer: $('screen-layer'), title: $('level-heading'), headerMission: $('header-mission'),
    objective: $('objective-title'), objectiveCopy: $('objective-copy'), receivers: $('receiver-list'),
    progress: $('mission-progress'), progressLabel: $('progress-label'), energy: $('energy-meter'),
    stability: $('stability-meter'), power: $('power-meter'), energyValue: $('energy-value'),
    stabilityValue: $('stability-value'), powerValue: $('power-value'), phase: $('phase-value'),
    drift: $('drift-value'), eventAlert: $('event-alert'), eventText: $('event-text'),
    pause: $('pause-button'), restart: $('restart-button'), sound: $('sound-button'),
    highScore: $('high-score'), caption: $('canvas-caption'), selection: $('selection-chip'),
    selectedMirror: $('selected-mirror'), mirrorMode: $('mirror-mode-label'), toast: $('toast')
  };

  const LEVELS = [
    { name: 'FIRST LIGHT', short: 'One mirror · one receiver', mirrors: 1, receivers: 1, charges: [5], duration: 78, energy: 100, power: 100, drift: 0.30, orbit: 0.24, tilt: 0.25, tuningOffset: 0.17, retrograde: false },
    { name: 'CELESTIAL ALIGNMENT', short: 'Two mirrors · twin receivers', mirrors: 2, receivers: 2, charges: [5, 5], duration: 92, energy: 96, power: 94, drift: 0.48, orbit: 0.42, tilt: 0.40, tuningOffset: 0.22, retrograde: false },
    { name: 'RETROGRADE CHAOS', short: 'Reversing paths · twin receivers', mirrors: 3, receivers: 2, charges: [6, 6], duration: 105, energy: 94, power: 88, drift: 0.68, orbit: 0.60, tilt: 0.53, tuningOffset: 0.26, retrograde: true },
    { name: 'CRYSTAL INSTABILITY', short: 'Sensitive crystal · limited power', mirrors: 3, receivers: 3, charges: [6, 6, 6], duration: 112, energy: 88, power: 58, drift: 0.88, orbit: 0.70, tilt: 0.72, tuningOffset: 0.30, retrograde: true },
    { name: 'THE GRAND ORRERY', short: 'All systems · three receivers', mirrors: 3, receivers: 3, charges: [8, 8, 8], duration: 124, energy: 84, power: 64, drift: 1.04, orbit: 0.86, tilt: 0.80, tuningOffset: 0.30, retrograde: true }
  ];

  const COLORS = {
    gold: '#d8b875', goldHi: '#f1d899', orange: '#ffac62', cyan: '#73d9dc',
    violet: '#a18ee4', ivory: '#eee1c5', dim: 'rgba(190,177,144,.34)'
  };
  const C = { x: 500, y: 326 };
  let state = 'menu';
  let levelIndex = 0;
  let game = null;
  let selected = 0;
  let lastTime = 0;
  let elapsed = 0;
  let animationId = 0;
  let soundOn = true;
  let audio = null;
  let toastTimer = 0;
  let warningState = '';
  let storageWarningShown = false;
  let particles = [];
  let stars = [];
  let banner = '';
  let bannerTimer = 0;
  let totalScore = 0;
  const savedProgress = loadProgress();
  let unlockedLevel = savedProgress.unlockedLevel;
  let completedLevels = savedProgress.completedLevels;
  let levelScores = savedProgress.levelScores;
  let tutorialStep = -1;
  let lastScore = Math.max(0, Number(readStorage('orreryHighScore') || 0) || 0);

  const RECEIVER_ANGLES = [-0.52, 2.67, -2.50];
  const ROMAN = ['I', 'II', 'III'];

  function init() {
    $('high-score').textContent = String(lastScore).padStart(6, '0');
    makeStars();
    bindEvents();
    showMenu();
    requestAnimationFrame(loop);
  }

  function loadProgress() {
    const unlocked = Number(readStorage('orreryUnlockedLevel') || 0);
    const completed = readStoredJson('orreryCompletedLevels', []);
    const scores = readStoredJson('orreryLevelScores', {});
    return {
      unlockedLevel: clamp(Number.isFinite(unlocked) ? unlocked : 0, 0, LEVELS.length - 1),
      completedLevels: Array.isArray(completed) ? completed.filter((index) => Number.isInteger(index) && index >= 0 && index < LEVELS.length) : [],
      levelScores: scores && typeof scores === 'object' && !Array.isArray(scores) ? scores : {}
    };
  }

  function readStoredJson(key, fallback) {
    const raw = readStorage(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch (error) {
      console.error(`Ignoring invalid saved game data for ${key}.`, error);
      return fallback;
    }
  }

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      reportStorageFailure('read', error);
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      reportStorageFailure('save', error);
      return false;
    }
  }

  function reportStorageFailure(action, error) {
    console.error(`Unable to ${action} Orrery Catoptric progress in browser storage.`, error);
    if (!storageWarningShown) {
      storageWarningShown = true;
      showToast('BROWSER STORAGE UNAVAILABLE · PROGRESS WILL NOT PERSIST');
    }
  }

  function makeStars() {
    let seed = 1194;
    const random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    stars = Array.from({ length: 155 }, () => ({
      x: random() * 1000, y: random() * 680, r: .35 + random() * 1.25,
      phase: random() * Math.PI * 2, speed: .4 + random() * 1.6
    }));
  }

  function bindEvents() {
    canvas.addEventListener('pointerdown', handleCanvasPointer);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('keyup', handleKeyUp);
    $('sound-button').addEventListener('click', toggleSound);
    $('home-link').addEventListener('click', (event) => {
      event.preventDefault();
      playTone(410, .035, 'sine', .018);
      showMenu();
    });
    $('pause-button').addEventListener('click', () => {
      playTone(410, .035, 'sine', .018);
      if (state === 'playing') pauseGame();
      else if (state === 'paused') resumeGame();
    });
    $('restart-button').addEventListener('click', () => {
      playTone(410, .035, 'sine', .018);
      startLevel(levelIndex, false);
    });
    window.addEventListener('resize', () => { if (game) drawScene(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') pauseGame(); });
  }

  function setScreen(html, wide, cardClass = '') {
    ui.layer.inert = false;
    ui.layer.innerHTML = `<section class="modal-card${wide ? ' wide' : ''}${cardClass ? ` ${cardClass}` : ''}" role="dialog" aria-modal="true">${html}</section>`;
    ui.layer.classList.toggle('menu-screen', cardClass === 'menu-card');
    ui.layer.classList.add('visible');
    ui.layer.querySelectorAll('[data-action]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.dataset.action !== 'sound') playTone(410, .035, 'sine', .018);
        handleAction(button.dataset.action, button.dataset.level);
      });
    });
    const firstAction = ui.layer.querySelector('button:not(:disabled)');
    if (firstAction) firstAction.focus({ preventScroll: true });
  }
  function hideScreen() {
    ui.layer.inert = true;
    ui.layer.classList.remove('visible');
    window.setTimeout(() => { if (!ui.layer.classList.contains('visible')) ui.layer.innerHTML = ''; }, 260);
  }

  function showMenu() {
    state = 'menu';
    game = null;
    tutorialStep = -1;
    ui.pause.hidden = true;
    ui.restart.hidden = true;
    ui.selection.hidden = true;
    updateTutorial();
    ui.title.textContent = 'THE CELESTIAL ENGINE';
    ui.objective.textContent = 'Await the signal';
    ui.objectiveCopy.textContent = 'The observatory is dormant. Begin an expedition to bring its ancient mechanism to life.';
    ui.progressLabel.textContent = 'Awaiting ignition';
    ui.progress.style.width = '0%';
    ui.headerMission.textContent = 'G1194 · ORRERY CATOPTRIC';
    ui.caption.innerHTML = '<span class="caption-glyph">✦</span> AN ANCIENT MACHINE, WAITING FOR THE LIGHT';
    ui.receivers.innerHTML = '';
    updateResources(null);
    setScreen(`
      <div class="menu-astrolabe" aria-hidden="true"><span class="astrolabe-sun">✧</span><i></i><b></b></div>
      <div class="modal-kicker">G1194 &nbsp;·&nbsp; FIELD MANUAL 01</div>
      <h1>ORRERY<br><span>CATOPTRIC</span></h1>
      <p class="menu-subtitle">Restore the Ancient Celestial Machine</p>
      <p class="modal-copy">Bend sunlight through turning mirrors. Steady the crystal heart. Bring the old observatory back to life.</p>
      <div class="modal-divider"></div>
      <div class="modal-actions">
        <button class="primary-button" data-action="start">✧ &nbsp; START GAME</button>
        <button class="secondary-button" data-action="howto">HOW TO PLAY</button>
        <button class="secondary-button" data-action="levels">LEVEL SELECT</button>
        <button class="menu-sound-button" data-action="sound" type="button" aria-label="Turn sound off">♫ &nbsp; SOUND ON</button>
      </div>
      <div class="modal-kicker menu-footnote">FIVE MISSIONS &nbsp; / &nbsp; ONE FRAGILE CRYSTAL</div>`, false, 'menu-card');
    updateSoundButtons();
  }

  function showHowTo(from = 'menu') {
    setScreen(`
      <div class="modal-kicker">THE ASTRONOMER'S FIELD GUIDE</div>
      <h2>How to play</h2>
      <p class="modal-copy">Every receiver must be charged before the clockwork runs out. Keep the crystal near the beam's center while the moving planets disturb its balance.</p>
      <div class="instructions">
        <div class="instruction-card"><strong>01 / AIM THE LIGHT</strong><span>Select a brass mirror on the orrery. Rotate its surface until the reflected beam reaches a receiver. A cyan beam means the mirror is charging it.</span></div>
        <div class="instruction-card"><strong>02 / TUNE CAREFULLY</strong><span>Use Q / E or A / D to rotate the selected mirror; Shift + ← / → also tunes it. Tap a selected mirror to nudge. Each adjustment spends energy and clockwork power.</span></div>
        <div class="instruction-card"><strong>03 / STEADY THE HEART</strong><span>← / → always balances the crystal. A / D balances too until a mirror is selected; press M to switch A / D between mirror and balance modes.</span></div>
        <div class="instruction-card"><strong>04 / MANAGE RESERVES</strong><span>Solar energy is spent on mirror adjustments and restored by aligned beams. Mechanical power drains with time; depleted reserves end the mission.</span></div>
        <div class="instruction-card"><strong>05 / WATCH THE SKY</strong><span>Retrograde warnings precede orbital reversals. Planets shift the beams and strain the crystal. Pause with Space or Esc.</span></div>
      </div>
      <div class="modal-divider"></div>
      <p class="modal-copy touch-guide" style="font-size:10px">Touch: tap a mirror to select, then tap it again to rotate. Tap the left or right end of the balance beam to steady the crystal.</p>
      <div class="inline-actions"><button class="primary-button" data-action="${from === 'menu' ? 'start' : from === 'paused' ? 'pause' : 'back'}">${from === 'menu' ? 'UNDERSTOOD · BEGIN' : from === 'paused' ? 'BACK TO PAUSE MENU' : 'BACK TO EXPEDITION'}</button><button class="secondary-button" data-action="${from === 'menu' ? 'menu' : 'resume'}">${from === 'menu' ? 'MAIN MENU' : 'RESUME'}</button></div>`, true);
  }

  function showLevels() {
    state = 'menu';
    const cards = LEVELS.map((item, index) => {
      const locked = index > unlockedLevel;
      const completed = completedLevels.includes(index);
      const score = Number(levelScores[index]) || 0;
      const status = locked ? 'LOCKED' : completed ? `COMPLETED · BEST ${score.toLocaleString()}` : 'AVAILABLE';
      return `<button class="level-button${completed ? ' completed' : ''}" data-action="level" data-level="${index}" ${locked ? 'disabled' : ''}><b>${String(index + 1).padStart(2, '0')} / ${item.name}${completed ? ' · ✓' : locked ? ' · LOCKED' : ''}</b><span>${item.short}</span><small>${status}</small></button>`;
    }).join('');
    setScreen(`<div class="modal-kicker">CHART YOUR EXPEDITION</div><h2>Choose a constellation</h2><p class="modal-copy">Complete a mission to unlock the next orbit. Your score carries across the full restoration.</p><div class="level-grid">${cards}</div><div class="inline-actions"><button class="secondary-button" data-action="menu">BACK TO MAIN MENU</button></div>`, true);
  }

  function handleAction(action, level) {
    if (action === 'start') { totalScore = 0; startLevel(0); }
    else if (action === 'level') { totalScore = 0; startLevel(Number(level)); }
    else if (action === 'launch') launchLevel();
    else if (action === 'levelSelect') showLevels();
    else if (action === 'sound') toggleSound();
    else if (action === 'howto') showHowTo(state === 'paused' ? 'paused' : 'menu');
    else if (action === 'levels') showLevels();
    else if (action === 'menu') showMenu();
    else if (action === 'back') hideScreen();
    else if (action === 'resume') resumeGame();
    else if (action === 'pause') showPauseMenu();
    else if (action === 'retry') startLevel(levelIndex, false);
    else if (action === 'next') startLevel(levelIndex + 1);
    else if (action === 'again') { totalScore = 0; startLevel(0); }
  }

  function startLevel(index, showBriefing = true) {
    if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length) return;
    if (index > unlockedLevel) {
      showToast('COMPLETE THE PREVIOUS ORBIT TO UNLOCK THIS LEVEL');
      return;
    }
    levelIndex = index;
    const config = LEVELS[index];
    game = {
      cfg: config, timeLeft: config.duration, energy: config.energy, stability: 100, power: config.power,
      crystalX: 0, crystalV: 0, control: 0, aimMode: false, beamTilt: 0, orbitalPhase: 0, elapsed: 0,
      mirrors: Array.from({ length: config.mirrors }, (_, i) => ({
        angle: initialMirrorAngle(i, config.mirrors, i % config.receivers) - config.tuningOffset,
        radius: 150 + (i % 2) * 28,         phase: (Math.PI * 2 * i / config.mirrors) - Math.PI / 2,
        target: i % config.receivers, charge: 0, hit: false, lastHit: false
      })),
      receivers: Array.from({ length: config.receivers }, (_, i) => ({
        angle: RECEIVER_ANGLES[i], charge: 0, needed: config.charges[i], radius: 268
      })),
      arms: [
        { radius: 104, angle: -1.15, speed: .28, width: 3, planet: 'cyan' },
        { radius: 124, angle: 1.42, speed: -.19, width: 2, planet: 'violet' },
        { radius: 88, angle: 2.76, speed: .38, width: 2, planet: 'gold' }
      ],
      reversalAt: config.retrograde ? 17 + Math.random() * 5 : Infinity,
      warningAt: config.retrograde ? 13 + Math.random() * 5 : Infinity,
      reversing: false, reverseTime: 0, eventIndex: 0, tunedAt: 0,
      score: 0, complete: false
    };
    particles = [];
    selected = 0;
    warningState = '';
    tutorialStep = index === 0 ? 0 : -1;
    elapsed = 0;
    banner = index === 0 ? 'FIRST LIGHT' : config.name;
    bannerTimer = 2.2;
    ui.title.textContent = `LEVEL ${index + 1} — ${config.name}`;
    ui.headerMission.textContent = `G1194 · EXPEDITION ${String(index + 1).padStart(2, '0')}`;
    ui.objective.textContent = index === 0 ? 'Awaken the first receiver' : `Charge ${config.receivers} solar receiver${config.receivers > 1 ? 's' : ''}`;
    ui.objectiveCopy.textContent = `Direct reflected light into every receiver. Keep the crystal centered for ${config.receivers > 1 ? 'each' : 'the'} full charge cycle.`;
    ui.caption.innerHTML = '<span class="caption-glyph">✦</span> SELECT A MIRROR · AIM THE REFLECTED BEAM';
    ui.pause.hidden = true;
    ui.pause.textContent = 'Ⅱ';
    ui.pause.setAttribute('aria-label', 'Pause game');
    ui.restart.hidden = true;
    ui.selection.hidden = false;
    updateMirrorControls();
    state = 'intro';
    updateTutorial();
    renderReceivers();
    updateResources(game);
    if (showBriefing) showLevelIntro();
    else launchLevel();
  }

  function showLevelIntro() {
    const config = LEVELS[levelIndex];
    const levelNumber = levelIndex + 1;
    const objective = `Charge ${config.receivers} solar receiver${config.receivers === 1 ? '' : 's'} before the clockwork runs out.`;
    const detail = levelIndex === 0
      ? 'A gentle first orbit. Tune your single mirror, follow the beam, and use the arrow keys to keep the crystal near center.'
      : levelIndex === 1
        ? 'Two receivers must be charged. Watch both beams and spend mirror adjustments carefully.'
        : levelIndex === 2
          ? 'Retrograde reversals are approaching. Watch the warning and expect the mirrors and beam paths to shift.'
          : levelIndex === 3
            ? 'The crystal is sensitive and mechanical power is limited. Keep corrections small and deliberate.'
            : 'The complete orrery is active. Align all receivers, conserve your reserves, and steady the crystal through the final reversal.';
    setScreen(`<div class="modal-kicker">MISSION BRIEFING · LEVEL ${levelNumber} OF ${LEVELS.length}</div><h2>${config.name}</h2><p class="modal-copy">${detail}</p><div class="mission-brief"><div><span>OBJECTIVE</span><b>${objective}</b></div><div><span>RESERVES</span><b>ENERGY ${config.energy}% &nbsp;·&nbsp; POWER ${config.power}%</b></div><div><span>CONTROLS</span><b>Q / E tune · arrows balance · M swaps A / D</b></div></div><div class="modal-divider"></div><div class="inline-actions"><button class="primary-button" data-action="launch">BEGIN LEVEL ${levelNumber}</button><button class="secondary-button" data-action="levelSelect">LEVEL SELECT</button></div>`, true);
  }

  function launchLevel() {
    if (state !== 'intro') return;
    hideScreen();
    state = 'playing';
    canvas.focus({ preventScroll: true });
    ui.pause.hidden = false;
    ui.restart.hidden = false;
    updateTutorial();
    showToast(levelIndex === 0 ? 'MISSION START · FOLLOW THE LIGHT' : `LEVEL ${levelIndex + 1} · KEEP THE LIGHT ALIVE`);
    playTone(440, .08, 'sine', .035);
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    ui.pause.textContent = '▶';
    ui.pause.setAttribute('aria-label', 'Resume game');
    showPauseMenu();
  }
  function showPauseMenu() {
    setScreen(`<div class="modal-kicker">EXPEDITION PAUSED</div><h2>Hold the orbit</h2><p class="modal-copy">Your reserves are safe while the observatory is paused.</p><div class="inline-actions"><button class="primary-button" data-action="resume">RESUME EXPEDITION</button><button class="secondary-button" data-action="retry">RESTART LEVEL</button><button class="secondary-button" data-action="howto">FIELD GUIDE</button><button class="secondary-button" data-action="menu">QUIT TO MENU</button></div>`);
  }
  function resumeGame() {
    if (state !== 'paused') return;
    hideScreen();
    state = 'playing';
    ui.pause.textContent = 'Ⅱ';
    ui.pause.setAttribute('aria-label', 'Pause game');
    canvas.focus({ preventScroll: true });
  }

  function handleKey(event) {
    const key = event.key.toLowerCase();
    const focusedControl = event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [contenteditable="true"]');
    if (state === 'paused' && key === 'escape') {
      event.preventDefault();
      resumeGame();
      return;
    }
    if (state !== 'playing' || (focusedControl && key !== 'escape')) return;
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'escape'].includes(key)) event.preventDefault();
    if (state === 'playing') {
      if (key === 'escape' || (key === ' ' && !focusedControl)) { pauseGame(); return; }
      if (event.repeat && ['q', 'e', 'm', '1', '2', '3'].includes(key)) return;
      if (event.repeat && game.aimMode && (key === 'a' || key === 'd')) return;
      if (key === 'q') rotateMirror(-1);
      else if (key === 'e') rotateMirror(1);
      else if (key === 'm') {
        game.aimMode = !game.aimMode;
        updateMirrorControls();
        showToast(game.aimMode ? 'A/D NOW TUNE THE SELECTED MIRROR' : 'A/D NOW STEADY THE CRYSTAL');
      }
      else if (key === 'a' && game.aimMode) rotateMirror(-1);
      else if (key === 'd' && game.aimMode) rotateMirror(1);
      else if (key === 'arrowleft' && event.shiftKey) rotateMirror(-1);
      else if (key === 'arrowright' && event.shiftKey) rotateMirror(1);
      else if (key === 'a' || key === 'arrowleft' || key === 'arrowdown') game.control = -1;
      else if (key === 'd' || key === 'arrowright' || key === 'arrowup') game.control = 1;
      else if (key >= '1' && key <= '3') selectMirror(Number(key) - 1);
    }
  }

  function handleKeyUp(event) {
    if (!game || state !== 'playing') return;
    const key = event.key.toLowerCase();
    if (['a', 'd', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) game.control = 0;
  }

  function handleCanvasPointer(event) {
    if (!game || (state !== 'playing' && state !== 'menu')) return;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    if (state !== 'playing') return;
    canvas.focus({ preventScroll: true });
    let closest = -1, distance = Infinity;
    game.mirrors.forEach((mirror, i) => {
      const p = mirrorPosition(mirror);
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < distance) { distance = d; closest = i; }
    });
    if (closest >= 0 && distance < 35) {
      if (selected === closest && tutorialStep === 0) selectMirror(closest);
      else if (selected === closest) rotateMirror(event.shiftKey ? -1 : 1);
      else selectMirror(closest);
      return;
    }
    if (Math.abs(x - C.x) < 225 && y > 535 && y < 645) {
      game.control = Math.sign(x - C.x);
      game.controlRelease = .3;
    }
  }

  function selectMirror(index) {
    if (!game || index < 0 || index >= game.mirrors.length) return;
    selected = index;
    game.aimMode = true;
    if (tutorialStep === 0) {
      tutorialStep = 1;
      updateTutorial();
    }
    ui.selection.hidden = game.mirrors.length < 2;
    ui.selectedMirror.textContent = ROMAN[index];
    updateMirrorControls();
    playTone(520 + index * 80, .045, 'sine', .022);
    drawScene();
  }

  function updateMirrorControls() {
    if (!game) return;
    ui.selection.hidden = false;
    ui.selectedMirror.textContent = ROMAN[selected] || String(selected + 1);
    ui.mirrorMode.textContent = game.aimMode
      ? '· A/D TUNE · ARROWS BALANCE'
      : '· A/D BALANCE · Q/E TUNE';
  }

  function rotateMirror(direction) {
    if (!game || state !== 'playing') return;
    const mirror = game.mirrors[selected];
    if (!mirror || game.energy < .75 || game.power < .45) {
      showToast(game.power < .45 ? 'LOW MECHANICAL POWER · LET THE CLOCKWORK REST' : 'LOW SOLAR RESERVE · WAIT FOR A CHARGE');
      return;
    }
    mirror.angle = normalizeAngle(mirror.angle + direction * .075);
    game.energy = Math.max(0, game.energy - .75);
    game.power = Math.max(0, game.power - .45);
    game.tunedAt = game.elapsed;
    if (tutorialStep === 1) {
      tutorialStep = 2;
      updateTutorial();
    }
    spawnSparks(mirrorPosition(mirror), COLORS.goldHi, 3);
    playTone(280 + Math.random() * 90, .035, 'triangle', .025);
    updateResources(game);
    drawScene();
  }

  function toggleSound() {
    soundOn = !soundOn;
    updateSoundButtons();
    if (soundOn) playTone(520, .08, 'sine', .035);
  }

  function updateSoundButtons() {
    ui.sound.innerHTML = `${soundOn ? '♫' : '♪'} <span>SOUND ${soundOn ? 'ON' : 'OFF'}</span>`;
    ui.sound.title = soundOn ? 'Sound on' : 'Sound off';
    ui.sound.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
    ui.layer.querySelectorAll('.menu-sound-button').forEach((button) => {
      button.innerHTML = `${soundOn ? '♫' : '♪'} &nbsp; SOUND ${soundOn ? 'ON' : 'OFF'}`;
      button.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
    });
  }

  function loop(now) {
    const dt = Math.min((now - (lastTime || now)) / 1000, .04);
    lastTime = now;
    elapsed += dt;
    if (state === 'playing' && game) update(dt);
    updateParticles(dt);
    drawScene();
    requestAnimationFrame(loop);
  }

  function update(dt) {
    const g = game;
    const cfg = g.cfg;
    g.elapsed += dt;
    g.timeLeft -= dt;
    g.orbitalPhase += dt * cfg.orbit;
    if (g.controlRelease > 0) {
      g.controlRelease -= dt;
      if (g.controlRelease <= 0) g.control = 0;
    }
    if (tutorialStep === 2 && Math.abs(g.control) > 0) {
      tutorialStep = 3;
      updateTutorial();
    }
    const reversalRemaining = g.reversalAt - g.elapsed;
    if (cfg.retrograde && !g.reversing && reversalRemaining <= 0) triggerRetrograde();
    else if (cfg.retrograde && !g.reversing && reversalRemaining <= 4 && reversalRemaining > 0) {
      ui.eventAlert.classList.add('warning');
      ui.eventText.textContent = `RETROGRADE IN ${Math.ceil(reversalRemaining)}s · brace the crystal`;
    } else if (!g.reversing) {
      ui.eventAlert.classList.remove('warning');
      ui.eventText.textContent = cfg.retrograde ? 'Reversal windows approaching' : 'All orbital paths nominal';
    }
    if (g.reversing) {
      g.reverseTime -= dt;
      if (g.reverseTime <= 0) {
        g.reversing = false;
        g.reversalAt = g.elapsed + 21 + Math.random() * 10;
        ui.eventAlert.classList.remove('warning');
        ui.eventText.textContent = 'Orbital paths realigned';
      }
    }
    const disturbance = Math.sin(g.elapsed * 1.3) * .46 + Math.sin(g.elapsed * .63 + 1.2) * .31 + (g.reversing ? Math.sin(g.elapsed * 8) * .62 : 0);
    const naturalTilt = disturbance * cfg.tilt * .2;
    const targetTilt = clamp(naturalTilt + g.control * .26, -.45, .45);
    g.beamTilt += (targetTilt - g.beamTilt) * Math.min(1, dt * 4);
    g.crystalV += (Math.sin(g.beamTilt) * cfg.drift * 1.25 - g.crystalX * 1.1 - g.crystalV * 1.2) * dt;
    g.crystalX = clamp(g.crystalX + g.crystalV * dt, -1.45, 1.45);
    const offCenter = Math.abs(g.crystalX);
    const centered = offCenter < .25;
    g.stability += (centered ? 1.8 : -(.65 + offCenter * 1.9)) * dt;
    if (centered && Math.abs(g.beamTilt) < .24) g.stability += .48 * dt;
    g.stability = clamp(g.stability, 0, 100);
    g.power -= (100 / cfg.duration) * dt * (g.reversing ? 1.55 : 1);
    g.energy -= .14 * dt;
    const activeReceivers = new Set();
    g.mirrors.forEach((mirror) => {
      const pos = mirrorPosition(mirror);
      const receiver = g.receivers[mirror.target];
      const hit = isAligned(mirror, receiver);
      mirror.hit = hit;
      if (hit) {
        activeReceivers.add(mirror.target);
        if (!mirror.lastHit) { spawnSparks(pos, COLORS.cyan, 9); playTone(680, .12, 'sine', .018); }
      }
      mirror.lastHit = hit;
    });
    g.receivers.forEach((receiver, index) => {
      if (activeReceivers.has(index)) {
        const wasCharged = receiver.charge >= receiver.needed;
        receiver.charge = Math.min(receiver.needed, receiver.charge + dt * (centered ? 1 : .72));
        g.energy = Math.min(100, g.energy + dt * .34);
        g.power = Math.min(100, g.power + dt * .09);
        if (!wasCharged && receiver.charge >= receiver.needed) {
          const point = {
            x: C.x + Math.cos(receiver.angle) * receiver.radius,
            y: C.y + Math.sin(receiver.angle) * receiver.radius
          };
          spawnSparks(point, COLORS.cyan, 18);
          playTone(760, .2, 'sine', .035);
        }
      } else if (receiver.charge < receiver.needed) {
        receiver.charge = Math.max(0, receiver.charge - dt * .035);
      }
    });
    g.energy = clamp(g.energy, 0, 100);
    g.power = clamp(g.power, 0, 100);
    const complete = g.receivers.every((receiver) => receiver.charge >= receiver.needed);
    updateResources(g);
    renderReceivers();
    updateTelemetry(g, disturbance);
    updateResourceAlert(g, reversalRemaining);
    if (g.stability <= 0) endGame('stability');
    else if (g.energy <= 0) endGame('energy');
    else if (g.power <= 0 || g.timeLeft <= 0) endGame('power');
    else if (complete) finishLevel();
  }

  function triggerRetrograde() {
    game.reversing = true;
    game.reverseTime = 6.5;
    game.eventIndex += 1;
    game.arms.forEach((arm) => { if (Math.random() < .72) arm.speed *= -1; });
    game.mirrors.forEach((mirror, i) => {
      mirror.angle = normalizeAngle(mirror.angle + (i % 2 ? -.16 : .14));
      mirror.phase += .12;
    });
    game.stability = Math.max(0, game.stability - 4);
    game.power = Math.max(0, game.power - 7);
    ui.eventAlert.classList.add('warning');
    ui.eventText.textContent = 'RETROGRADE · orbital paths reversing!';
    banner = 'RETROGRADE';
    bannerTimer = 2.1;
    for (let i = 0; i < 32; i++) spawnSparks({ x: C.x + (Math.random() - .5) * 280, y: C.y + (Math.random() - .5) * 280 }, i % 2 ? COLORS.violet : COLORS.orange, 1);
    playTone(170, .42, 'sawtooth', .035);
  }

  function mirrorPosition(mirror) {
    return {
      x: C.x + Math.cos(mirror.phase) * mirror.radius,
      y: C.y + Math.sin(mirror.phase) * mirror.radius
    };
  }

  function initialMirrorAngle(index, mirrorCount, receiverIndex) {
    const phase = Math.PI * 2 * index / mirrorCount - Math.PI / 2;
    const radius = 150 + (index % 2) * 28;
    const px = C.x + Math.cos(phase) * radius;
    const py = C.y + Math.sin(phase) * radius;
    const receiver = RECEIVER_ANGLES[receiverIndex];
    const tx = C.x + Math.cos(receiver) * 268;
    const ty = C.y + Math.sin(receiver) * 268;
    const incoming = Math.atan2(py - C.y, px - C.x);
    const outgoing = Math.atan2(ty - py, tx - px);
    return normalizeAngle((incoming + outgoing) / 2);
  }

  function updateTutorial() {
    const panel = $('tutorial-banner');
    const messages = [
      ['STEP 1 · SELECT A MIRROR', 'Click the brass mirror at the edge of the inner orbit.'],
      ['STEP 2 · BEND THE SUNLIGHT', 'Press Q / E or A / D to tune the mirror until its amber beam turns cyan.'],
      ['STEP 3 · STEADY THE CRYSTAL', 'Hold ← / → to counter the beam tilt. Press M to switch A / D back to balance mode.'],
      ['TUTORIAL COMPLETE', 'Keep the beam aligned and the crystal centered until the receiver fills.']
    ];
    if (tutorialStep < 0 || !game || levelIndex !== 0 || state !== 'playing') {
      panel.hidden = true;
      return;
    }
    const [heading, text] = messages[Math.min(tutorialStep, messages.length - 1)];
    panel.innerHTML = `<strong>${heading}</strong><span>${text}</span>`;
    panel.hidden = false;
    if (tutorialStep === 3) {
      window.setTimeout(() => {
        if (tutorialStep === 3) { tutorialStep = -1; panel.hidden = true; }
      }, 4200);
    }
  }

  function beamDirection(mirror, point) {
    const incoming = Math.atan2(point.y - C.y, point.x - C.x);
    return normalizeAngle(2 * mirror.angle - incoming);
  }

  function isAligned(mirror, receiver) {
    const p = mirrorPosition(mirror);
    const out = beamDirection(mirror, p);
    const target = { x: C.x + Math.cos(receiver.angle) * receiver.radius, y: C.y + Math.sin(receiver.angle) * receiver.radius };
    const desired = Math.atan2(target.y - p.y, target.x - p.x);
    return Math.abs(angleDifference(out, desired)) < .105;
  }

  function receiverProgress() {
    if (!game) return 0;
    const full = game.receivers.reduce((sum, r) => sum + r.needed, 0);
    return game.receivers.reduce((sum, r) => sum + r.charge, 0) / full;
  }

  function updateResources(g) {
    const vals = g ? [g.energy, g.stability, g.power] : [0, 0, 0];
    const bars = [ui.energy, ui.stability, ui.power];
    const labels = [ui.energyValue, ui.stabilityValue, ui.powerValue];
    vals.forEach((v, i) => {
      bars[i].style.width = `${v}%`;
      bars[i].setAttribute('aria-valuenow', String(Math.round(v)));
      labels[i].textContent = g ? `${Math.ceil(v)}%` : '—';
      bars[i].parentElement.parentElement.classList.toggle('low', g && v < 25);
    });
    if (g) {
      const progress = receiverProgress();
      ui.progress.style.width = `${progress * 100}%`;
      ui.progressLabel.textContent = `${Math.floor(progress * 100)}% · ${Math.ceil(g.timeLeft)}s remaining`;
    } else {
      ui.progress.style.width = '0%';
    }
  }

  function updateTelemetry(g, disturbance) {
    ui.phase.textContent = `${Math.round(((g.orbitalPhase % (Math.PI * 2)) / (Math.PI * 2)) * 360)}°`;
    ui.drift.textContent = `${g.crystalX >= 0 ? '+' : ''}${g.crystalX.toFixed(2)} ${Math.abs(g.crystalX) < .25 ? '· STABLE' : '· CORRECT'}`;
    ui.drift.style.color = Math.abs(g.crystalX) < .25 ? '#8dd8b7' : Math.abs(g.crystalX) > 1 ? '#ef9d77' : '#c1b590';
    if (!g.cfg.retrograde) ui.eventText.textContent = `Tidal load ${Math.abs(disturbance * g.cfg.tilt).toFixed(2)} · paths nominal`;
  }

  function updateResourceAlert(g, reversalRemaining) {
    let warning = '';
    let message = '';
    if (g.stability < 25) {
      warning = 'stability';
      message = 'CRYSTAL UNSTABLE · correct the beam immediately';
    } else if (g.energy < 20) {
      warning = 'energy';
      message = 'SOLAR RESERVE LOW · wait for an aligned beam';
    } else if (g.power < 20) {
      warning = 'power';
      message = 'CLOCKWORK FADING · tune mirrors carefully';
    } else if (g.reversing) {
      warning = 'retrograde';
      message = 'RETROGRADE · orbital paths reversing!';
    } else if (g.cfg.retrograde && reversalRemaining > 0 && reversalRemaining <= 4) {
      warning = 'countdown';
      message = `RETROGRADE IN ${Math.ceil(reversalRemaining)}s · brace the crystal`;
    }
    if (warning !== warningState) {
      warningState = warning;
      if (warning) playTone(warning === 'stability' ? 190 : 250, .14, 'triangle', .025);
    }
    ui.eventAlert.classList.toggle('warning', Boolean(warning));
    if (message) ui.eventText.textContent = message;
  }

  function renderReceivers() {
    if (!game) return;
    ui.receivers.innerHTML = game.receivers.map((r, i) => {
      const pct = Math.floor(r.charge / r.needed * 100);
      const charged = pct >= 100;
      return `<div class="receiver-row${charged ? ' charged' : ''}"><span>✧ RECEIVER ${String(i + 1).padStart(2, '0')}</span><b>${charged ? 'CHARGED' : `${pct}%`}</b></div>`;
    }).join('');
  }

  function finishLevel() {
    if (state !== 'playing') return;
    state = 'levelComplete';
    const g = game;
    const timeBonus = Math.max(0, Math.round(g.timeLeft * 13));
    const stabilityBonus = Math.round(g.stability * 8);
    const energyBonus = Math.round(g.energy * 4);
    const levelScore = 850 + timeBonus + stabilityBonus + energyBonus;
    if (!completedLevels.includes(levelIndex)) completedLevels.push(levelIndex);
    levelScores[levelIndex] = Math.max(Number(levelScores[levelIndex]) || 0, levelScore);
    totalScore = LEVELS.reduce((sum, item, index) => sum + (Number(levelScores[index]) || 0), 0);
    unlockedLevel = Math.max(unlockedLevel, Math.min(LEVELS.length - 1, levelIndex + 1));
    saveProgress();
    ui.pause.hidden = true;
    ui.restart.hidden = true;
    ui.progress.style.width = '100%';
    ui.progressLabel.textContent = 'Receiver array charged';
    ui.caption.innerHTML = '<span class="caption-glyph">✦</span> THE LIGHT HAS FOUND ITS WAY HOME';
    playChord();
    for (let i = 0; i < 42; i++) spawnSparks({ x: C.x + (Math.random() - .5) * 340, y: C.y + (Math.random() - .5) * 300 }, i % 3 ? COLORS.goldHi : COLORS.cyan, 1);
    const last = levelIndex === LEVELS.length - 1;
    if (last) {
      saveScore(totalScore);
      const completedSummary = LEVELS.map((item, index) => `<div class="completed-level-row"><span>✧ ${String(index + 1).padStart(2, '0')} · ${item.name}</span><b>${(Number(levelScores[index]) || 0).toLocaleString()}</b></div>`).join('');
      const rating = getPerformanceRating(totalScore);
      playTone(880, .7, 'sine', .04);
      setScreen(`<div class="modal-kicker">THE FIVE ORBITS RESTORED</div><h1 class="victory-title">GRAND ORRERY<br><span>RESTORED!</span></h1><p class="modal-copy">The crystal sings. Every receiver is alight, and the old observatory turns once more beneath the stars.</p><div class="modal-score">${totalScore.toLocaleString()}</div><div class="modal-kicker score-caption">TOTAL RESTORATION SCORE</div><div class="performance-rating">${rating}</div><div class="completed-level-list">${completedSummary}</div><div class="inline-actions"><button class="primary-button" data-action="again">PLAY AGAIN</button><button class="secondary-button" data-action="menu">MAIN MENU</button></div>`, true);
    } else {
      setScreen(`<div class="modal-kicker">LEVEL ${levelIndex + 1} · ${LEVELS[levelIndex].name}</div><h2>CELESTIAL ALIGNMENT COMPLETE!</h2><p class="modal-copy">All receivers are resonating. The crystal held steady through a beautiful alignment.</p><div class="modal-score">+${levelScore.toLocaleString()}</div><div class="modal-kicker score-caption">LEVEL SCORE · CAMPAIGN TOTAL ${totalScore.toLocaleString()}</div><div class="mission-brief completion-resources"><div><span>ENERGY</span><b>${Math.ceil(g.energy)}%</b></div><div><span>STABILITY</span><b>${Math.ceil(g.stability)}%</b></div><div><span>POWER</span><b>${Math.ceil(g.power)}%</b></div></div><div class="inline-actions"><button class="primary-button" data-action="next">NEXT LEVEL &nbsp; →</button><button class="secondary-button" data-action="retry">REPLAY LEVEL</button></div>`);
    }
  }

  function getPerformanceRating(score) {
    if (score >= 15000) return '★★★★★ &nbsp; MASTER ASTRONOMER';
    if (score >= 12000) return '★★★★☆ &nbsp; CELESTIAL STEWARD';
    if (score >= 9000) return '★★★☆☆ &nbsp; KEEPER OF THE LIGHT';
    if (score >= 6500) return '★★☆☆☆ &nbsp; ORRERY APPRENTICE';
    return '★☆☆☆☆ &nbsp; FIRST-LIGHT RESTORER';
  }

  function endGame(reason) {
    if (state !== 'playing') return;
    state = 'gameover';
    ui.pause.hidden = true;
    ui.restart.hidden = true;
    const message = reason === 'stability'
      ? ['THE CRYSTAL SHATTERED', 'The payload drifted beyond recovery. Counter the beam tilt and keep the crystal close to the fulcrum.']
      : reason === 'energy'
        ? ['SOLAR RESERVE DEPLETED', 'There was not enough energy left to tune the mirrors. Let aligned receivers replenish the reserve.']
        : ['CLOCKWORK FALLEN SILENT', 'Mechanical power ran out before the receiver array could be charged. Keep the light moving.'];
    playTone(115, .45, 'triangle', .045);
    setScreen(`<div class="modal-kicker">EXPEDITION ${String(levelIndex + 1).padStart(2, '0')} · SIGNAL LOST</div><h2>THE ORRERY HAS LOST ITS BALANCE</h2><p class="modal-copy">${message[1]}</p><div class="mission-brief completion-resources"><div><span>FAILURE</span><b>${message[0]}</b></div><div><span>ENERGY</span><b>${Math.ceil(game.energy)}%</b></div><div><span>STABILITY</span><b>${Math.ceil(game.stability)}%</b></div><div><span>POWER</span><b>${Math.ceil(game.power)}%</b></div></div><div class="inline-actions"><button class="primary-button" data-action="retry">RETRY THIS LEVEL</button><button class="secondary-button" data-action="menu">MAIN MENU</button></div>`);
  }

  function saveScore(score) {
    if (score > lastScore) {
      lastScore = score;
      ui.highScore.textContent = String(lastScore).padStart(6, '0');
      writeStorage('orreryHighScore', String(lastScore));
    }
  }

  function saveProgress() {
    writeStorage('orreryUnlockedLevel', String(unlockedLevel));
    writeStorage('orreryCompletedLevels', JSON.stringify(completedLevels));
    writeStorage('orreryLevelScores', JSON.stringify(levelScores));
  }

  function showToast(message) {
    ui.toast.textContent = message;
    ui.toast.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => ui.toast.classList.remove('visible'), 1900);
  }

  function playTone(freq, duration, type, volume) {
    if (!soundOn) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = type || 'sine';
      oscillator.frequency.setValueAtTime(freq, audio.currentTime);
      gain.gain.setValueAtTime(volume || .025, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + duration);
      oscillator.connect(gain); gain.connect(audio.destination);
      oscillator.start(); oscillator.stop(audio.currentTime + duration);
    } catch (error) {
      soundOn = false;
      updateSoundButtons();
    }
  }
  function playChord() {
    playTone(440, .34, 'sine', .035);
    window.setTimeout(() => playTone(554, .36, 'sine', .027), 100);
    window.setTimeout(() => playTone(660, .55, 'sine', .025), 200);
  }

  function spawnSparks(point, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 25 + Math.random() * 85;
      particles.push({ x: point.x, y: point.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .35 + Math.random() * .65, max: .35 + Math.random() * .65, color, size: 1 + Math.random() * 2.2 });
    }
  }
  function updateParticles(dt) {
    particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .985; p.vy *= .985; p.life -= dt; });
    particles = particles.filter((p) => p.life > 0);
  }

  function drawScene() {
    if (!ctx) return;
    ctx.clearRect(0, 0, 1000, 680);
    drawBackdrop();
    drawMachine();
    drawRays();
    drawBalanceBeam();
    drawParticles();
    if (bannerTimer > 0) {
      bannerTimer -= .016;
      ctx.save();
      ctx.globalAlpha = Math.min(1, bannerTimer * 1.2);
      ctx.textAlign = 'center';
      ctx.font = '500 11px "DM Mono", monospace';
      ctx.fillStyle = banner === 'RETROGRADE' ? COLORS.orange : COLORS.goldHi;
      ctx.letterSpacing = '3px';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 12;
      ctx.fillText(banner, 500, 48);
      ctx.restore();
    }
  }

  function drawBackdrop() {
    const bg = ctx.createLinearGradient(0, 0, 0, 680);
    bg.addColorStop(0, '#081421'); bg.addColorStop(.58, '#0a1421'); bg.addColorStop(1, '#080f19');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1000, 680);
    const haze = ctx.createRadialGradient(500, 320, 15, 500, 320, 440);
    haze.addColorStop(0, 'rgba(47,73,91,.18)'); haze.addColorStop(.66, 'rgba(23,39,55,.1)'); haze.addColorStop(1, 'rgba(2,8,16,0)');
    ctx.fillStyle = haze; ctx.fillRect(0, 0, 1000, 680);
    stars.forEach((star) => {
      const alpha = .18 + .52 * (Math.sin(elapsed * star.speed + star.phase) * .5 + .5);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = star.r > 1.2 ? '#d9d4c2' : '#94aec2';
      ctx.beginPath(); ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(156,139,112,.055)'; ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath(); ctx.arc(C.x, C.y, 232 + i * 31, 0, Math.PI * 2); ctx.stroke();
    }
    drawCornerMotifs();
  }

  function drawCornerMotifs() {
    ctx.save(); ctx.strokeStyle = 'rgba(208,177,116,.15)'; ctx.lineWidth = 1;
    [[28,28,1,1],[972,28,-1,1],[28,652,1,-1],[972,652,-1,-1]].forEach(([x,y,sx,sy]) => {
      ctx.beginPath(); ctx.moveTo(x, y + sy * 24); ctx.lineTo(x, y); ctx.lineTo(x + sx * 24, y); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + sx * 8, y + sy * 8, 2, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.restore();
  }

  function drawMachine() {
    const phase = game ? game.orbitalPhase : elapsed * .12;
    const machinePulse = 1 + Math.sin(elapsed * 1.8) * .012;
    ctx.save();
    ctx.translate(C.x, C.y);
    ctx.scale(machinePulse, machinePulse);
    [78, 105, 132, 160, 190, 218].forEach((r, i) => {
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = i % 2 ? 'rgba(199,166,104,.16)' : 'rgba(133,160,171,.13)';
      ctx.lineWidth = i === 3 ? 1.4 : .8; ctx.stroke();
      drawOrbitTicks(r, i % 2 ? 48 : 36, phase * (i % 2 ? .14 : -.09), i % 2 ? 'rgba(202,169,109,.27)' : 'rgba(124,178,188,.21)');
    });
    drawGear(0, 0, 74, 28, phase * .11, 'rgba(188,151,87,.43)');
    drawGear(0, 0, 57, 22, -phase * .16, 'rgba(111,157,164,.29)');
    if (game) game.arms.forEach((arm, i) => {
      const angle = arm.angle + phase * arm.speed;
      const planetColor = arm.planet === 'cyan' ? COLORS.cyan : arm.planet === 'violet' ? COLORS.violet : COLORS.gold;
      ctx.save(); ctx.rotate(angle);
      ctx.strokeStyle = `rgba(199,169,111,${i === 0 ? .55 : .4})`; ctx.lineWidth = arm.width;
      ctx.beginPath(); ctx.moveTo(-arm.radius, 0); ctx.lineTo(arm.radius, 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(230,197,135,.5)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, arm.radius, 0, Math.PI * 2); ctx.stroke();
      drawGear(-arm.radius * .42, 0, 15, 12, phase * .4 * (i % 2 ? -1 : 1), 'rgba(194,157,94,.58)');
      drawPlanet(arm.radius, 0, 9 + i * 1.3, planetColor);
      ctx.restore();
    });
    drawCentralSun(phase);
    drawFixedOrnaments();
    ctx.restore();
    if (game) {
      game.receivers.forEach((receiver, i) => drawReceiver(receiver, i));
      game.mirrors.forEach((mirror, i) => drawMirror(mirror, i));
    } else drawMenuOrbits(phase);
  }

  function drawOrbitTicks(radius, count, rotation, color) {
    ctx.save(); ctx.rotate(rotation); ctx.strokeStyle = color; ctx.lineWidth = 1;
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2;
      const major = i % 6 === 0;
      const inner = radius - (major ? 6 : 2);
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner); ctx.lineTo(Math.cos(a) * (radius + (major ? 5 : 2)), Math.sin(a) * (radius + (major ? 5 : 2))); ctx.stroke();
    }
    ctx.restore();
  }

  function drawGear(x, y, radius, teeth, rotation, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rotation); ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = i / (teeth * 2) * Math.PI * 2;
      const r = i % 2 === 0 ? radius : radius - 4;
      const px = Math.cos(a) * r, py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, radius * .68, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawPlanet(x, y, r, color) {
    ctx.save();
    const glow = ctx.createRadialGradient(x, y, 1, x, y, r * 2.8);
    glow.addColorStop(0, `${color}66`); glow.addColorStop(1, `${color}00`);
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2.8, 0, Math.PI * 2); ctx.fill();
    const sphere = ctx.createRadialGradient(x - r * .35, y - r * .4, 1, x, y, r);
    sphere.addColorStop(0, '#f4e3bf'); sphere.addColorStop(.25, color); sphere.addColorStop(1, '#18232f');
    ctx.fillStyle = sphere; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `${color}aa`; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  function drawCentralSun(phase) {
    const pulse = 1 + Math.sin(elapsed * 2.4) * .035;
    ctx.save();
    const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
    glow.addColorStop(0, 'rgba(255,220,150,.52)'); glow.addColorStop(.25, 'rgba(255,153,75,.22)'); glow.addColorStop(1, 'rgba(255,123,48,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 48, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(phase * .16);
    ctx.strokeStyle = 'rgba(242,190,108,.72)'; ctx.lineWidth = 1;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * 24, Math.sin(a) * 24); ctx.lineTo(Math.cos(a) * 32, Math.sin(a) * 32); ctx.stroke();
    }
    const sun = ctx.createRadialGradient(-5, -7, 1, 0, 0, 22 * pulse);
    sun.addColorStop(0, '#fff0bd'); sun.addColorStop(.42, '#ffc477'); sun.addColorStop(1, '#c66a42');
    ctx.fillStyle = sun; ctx.beginPath(); ctx.arc(0, 0, 19 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,226,162,.95)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  function drawFixedOrnaments() {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const x = Math.cos(a) * 202, y = Math.sin(a) * 202;
      ctx.translate(x, y); ctx.rotate(a);
      ctx.strokeStyle = 'rgba(204,174,116,.32)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.stroke();
      ctx.setTransform(1, 0, 0, 1, C.x, C.y);
    }
    ctx.restore();
  }

  function drawMenuOrbits(phase) {
    for (let i = 0; i < 3; i++) {
      const angle = phase * (i % 2 ? -.2 : .27) + i * 2.1;
      const x = C.x + Math.cos(angle) * (151 + i * 12), y = C.y + Math.sin(angle) * (151 + i * 12);
      drawMirrorGlyph(x, y, .5 + Math.sin(elapsed + i) * .03, false);
    }
  }

  function drawReceiver(receiver, index) {
    const x = C.x + Math.cos(receiver.angle) * receiver.radius;
    const y = C.y + Math.sin(receiver.angle) * receiver.radius;
    const ratio = clamp(receiver.charge / receiver.needed, 0, 1);
    ctx.save(); ctx.translate(x, y); ctx.rotate(receiver.angle);
    ctx.strokeStyle = ratio >= 1 ? 'rgba(118,230,210,.9)' : 'rgba(211,174,109,.65)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(-8, 0); ctx.lineTo(-3, -9); ctx.lineTo(9, -9); ctx.lineTo(15, 0); ctx.lineTo(9, 9); ctx.lineTo(-3, 9); ctx.lineTo(-8, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 17, -Math.PI * .72, Math.PI * .72); ctx.stroke();
    ctx.fillStyle = ratio >= 1 ? 'rgba(95,222,194,.8)' : `rgba(255,171,94,${.22 + ratio * .55})`;
    ctx.shadowColor = ratio >= 1 ? COLORS.cyan : COLORS.orange; ctx.shadowBlur = 12 + ratio * 13;
    ctx.beginPath(); ctx.arc(0, 0, 4 + ratio * 3, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(196,185,160,.72)'; ctx.font = '8px "DM Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText(`R${index + 1}`, 0, 27);
    ctx.restore();
  }

  function drawMirror(mirror, index) {
    const p = mirrorPosition(mirror);
    ctx.save();
    ctx.setLineDash([3, 6]); ctx.strokeStyle = 'rgba(255,181,108,.23)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(C.x, C.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
    drawMirrorGlyph(p.x, p.y, mirror.angle, selected === index);
    const outAngle = beamDirection(mirror, p);
    const target = game.receivers[mirror.target];
    const length = Math.hypot(C.x + Math.cos(target.angle) * target.radius - p.x, C.y + Math.sin(target.angle) * target.radius - p.y);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(outAngle) * length, p.y + Math.sin(outAngle) * length);
    ctx.lineWidth = mirror.hit ? 4 : 2;
    ctx.strokeStyle = mirror.hit ? 'rgba(116,234,225,.92)' : 'rgba(255,161,91,.62)';
    ctx.shadowColor = mirror.hit ? COLORS.cyan : COLORS.orange; ctx.shadowBlur = mirror.hit ? 16 : 9;
    ctx.stroke();
    ctx.restore();
    if (mirror.hit) {
      const endX = p.x + Math.cos(outAngle) * length, endY = p.y + Math.sin(outAngle) * length;
      ctx.fillStyle = 'rgba(144,255,235,.16)';
      ctx.beginPath(); ctx.arc(endX, endY, 8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawMirrorGlyph(x, y, angle, active) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = active ? 'rgba(118,217,221,.13)' : 'rgba(8,17,27,.88)';
    ctx.strokeStyle = active ? COLORS.cyan : '#d4ad6b';
    ctx.shadowColor = active ? COLORS.cyan : '#e1ac66'; ctx.shadowBlur = active ? 17 : 8;
    ctx.lineWidth = active ? 2 : 1.5;
    ctx.beginPath(); ctx.arc(0, 0, active ? 15 : 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.rotate(angle);
    ctx.strokeStyle = '#f2d89e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,233,180,.7)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(-7, -3); ctx.lineTo(7, -3); ctx.stroke();
    ctx.restore();
  }

  function drawRays() {
    if (!game) return;
    game.mirrors.forEach((mirror) => {
      const p = mirrorPosition(mirror);
      const incomingAngle = Math.atan2(p.y - C.y, p.x - C.x);
      const outAngle = beamDirection(mirror, p);
      const target = game.receivers[mirror.target];
      const max = 330;
      const desiredLength = Math.hypot(C.x + Math.cos(target.angle) * target.radius - p.x, C.y + Math.sin(target.angle) * target.radius - p.y);
      const length = Math.min(max, desiredLength + 28);
      const endpoint = { x: p.x + Math.cos(outAngle) * length, y: p.y + Math.sin(outAngle) * length };
      ctx.save();
      const grad = ctx.createLinearGradient(C.x, C.y, p.x, p.y);
      grad.addColorStop(0, 'rgba(255,211,137,.05)'); grad.addColorStop(.7, 'rgba(255,181,101,.26)'); grad.addColorStop(1, 'rgba(255,226,160,.74)');
      ctx.strokeStyle = grad; ctx.lineWidth = 2; ctx.shadowColor = COLORS.orange; ctx.shadowBlur = 9;
      ctx.beginPath(); ctx.moveTo(C.x, C.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      const beam = ctx.createLinearGradient(p.x, p.y, endpoint.x, endpoint.y);
      beam.addColorStop(0, mirror.hit ? 'rgba(141,255,236,.88)' : 'rgba(255,199,127,.72)');
      beam.addColorStop(.7, mirror.hit ? 'rgba(93,220,226,.55)' : 'rgba(255,155,83,.26)');
      beam.addColorStop(1, 'rgba(255,170,100,0)');
      ctx.strokeStyle = beam; ctx.lineWidth = mirror.hit ? 3 : 1.7; ctx.shadowColor = mirror.hit ? COLORS.cyan : COLORS.orange; ctx.shadowBlur = 11;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(endpoint.x, endpoint.y); ctx.stroke();
      ctx.restore();
    });
  }

  function drawBalanceBeam() {
    const g = game;
    const tilt = g ? clamp(g.beamTilt * .28, -.14, .14) : Math.sin(elapsed * .48) * .014;
    const x = 500, y = 585;
    const unstable = g && g.stability < 25;
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
    ctx.strokeStyle = unstable ? 'rgba(255,126,104,.24)' : 'rgba(211,174,109,.18)'; ctx.lineWidth = 15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-176, 0); ctx.lineTo(176, 0); ctx.stroke();
    const beam = ctx.createLinearGradient(-175, 0, 175, 0);
    beam.addColorStop(0, '#725b3c'); beam.addColorStop(.5, unstable ? '#ee9076' : '#d6b574'); beam.addColorStop(1, '#725b3c');
    ctx.strokeStyle = beam; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-177, 0); ctx.lineTo(177, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(250,220,158,.42)'; ctx.lineWidth = 1;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath(); ctx.moveTo(i * 27, -4); ctx.lineTo(i * 27, 4); ctx.stroke();
    }
    drawGear(-160, 0, 13, 12, elapsed * .2, 'rgba(196,155,93,.63)');
    drawGear(160, 0, 13, 12, -elapsed * .2, 'rgba(196,155,93,.63)');
    ctx.fillStyle = '#a27c49'; ctx.strokeStyle = '#e0bd7d'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-19, 25); ctx.lineTo(0, -13); ctx.lineTo(19, 25); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fillStyle = '#f0d99f'; ctx.fill(); ctx.stroke();
    ctx.restore();
    const drift = g ? g.crystalX * 93 : 0;
    drawCrystal(x + drift, y - 25 + Math.abs(tilt) * 40, g ? g.stability : 100);
    ctx.save(); ctx.textAlign = 'center'; ctx.font = '8px "DM Mono", monospace'; ctx.fillStyle = 'rgba(190,177,144,.45)';
    ctx.fillText(g ? 'FULCRUM  /  A · D TO STEADY' : 'CRYSTAL BALANCE / A · D', 500, 638);
    ctx.restore();
    if (g) {
      const indicatorX = 500 + g.crystalX * 93;
      ctx.fillStyle = unstable ? 'rgba(255,112,96,.95)' : Math.abs(g.crystalX) < .25 ? 'rgba(120,226,196,.75)' : 'rgba(255,157,111,.7)';
      ctx.shadowColor = unstable ? '#ff725e' : '#ffae78';
      ctx.shadowBlur = unstable ? 12 : 5;
      ctx.beginPath(); ctx.arc(indicatorX, 603, 2, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawCrystal(x, y, stability) {
    ctx.save();
    const glowColor = stability < 30 ? 'rgba(255,116,100,.32)' : 'rgba(118,222,232,.33)';
    const glow = ctx.createRadialGradient(x, y, 2, x, y, 35);
    glow.addColorStop(0, glowColor); glow.addColorStop(1, 'rgba(91,177,210,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 35, 0, Math.PI * 2); ctx.fill();
    const wobble = game ? Math.sin(game.elapsed * 8) * Math.max(0, 35 - stability) * .045 : Math.sin(elapsed * 2) * .02;
    ctx.translate(x, y); ctx.rotate(wobble);
    const gem = ctx.createLinearGradient(-12, -24, 12, 18);
    gem.addColorStop(0, '#f7fff0'); gem.addColorStop(.2, '#a8f4ec'); gem.addColorStop(.55, '#76bfcf'); gem.addColorStop(1, '#7869a9');
    ctx.fillStyle = gem; ctx.strokeStyle = stability < 30 ? '#ff9781' : '#c4fff2'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(13, -7); ctx.lineTo(8, 15); ctx.lineTo(0, 21); ctx.lineTo(-8, 15); ctx.lineTo(-13, -7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.72)'; ctx.lineWidth = .8;
    ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(0, 20); ctx.moveTo(-13, -7); ctx.lineTo(13, -7); ctx.moveTo(0, -24); ctx.lineTo(-5, -7); ctx.lineTo(0, 20); ctx.moveTo(0, -24); ctx.lineTo(5, -7); ctx.lineTo(0, 20); ctx.stroke();
    ctx.restore();
  }

  function drawParticles() {
    particles.forEach((p) => {
      ctx.save(); ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.color;
      ctx.shadowColor = p.color; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });
  }

  function normalizeAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function angleDifference(a, b) { return normalizeAngle(a - b); }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  init();
})();
