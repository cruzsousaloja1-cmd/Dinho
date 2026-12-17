/**
 * Validação estrita de documentos e dados brasileiros (CPF, CNH, Placa, E-mail .com, WhatsApp 11 dígitos)
 * e detecção de fotos repetidas entre documentos do condutor.
 */

export interface DocumentValidationResult {
  valid: boolean;
  error?: string;
  normalized?: string;
}

export interface PhotoFingerprint {
  rawHash: string;
  urlKey?: string;
  pixels?: number[];
  aspect?: number;
}

export const CPF_INVALID_ERROR = 'CPF inválido, confira o número.';
export const CNH_INVALID_ERROR = 'CNH inválida.';
export const PLATE_INVALID_ERROR = 'Placa inválida.';
export const DUPLICATE_PHOTO_ERROR =
  'Você usou a mesma foto em 2 documentos. Envie a foto correta de cada documento.';
export const EMAIL_INVALID_ERROR =
  'E-mail inválido. Digite um e-mail válido com @ e .com (ex: seu.nome@gmail.com).';
export const WHATSAPP_INVALID_ERROR =
  'WhatsApp inválido! Digite exatamente 11 dígitos com DDD + 9 (ex: 19999999999).';

/**
 * Valida CPF brasileiro (11 dígitos + dígitos verificadores Módulo 11, bloqueando letras e sequências repetidas como 111.111.111-11 e 000.000.000-00).
 */
export function validateCPF(rawCpf: string): DocumentValidationResult {
  const trimmed = String(rawCpf || '').trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed) || !/^[\d\s.-]+$/.test(trimmed)) {
    return { valid: false, error: CPF_INVALID_ERROR };
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length !== 11) {
    return { valid: false, error: CPF_INVALID_ERROR };
  }
  if (/^(\d)\1{10}$/.test(digits)) {
    return { valid: false, error: CPF_INVALID_ERROR };
  }

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += Number(digits[i]) * (10 - i);
  }
  const rem1 = (sum1 * 10) % 11;
  const check1 = rem1 === 10 ? 0 : rem1;
  if (check1 !== Number(digits[9])) {
    return { valid: false, error: CPF_INVALID_ERROR };
  }

  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += Number(digits[i]) * (11 - i);
  }
  const rem2 = (sum2 * 10) % 11;
  const check2 = rem2 === 10 ? 0 : rem2;
  if (check2 !== Number(digits[10])) {
    return { valid: false, error: CPF_INVALID_ERROR };
  }

  const formatted = `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  return { valid: true, normalized: formatted };
}

/**
 * Valida CNH brasileira (exatamente 11 dígitos numéricos, sem letras, bloqueando sequências repetidas e validando dígitos verificadores do DETRAN).
 */
export function validateCNH(rawCnh: string): DocumentValidationResult {
  const trimmed = String(rawCnh || '').trim();
  if (!trimmed || /[a-zA-Z]/.test(trimmed) || !/^[\d\s.-]+$/.test(trimmed)) {
    return { valid: false, error: CNH_INVALID_ERROR };
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length !== 11) {
    return { valid: false, error: CNH_INVALID_ERROR };
  }
  if (/^(\d)\1{10}$/.test(digits)) {
    return { valid: false, error: CNH_INVALID_ERROR };
  }

  let sum1 = 0;
  for (let i = 0, weight = 9; i < 9; i++, weight--) {
    sum1 += Number(digits[i]) * weight;
  }
  let dsc = 0;
  let dv1 = sum1 % 11;
  if (dv1 >= 10) {
    dv1 = 0;
    dsc = 2;
  }

  let sum2 = 0;
  for (let i = 0, weight = 1; i < 9; i++, weight++) {
    sum2 += Number(digits[i]) * weight;
  }
  let rem2 = (sum2 % 11) - dsc;
  if (rem2 < 0) rem2 += 11;
  const dv2 = rem2 >= 10 ? 0 : rem2;

  if (dv1 !== Number(digits[9]) || dv2 !== Number(digits[10])) {
    return { valid: false, error: CNH_INVALID_ERROR };
  }

  return { valid: true, normalized: digits };
}

/**
 * Remove sufixos antigos de registros legados (ex: "09364264957 (EAR Aprovado)") apenas para avaliação de cadastros já salvos no banco.
 */
export function normalizeLegacyStoredCnh(rawCnh: string): string {
  return String(rawCnh || '')
    .trim()
    .replace(/\s*\(EAR[^)]*\)\s*$/i, '')
    .replace(/\s*-\s*Categoria\s+[AB]\s*\(EAR[^)]*\)\s*$/i, '')
    .trim();
}

/**
 * Valida placa brasileira nos formatos antigos (ABC-1234) ou Mercosul (ABC1D23).
 */
export function validatePlate(rawPlate: string): DocumentValidationResult {
  const clean = String(rawPlate || '').trim().toUpperCase().replace(/\s+/g, '');
  const oldWithDash = /^[A-Z]{3}-\d{4}$/;
  const oldNoDash = /^[A-Z]{3}\d{4}$/;
  const mercosul = /^[A-Z]{3}\d[A-Z]\d{2}$/;

  if (oldWithDash.test(clean)) {
    return { valid: true, normalized: clean };
  }
  if (oldNoDash.test(clean)) {
    return { valid: true, normalized: `${clean.slice(0, 3)}-${clean.slice(3)}` };
  }
  if (mercosul.test(clean)) {
    return { valid: true, normalized: clean };
  }

  return { valid: false, error: PLATE_INVALID_ERROR };
}

/**
 * Valida e-mail contendo @ e domínio .com (aceita .com e .com.br).
 */
export function validateEmailCom(rawEmail: string): DocumentValidationResult {
  const clean = String(rawEmail || '').replace(/\s+/g, '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.com(\.[a-z]{2,})?$/i.test(clean)) {
    return { valid: false, error: EMAIL_INVALID_ERROR };
  }
  return { valid: true, normalized: clean };
}

/**
 * Valida WhatsApp brasileiro: exatamente 11 dígitos numéricos (DDD válido + dígito 9 + 8 números).
 */
export function validateWhatsAppBR(rawPhone: string): DocumentValidationResult {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length !== 11 || !/^[1-9]{2}9\d{8}$/.test(digits)) {
    return { valid: false, error: WHATSAPP_INVALID_ERROR };
  }
  return { valid: true, normalized: digits };
}

/**
 * Normaliza uma URL de foto para comparação direta (removendo ?t= cache-buster).
 */
export function normalizePhotoUrlKey(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('data:')) return s;
  try {
    const u = new URL(s);
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return s.split('?')[0].split('#')[0];
  }
}

async function hashBufferSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fallback below
    }
  }
  // FNV-1a deterministic fallback across full byte stream + length
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[bytes.length - 1 - i] ^ (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${bytes.length}:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}`;
}

