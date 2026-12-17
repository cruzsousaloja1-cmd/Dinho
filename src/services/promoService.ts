export const LAUNCH_PROMO_BANNER_TEXT =
  '⚡ RACE! Indique agora e ganhe R$250 por cada Motoboy Passageiro (10 corridas), R$50 por Motorista ou Motoboy Entregas (10 corridas) e R$10 de crédito por passageiro na 1ª corrida!';

export const LAUNCH_PROMO_EARNINGS_BADGE_TEXT =
  'Repasse toda sexta via PIX';

export const STANDARD_EARNINGS_BADGE_TEXT =
  'Você ganha 85% - taxa 15% - Pagamento toda sexta';

export const getDriverEarningsStatusText = (isPromoActive: boolean): string =>
  isPromoActive ? LAUNCH_PROMO_EARNINGS_BADGE_TEXT : STANDARD_EARNINGS_BADGE_TEXT;

// Launch window end timestamp
export const PROMO_ZERO_FEE_START_MS = new Date('2026-11-17T00:00:00Z').getTime();
export const PROMO_ZERO_FEE_END_MS = new Date('2026-12-18T02:59:59.999Z').getTime();

export const getLaunchPromoDaysRemaining = (now: Date = new Date()): number => {
  const endUtcDay = Date.UTC(2026, 11, 17); // Launch period end UTC day
  const todayUtcDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((endUtcDay - todayUtcDay) / (1000 * 60 * 60 * 24));
};

export const getLaunchPromoCountdownText = (_now: Date = new Date()): string => {
  return 'Indique e ganhe R$250 (Motoboy Passageiro), R$50 (Motorista/Entregas) e R$10 (Passageiro)!';
};

export const STANDARD_COMMISSION_RATE = 0.15;
export const REFERRAL_REQUIRED_RIDES = 10;
export const REFERRAL_BONUS_AMOUNT = 50;
export const MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT = 250;
export const PASSENGER_REFERRAL_REQUIRED_RIDES = 1;
export const PASSENGER_REFERRAL_BONUS_AMOUNT = 10;

export interface PassengerCreditBreakdown {
  originalPrice: number;
  availableCredit: number;
  creditUsed: number;
  finalPayable: number;
}

export const computePassengerCreditBreakdown = (
  ridePrice: number,
  availableCredit?: number | null
): PassengerCreditBreakdown => {
  const safeOriginal = Number(Math.max(0, Number(ridePrice || 0)).toFixed(2));
  const safeCredit = Number(Math.max(0, Number(availableCredit || 0)).toFixed(2));
  const creditUsed = Number(Math.min(safeOriginal, safeCredit).toFixed(2));
  const finalPayable = Number(Math.max(0, safeOriginal - creditUsed).toFixed(2));
  return {
    originalPrice: safeOriginal,
    availableCredit: safeCredit,
    creditUsed,
    finalPayable,
  };
};

export interface RideSplitResult {
  totalPrice: number;
  isPromoZeroFee: boolean;
  commissionRate: number;
  commissionPercent: number;
  driverSharePercent: number;
  driverEarnings: number;
  platformFee: number;
}

const roundCurrency = (value: number): number => {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Number(Math.max(0, n).toFixed(2));
};

