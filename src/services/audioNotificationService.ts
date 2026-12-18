/**
 * Serviço de Notificação por Áudio e Voz do RACE
 * - Toque alto de chamada telefônica (WAV + Web Audio) com repetição até aceitar/recusar (máx. 30s)
 * - Vibração tátil forte no celular via navigator.vibrate
 * - Web Speech API: Sintetizador de voz em Português (pt-BR)
 * - Controle de permissão e detecção de volume baixo/bloqueado
 */

const AUDIO_ENABLED_KEY = 'race_audio_enabled';
const SOUND_PERMISSION_ASKED_KEY = 'race_driver_sound_permission_asked';

// Verifica se o áudio está ligado (padrão: true)
export function isAudioEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = localStorage.getItem(AUDIO_ENABLED_KEY);
    if (val === null) return true;
    return val === 'true';
  } catch {
    return true;
  }
}

// Altera o estado do áudio e emite evento para sincronizar componentes
export function setAudioEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUDIO_ENABLED_KEY, enabled ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent('race_audio_toggle', { detail: { enabled } }));
  } catch {}
}

// Alterna o estado do áudio
export function toggleAudio(): boolean {
  const next = !isAudioEnabled();
  setAudioEnabled(next);
  return next;
}

export function hasAskedDriverSoundPermission(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(SOUND_PERMISSION_ASKED_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markDriverSoundPermissionAsked(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOUND_PERMISSION_ASKED_KEY, 'true');
  } catch {}
}

// =========================================================================
// MOTOR DE TOQUE ALTO DE CHAMADA TELEFÔNICA (ATÉ 30 SEGUNDOS)
// =========================================================================
let cachedRingtoneUrl: string | null = null;
let sharedRingAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let ringTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
let ringVibrationTimer: ReturnType<typeof setInterval> | null = null;
let ringWebAudioTimer: ReturnType<typeof setInterval> | null = null;
let isRingtoneActive = false;
let lastAudioPlaybackBlocked = false;
let activeRingRideKey: string | null = null;
const ringListeners = new Set<() => void>();

function notifyRingListeners() {
  ringListeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

export function subscribeIncomingRingState(listener: () => void): () => void {
  ringListeners.add(listener);
  return () => {
    ringListeners.delete(listener);
  };
}

export function isIncomingRingtonePlaying(): boolean {
  return isRingtoneActive;
}

export function isAudioBlockedOrLowVolume(): boolean {
  if (!isAudioEnabled()) return true;
  if (lastAudioPlaybackBlocked) return true;
  if (sharedRingAudioEl && (sharedRingAudioEl.muted || sharedRingAudioEl.volume < 0.5)) {
    return true;
  }
  if (typeof window !== 'undefined') {
    const androidBridge = (window as any).Android;
    if (androidBridge) {
      if (typeof androidBridge.getMediaVolume === 'function') {
        try {
          const vol = Number(androidBridge.getMediaVolume());
          if (!Number.isNaN(vol) && vol <= 2) return true;
        } catch {}
      }
      if (typeof androidBridge.getRingerMode === 'function') {
        try {
          // 0 = RINGER_MODE_SILENT, 1 = RINGER_MODE_VIBRATE
          const mode = Number(androidBridge.getRingerMode());
          if (mode === 0 || mode === 1) return true;
        } catch {}
      }
    }
  }
  return false;
}

/**
 * Gera um WAV PCM 16-bit em memória (~2.2s) com toque alto clássico de chamada (duplo toque urgente)
 */
function getPhoneRingtoneWavUrl(): string {
  if (cachedRingtoneUrl) return cachedRingtoneUrl;
  const sampleRate = 22050;
  const durationSec = 2.2;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    // Dois toques fortes: 0.00-0.44s e 0.56-1.00s, seguidos de pausa 1.00-2.20s
    const inBurst1 = t >= 0 && t < 0.44;
    const inBurst2 = t >= 0.56 && t < 1.0;
    let sample = 0;

    if (inBurst1 || inBurst2) {
      const localT = inBurst1 ? t : t - 0.56;
      const env =
        Math.min(1, localT / 0.015) * Math.min(1, (0.44 - localT) / 0.02);
      // Tremolo tipo campainha eletrônica (20 Hz) + tons altos harmônicos claros no alto-falante do celular
      const tremolo = 0.65 + 0.35 * Math.sin(2 * Math.PI * 20 * t);
      const toneA = Math.sin(2 * Math.PI * 784.0 * t); // G5
      const toneB = Math.sin(2 * Math.PI * 1046.5 * t); // C6
      const toneC = Math.sin(2 * Math.PI * 1568.0 * t) * 0.45; // G6 brilho
      sample = (toneA * 0.45 + toneB * 0.45 + toneC) * env * tremolo * 0.92;
    }

    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.floor(clamped * 32767), true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  cachedRingtoneUrl = URL.createObjectURL(blob);
  return cachedRingtoneUrl;
}

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioContextClass();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function getSharedRingAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!sharedRingAudioEl) {
    const audio = new Audio(getPhoneRingtoneWavUrl());
    audio.loop = true;
    audio.volume = 1.0;
    audio.preload = 'auto';
    sharedRingAudioEl = audio;
  }
  return sharedRingAudioEl;
}

