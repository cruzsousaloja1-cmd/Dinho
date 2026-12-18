/**
 * Serviço de Reconhecimento de Voz em Português do Brasil (pt-BR) para Passageiros
 * - Solicita permissão de microfone de forma explícita
 * - Converte fala em texto usando Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 * - Identifica frases com Origem + Destino ou apenas Destino
 * - Fala alertas de retorno em pt-BR via speechSynthesis
 */

export interface ParsedVoiceRideCommand {
  rawTranscript: string;
  originText?: string;
  destinationText: string;
}

export interface VoiceRecognitionCallbacks {
  onListeningStart?: () => void;
  onInterimText?: (text: string) => void;
  onResult: (parsed: ParsedVoiceRideCommand) => void;
  onError: (reason: 'not-understood' | 'permission-denied' | 'unsupported') => void;
}

export const VOICE_NOT_UNDERSTOOD_MESSAGE =
  'Não entendi, tente falar de novo ou digite o endereço.';

/**
 * Remove artigos/conectivos iniciais comuns antes de lugares ou endereços falados
 */
function cleanSpokenPlaceFragment(fragment: string): string {
  let text = fragment
    .trim()
    .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '')
    .replace(/\s+/g, ' ');

  // Remove saudações / intenções iniciais
  const leadingIntentPatterns: RegExp[] = [
    /^(?:oi|olá|por favor|ei)\s*,?\s*/i,
    /^(?:eu\s+)?(?:quero|queria|preciso|gostaria\s+de|vou|vamos)\s+(?:ir\s+)?(?:para|pra|pro|até|ao|à)\s+/i,
    /^(?:me\s+leva|levar|me\s+leve)\s+(?:para|pra|pro|até|ao|à)\s+/i,
    /^(?:ir|ir\s+lá)\s+(?:para|pra|pro|até|ao|à)\s+/i,
    /^(?:destino(?:\s+é)?|para(?:\s+o|\s+a)?|pra|pro|até(?:\s+o|\s+a)?)\s+/i,
    /^(?:o|a|os|as)\s+(?=(?:centro|hospital|supermercado|shopping|rodoviária|aeroporto|parque|prefeitura|praça|upa|fatec|unicamp)\b)/i,
  ];

  let changed = true;
  while (changed) {
    changed = false;
    for (const pattern of leadingIntentPatterns) {
      const next = text.replace(pattern, '').trim();
      if (next !== text) {
        text = next;
        changed = true;
      }
    }
  }

  // Capitaliza primeira letra de forma limpa caso venha tudo minúsculo
  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

function cleanSpokenOriginFragment(fragment: string): string {
  let text = fragment
    .trim()
    .replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '')
    .replace(/\s+/g, ' ');

  text = text
    .replace(/^(?:eu\s+)?(?:estou|tô|to|fico|moro|saindo|partindo)\s+(?:na|no|em|da|do|de)\s+/i, '')
    .replace(/^(?:aqui\s+(?:na|no|em)\s+)/i, '')
    .replace(/^(?:minha\s+origem\s+(?:é|fica)?\s*(?:na|no|em)?\s*)/i, '')
    .replace(/^(?:origem\s*:?\s*)/i, '')
    .replace(/^(?:na|no|em|da|do|de)\s+/i, '')
    .trim();

  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

/**
 * Analisa comandos falados pelo passageiro em pt-BR.
 * Suporta tanto destino direto ("Centro", "Rua Adélia Philomena Mattioni 420")
 * quanto origem + destino ("Estou na Rua X e quero ir para o Centro").
 */
export function parseBrazilianVoiceRideCommand(transcript: string): ParsedVoiceRideCommand {
  const raw = (transcript || '').trim().replace(/\s+/g, ' ');
  if (!raw) {
    return { rawTranscript: '', destinationText: '' };
  }

  const originDestPatterns: RegExp[] = [
    // "Estou na Rua X e quero ir para o Centro" / "Estou no Centro e vou pro Hospital"
    /^(?:eu\s+)?(?:estou|tô|to|fico)\s+(?:na|no|em)\s+(.+?)\s*(?:,?\s*e\s+|\s*,\s*)(?:(?:eu\s+)?(?:quero|queria|vou|preciso|gostaria\s+de)\s+)?(?:ir\s+)?(?:para(?:\s+o|\s+a)?|pra|pro|até(?:\s+o|\s+a)?)\s+(.+)$/i,
    // "Estou na Rua X quero ir para o Centro" (sem "e")
    /^(?:eu\s+)?(?:estou|tô|to)\s+(?:na|no|em)\s+(.+?)\s+(?:(?:quero|queria|vou|preciso)\s+)?(?:ir\s+)?(?:para(?:\s+o|\s+a)?|pra|pro|até(?:\s+o|\s+a)?)\s+(.+)$/i,
    // "Saindo da Rua X para o Centro" / "Saindo do Parque Ecológico até o Polo Shopping"
    /^(?:saindo|partindo)\s+(?:da|do|de)\s+(.+?)\s*(?:,?\s*e\s+|\s+)(?:indo\s+|ir\s+)?(?:para(?:\s+o|\s+a)?|pra|pro|até(?:\s+o|\s+a)?)\s+(.+)$/i,
    // "Origem Rua X destino Centro"
    /^origem\s+(?:na|no|em)?\s*(.+?)\s*(?:,|e)?\s*destino\s+(?:para|pra|pro)?\s*(.+)$/i,
    // "Da Rua X para o Centro" / "De Rua X até Centro"
    /^(?:da|do|de)\s+(.+?)\s+(?:para(?:\s+o|\s+a)?|pra|pro|até(?:\s+o|\s+a)?)\s+(.+)$/i,
  ];

  for (const regex of originDestPatterns) {
    const match = raw.match(regex);
    if (match && match[1] && match[2]) {
      const originCandidate = cleanSpokenOriginFragment(match[1]);
      const destCandidate = cleanSpokenPlaceFragment(match[2]);
      if (originCandidate.length >= 2 && destCandidate.length >= 2) {
        return {
          rawTranscript: raw,
          originText: originCandidate,
          destinationText: destCandidate,
        };
      }
    }
  }

  return {
    rawTranscript: raw,
    destinationText: cleanSpokenPlaceFragment(raw),
  };
}