async function extractVisualPixelSample(
  source: Blob | string
): Promise<{ pixels: number[]; aspect: number } | null> {
  if (typeof document === 'undefined') return null;
  let objectUrl: string | null = null;
  try {
    const srcUrl =
      typeof source === 'string'
        ? source
        : (objectUrl = URL.createObjectURL(source));

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      if (typeof source === 'string' && !source.startsWith('data:')) {
        image.crossOrigin = 'anonymous';
      }
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('image_load_error'));
      image.src = srcUrl;
    });

    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (!w || !h) return null;

    const grid = 16;
    const canvas = document.createElement('canvas');
    canvas.width = grid;
    canvas.height = grid;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, grid, grid);
    const data = ctx.getImageData(0, 0, grid, grid).data;
    const pixels: number[] = [];
    for (let i = 0; i < data.length; i += 4) {
      pixels.push(data[i], data[i + 1], data[i + 2]);
    }
    return { pixels, aspect: w / h };
  } catch {
    return null;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Gera impressão digital (hash SHA-256 dos bytes + amostra visual 16x16) para comparar fotos de documentos.
 */
export async function computePhotoFingerprint(
  input: File | Blob | string | null | undefined
): Promise<PhotoFingerprint | null> {
  if (!input) return null;

  try {
    if (typeof input === 'string') {
      const trimmed = input.trim();
      if (!trimmed) return null;
      const urlKey = normalizePhotoUrlKey(trimmed);

      if (trimmed.startsWith('data:')) {
        const res = await fetch(trimmed);
        const buf = await res.arrayBuffer();
        const rawHash = await hashBufferSha256Hex(buf);
        const visual = await extractVisualPixelSample(trimmed);
        return {
          rawHash,
          urlKey,
          pixels: visual?.pixels,
          aspect: visual?.aspect,
        };
      }

      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        try {
          const res = await fetch(trimmed, { cache: 'force-cache' });
          if (res.ok) {
            const blob = await res.blob();
            const buf = await blob.arrayBuffer();
            const rawHash = await hashBufferSha256Hex(buf);
            const visual = await extractVisualPixelSample(blob);
            return {
              rawHash,
              urlKey,
              pixels: visual?.pixels,
              aspect: visual?.aspect,
            };
          }
        } catch {
          // fallback to URL-only fingerprint when remote fetch is blocked
        }
      }

      return { rawHash: '', urlKey };
    }

    const buf = await input.arrayBuffer();
    const rawHash = await hashBufferSha256Hex(buf);
    const visual = await extractVisualPixelSample(input);
    return {
      rawHash,
      pixels: visual?.pixels,
      aspect: visual?.aspect,
    };
  } catch {
    if (typeof input === 'string') {
      const urlKey = normalizePhotoUrlKey(input);
      return urlKey ? { rawHash: '', urlKey } : null;
    }
    return null;
  }
}