function playSingleWebAudioRingBurst(): void {
  if (!isAudioEnabled() || typeof window === 'undefined') return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const playNow = () => {
      try {
        const now = ctx.currentTime;
        const playPair = (startOffset: number) => {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          const gain = ctx.createGain();
          osc1.type = 'triangle';
          osc2.type = 'sine';
          osc1.frequency.setValueAtTime(784, now + startOffset);
          osc2.frequency.setValueAtTime(1046.5, now + startOffset);
          gain.gain.setValueAtTime(0.001, now + startOffset);
          gain.gain.exponentialRampToValueAtTime(0.85, now + startOffset + 0.02);
          gain.gain.setValueAtTime(0.85, now + startOffset + 0.36);
          gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + 0.43);
          osc1.connect(gain);
          osc2.connect(gain);
          gain.connect(ctx.destination);
          osc1.start(now + startOffset);
          osc2.start(now + startOffset);
          osc1.stop(now + startOffset + 0.44);
          osc2.stop(now + startOffset + 0.44);
        };

        playPair(0);
        playPair(0.55);
      } catch {}
    };

    if (ctx.state === 'running') {
      playNow();
    } else {
      ctx.resume().then(playNow).catch(() => {});
    }
  } catch {}
}

let keepaliveGainNode: GainNode | null = null;
let keepaliveOscNode: OscillatorNode | null = null;

/**
 * Mantém o AudioContext ativo silenciosamente enquanto o condutor está ONLINE
 * para que o toque de chamada funcione mesmo com o app em segundo plano.
 */
export function startOnlineAudioKeepalive(): void {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (keepaliveOscNode) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 1;
    gain.gain.value = 0.00001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    keepaliveOscNode = osc;
    keepaliveGainNode = gain;
  } catch {}
}

export function stopOnlineAudioKeepalive(): void {
  try {
    if (keepaliveOscNode) {
      keepaliveOscNode.stop();
      keepaliveOscNode.disconnect();
      keepaliveOscNode = null;
    }
    if (keepaliveGainNode) {
      keepaliveGainNode.disconnect();
      keepaliveGainNode = null;
    }
  } catch {
    keepaliveOscNode = null;
    keepaliveGainNode = null;
  }
}

/**
 * Toca 1 beep curto de confirmação ao clicar em FICAR ONLINE ("Som ativado!")
 */
export function playOnlineConfirmationBeep(): void {
  if (typeof window === 'undefined') return;
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const triggerBeep = () => {
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1174.66, now + 0.08);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.55, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.23);
      } catch {}
    };
    if (ctx.state === 'running') {
      triggerBeep();
    } else {
      ctx.resume().then(triggerBeep).catch(() => {});
    }
  } catch {}
}