const parseDateMs = (isoOrDate?: string | null): number | null => {
  if (!isoOrDate || typeof isoOrDate !== 'string') return null;
  const trimmed = isoOrDate.trim();
  if (!trimmed) return null;
  // Support DD/MM/YYYY format if stored as Brazilian locale date
  const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    const [, dd, mm, yyyy] = brMatch;
    const ms = new Date(`${yyyy}-${mm}-${dd}T12:00:00-03:00`).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  // Support date-only YYYY-MM-DD in BRT (-03:00)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const ms = new Date(`${trimmed}T12:00:00-03:00`).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = new Date(trimmed).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/**
 * Taxa por período configurado:
 * - Durante período promocional: taxa = 0%.
 * - Período padrão: taxa = 15% (motorista / motoboy ganha 85%).
 */
export const isDriverInLaunchZeroFeePromo = (
  _driverCreatedAt?: string | null,
  referenceDateIso?: string | null
): boolean => {
  const refMs = parseDateMs(referenceDateIso) ?? Date.now();
  return refMs <= PROMO_ZERO_FEE_END_MS;
};

export const calculateRideSplitForDriver = (
  totalPrice: number,
  driver?: { createdAt?: string | null; registrationDate?: string | null; data_cadastro?: string | null } | null,
  rideDateIso?: string | null
): RideSplitResult => {
  const safeTotal = roundCurrency(totalPrice);
  const createdAtCandidate =
    driver?.createdAt || driver?.registrationDate || driver?.data_cadastro || undefined;
  const isPromoZeroFee = isDriverInLaunchZeroFeePromo(createdAtCandidate, rideDateIso);

  const commissionRate = isPromoZeroFee ? 0 : STANDARD_COMMISSION_RATE;
  const commissionPercent = isPromoZeroFee ? 0 : 15;
  const driverSharePercent = isPromoZeroFee ? 100 : 85;
  const platformFee = isPromoZeroFee ? 0 : roundCurrency(safeTotal * STANDARD_COMMISSION_RATE);
  const driverEarnings = isPromoZeroFee
    ? safeTotal
    : roundCurrency(Math.max(0, safeTotal - platformFee));

  return {
    totalPrice: safeTotal,
    isPromoZeroFee,
    commissionRate,
    commissionPercent,
    driverSharePercent,
    driverEarnings,
    platformFee,
  };
};

export const normalizeReferralDigits = (raw?: string | null): string => {
  if (!raw || typeof raw !== 'string') return '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  // Normalize Brazilian phones with 55 prefix if > 11 digits (e.g. 5518999999999 -> 18999999999)
  if (digits.length >= 12 && digits.startsWith('55')) {
    return digits.slice(2);
  }
  return digits;
};

export const PUBLIC_RACE_INSTALL_URL = 'https://www.raceindaiatuba.com.br';

const URL_REFERRAL_STORAGE_KEY = 'race_url_referral_code';

export const buildPersonalReferralLink = (code?: string | null): string => {
  const cleanCode = String(code || '').replace(/\s+/g, '').trim().toUpperCase();
  if (!cleanCode) return PUBLIC_RACE_INSTALL_URL;
  return `${PUBLIC_RACE_INSTALL_URL}/?codigo=${encodeURIComponent(cleanCode)}`;
};

export const buildReferralLink = (whatsappOrCode: string): string => {
  const raw = String(whatsappOrCode || '').trim().toUpperCase();
  if (raw) {
    return buildPersonalReferralLink(raw);
  }
  return PUBLIC_RACE_INSTALL_URL;
};

const readReferralCodeFromLocation = (): string => {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    let raw = params.get('codigo') || params.get('indicado') || params.get('ref') || '';
    if (!raw && window.location.hash && window.location.hash.includes('?')) {
      const hashQuery = window.location.hash.slice(window.location.hash.indexOf('?') + 1);
      const hashParams = new URLSearchParams(hashQuery);
      raw = hashParams.get('codigo') || hashParams.get('indicado') || hashParams.get('ref') || '';
    }
    return raw.replace(/\s+/g, '').trim().toUpperCase();
  } catch {
    return '';
  }
};

export const getReferralCodeFromUrl = (): string => {
  if (typeof window === 'undefined') return '';
  const fromUrl = readReferralCodeFromLocation();
  if (fromUrl) {
    try {
      sessionStorage.setItem(URL_REFERRAL_STORAGE_KEY, fromUrl);
    } catch {
      // ignore storage errors
    }
    return fromUrl;
  }
  try {
    return String(sessionStorage.getItem(URL_REFERRAL_STORAGE_KEY) || '')
      .replace(/\s+/g, '')
      .trim()
      .toUpperCase();
  } catch {
    return '';
  }
};

// Captura imediatamente ?codigo= ao abrir o app (antes da SplashScreen ou navegações)
if (typeof window !== 'undefined') {
  getReferralCodeFromUrl();
}

export const isPassengerReferralRole = (tipo?: string | null): boolean => {
  const norm = String(tipo || '').trim().toLowerCase();
  return norm === 'passenger' || norm === 'passageiro';
};

export const isMotoDeliveryReferralRole = (
  tipo?: string | null,
  categoria?: string | null
): boolean => {
  if (isPassengerReferralRole(tipo)) return false;
  const cat = String(categoria || '').trim().toLowerCase();
  const t = String(tipo || '').trim().toLowerCase();
  return (
    cat === 'moto_entrega' ||
    cat === 'motoboy_entregas' ||
    cat.includes('entrega') ||
    t === 'moto_entrega' ||
    t === 'motoboy_entregas' ||
    t.includes('entrega')
  );
};

