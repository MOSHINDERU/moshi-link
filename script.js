const baitCard = document.getElementById('bait-card');
const unlockBtn = document.getElementById('unlock-btn');
const actionArea = document.getElementById('action-area');
const loadingArea = document.getElementById('loading-area');
const loadingStatus = document.getElementById('loading-status');
const loadingPercent = document.getElementById('loading-percent');
const progressFill = document.getElementById('progress-fill');

const jumpscareOverlay = document.getElementById('jumpscare-overlay');
const aftermathScreen = document.getElementById('aftermath-screen');
const replayBtn = document.getElementById('replay-btn');
const backBtn = document.getElementById('back-btn');

let audioCtx = null;
let isSequenceRunning = false;
let activeNodes = [];

function ensureAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function makeDistortionCurve(amount = 420) {
  const samples = 44100;
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function stopAllAudio() {
  activeNodes.forEach((node) => {
    try {
      if (typeof node.stop === 'function') node.stop();
      if (typeof node.disconnect === 'function') node.disconnect();
    } catch (_) {
      // ignora se já parou
    }
  });
  activeNodes = [];
}

/**
 * Som sutil de tensão durante o carregamento falso
 */
function playSuspenseRumble(durationSec = 1.4) {
  ensureAudioContext();
  const now = audioCtx.currentTime;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(52, now);
  osc.frequency.exponentialRampToValueAtTime(78, now + durationSec);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.08, now + durationSec);
  gain.gain.linearRampToValueAtTime(0.001, now + durationSec + 0.05);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.06);
  activeNodes.push(osc, gain);
}

/**
 * Grito sintetizado estilo jumpscare clássico no VOLUME MÁXIMO do navegador
 * (usa saturação + boost em 2.8kHz + limiter para máxima altura percebida)
 */
function playJumpscareScream(durationSec = 3.3) {
  ensureAudioContext();
  stopAllAudio();

  const now = audioCtx.currentTime;

  // Limiter final (brickwall) para cravar o volume no teto (0 dBFS) sem mutar
  const limiter = audioCtx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-1.5, now);
  limiter.knee.setValueAtTime(0, now);
  limiter.ratio.setValueAtTime(20, now);
  limiter.attack.setValueAtTime(0.001, now);
  limiter.release.setValueAtTime(0.05, now);

  // Boost de presença na faixa onde o ouvido humano é mais sensível (~2.8 kHz)
  const earBoost = audioCtx.createBiquadFilter();
  earBoost.type = 'peaking';
  earBoost.frequency.setValueAtTime(2800, now);
  earBoost.Q.setValueAtTime(0.9, now);
  earBoost.gain.setValueAtTime(14, now);

  const masterGain = audioCtx.createGain();
  masterGain.gain.setValueAtTime(2.6, now);
  masterGain.gain.setValueAtTime(2.6, now + durationSec - 0.45);
  masterGain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

  const distortion = audioCtx.createWaveShaper();
  distortion.curve = makeDistortionCurve(900);
  distortion.oversample = '4x';

  distortion.connect(earBoost);
  earBoost.connect(masterGain);
  masterGain.connect(limiter);
  limiter.connect(audioCtx.destination);
  activeNodes.push(distortion, earBoost, masterGain, limiter);

  // 1) Impacto grave explosivo inicial (slam)
  const slamOsc = audioCtx.createOscillator();
  const slamGain = audioCtx.createGain();
  slamOsc.type = 'sawtooth';
  slamOsc.frequency.setValueAtTime(190, now);
  slamOsc.frequency.exponentialRampToValueAtTime(32, now + 0.45);
  slamGain.gain.setValueAtTime(2.0, now);
  slamGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
  slamOsc.connect(slamGain);
  slamGain.connect(limiter);
  slamOsc.start(now);
  slamOsc.stop(now + 0.52);
  activeNodes.push(slamOsc, slamGain);

  // 2) Camadas dissonantes de grito agudo + guincho felino alienígena
  const screamFreqs = [
    { start: 680, peak: 1380, end: 980, type: 'sawtooth', gain: 0.9 },
    { start: 735, peak: 1490, end: 1060, type: 'sawtooth', gain: 0.9 },
    { start: 1150, peak: 2650, end: 1850, type: 'square', gain: 0.65 },
    { start: 1600, peak: 3100, end: 2200, type: 'sawtooth', gain: 0.55 },
    { start: 340, peak: 590, end: 310, type: 'sawtooth', gain: 0.75 },
  ];

  // LFO para vibrato frenético (efeito de grito rasgado)
  const lfo = audioCtx.createOscillator();
  const lfoGain = audioCtx.createGain();
  lfo.type = 'sine';
  lfo.frequency.setValueAtTime(38, now);
  lfoGain.gain.setValueAtTime(85, now);
  lfo.connect(lfoGain);
  lfo.start(now);
  lfo.stop(now + durationSec);
  activeNodes.push(lfo, lfoGain);

  screamFreqs.forEach((layer) => {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = layer.type;
    osc.frequency.setValueAtTime(layer.start, now);
    osc.frequency.exponentialRampToValueAtTime(layer.peak, now + 0.12);
    osc.frequency.linearRampToValueAtTime(layer.end, now + durationSec);

    lfoGain.connect(osc.frequency);

    g.gain.setValueAtTime(layer.gain, now);
    osc.connect(g);
    g.connect(distortion);
    osc.start(now);
    osc.stop(now + durationSec);
    activeNodes.push(osc, g);
  });

  // 3) Ruído branco filtrado no talo (o "rasgo" estridente do grito)
  const bufferSize = Math.floor(audioCtx.sampleRate * durationSec);
  const noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const output = noiseBuffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    output[i] = Math.random() * 2 - 1;
  }

  const whiteNoise = audioCtx.createBufferSource();
  whiteNoise.buffer = noiseBuffer;

  const bandpass = audioCtx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.setValueAtTime(2200, now);
  bandpass.frequency.exponentialRampToValueAtTime(3400, now + 0.22);
  bandpass.frequency.linearRampToValueAtTime(1700, now + durationSec);
  bandpass.Q.setValueAtTime(1.2, now);

  const noiseGain = audioCtx.createGain();
  noiseGain.gain.setValueAtTime(1.6, now);

  whiteNoise.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(distortion);
  whiteNoise.start(now);
  whiteNoise.stop(now + durationSec);
  activeNodes.push(whiteNoise, bandpass, noiseGain);
}