/**
 * Desbloqueia áudio de forma SÍNCRONA na interação do usuário (clique em FICAR ONLINE ou TESTAR SOM)
 * e solicita permissão de Notificação quando aplicável.
 */
export async function unlockDriverCallAudio(requestNotifPermission: boolean = false): Promise<{
  unlocked: boolean;
  blocked: boolean;
  lowVolume: boolean;
}> {
  if (typeof window === 'undefined') {
    return { unlocked: false, blocked: true, lowVolume: false };
  }

  let blocked = false;
  try {
    const ctx = getSharedAudioContext();
    const ctxResumePromise =
      ctx && ctx.state === 'suspended'
        ? ctx.resume().catch(() => {
            blocked = true;
          })
        : Promise.resolve();

    const audio = getSharedRingAudioElement();
    let audioPlayPromise: Promise<void> | null = null;
    if (audio) {
      const wasPlaying = isRingtoneActive;
      if (!wasPlaying) {
        try {
          audio.muted = true;
          audio.currentTime = 0;
          audioPlayPromise = audio.play();
        } catch {
          blocked = true;
        }
      } else {
        audio.muted = false;
        audio.volume = 1.0;
      }
    }

    await ctxResumePromise;
    if (ctx && ctx.state === 'suspended') {
      blocked = true;
    }

    if (audio && audioPlayPromise) {
      try {
        await audioPlayPromise;
        audio.pause();
        audio.currentTime = 0;
      } catch {
        blocked = true;
      } finally {
        audio.muted = false;
        audio.volume = 1.0;
      }
    }

    if (requestNotifPermission && 'Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {}
    }
  } catch {
    blocked = true;
  }

  lastAudioPlaybackBlocked = blocked;
  return {
    unlocked: !blocked,
    blocked,
    lowVolume: isAudioBlockedOrLowVolume(),
  };
}

// Toca som de notificação (chime / ding duplo harmônico) via Web Audio API
export function playChimeSound(): void {
  if (!isAudioEnabled() || typeof window === 'undefined') return;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Primeiro tom: D5 (587.33 Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.35, now + 0.03);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.19);

    // Segundo tom: A5 (880.00 Hz) - clássico ding de chegada
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880.00, now + 0.12);
    gain2.gain.setValueAtTime(0.001, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.45, now + 0.15);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.66);

    // Fecha o contexto após o término para economizar recursos
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
  } catch (err) {
    console.debug('Web Audio API não inicializada:', err);
  }
}

// Vibra o celular do usuário
export function vibrateDevice(pattern: number | number[] = 500): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {}
  }
}

// Para toda vibração em andamento
export function stopVibration(): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(0);
    } catch {}
  }
}

const STRONG_CALL_VIBRATION_PATTERN = [600, 300, 600, 300];

/**
 * Inicia toque alto repetitivo de chamada telefônica + vibração forte em loop contínuo
 * até o motorista/motoboy aceitar ou recusar (ou atingir maxDurationMs se especificado, ex: 3s no teste).
 */