export const isMotoPassengerReferralRole = (
  tipo?: string | null,
  categoria?: string | null
): boolean => {
  if (isPassengerReferralRole(tipo)) return false;
  if (isMotoDeliveryReferralRole(tipo, categoria)) return false;
  const cat = String(categoria || '').trim().toLowerCase();
  const t = String(tipo || '').trim().toLowerCase();
  return (
    cat === 'moto_passageiro' ||
    cat === 'motoboy_passageiro' ||
    cat === 'moto passageiro' ||
    t === 'motoboy_passageiro' ||
    t === 'moto_passageiro' ||
    t === 'moto passageiro'
  );
};

export const getReferralBonusAmountForTarget = (
  tipo?: string | null,
  categoria?: string | null
): number => {
  if (isPassengerReferralRole(tipo)) return PASSENGER_REFERRAL_BONUS_AMOUNT;
  if (isMotoPassengerReferralRole(tipo, categoria)) return MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT;
  return REFERRAL_BONUS_AMOUNT;
};

export const getReferralRoleDisplayLabel = (
  tipo?: string | null,
  categoria?: string | null
): 'Passageiro' | 'Motoboy Passageiro' | 'Motoboy Entregas' | 'Motoboy' | 'Motorista' => {
  if (isPassengerReferralRole(tipo)) return 'Passageiro';
  if (isMotoPassengerReferralRole(tipo, categoria)) return 'Motoboy Passageiro';
  if (isMotoDeliveryReferralRole(tipo, categoria)) return 'Motoboy Entregas';
  const t = String(tipo || '').trim().toLowerCase();
  if (t === 'motoboy' || t.includes('moto')) return 'Motoboy';
  return 'Motorista';
};

export interface ReferralBonusMeta {
  indicatedId: string;
  indicatedName: string;
  indicatedEmail: string;
  indicatedRole: 'passenger' | 'driver';
  indicatedCategory?: string;
  bonusAmount?: number;
  ridesCount: number;
  requiredRides: number;
  paidFriday?: boolean;
  paidAt?: string | null;
}

export const parseReferralBonusMeta = (
  comprovanteUrl?: string | null,
  chavePix?: string | null,
  bonusAmount?: number | null
): ReferralBonusMeta => {
  let indicatedId = '';
  if (chavePix && chavePix.startsWith('INDICADO:')) {
    indicatedId = chavePix.slice('INDICADO:'.length).trim();
  }
  const inferredRoleFromAmount: 'passenger' | 'driver' =
    Number(bonusAmount) === PASSENGER_REFERRAL_BONUS_AMOUNT ? 'passenger' : 'driver';
  const inferredAmount =
    Number(bonusAmount) === PASSENGER_REFERRAL_BONUS_AMOUNT
      ? PASSENGER_REFERRAL_BONUS_AMOUNT
      : Number(bonusAmount) === MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT
      ? MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT
      : REFERRAL_BONUS_AMOUNT;

  if (comprovanteUrl && typeof comprovanteUrl === 'string') {
    try {
      const parsed = JSON.parse(comprovanteUrl);
      if (parsed && typeof parsed === 'object') {
        const rawRole = String(parsed.indicatedRole || '').trim().toLowerCase();
        const rawCategory = parsed.indicatedCategory ? String(parsed.indicatedCategory).trim() : undefined;
        const resolvedRole: 'passenger' | 'driver' =
          rawRole === 'passenger' || rawRole === 'passageiro'
            ? 'passenger'
            : rawRole === 'driver' || rawRole === 'motoboy' || rawRole === 'motorista'
            ? 'driver'
            : inferredRoleFromAmount;
        const defaultRequired =
          resolvedRole === 'passenger' ? PASSENGER_REFERRAL_REQUIRED_RIDES : REFERRAL_REQUIRED_RIDES;
        const isMotoPass =
          Number(bonusAmount) === MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT ||
          isMotoPassengerReferralRole(rawRole, rawCategory);
        const defaultName =
          resolvedRole === 'passenger'
            ? 'Passageiro indicado'
            : isMotoPass
            ? 'Motoboy Passageiro indicado'
            : 'Motorista OU Motoboy indicado';
        const resolvedBonusAmount =
          Number(bonusAmount) > 0
            ? Number(bonusAmount)
            : resolvedRole === 'passenger'
            ? PASSENGER_REFERRAL_BONUS_AMOUNT
            : isMotoPass
            ? MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT
            : REFERRAL_BONUS_AMOUNT;
        return {
          indicatedId: String(parsed.indicatedId ?? indicatedId ?? '').trim(),
          indicatedName: String(parsed.indicatedName || defaultName).trim(),
          indicatedEmail: String(parsed.indicatedEmail || '').trim(),
          indicatedRole: resolvedRole,
          indicatedCategory: rawCategory,
          bonusAmount: resolvedBonusAmount,
          ridesCount: Number(parsed.ridesCount) || defaultRequired,
          requiredRides: Number(parsed.requiredRides) || defaultRequired,
          paidFriday: Boolean(parsed.paidFriday),
          paidAt: parsed.paidAt ? String(parsed.paidAt) : null,
        };
      }
    } catch {
      // Ignore plain text fallback
    }
  }
  const defaultRequired =
    inferredRoleFromAmount === 'passenger' ? PASSENGER_REFERRAL_REQUIRED_RIDES : REFERRAL_REQUIRED_RIDES;
  return {
    indicatedId,
    indicatedName:
      inferredRoleFromAmount === 'passenger'
        ? 'Passageiro indicado'
        : inferredAmount === MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT
        ? 'Motoboy Passageiro indicado'
        : 'Motorista OU Motoboy indicado',
    indicatedEmail: '',
    indicatedRole: inferredRoleFromAmount,
    bonusAmount: inferredAmount,
    ridesCount: defaultRequired,
    requiredRides: defaultRequired,
    paidFriday: false,
    paidAt: null,
  };
};