function tryEnterFullscreen() {
  const el = document.documentElement;
  const req =
    el.requestFullscreen ||
    el.webkitRequestFullscreen ||
    el.msRequestFullscreen;
  if (req) {
    try {
      const p = req.call(el);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_) {
      // alguns navegadores móveis ignoram fullscreen
    }
  }
}

function tryExitFullscreen() {
  if (document.fullscreenElement || document.webkitFullscreenElement) {
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (exit) {
      try {
        const p = exit.call(document);
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }
  }
}

function triggerJumpscare() {
  jumpscareOverlay.classList.remove('hidden');
  jumpscareOverlay.classList.add('active');
  jumpscareOverlay.setAttribute('aria-hidden', 'false');

  if (navigator.vibrate) {
    navigator.vibrate([220, 40, 260, 40, 450]);
  }

  playJumpscareScream(3.2);

  setTimeout(() => {
    jumpscareOverlay.classList.remove('active');
    jumpscareOverlay.classList.add('hidden');
    jumpscareOverlay.setAttribute('aria-hidden', 'true');
    stopAllAudio();
    aftermathScreen.classList.remove('hidden');
    isSequenceRunning = false;
  }, 3250);
}

function startPrankSequence() {
  if (isSequenceRunning) return;
  isSequenceRunning = true;

  // Desbloqueia áudio e tenta tela cheia direto no gesto do usuário
  ensureAudioContext();
  tryEnterFullscreen();

  actionArea.classList.add('hidden');
  loadingArea.classList.remove('hidden');

  playSuspenseRumble(1.35);

  const steps = [
    { pct: 18, text: 'Verificando link...', delay: 120 },
    { pct: 47, text: 'Desbloqueando mídia...', delay: 420 },
    { pct: 79, text: 'Sincronizando áudio...', delay: 780 },
    { pct: 99, text: 'Quase pronto...', delay: 1120 },
  ];

  steps.forEach((step) => {
    setTimeout(() => {
      loadingStatus.textContent = step.text;
      loadingPercent.textContent = `${step.pct}%`;
      progressFill.style.width = `${step.pct}%`;
    }, step.delay);
  });

  // Quando a pessoa está prestando atenção no 99% -> SUSTO!
  setTimeout(() => {
    triggerJumpscare();
  }, 1420);
}

function resetToBait() {
  stopAllAudio();
  tryExitFullscreen();
  aftermathScreen.classList.add('hidden');
  jumpscareOverlay.classList.remove('active');
  jumpscareOverlay.classList.add('hidden');
  loadingArea.classList.add('hidden');
  actionArea.classList.remove('hidden');
  progressFill.style.width = '0%';
  loadingPercent.textContent = '0%';
  isSequenceRunning = false;
}

baitCard.addEventListener('click', startPrankSequence);
unlockBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  startPrankSequence();
});
baitCard.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    startPrankSequence();
  }
});

replayBtn.addEventListener('click', () => {
  aftermathScreen.classList.add('hidden');
  isSequenceRunning = true;
  ensureAudioContext();
  tryEnterFullscreen();
  triggerJumpscare();
});

backBtn.addEventListener('click', resetToBait);