export function startIncomingCallRingtone(options?: {
  rideKey?: string;
  maxDurationMs?: number;
  onTimeout?: () => void;
  onPlaybackBlocked?: () => void;
}): void {
  if (typeof window === 'undefined') return;
  const maxDurationMs = options?.maxDurationMs ?? 0;
  const nextKey = options?.rideKey || null;

  if (isRingtoneActive && nextKey && activeRingRideKey === nextKey) {
    return;
  }

  stopIncomingCallRingtone();

  isRingtoneActive = true;
  activeRingRideKey = nextKey;
  notifyRingListeners();

  // Vibração forte imediata + loop contínuo (vibrar, parar, vibrar, parar) até aceitar ou recusar
  vibrateDevice(STRONG_CALL_VIBRATION_PATTERN);
  ringVibrationTimer = setInterval(() => {
    if (isRingtoneActive) {
      vibrateDevice(STRONG_CALL_VIBRATION_PATTERN);
    }
  }, 1900);

  if (isAudioEnabled()) {
    const startWebAudioLoop = () => {
      if (ringWebAudioTimer) return;
      playSingleWebAudioRingBurst();
      ringWebAudioTimer = setInterval(() => {
        if (isRingtoneActive) {
          playSingleWebAudioRingBurst();
        }
      }, 1800);
    };

    const audio = getSharedRingAudioElement();
    if (audio) {
      audio.loop = true;
      audio.muted = false;
      audio.volume = 1.0;
      audio.currentTime = 0;
      audio.onended = () => {
        if (isRingtoneActive) {
          audio.currentTime = 0;
          audio.play().catch(() => {
            startWebAudioLoop();
          });
        }
      };
      audio.play().then(() => {
        lastAudioPlaybackBlocked = false;
        // Reforço de segurança caso o dispositivo pause o HTMLAudio em segundo plano
        setTimeout(() => {
          if (isRingtoneActive && audio.paused) {
            startWebAudioLoop();
          }
        }, 350);
      }).catch(() => {
        lastAudioPlaybackBlocked = true;
        startWebAudioLoop();
        options?.onPlaybackBlocked?.();
        notifyRingListeners();
      });
    } else {
      startWebAudioLoop();
    }

    // Notificação nativa do navegador se app estiver em segundo plano
    if (
      typeof document !== 'undefined' &&
      document.hidden &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification('NOVA CORRIDA! • RACE', {
          body: 'Toque agora para ACEITAR ou RECUSAR a corrida!',
          requireInteraction: true,
          tag: 'race-incoming-ride',
        });
      } catch {}
    }
  }

  if (maxDurationMs > 0) {
    ringTimeoutTimer = setTimeout(() => {
      stopIncomingCallRingtone();
      options?.onTimeout?.();
    }, maxDurationMs);
  }
}

/**
 * Para imediatamente o som da chamada e a vibração (ao aceitar ou recusar)
 */
export function stopIncomingCallRingtone(): void {
  if (ringTimeoutTimer) {
    clearTimeout(ringTimeoutTimer);
    ringTimeoutTimer = null;
  }
  if (ringVibrationTimer) {
    clearInterval(ringVibrationTimer);
    ringVibrationTimer = null;
  }
  if (ringWebAudioTimer) {
    clearInterval(ringWebAudioTimer);
    ringWebAudioTimer = null;
  }
  if (sharedRingAudioEl) {
    try {
      sharedRingAudioEl.onended = null;
      sharedRingAudioEl.pause();
      sharedRingAudioEl.currentTime = 0;
    } catch {}
  }
  stopVibration();
  cancelVoiceSpeech();

  if (isRingtoneActive || activeRingRideKey !== null) {
    isRingtoneActive = false;
    activeRingRideKey = null;
    notifyRingListeners();
  }
}

/**
 * Testa o som e vibração da chamada por 3 segundos (botão TESTAR SOM)
 */
export async function testIncomingCallRingtone(durationMs: number = 3000): Promise<{
  played: boolean;
  lowVolume: boolean;
}> {
  setAudioEnabled(true);
  const unlockPromise = unlockDriverCallAudio(false);
  startIncomingCallRingtone({
    rideKey: `test_${Date.now()}`,
    maxDurationMs: durationMs,
  });
  const unlockRes = await unlockPromise;
  return {
    played: !unlockRes.blocked,
    lowVolume: unlockRes.lowVolume || unlockRes.blocked,
  };
}

/**
 * Toca o som de chamada 1 única vez (para o botão TESTAR SOM do aviso pré-online)
 */