export const formatReferralBonusMessage = (
  indicatedName?: string | null,
  amount?: number | null
): string => {
  const cleanName = (indicatedName || 'Motorista OU Motoboy indicado').trim();
  const resolvedAmount =
    Number(amount) === MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT
      ? MOTO_PASSENGER_REFERRAL_BONUS_AMOUNT
      : REFERRAL_BONUS_AMOUNT;
  return `Bônus Indicação: + R$${resolvedAmount} - ${cleanName} fez 10 corridas!`;
};

export const formatPassengerReferralBonusMessage = (indicatedName?: string | null): string => {
  const cleanName = (indicatedName || 'Passageiro indicado').trim();
  return `Crédito Indicação: + R$10 - ${cleanName} completou a 1ª corrida!`;
};

/**
 * Gera candidato de código de indicação:
 * Nome sem acento, 4 primeiras letras maiúsculas + 3 números aleatórios (100-999). Ex: JOSE123
 */
export const generateReferralCodeCandidate = (name?: string | null): string => {
  const normalizedLetters = String(name || 'RACE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
  const prefix = normalizedLetters.padEnd(4, 'RACE').slice(0, 4);
  const digits = Math.floor(100 + Math.random() * 900);
  return `${prefix}${digits}`;
};

export type ReferralAudienceTab = 'passenger' | 'driver' | 'motoboy';
export type PersonalShareRole = ReferralAudienceTab | 'admin';

export const buildPersonalInstallShareText = (
  code?: string | null,
  _role: PersonalShareRole = 'passenger'
): string => {
  const rawCode = String(code || '').replace(/\s+/g, '').trim().toUpperCase();
  const cleanCode = !rawCode || rawCode === 'JOSE367' ? 'JOSE492' : rawCode;

  return [
    `Baixe o RACE: www.raceindaiatuba.com.br - Meu código: ${cleanCode} - Digite meu código no cadastro!`,
    '',
    'BENEFÍCIOS:',
    'Passageiro: indique um passageiro e ganhe R$10 de crédito quando ele fizer a 1ª corrida!',
    'Motorista / Motoboy Entregas: indique um motorista ou motoboy entregas e ganhe R$50 quando ele fizer 10 corridas!',
    'Motoboy Passageiro: indique um Motoboy Passageiro e ganhe R$250 quando ele fizer 10 corridas!',
  ].join('\n');
};

export const buildReferralWhatsappShareText = (
  code?: string | null,
  options?: { isDriver?: boolean; audience?: ReferralAudienceTab }
): string => {
  const audience: ReferralAudienceTab =
    options?.audience || (options?.isDriver ? 'driver' : 'passenger');
  return buildPersonalInstallShareText(code, audience);
};

export const buildPersonalInstallWhatsappUrl = (
  code?: string | null,
  role: PersonalShareRole = 'passenger'
): string => {
  const text = buildPersonalInstallShareText(code, role);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
};

export const sharePersonalInstallLink = async (
  code?: string | null,
  role: PersonalShareRole = 'passenger'
): Promise<'native' | 'cancelled' | 'whatsapp'> => {
  const cleanCode = String(code || '').replace(/\s+/g, '').trim().toUpperCase();
  const text = buildPersonalInstallShareText(cleanCode, role);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `RACE Mobilidade e Entregas • Código ${cleanCode}`,
        text,
      });
      return 'native';
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  const waUrl = buildPersonalInstallWhatsappUrl(cleanCode, role);
  try {
    const anchor = document.createElement('a');
    anchor.href = waUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } catch {
    // ignore
  }
  return 'whatsapp';
};