/**
 * Fala uma mensagem curta em Português do Brasil (para feedback direto de voz ao passageiro)
 */
export function speakVoiceFeedbackPtBr(text: string): void {
  if (typeof window === 'undefined' || !text) return;
  try {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.02;
      utterance.pitch = 1.02;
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
    }
  } catch {}
}

/**
 * Verifica/solicita permissão de microfone do navegador
 */
export async function ensureMicrophonePermission(): Promise<'granted' | 'denied' | 'unavailable'> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'unavailable';
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {}
    });
    return 'granted';
  } catch (err: any) {
    const errName = String(err?.name || '').toLowerCase();
    if (
      errName.includes('notallowed') ||
      errName.includes('permissiondenied') ||
      errName.includes('security')
    ) {
      return 'denied';
    }
    return 'unavailable';
  }
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

/**
 * Inicia sessão única de reconhecimento de voz em pt-BR
 * Retorna função de cancelamento seguro.
 */
export function startPortugueseVoiceCapture(
  callbacks: VoiceRecognitionCallbacks
): () => void {
  if (typeof window === 'undefined') {
    callbacks.onError('unsupported');
    return () => {};
  }

  const SpeechRecognitionCtor =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

  if (!SpeechRecognitionCtor) {
    callbacks.onError('unsupported');
    return () => {};
  }

  let settled = false;
  let manuallyCancelled = false;
  let latestTranscript = '';
  let recognition: any = null;
  let safetyTimeout: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (safetyTimeout) {
      clearTimeout(safetyTimeout);
      safetyTimeout = null;
    }
    if (recognition) {
      try {
        recognition.onstart = null;
        recognition.onresult = null;
        recognition.onnomatch = null;
        recognition.onerror = null;
        recognition.onend = null;
      } catch {}
    }
  };

  try {
    recognition = new SpeechRecognitionCtor();
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 3;

    recognition.onstart = () => {
      callbacks.onListeningStart?.();
    };

    recognition.onresult = (event: any) => {
      if (settled || manuallyCancelled) return;
      let finalChunk = '';
      let interimChunk = '';

      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result?.[0]?.transcript || '';
        if (result.isFinal) {
          finalChunk += `${text} `;
        } else {
          interimChunk += `${text} `;
        }
      }

      const combined = (finalChunk || interimChunk).trim();
      if (combined) {
        latestTranscript = combined;
        callbacks.onInterimText?.(combined);
      }

      if (finalChunk.trim()) {
        settled = true;
        cleanup();
        try {
          recognition.stop();
        } catch {}
        const parsed = parseBrazilianVoiceRideCommand(finalChunk.trim());
        if (!parsed.destinationText) {
          callbacks.onError('not-understood');
        } else {
          callbacks.onResult(parsed);
        }
      }
    };

    recognition.onnomatch = () => {
      if (settled || manuallyCancelled) return;
      settled = true;
      cleanup();
      callbacks.onError('not-understood');
    };

    recognition.onerror = (event: any) => {
      if (settled || manuallyCancelled) return;
      settled = true;
      cleanup();
      const errCode = String(event?.error || '').toLowerCase();
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        callbacks.onError('permission-denied');
      } else {
        callbacks.onError('not-understood');
      }
    };

    recognition.onend = () => {
      if (settled || manuallyCancelled) return;
      settled = true;
      cleanup();
      if (latestTranscript.trim()) {
        const parsed = parseBrazilianVoiceRideCommand(latestTranscript.trim());
        if (parsed.destinationText) {
          callbacks.onResult(parsed);
          return;
        }
      }
      callbacks.onError('not-understood');
    };

    safetyTimeout = setTimeout(() => {
      if (settled || manuallyCancelled) return;
      settled = true;
      try {
        recognition.stop();
      } catch {}
      cleanup();
      if (latestTranscript.trim()) {
        const parsed = parseBrazilianVoiceRideCommand(latestTranscript.trim());
        if (parsed.destinationText) {
          callbacks.onResult(parsed);
          return;
        }
      }
      callbacks.onError('not-understood');
    }, 10000);

    recognition.start();
  } catch {
    if (!settled && !manuallyCancelled) {
      settled = true;
      cleanup();
      callbacks.onError('not-understood');
    }
  }

  return () => {
    manuallyCancelled = true;
    settled = true;
    cleanup();
    if (recognition) {
      try {
        recognition.abort();
      } catch {
        try {
          recognition.stop();
        } catch {}
      }
    }
  };
}