export async function playCallRingOnce(): Promise<{
  played: boolean;
  lowVolume: boolean;
}> {
  if (typeof window === 'undefined') {
    return { played: false, lowVolume: false };
  }
  setAudioEnabled(true);
  stopIncomingCallRingtone();
  const unlockRes = await unlockDriverCallAudio(false);
  vibrateDevice(STRONG_CALL_VIBRATION_PATTERN);

  let played = false;
  const audio = getSharedRingAudioElement();
  if (audio) {
    try {
      audio.loop = false;
      audio.muted = false;
      audio.volume = 1.0;
      audio.currentTime = 0;
      await audio.play();
      lastAudioPlaybackBlocked = false;
      played = true;
    } catch {
      lastAudioPlaybackBlocked = true;
      playSingleWebAudioRingBurst();
      played = !unlockRes.blocked;
    }
  } else {
    playSingleWebAudioRingBurst();
    played = !unlockRes.blocked;
  }

  return {
    played,
    lowVolume: unlockRes.lowVolume || unlockRes.blocked || lastAudioPlaybackBlocked,
  };
}

/**
 * Fala uma frase em português (pt-BR) usando Web Speech API
 */
export function speakText(text: string, vibratePattern: number | number[] = 500): void {
  if (!isAudioEnabled() || typeof window === 'undefined') return;

  // 1. Toca o ding sonoro e vibra o celular
  playChimeSound();
  vibrateDevice(vibratePattern);

  // 2. Toca a voz sintetizada em português
  if ('speechSynthesis' in window) {
    try {
      // Cancela falas anteriores para não encavalar
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.02; // Velocidade natural
      utterance.pitch = 1.05; // Tom amigável
      utterance.volume = 1.0;

      // Seleciona voz nativa em português se disponível
      const voices = window.speechSynthesis.getVoices();
      const ptVoice = voices.find(
        (v) =>
          v.lang.toLowerCase().includes('pt-br') ||
          v.lang.toLowerCase().includes('pt_br') ||
          v.lang.toLowerCase().startsWith('pt')
      );
      if (ptVoice) {
        utterance.voice = ptVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.debug('Erro ao executar síntese de voz:', err);
    }
  }
}

// Interrompe imediatamente qualquer fala em andamento (ex: ao cancelar busca)
export function cancelVoiceSpeech(): void {
  if (typeof window === 'undefined') return;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {}
}

// Notificação 0: Nova corrida recebida em tempo real pelo motorista (toque contínuo + vibração forte)
export function notifyNewIncomingRide(rideKey?: string): void {
  startIncomingCallRingtone({
    rideKey: rideKey || `ride_${Date.now()}`,
    maxDurationMs: 0,
  });
}

// Notificação 1: Quando o motorista/motoboy chega ao ponto de embarque
export function notifyDriverArrived(isMotoboy: boolean = false): void {
  const phrase = isMotoboy ? 'Seu motoboy chegou' : 'Seu motorista chegou';
  speakText(phrase, [200, 100, 200, 100, 400]);
}

// Notificação 2: Quando o motorista/motoboy aceita a corrida e está a caminho
export function notifyDriverAccepted(isMotoboy: boolean = false, driverName?: string): void {
  const cleanName = (driverName || '').trim();
  const phrase =
    cleanName && cleanName !== 'Condutor RACE'
      ? `${cleanName} aceitou sua corrida! ${isMotoboy ? 'Motoboy a caminho!' : 'Motorista a caminho!'}`
      : isMotoboy
      ? 'Motoboy a caminho!'
      : 'Motorista a caminho!';
  speakText(phrase, [200, 100, 200]);
}

// Notificação 3: Quando a corrida é finalizada e o destino é alcançado
export function notifyRideFinished(): void {
  speakText('Você chegou ao seu destino', [300, 150, 300]);
}

// Instrução de navegação curva a curva por voz (sem vibração repetitiva enquanto dirige)
export function speakNavigationInstruction(text: string): void {
  if (!isAudioEnabled() || typeof window === 'undefined' || !text) return;
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const ptVoice = voices.find(
        (v) =>
          v.lang.toLowerCase().includes('pt-br') ||
          v.lang.toLowerCase().includes('pt_br') ||
          v.lang.toLowerCase().startsWith('pt')
      );
      if (ptVoice) {
        utterance.voice = ptVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.debug('Erro na voz de navegação:', err);
    }
  }
}