export const buildReferralWhatsappShareUrl = (
  code?: string | null,
  options?: { isDriver?: boolean }
): string => {
  const text = buildReferralWhatsappShareText(code, options);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
};

export const getRaceLogoPublicUrl = (): string => {
  const base =
    (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) ||
    '/Dinho/';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}logo-race-indaiatuba.png`;
};

let cachedRaceLogoBlob: Blob | null = null;
let cachedRaceLogoPromise: Promise<Blob | null> | null = null;

const isPngBuffer = (buf: ArrayBuffer): boolean => {
  if (buf.byteLength < 8) return false;
  const bytes = new Uint8Array(buf, 0, 8);
  return (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
};

const fetchVerifiedPngBlob = async (url: string): Promise<Blob | null> => {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (!isPngBuffer(buf)) return null;
    return new Blob([buf], { type: 'image/png' });
  } catch {
    return null;
  }
};

export const preloadRaceLogoBlob = (): Promise<Blob | null> => {
  if (cachedRaceLogoBlob) return Promise.resolve(cachedRaceLogoBlob);
  if (cachedRaceLogoPromise) return cachedRaceLogoPromise;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve(null);
  }
  const candidates = Array.from(
    new Set([
      getRaceLogoPublicUrl(),
      './logo-race-indaiatuba.png',
      '/Dinho/logo-race-indaiatuba.png',
      '/logo-race-indaiatuba.png',
    ])
  );
  cachedRaceLogoPromise = (async () => {
    for (const url of candidates) {
      const pngBlob = await fetchVerifiedPngBlob(url);
      if (pngBlob) {
        cachedRaceLogoBlob = pngBlob;
        return pngBlob;
      }
    }
    return null;
  })();
  return cachedRaceLogoPromise;
};

const triggerFileDownload = (blob: Blob, filename: string) => {
  try {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  } catch {
    const link = document.createElement('a');
    link.href = getRaceLogoPublicUrl();
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};

export const downloadRaceLogoPng = async (): Promise<boolean> => {
  const logoBlob = cachedRaceLogoBlob || (await preloadRaceLogoBlob());
  if (logoBlob) {
    triggerFileDownload(logoBlob, 'logo-race.png');
    return true;
  }
  const link = document.createElement('a');
  link.href = getRaceLogoPublicUrl();
  link.download = 'logo-race.png';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return false;
};

const openExternalUrlSafely = (url: string) => {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
};

export type ShareWithLogoResult = 'native_with_logo' | 'cancelled' | 'whatsapp_with_download';

export const shareReferralWithLogo = async (
  code?: string | null,
  audience: ReferralAudienceTab = 'passenger'
): Promise<ShareWithLogoResult> => {
  const text = buildPersonalInstallShareText(code, audience);
  const whatsappUrl = buildPersonalInstallWhatsappUrl(code, audience);
  const logoBlob = cachedRaceLogoBlob || (await preloadRaceLogoBlob());

  if (
    logoBlob &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const logoFile = new File([logoBlob], 'logo-race.png', { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [logoFile] });
      if (canShareFiles) {
        await navigator.share({
          files: [logoFile],
          text,
        });
        return 'native_with_logo';
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to WhatsApp message + Baixar Logo fallback
    }
  }

  openExternalUrlSafely(whatsappUrl);
  return 'whatsapp_with_download';
};