function hasSufficientVisualVariance(pixels: number[]): boolean {
  if (pixels.length < 3) return false;
  let sum = 0;
  for (let i = 0; i < pixels.length; i++) sum += pixels[i];
  const mean = sum / pixels.length;
  let diffSum = 0;
  for (let i = 0; i < pixels.length; i++) diffSum += Math.abs(pixels[i] - mean);
  return diffSum / pixels.length > 6;
}

/**
 * Compara duas impressões digitais de foto e retorna true se forem a mesma imagem.
 */
export function arePhotoFingerprintsDuplicate(
  a?: PhotoFingerprint | null,
  b?: PhotoFingerprint | null
): boolean {
  if (!a || !b) return false;
  if (a.urlKey && b.urlKey && a.urlKey === b.urlKey) return true;
  if (a.rawHash && b.rawHash && a.rawHash === b.rawHash) return true;

  if (
    a.pixels &&
    b.pixels &&
    a.pixels.length === b.pixels.length &&
    a.pixels.length > 0
  ) {
    if (
      typeof a.aspect === 'number' &&
      typeof b.aspect === 'number' &&
      Math.abs(a.aspect - b.aspect) > 0.03
    ) {
      return false;
    }
    if (!hasSufficientVisualVariance(a.pixels) || !hasSufficientVisualVariance(b.pixels)) {
      return false;
    }
    let totalDiff = 0;
    for (let i = 0; i < a.pixels.length; i++) {
      totalDiff += Math.abs(a.pixels[i] - b.pixels[i]);
    }
    const meanAbsDiff = totalDiff / a.pixels.length;
    if (meanAbsDiff <= 2.5) {
      return true;
    }
  }

  return false;
}

export interface DocumentPhotoSlotInput {
  key: string;
  label: string;
  value?: string | null;
  fingerprint?: PhotoFingerprint | null;
}

export interface DuplicatePhotoDetectionResult {
  hasDuplicates: boolean;
  duplicatePairs: Array<{ firstKey: string; firstLabel: string; secondKey: string; secondLabel: string }>;
  duplicateKeys: string[];
}

/**
 * Detecta fotos repetidas entre os slots de documentos (por URL/dataURL ou impressão digital do arquivo).
 */
export function findDuplicateDocumentPhotos(
  slots: DocumentPhotoSlotInput[]
): DuplicatePhotoDetectionResult {
  const active = slots.filter(
    (s) => Boolean(String(s.value || '').trim()) || Boolean(s.fingerprint)
  );
  const duplicatePairs: Array<{
    firstKey: string;
    firstLabel: string;
    secondKey: string;
    secondLabel: string;
  }> = [];
  const duplicateKeySet = new Set<string>();

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      const urlA = normalizePhotoUrlKey(a.value);
      const urlB = normalizePhotoUrlKey(b.value);
      const sameUrl = Boolean(urlA && urlB && urlA === urlB);
      const sameFp = arePhotoFingerprintsDuplicate(a.fingerprint, b.fingerprint);

      if (sameUrl || sameFp) {
        duplicatePairs.push({
          firstKey: a.key,
          firstLabel: a.label,
          secondKey: b.key,
          secondLabel: b.label,
        });
        duplicateKeySet.add(a.key);
        duplicateKeySet.add(b.key);
      }
    }
  }

  return {
    hasDuplicates: duplicatePairs.length > 0,
    duplicatePairs,
    duplicateKeys: Array.from(duplicateKeySet),
  };
}
