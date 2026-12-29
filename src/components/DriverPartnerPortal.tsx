import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Driver, Ride, VehicleCategory, PendingPayment, AppUser, UserRole, UserTipo } from '../types';
import { formatBRL, WEEKLY_SUBSCRIPTION_PRICE, generateUniqueRideConfirmationCode } from '../services/pricingService';
import { saveUserAccount, verifyUserLogin, verifyUserLoginAsync, saveSessionUser, isAppUserAdmin, isAppUserMotoboy } from '../services/userService';
import {
  formatPaymentMethodUpper,
  isCashPaymentMethod,
  isDigitalPixOrCardPaymentMethod,
  isFinalizedRideStatus,
  getRideCashSplit,
  getNextFridaySettlementInfo,
  extractPaidCashCommissionRideIds,
} from '../services/settlementService';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { savePagamentoSupabase, getPagamentosSupabase, getSearchingCorridasSupabase, getCorridaByIdSupabase, fetchRideCounterpartProfileSupabase, acceptCorridaSupabase, updateCorridaStatusSupabase, updateDriverOnlineStatusSupabase, updateDriverOnlineStatusDetailedSupabase, updateRideDriverPositionSupabase, isSearchingRideExpired, subscribeToCorridasRealtime, normalizeRideCategory, isRidePaidOrConfirmedCash, isDeliveryRideCompleteForDriver, reportPassengerCashNonPaymentSupabase, saveUsuarioSupabase, hydrateRidesWithUserPhotosSupabase, fetchUsuarioPhotoByIdentity, checkDuplicateRegistrationSupabase, saveDriverApplicationSupabase, fetchDriverApplicationsSupabase, mergeDriverWithApplication, uploadProfilePhotoSupabase, uploadConductorDocumentPhotoSupabase, saveUsuarioDocPhotoColumnsSupabase, ConductorPhotoType, extractPhotoFromRow, getUsuarioSupabase, checkAndAwardReferralBonusSupabase, getDriverReferralsAndBonusesSupabase, syncDriverWalletSaldoSupabase, ensureUserReferralCodeSupabase, ReferralCandidateItem, SupabasePagamentoRow, supabase, withPhotoCacheBuster } from '../supabase';
import {
  calculateRideSplitForDriver,
  getDriverEarningsStatusText,
  buildReferralLink,
  buildReferralWhatsappShareText,
  getRaceLogoPublicUrl,
  preloadRaceLogoBlob,
  downloadRaceLogoPng,
  shareReferralWithLogo,
  normalizeReferralDigits,
  parseReferralBonusMeta,
  formatReferralBonusMessage,
  formatPassengerReferralBonusMessage,
  REFERRAL_BONUS_AMOUNT,
  PASSENGER_REFERRAL_BONUS_AMOUNT,
  RACE_BENEFITS_TITLE,
  RACE_BENEFITS_LINES,
} from '../services/promoService';
import { compressImageToMax200KB, validateAndCompressPhotoFile, validatePhotoMax2MB } from '../utils/imageCompression';
import { isValidEmail, isValidPassword, isValidWhatsApp11 } from '../utils/security';
import { validateCPF, validateCNH, validatePlate } from '../utils/documentValidation';
import { checkDriverObjectMissingFields } from '../services/conductorRegistrationCheckService';
import {
  startIncomingCallRingtone,
  stopIncomingCallRingtone,
  unlockDriverCallAudio,
  testIncomingCallRingtone,
  playOnlineConfirmationBeep,
  startOnlineAudioKeepalive,
  stopOnlineAudioKeepalive,
  isAudioEnabled,
  setAudioEnabled,
  markDriverSoundPermissionAsked,
  isAudioBlockedOrLowVolume,
  subscribeIncomingRingState,
  isIncomingRingtonePlaying,
} from '../services/audioNotificationService';
import { openAppLocationSettings } from '../services/addressSearchService';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { DriverWorkSelectionView } from './DriverWorkSelectionView';
import { MyReferralsControlSection } from './MyReferralsControlSection';
import { PersonalReferralShareBox } from './PersonalReferralShareBox';
import { LegalConsentSection } from './LegalConsentSection';
import { 
  WEEKLY_FEE, 
  WEEKLY_FEE_TEXT, 
  WEEKLY_FEE_SHORT, 
  WEEKLY_FEE_BADGE, 
  WEEKLY_DAYS, 
  ECONOMY_VS_UBER_PERCENT, 
  COMMISSION,
  RACE_PIX_KEY,
  RACE_PIX_KEY_TYPE,
  RACE_PIX_BANK,
  RACE_PIX_NAME,
  getSupportPhoneDisplay,
  getSupportTelHref,
  getSupportWhatsappUrl,
} from '../config/pricing';
import { 
  validateComfortEligibility, 
  COMFORT_POPULAR_MODELS, 
  ComfortValidationResult 
} from '../services/vehicleValidationService';

interface CategoryGuideInfo {
  id: VehicleCategory;
  title: string;
  tagline: string;
  badge: string;
  badgeColor: string;
  pricePerKm: string;
  earningsDescription: string;
  activitiesList: string[];
  driverRequirements: string[];
  vehicleRequirements: string[];
  mandatoryEquipment: string[];
}

const CATEGORY_GUIDES: Record<VehicleCategory, CategoryGuideInfo> = {
  economica: {
    id: 'economica',
    title: 'Motorista Econômico',
    tagline: 'Automóvel a partir de 2015 (até 10 anos de uso)',
    badge: 'R$ 2,50/km • 85% para Você',
    badgeColor: 'bg-zinc-800 text-zinc-200 border-zinc-700',
    pricePerKm: 'R$ 2,50',
    earningsDescription: 'Você recebe 85% de cada corrida diretamente via PIX toda sexta-feira.',
    activitiesList: [
      'Atendimento a chamados diários no Centro, bairros e condomínios de Indaiatuba.',
      'Transporte individual ou familiar de passageiros (trabalho, compras, compromissos).',
      'Liberdade total para definir seus horários de início e parada sem metas obrigatórias.',
      'Recebimento garantido de 85% via PIX toda sexta-feira ou direto em dinheiro.',
    ],
    driverRequirements: [
      'CNH B válida, sem suspensão',
      'CRLV do veículo em dia',
      'Seguro obrigatório',
    ],
    vehicleRequirements: [
      'Automóvel a partir de 2015 (até 10 anos de uso)',
      'Carro com 4 portas, ar-condicionado funcionando',
      'Veículo em bom estado, sem amassados grandes',
      'Carro limpo, com cinto de segurança para todos os passageiros',
    ],
    mandatoryEquipment: [
      'Foto do carro (Frente), Foto da CNH e Foto do CRLV',
      'Cinto de segurança funcional para todos os passageiros',
      'Ar-condicionado funcionando em todas as corridas',
    ],
  },
  confort: {
    id: 'confort',
    title: 'Motorista Confort',
    tagline: 'SUV, Sedã ou Hatch Premium a partir de 2020 (até 5 anos de uso)',
    badge: 'R$ 3,50/km • Carro 2020+',
    badgeColor: 'bg-[#ff6a00]/20 text-[#ff6a00] border-[#ff6a00]/40',
    pricePerKm: 'R$ 3,50',
    earningsDescription: 'Tarifa valorizada de R$ 3,50/km com repasse de 85% via PIX toda sexta-feira.',
    activitiesList: [
      'Atendimento executivo em Indaiatuba, hotéis, condomínios e centro empresarial.',
      'Passageiros que prezam por conforto superior, ar-condicionado e pontualidade.',
      'Viagens de maior ticket médio e remuneração diferenciada.',
    ],
    driverRequirements: [
      'CNH B válida, sem pontos',
      'CRLV em dia, Seguro total',
      'Avaliação mínima 4.8 para continuar no Confort',
    ],
    vehicleRequirements: [
      'Automóvel a partir de 2020 (até 5 anos de uso)',
      'SUV, Sedã, ou Hatch Premium - ex: Corolla, Honda Civic, T-Cross, Creta, Compass, Nivus, Virtus, Onix Plus',
      'NÃO aceita carro popular 1.0 básico',
      'Ar-condicionado, vidro elétrico, direção hidráulica',
      'Carro impecável, sem riscos, limpo, com cheirinho',
    ],
    mandatoryEquipment: [
      'Foto do carro (Frente), Foto CNH e Foto CRLV',
      'Ar-condicionado, vidro elétrico e direção hidráulica em perfeito estado',
    ],
  },
  moto_entrega: {
    id: 'moto_entrega',
    title: 'Motoboy Entregas',
    tagline: 'Moto a partir de 2015, mínimo 125cc, com baú mínimo 90L',
    badge: 'R$ 2,00/km • Encomendas Flash',
    badgeColor: 'bg-amber-100 text-amber-900 border-amber-300',
    pricePerKm: 'R$ 2,00',
    earningsDescription: 'Você recebe 85% de cada entrega via PIX toda sexta-feira.',
    activitiesList: [
      'Coleta e entrega expressa ponto a ponto de pacotes, documentos e compras em Indaiatuba.',
      'Sem transporte de passageiros: foco total na entrega com baú fixo.',
      'Confirmação segura com código de 4 dígitos.',
    ],
    driverRequirements: [
      'CNH A válida',
      'CRLV em dia',
    ],
    vehicleRequirements: [
      'Moto a partir de 2015, mínimo 125cc',
      'Baú de entregas com no mínimo 90L, fixo, com trava, higienizado',
    ],
    mandatoryEquipment: [
      'Celular com suporte para moto',
      'Foto da moto com baú e Foto CNH A',
    ],
  },
};

const CATEGORY_PRESETS: Record<VehicleCategory, { name: string; year: string; highlight?: string }[]> = {
  economica: [
    { name: 'Chevrolet Onix', year: '2020', highlight: 'Econômico 2015+' },
    { name: 'Fiat Argo', year: '2021', highlight: 'Econômico 2015+' },
    { name: 'Hyundai HB20', year: '2019', highlight: 'Econômico 2015+' },
    { name: 'Renault Kwid', year: '2020', highlight: 'Popular 2015+' },
    { name: 'VW Gol 1.0', year: '2018', highlight: 'Popular 2015+' },
  ],
  confort: [
    { name: 'Toyota Corolla', year: '2022', highlight: 'Sedã 2020+' },
    { name: 'Honda Civic', year: '2022', highlight: 'Sedã 2020+' },
    { name: 'VW T-Cross', year: '2022', highlight: 'SUV 2020+' },
    { name: 'Hyundai Creta', year: '2022', highlight: 'SUV 2020+' },
    { name: 'Jeep Compass', year: '2022', highlight: 'SUV 2020+' },
    { name: 'VW Nivus', year: '2022', highlight: 'SUV 2020+' },
    { name: 'VW Virtus', year: '2021', highlight: 'Sedã 2020+' },
    { name: 'Chevrolet Onix Plus', year: '2022', highlight: 'Sedã 2020+' },
  ],
  moto_entrega: [
    { name: 'Honda CG 160 Start', year: '2021', highlight: '160cc • Baú 90L+' },
    { name: 'Honda Biz 125', year: '2020', highlight: '125cc • Baú 90L+' },
    { name: 'Yamaha Factor 150', year: '2021', highlight: '150cc • Baú 90L+' },
  ],
};
import { 
  UserCheck, 
  ShieldCheck, 
  DollarSign, 
  CheckCircle2, 
  Car, 
  Bike, 
  Package,
  Power, 
  CreditCard, 
  QrCode, 
  TrendingUp, 
  Headphones, 
  Lock, 
  Eye, 
  EyeOff, 
  LogIn, 
  AlertTriangle, 
  Info, 
  Sparkles,
  HelpCircle,
  Share2,
  ArrowRight,
  Copy,
  Check,
  Clock,
  Wallet,
  Loader2,
  X,
  Upload,
  FileCheck,
  Building2,
  UserCheck2,
  CheckCircle,
  Navigation,
  Camera,
  MapPin,
  Phone,
  ArrowDownCircle,
  XCircle,
  User,
  Pencil,
  Gift,
  Users,
  MessageCircle,
  Download,
  RefreshCw,
  Volume2,
  VolumeX,
  PhoneIncoming
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { DriverGpsNavigationModal } from './DriverGpsNavigationModal';
import { 
  getDriverBalance, 
  setDriverBalance,
  addDriverEarnings,
  calculateWalletSummary, 
  requestWithdrawal, 
  getWithdrawals, 
  checkMondayAutoDeduction 
} from '../services/walletService';
import { getDriverRatingStats } from '../services/reviewService';
import { WithdrawalRequest } from '../types';

interface DriverPartnerPortalProps {
  currentDriver: Driver;
  currentUser?: AppUser | null;
  rides?: Ride[];
  activeRide?: Ride | null;
  onUpdateDriver: (driver: Driver) => void;
  onUpdateUserProfile?: (user: AppUser) => void;
  onRegisterDriver: (newDriver: Driver) => void;
  onLoginDriverSuccess?: (user: AppUser, driver?: Driver) => void;
  onAcceptIncomingRide?: (ride: Ride) => void;
  onRideFinalized?: (ride: Ride) => void;
  onOpenSupport: () => void;
  onOpenShare?: () => void;
  onOpenPrivacyPage?: () => void;
  onNavigateToRides?: () => void;
  onOpenAdminPanel?: () => void;
  onShowSubscriptionExpiredModal?: () => void;
  onRenewWeeklyPlan?: (driver?: Driver) => void;
  onTriggerToast?: (title: string, message: string, type?: 'ride' | 'financial' | 'safety' | 'system') => void;
  portalMode?: 'full' | 'calls' | 'options';
}

export const DriverPartnerPortal: React.FC<DriverPartnerPortalProps> = ({
  currentDriver,
  currentUser,
  rides = [],
  activeRide,
  onUpdateDriver,
  onUpdateUserProfile,
  onRegisterDriver,
  onLoginDriverSuccess,
  onAcceptIncomingRide,
  onRideFinalized,
  onOpenSupport,
  onOpenShare,
  onOpenPrivacyPage,
  onNavigateToRides,
  onOpenAdminPanel,
  onShowSubscriptionExpiredModal,
  onRenewWeeklyPlan,
  onTriggerToast,
  portalMode = 'full',
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'dashboard' | 'login' | 'register' | 'subscription'>('dashboard');
  const [dashboardSection, setDashboardSection] = useState<'corridas' | 'ganhos' | 'indicar' | 'assinatura' | 'perfil'>('corridas');
  const [isOnline, setIsOnline] = useState(currentDriver.status === 'online');

  useEffect(() => {
    if (portalMode === 'calls') {
      setDashboardSection('corridas');
    }
  }, [portalMode]);
  const [acceptedRideNotice, setAcceptedRideNotice] = useState<string | null>(null);
  const [comfortWarning, setComfortWarning] = useState<string | null>(null);
  const [isDriverGpsOpen, setIsDriverGpsOpen] = useState(false);
  const [acceptedDriverRide, setAcceptedDriverRide] = useState<Ride | null>(null);
  const [cloudSearchingRide, setCloudSearchingRide] = useState<Ride | null>(null);
  const [simulatedRideCode] = useState<string>(() => generateUniqueRideConfirmationCode());
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [isEditingCategory, setIsEditingCategory] = useState(false);
  const [isPortalCancelConfirmOpen, setIsPortalCancelConfirmOpen] = useState(false);

  const approvalStatus = currentDriver.approvalStatus || 'pendente';
  const isApprovedDriver = approvalStatus === 'aprovado';
  const isMotoboy = isAppUserMotoboy(currentUser, currentDriver);
  const conductorLabel = isMotoboy ? 'Motoboy' : 'Motorista';
  const [onlineBlockNotice, setOnlineBlockNotice] = useState<string | null>(null);
  const [onlineSyncDiagnostic, setOnlineSyncDiagnostic] = useState<{
    synced: boolean | null;
    statusText: string;
    error?: any;
  } | null>(null);

  const driverWaitingMapRef = useRef<HTMLDivElement>(null);
  const driverWaitingMapInstanceRef = useRef<L.Map | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const latestOnlineGpsRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);
  const [driverCurrentLat, setDriverCurrentLat] = useState<number>(currentDriver.lat || -23.0902);
  const [driverCurrentLng, setDriverCurrentLng] = useState<number>(currentDriver.lng || -47.2182);

  useEffect(() => {
    if (!isOnline || acceptedDriverRide) {
      if (driverWaitingMapInstanceRef.current) {
        driverWaitingMapInstanceRef.current.remove();
        driverWaitingMapInstanceRef.current = null;
        driverMarkerRef.current = null;
      }
      return;
    }

    if (!driverWaitingMapRef.current) return;

    let map = driverWaitingMapInstanceRef.current;
    if (!map) {
      map = L.map(driverWaitingMapRef.current, {
        zoomControl: false,
        attributionControl: false,
      }).setView([driverCurrentLat, driverCurrentLng], 15);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      driverWaitingMapInstanceRef.current = map;
    }

    const updateMarker = (lat: number, lng: number) => {
      if (!map) return;
      if (driverMarkerRef.current) {
        driverMarkerRef.current.setLatLng([lat, lng]);
        return;
      }
      const markerHtml = isMotoboy
        ? `<div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.45));">
            <svg width="40" height="40" viewBox="0 0 48 48" fill="none">
              <rect x="22" y="3" width="4" height="9" rx="2" fill="#18181b" stroke="#ffffff" stroke-width="0.8" />
              <line x1="12" y1="12" x2="36" y2="12" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
              <path d="M21 14C21 13 22 12.5 24 12.5C26 12.5 27 13 27 14L28 20C28 21 26.5 22 24 22C21.5 22 20 21 20 20L21 14Z" fill="#ff6a00" stroke="#ffffff" stroke-width="1" />
              <circle cx="24" cy="25" r="5" fill="#18181b" stroke="#ffffff" stroke-width="1.2" />
              <rect x="21" y="29" width="6" height="8" rx="3" fill="#27272a" />
            </svg>
          </div>`
        : `<div style="background:#ff6a00;color:white;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 10px rgba(0,0,0,0.3);font-weight:900;font-size:14px;border:2px solid white;">🚗</div>`;

      const icon = L.divIcon({
        className: 'custom-driver-marker',
        html: markerHtml,
        iconSize: isMotoboy ? [40, 40] : [32, 32],
        iconAnchor: isMotoboy ? [20, 20] : [16, 16],
      });

      driverMarkerRef.current = L.marker([lat, lng], { icon }).addTo(map);
    };

    updateMarker(driverCurrentLat, driverCurrentLng);

    const watchId = typeof navigator !== 'undefined' && navigator.geolocation ? navigator.geolocation.watchPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        latestOnlineGpsRef.current = { lat, lng, ts: Date.now() };
        setDriverCurrentLat(lat);
        setDriverCurrentLng(lng);
        updateMarker(lat, lng);
        if (map && driverWaitingMapInstanceRef.current) {
          map.panTo([lat, lng], { animate: true });
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    ) : null;

    return () => {
      if (watchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
    };
  }, [isOnline, acceptedDriverRide, isMotoboy]);

  // Salva localização real a cada 5 segundos enquanto ONLINE no radar
  useEffect(() => {
    if (!isOnline) return;
    const persistPosition = (lat: number, lng: number) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return;
      setDriverCurrentLat(lat);
      setDriverCurrentLng(lng);
      if (acceptedDriverRide?.id) {
        const stLower = String(acceptedDriverRide.status || '').toLowerCase();
        const safeStageStatus =
          stLower === 'in_progress' || stLower === 'em_andamento'
            ? 'in_progress'
            : stLower === 'driver_arriving' || stLower === 'chegou_coleta'
            ? 'driver_arriving'
            : 'aceita';
        updateRideDriverPositionSupabase({
          rideId: acceptedDriverRide.id,
          driverId: currentDriver.id,
          driverEmail: currentDriver.email,
          lat,
          lng,
          status: safeStageStatus,
        }).catch(() => {});
      } else {
        updateDriverOnlineStatusDetailedSupabase({
          id: currentDriver.id,
          email: currentDriver.email,
          status: 'online',
          lat,
          lng,
          approvalStatus: currentDriver.approvalStatus,
          documentosAceitos: currentDriver.documentosAceitos,
        }).catch(() => {});
      }
    };

    const interval = setInterval(() => {
      const recent = latestOnlineGpsRef.current;
      if (recent && Date.now() - recent.ts <= 6000) {
        persistPosition(recent.lat, recent.lng);
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const lat = pos.coords.latitude;
            const lng = pos.coords.longitude;
            latestOnlineGpsRef.current = { lat, lng, ts: Date.now() };
            persistPosition(lat, lng);
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 3000, timeout: 8000 }
        );
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [isOnline, currentDriver.id, currentDriver.email, currentDriver.approvalStatus, currentDriver.documentosAceitos, acceptedDriverRide?.id, acceptedDriverRide?.status]);
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false);
  const [isSoundPermissionPromptOpen, setIsSoundPermissionPromptOpen] = useState(false);
  const [isLowVolumeWarning, setIsLowVolumeWarning] = useState(() => isAudioBlockedOrLowVolume());
  const [isRingingCall, setIsRingingCall] = useState(() => isIncomingRingtonePlaying());
  const [checklistActionFeedback, setChecklistActionFeedback] = useState<string | null>(null);
  const [soundActivatedNotice, setSoundActivatedNotice] = useState<string | null>(null);
  const [supportPhone, setSupportPhone] = useState<string>(() => getSupportPhoneDisplay());

  useEffect(() => {
    const syncSupportPhone = () => setSupportPhone(getSupportPhoneDisplay());
    window.addEventListener('race_support_phone_updated', syncSupportPhone);
    const syncRing = () => {
      setIsRingingCall(isIncomingRingtonePlaying());
      if (isAudioBlockedOrLowVolume()) {
        setIsLowVolumeWarning(true);
      }
    };
    const unsubRing = subscribeIncomingRingState(syncRing);
    const onAudioToggle = () => {
      setIsLowVolumeWarning(isAudioBlockedOrLowVolume());
    };
    window.addEventListener('race_audio_toggle', onAudioToggle);
    return () => {
      unsubRing();
      window.removeEventListener('race_audio_toggle', onAudioToggle);
      window.removeEventListener('race_support_phone_updated', syncSupportPhone);
      stopIncomingCallRingtone();
      stopOnlineAudioKeepalive();
    };
  }, []);

  useEffect(() => {
    if (!isOnline) {
      stopOnlineAudioKeepalive();
      return;
    }
    startOnlineAudioKeepalive();
    let wakeLockSentinel: any = null;
    try {
      const navAny = navigator as any;
      if (navAny?.wakeLock && typeof navAny.wakeLock.request === 'function') {
        navAny.wakeLock.request('screen').then((s: any) => {
          wakeLockSentinel = s;
        }).catch(() => {});
      }
    } catch {}

    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        startOnlineAudioKeepalive();
        unlockDriverCallAudio(false).then((res) => {
          if (!res.blocked && isAudioEnabled() && !res.lowVolume) {
            setIsLowVolumeWarning(false);
          }
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      stopOnlineAudioKeepalive();
      try {
        wakeLockSentinel?.release?.().catch?.(() => {});
      } catch {}
    };
  }, [isOnline]);
  const [statusRefreshMessage, setStatusRefreshMessage] = useState<string | null>(null);

  const isDocumentsAccepted =
    currentDriver.documentosAceitos === true ||
    isApprovedDriver ||
    (currentDriver.documentosAceitos !== false && currentDriver.requirementsConfirmed === true);

  const isCategoryConfigured = Boolean(
    currentDriver.categoryConfigured !== false &&
    currentDriver.vehiclePlate?.trim() &&
    currentDriver.vehicleModel?.trim() &&
    (currentDriver.requirementsConfirmed === true || isApprovedDriver) &&
    isDocumentsAccepted
  );

  const refreshDriverStatusFromSupabase = async (manualClick: boolean = false) => {
    const targetEmail = String(currentDriver.email || currentUser?.email || '')
      .trim()
      .toLowerCase();
    if (!targetEmail || isAppUserAdmin(currentUser)) return;
    if (manualClick) {
      setIsRefreshingStatus(true);
      setStatusRefreshMessage(null);
    }
    try {
      const [cloudUserRow, appsMap] = await Promise.all([
        getUsuarioSupabase(targetEmail).catch(() => null),
        fetchDriverApplicationsSupabase(targetEmail).catch(() => ({} as Record<string, any>)),
      ]);
      const cloudApp = appsMap[targetEmail];
      const rawUserStatus = String(
        cloudUserRow?.status_aprovacao || cloudUserRow?.status || ''
      )
        .trim()
        .toLowerCase();
      const userApprovedInTable =
        rawUserStatus === 'aprovado' ||
        rawUserStatus === 'approved' ||
        rawUserStatus === 'ativado' ||
        rawUserStatus === 'ativo' ||
        rawUserStatus === 'liberado';

      let nextDriver: Driver = cloudApp
        ? mergeDriverWithApplication(currentDriver, cloudApp)
        : { ...currentDriver };

      if (userApprovedInTable && nextDriver.approvalStatus !== 'aprovado') {
        nextDriver = {
          ...nextDriver,
          approvalStatus: 'aprovado',
          rejectionReason: '',
          approvedAt: cloudUserRow?.aprovado_em || nextDriver.approvedAt || new Date().toISOString(),
          cnhVerified: true,
          vehicleVerified: true,
        };
      }

      const nowApproved = nextDriver.approvalStatus === 'aprovado';
      if (nowApproved) {
        const hasVehicle = Boolean(
          nextDriver.vehiclePlate?.trim() && nextDriver.vehicleModel?.trim()
        );
        nextDriver = {
          ...nextDriver,
          categoryConfigured: hasVehicle || nextDriver.categoryConfigured,
          requirementsConfirmed: hasVehicle ? true : nextDriver.requirementsConfirmed,
          documentosAceitos: nextDriver.documentosAceitos !== false ? true : false,
          status:
            nextDriver.status === 'online' || nextDriver.status === 'in_ride'
              ? nextDriver.status
              : 'offline',
        };
        setOnlineBlockNotice(null);
        setStatusRefreshMessage('Cadastro aprovado! Botão FICAR ONLINE liberado.');
        if (manualClick && onTriggerToast) {
          onTriggerToast(
            '✅ Cadastro Aprovado!',
            'Seu cadastro foi aprovado pelo ADM. Agora você pode clicar em FICAR ONLINE.',
            'safety'
          );
        }
      } else if (manualClick) {
        setStatusRefreshMessage(
          nextDriver.approvalStatus === 'reprovado'
            ? nextDriver.rejectionReason || 'Cadastro reprovado pelo ADM. Confira seus documentos.'
            : 'Status atualizado: seu cadastro ainda aguarda aprovação do ADM.'
        );
      }

      onUpdateDriver(nextDriver);
      if (currentUser && onUpdateUserProfile) {
        const syncedUser: AppUser = {
          ...currentUser,
          avatar: nextDriver.avatar || currentUser.avatar,
          driverData: nextDriver,
        };
        saveSessionUser(syncedUser);
        onUpdateUserProfile(syncedUser);
      }
    } catch {
      if (manualClick) {
        setStatusRefreshMessage('Não foi possível consultar o servidor agora. Tente novamente.');
      }
    } finally {
      if (manualClick) {
        setIsRefreshingStatus(false);
      }
    }
  };

  useEffect(() => {
    if (isAppUserAdmin(currentUser) || isApprovedDriver) return;
    const targetEmail = String(currentDriver.email || currentUser?.email || '').trim();
    if (!targetEmail) return;
    refreshDriverStatusFromSupabase(false).catch(() => {});
    const onFocusOrVisible = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        refreshDriverStatusFromSupabase(false).catch(() => {});
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [currentDriver.email, currentUser?.email, isApprovedDriver]);

  const [dismissedTick, setDismissedTick] = useState(0);
  const dismissedRideIdsRef = useRef<Set<string>>(new Set());
  const announcedRideIdsRef = useRef<Set<string>>(new Set());

  // Verificação automática do que falta no cadastro do condutor (sempre como Equipe RACE)
  const driverMissingCheck = useMemo(
    () => checkDriverObjectMissingFields(currentDriver, currentUser?.avatar),
    [currentDriver, currentUser?.avatar]
  );
  const lastDriverMissingSigRef = useRef<string>('');
  const triggerToastRef = useRef(onTriggerToast);
  triggerToastRef.current = onTriggerToast;

  useEffect(() => {
    if (isAppUserAdmin(currentUser) || isApprovedDriver) return;
    if (isEditingCategory || !isCategoryConfigured) return;
    if (driverMissingCheck.signature === lastDriverMissingSigRef.current) return;
    lastDriverMissingSigRef.current = driverMissingCheck.signature;
    triggerToastRef.current?.(
      driverMissingCheck.title,
      driverMissingCheck.message,
      driverMissingCheck.isComplete ? 'safety' : 'system'
    );
  }, [currentUser, isApprovedDriver, isEditingCategory, isCategoryConfigured, driverMissingCheck]);

  useEffect(() => {
    setIsOnline(isCategoryConfigured && isDocumentsAccepted && isApprovedDriver && currentDriver.status === 'online');
    if (isApprovedDriver && isDocumentsAccepted) {
      setOnlineBlockNotice(null);
    }
  }, [currentDriver.status, isCategoryConfigured, isDocumentsAccepted, isApprovedDriver]);

  // Ouvindo em tempo real via Supabase Realtime ('corridas') + fallback polling 3s enquanto o condutor está ONLINE
  const isSearchingRideStatus = (st?: string) => {
    const s = String(st || '').toLowerCase().trim();
    return s === 'pendente' || s === 'aguardando' || s === 'procurando' || s === 'searching' || s === 'procurando_motorista';
  };

  const getRideUniqueKey = (r: Ride) =>
    r.id ? String(r.id) : `${r.passengerName || ''}-${r.pickup?.address || ''}-${r.price || 0}`;

  const doesRideMatchDriverCategory = (r: Ride) => {
    if (!isCategoryConfigured || !currentDriver?.category) return false;
    return normalizeRideCategory(r.category) === normalizeRideCategory(currentDriver.category);
  };

  const isValidFreshSearchingRide = (r: Ride | null): r is Ride => {
    if (!r) return false;
    if (!isSearchingRideStatus(r.status)) return false;
    if (r.driver?.email || r.driver?.id) return false;
    if (isSearchingRideExpired(r)) return false;
    if (!isRidePaidOrConfirmedCash(r)) return false;
    if (!doesRideMatchDriverCategory(r)) return false;
    if (dismissedRideIdsRef.current.has(getRideUniqueKey(r))) return false;
    return true;
  };

  const handleNewOrFoundRide = (candidate: Ride | null) => {
    if (!candidate) return;
    if (isSearchingRideStatus(candidate.status) && isSearchingRideExpired(candidate)) {
      if (candidate.id && /^\d+$/.test(String(candidate.id))) {
        updateCorridaStatusSupabase(candidate.id, 'expirada').catch(() => {});
      }
      setCloudSearchingRide((curr) =>
        curr && candidate.id && String(curr.id) === String(candidate.id) ? null : curr
      );
      return;
    }
    if (!isValidFreshSearchingRide(candidate)) return;
    const key = getRideUniqueKey(candidate);

    setCloudSearchingRide(candidate);

    if (!announcedRideIdsRef.current.has(key)) {
      announcedRideIdsRef.current.add(key);
    }
  };

  useEffect(() => {
    if (!isOnline || !isCategoryConfigured || !isApprovedDriver || acceptedDriverRide) {
      if (!isOnline || !isCategoryConfigured || !isApprovedDriver) setCloudSearchingRide(null);
      return;
    }
    let mounted = true;
    // Ao ficar ONLINE, limpa qualquer chamada antiga em memória antes de buscar novas
    setCloudSearchingRide(null);

    const safeHandleRide = (candidate: Ride | null) => {
      if (!mounted) return;
      handleNewOrFoundRide(candidate);
    };

    const unsubscribeRealtime = subscribeToCorridasRealtime({
      onInsert: (newRide) => {
        safeHandleRide(newRide);
      },
      onUpdate: (updRide) => {
        if (!mounted) return;
        if (isSearchingRideStatus(updRide.status) && !updRide.driver?.email && !updRide.driver?.id && !isSearchingRideExpired(updRide)) {
          safeHandleRide(updRide);
          return;
        }
        setCloudSearchingRide((curr) => {
          if (!curr) return null;
          if (curr.id && updRide.id && String(curr.id) === String(updRide.id)) {
            return null;
          }
          return curr;
        });
      },
    });

    const fetchSearching = async () => {
      try {
        const list = await getSearchingCorridasSupabase(currentDriver.category);
        if (!mounted) return;
        const firstOpen = list.find((r) => isValidFreshSearchingRide(r)) || null;
        if (firstOpen) {
          safeHandleRide(firstOpen);
        } else {
          setCloudSearchingRide(null);
        }
      } catch {}
    };

    fetchSearching();
    const timer = setInterval(fetchSearching, 3000);
    const handleWakeFetch = () => {
      if (typeof document === 'undefined' || !document.hidden) {
        fetchSearching();
      }
    };
    document.addEventListener('visibilitychange', handleWakeFetch);
    window.addEventListener('focus', handleWakeFetch);
    window.addEventListener('pageshow', handleWakeFetch);
    return () => {
      mounted = false;
      unsubscribeRealtime();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleWakeFetch);
      window.removeEventListener('focus', handleWakeFetch);
      window.removeEventListener('pageshow', handleWakeFetch);
    };
  }, [isOnline, isCategoryConfigured, isApprovedDriver, acceptedDriverRide, currentDriver.category, dismissedTick]);

  // Escuta cancelamento em tempo real pelo passageiro enquanto o motorista está com corrida aceita
  useEffect(() => {
    if (!acceptedDriverRide?.id) return;
    let mounted = true;
    const targetId = String(acceptedDriverRide.id);

    const handleCancelled = (st?: string) => {
      const lower = String(st || '').toLowerCase();
      if (lower === 'cancelled' || lower === 'cancelada') {
        setIsDriverGpsOpen(false);
        setAcceptedDriverRide(null);
        setAcceptedRideNotice('Corrida cancelada pelo passageiro.');
      }
    };

    const unsubscribe = subscribeToCorridasRealtime({
      onUpdate: (updRide) => {
        if (!mounted || !updRide?.id) return;
        if (String(updRide.id) === targetId) {
          handleCancelled(updRide.status);
        }
      },
    });

    const pollTimer = setInterval(async () => {
      try {
        if (!/^\d+$/.test(targetId)) return;
        const latest = await getCorridaByIdSupabase(targetId);
        if (mounted && latest) {
          handleCancelled(latest.status);
        }
      } catch {}
    }, 3500);

    return () => {
      mounted = false;
      unsubscribe();
      clearInterval(pollTimer);
    };
  }, [acceptedDriverRide?.id]);

  // Carrega automaticamente foto do motorista e do passageiro direto do Supabase se estiverem vazias na chamada
  useEffect(() => {
    if (!currentDriver.avatar && (currentDriver.email || currentDriver.id)) {
      fetchUsuarioPhotoByIdentity({ id: currentDriver.id, email: currentDriver.email })
        .then((prof) => {
          if (prof?.avatar) {
            onUpdateDriver({ ...currentDriver, avatar: prof.avatar });
          }
        })
        .catch(() => {});
    }
  }, [currentDriver.id, currentDriver.email, currentDriver.avatar]);

  // Reset isolado de chamadas quando troca o motorista logado
  useEffect(() => {
    setAcceptedDriverRide(null);
    setCloudSearchingRide(null);
    setAcceptedRideNotice(null);
    setIsDriverGpsOpen(false);
    dismissedRideIdsRef.current.clear();
    announcedRideIdsRef.current.clear();
  }, [currentDriver.id, currentDriver.email]);

  // Hidrata foto do passageiro SOMENTE depois que o motorista aceitou a corrida (nunca antes do aceite)
  useEffect(() => {
    if (!acceptedDriverRide || acceptedDriverRide.passengerAvatar) return;
    let mounted = true;
    hydrateRidesWithUserPhotosSupabase([acceptedDriverRide])
      .then(([hydrated]) => {
        if (!mounted || !hydrated?.passengerAvatar) return;
        setAcceptedDriverRide((curr) =>
          curr && curr.id === acceptedDriverRide.id
            ? {
                ...curr,
                passengerAvatar: hydrated.passengerAvatar,
                passengerName: hydrated.passengerName || curr.passengerName,
                passengerPhone: hydrated.passengerPhone || curr.passengerPhone,
              }
            : curr
        );
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [acceptedDriverRide]);

  // Galeria de Fotos: Perfil, CNH e Foto do Veículo
  const driverAvatarInputRef = useRef<HTMLInputElement>(null);
  const cnhDocInputRef = useRef<HTMLInputElement>(null);
  const vehicleDocInputRef = useRef<HTMLInputElement>(null);

  const [cnhDocPreview, setCnhDocPreview] = useState<string | null>(null);
  const [vehicleDocPreview, setVehicleDocPreview] = useState<string | null>(null);

  const [isEditingDriverProfile, setIsEditingDriverProfile] = useState(false);
  const [draftDriverName, setDraftDriverName] = useState<string>(currentDriver.name || '');
  const [draftDriverEmail, setDraftDriverEmail] = useState<string>(currentDriver.email || '');
  const [draftDriverPhone, setDraftDriverPhone] = useState<string>(currentDriver.phone || '');
  const [draftDriverAvatar, setDraftDriverAvatar] = useState<string>(
    currentDriver.avatar || currentUser?.avatar || ''
  );
  const [pendingDriverPhotoFile, setPendingDriverPhotoFile] = useState<File | null>(null);
  const [hasPendingDriverAvatar, setHasPendingDriverAvatar] = useState(false);
  const [isSavingDriverProfile, setIsSavingDriverProfile] = useState(false);
  const [driverProfileSuccessMsg, setDriverProfileSuccessMsg] = useState<string | null>(null);
  const [driverProfileErrorMsg, setDriverProfileErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isEditingDriverProfile && !hasPendingDriverAvatar) {
      setDraftDriverName(currentDriver.name || '');
      setDraftDriverEmail(currentDriver.email || '');
      setDraftDriverPhone(currentDriver.phone || '');
      setDraftDriverAvatar(currentDriver.avatar || currentUser?.avatar || '');
      setPendingDriverPhotoFile(null);
    }
  }, [
    currentDriver.name,
    currentDriver.email,
    currentDriver.phone,
    currentDriver.avatar,
    currentUser?.avatar,
    isEditingDriverProfile,
    hasPendingDriverAvatar,
  ]);

  useEffect(() => {
    if (isAppUserAdmin(currentUser)) return;
    let active = true;
    const loadDriverPhotoFromSupabase = async () => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const authUser = authData?.user;
        const targetEmail = String(currentDriver.email || currentUser?.email || authUser?.email || '')
          .trim()
          .toLowerCase();
        if (!targetEmail) return;

        let row: any = null;
        try {
          const { data } = await supabase
            .from('usuarios')
            .select('foto, avatar')
            .eq('email', targetEmail)
            .single();
          row = data;
        } catch {}

        if (!row) {
          try {
            row = await getUsuarioSupabase(targetEmail);
          } catch {}
        }

        const rawFoto = String(
          row?.avatar ||
            row?.foto ||
            authUser?.user_metadata?.avatar_url ||
            authUser?.user_metadata?.foto ||
            currentDriver.avatar ||
            currentUser?.avatar ||
            ''
        ).trim();

        const fotoUrl = rawFoto ? withPhotoCacheBuster(rawFoto) : '';
        console.log('fotoUrl carregada:', fotoUrl);

        if (!active || !fotoUrl || hasPendingDriverAvatar) return;

        if (!isEditingDriverProfile) {
          setDraftDriverAvatar(fotoUrl);
        }
        if (fotoUrl !== currentDriver.avatar) {
          onUpdateDriver({ ...currentDriver, avatar: fotoUrl });
        }
        if (currentUser && fotoUrl !== currentUser.avatar && onUpdateUserProfile) {
          const syncedUser: AppUser = {
            ...currentUser,
            avatar: fotoUrl,
            driverData: { ...currentDriver, avatar: fotoUrl },
          };
          saveSessionUser(syncedUser);
          onUpdateUserProfile(syncedUser);
        }
      } catch (err) {
        console.log('fotoUrl carregada (motorista): erro ao consultar usuarios', err);
      }
    };

    loadDriverPhotoFromSupabase();
    return () => {
      active = false;
    };
  }, [currentDriver.email, currentUser?.email]);

  const handleOpenDriverProfileEdit = () => {
    setDraftDriverName(currentDriver.name || '');
    setDraftDriverEmail(currentDriver.email || '');
    setDraftDriverPhone(currentDriver.phone || '');
    setDraftDriverAvatar(currentDriver.avatar || currentUser?.avatar || '');
    setPendingDriverPhotoFile(null);
    setHasPendingDriverAvatar(false);
    setDriverProfileErrorMsg(null);
    setDriverProfileSuccessMsg(null);
    setDashboardSection('perfil');
    setIsEditingDriverProfile(true);
  };

  const handleCancelDriverProfileEdit = () => {
    setDraftDriverName(currentDriver.name || '');
    setDraftDriverEmail(currentDriver.email || '');
    setDraftDriverPhone(currentDriver.phone || '');
    setDraftDriverAvatar(currentDriver.avatar || currentUser?.avatar || '');
    setPendingDriverPhotoFile(null);
    setHasPendingDriverAvatar(false);
    setDriverProfileErrorMsg(null);
    setIsEditingDriverProfile(false);
  };

  const handleDriverAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const sizeErr = validatePhotoMax2MB(file);
    if (sizeErr) {
      setDriverProfileErrorMsg(sizeErr);
      setDriverProfileSuccessMsg(null);
      setDashboardSection('perfil');
      if (e.target) e.target.value = '';
      return;
    }

    try {
      const { dataUrl } = await validateAndCompressPhotoFile(file);
      if (dataUrl) {
        // Mostra prévia da foto nova na hora no círculo e no editor antes de salvar
        setDraftDriverAvatar(dataUrl);
        setPendingDriverPhotoFile(file);
        setHasPendingDriverAvatar(true);
        setDriverProfileErrorMsg(null);
        setDriverProfileSuccessMsg(null);
        setDashboardSection('perfil');
        setIsEditingDriverProfile(true);
      }
    } catch (err: any) {
      console.log('Erro ao comprimir foto do motorista:', err);
      setDriverProfileErrorMsg(err?.message || 'Não foi possível processar a imagem escolhida.');
    } finally {
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  const handleSaveDriverProfileChanges = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = draftDriverName.trim();
    const cleanEmail = draftDriverEmail.trim().toLowerCase();
    const cleanPhone = draftDriverPhone.trim();

    if (!cleanName) {
      setDriverProfileErrorMsg('Informe seu nome completo.');
      return;
    }
    if (!isValidEmail(cleanEmail)) {
      setDriverProfileErrorMsg('E-mail inválido. Digite um e-mail válido com @ e .com.');
      return;
    }
    if (cleanPhone && !isValidWhatsApp11(cleanPhone)) {
      setDriverProfileErrorMsg('WhatsApp inválido! Digite exatamente 11 dígitos com DDD + 9.');
      return;
    }

    setIsSavingDriverProfile(true);
    setDriverProfileErrorMsg(null);
    setDriverProfileSuccessMsg(null);

    try {
      const isChangingPhoto = Boolean(hasPendingDriverAvatar || pendingDriverPhotoFile);
      let photoToSave = draftDriverAvatar || currentDriver.avatar || currentUser?.avatar || '';
      let storageErrorDetail = '';

      if (photoToSave && (pendingDriverPhotoFile || photoToSave.startsWith('data:image'))) {
        const uploadRes = await uploadProfilePhotoSupabase({
          photo: pendingDriverPhotoFile || photoToSave,
          identifier: cleanEmail || currentDriver.id || currentUser?.id || 'motorista',
        });
        if (!uploadRes.url && uploadRes.error) {
          setDriverProfileErrorMsg(uploadRes.error);
          return;
        }
        if (!uploadRes.storageUploaded && uploadRes.error) {
          storageErrorDetail = uploadRes.error;
        }
        photoToSave = uploadRes.url || uploadRes.compressedDataUrl || photoToSave;
      }

      const isAdmProfile = isAppUserAdmin(currentUser);
      const res = await saveUsuarioSupabase({
        id: currentDriver.id || currentUser?.id,
        previousEmail: currentDriver.email || currentUser?.email,
        nome: cleanName,
        email: cleanEmail,
        celular: cleanPhone,
        whatsapp: cleanPhone,
        login: currentUser?.login || currentDriver.email || cleanEmail,
        tipo: isAdmProfile ? 'ADM' : currentUser?.tipo,
        categoria: isAdmProfile ? '' : currentDriver.category,
        placa: isAdmProfile ? '' : currentDriver.vehiclePlate,
        modelo: isAdmProfile ? '' : currentDriver.vehicleModel,
        ano: isAdmProfile ? undefined : currentDriver.vehicleYear,
        cnh: isAdmProfile ? undefined : currentDriver.cnh,
        foto: photoToSave || undefined,
        avatar: photoToSave || undefined,
      });

      if (!res.success) {
        const combinedError = storageErrorDetail
          ? `Storage: ${storageErrorDetail} | Banco: ${res.error || 'Erro ao salvar alterações.'}`
          : res.error || 'Erro ao salvar alterações no Supabase. Tente novamente.';
        setDriverProfileErrorMsg(combinedError);
        return;
      }

      const returnedPhotoRaw = extractPhotoFromRow(res.data) || photoToSave || '';
      if (isChangingPhoto && !returnedPhotoRaw) {
        setDriverProfileErrorMsg(
          storageErrorDetail
            ? `Erro no upload da foto (${storageErrorDetail}). Verifique as políticas do Storage e tente novamente.`
            : 'A foto não pôde ser salva no servidor. Verifique as permissões de Storage e RLS.'
        );
        return;
      }

      if (returnedPhotoRaw) {
        try {
          await supabase.auth.updateUser({
            data: {
              avatar_url: returnedPhotoRaw,
              foto: returnedPhotoRaw,
            },
          });
        } catch {}
      }

      const fotoUrlBusted = returnedPhotoRaw ? withPhotoCacheBuster(returnedPhotoRaw) : '';
      console.log('fotoUrl carregada:', fotoUrlBusted);

      const finalCnhFront = currentDriver.cnhFrontPhoto || currentDriver.cnhPhoto || '';
      const finalCnhBack = currentDriver.cnhBackPhoto || '';
      const finalCrlv = currentDriver.crlvPhoto || '';
      const finalVehicle = currentDriver.vehiclePhoto || '';

      if (!isAdmProfile && (finalCnhFront || finalCnhBack || finalCrlv || finalVehicle)) {
        await saveDriverApplicationSupabase({
          id: currentDriver.id || currentUser?.id,
          email: cleanEmail,
          name: cleanName,
          phone: cleanPhone,
          whatsapp: cleanPhone,
          category: currentDriver.category,
          vehicleModel: currentDriver.vehicleModel,
          vehicleColor: currentDriver.vehicleColor,
          vehiclePlate: currentDriver.vehiclePlate,
          vehicleYear: currentDriver.vehicleYear,
          cnh: currentDriver.cnh,
          cpf: currentDriver.cpf,
          pixKey: currentDriver.pixKey,
          avatar: fotoUrlBusted || currentDriver.avatar || '',
          cnhFrontPhoto: finalCnhFront || undefined,
          cnhBackPhoto: finalCnhBack || undefined,
          crlvPhoto: finalCrlv || undefined,
          vehiclePhoto: finalVehicle || undefined,
          preserveExistingApproval: true,
        }).catch(() => {});
      }

      const updatedDriver: Driver = {
        ...currentDriver,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        avatar: fotoUrlBusted,
      };
      onUpdateDriver(updatedDriver);

      if (currentUser) {
        const updatedUser: AppUser = {
          ...currentUser,
          id: res.data?.id ? String(res.data.id) : currentUser.id,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          whatsapp: cleanPhone,
          avatar: fotoUrlBusted,
          driverData: updatedDriver,
        };
        saveSessionUser(updatedUser);
        if (onUpdateUserProfile) {
          onUpdateUserProfile(updatedUser);
        }
      }

      setDraftDriverAvatar(fotoUrlBusted);
      setPendingDriverPhotoFile(null);
      setHasPendingDriverAvatar(false);
      setIsEditingDriverProfile(false);
      setDriverProfileSuccessMsg(isChangingPhoto ? 'Foto e alterações salvas!' : 'Perfil atualizado com sucesso!');
      setTimeout(() => setDriverProfileSuccessMsg(null), 6000);
    } catch (err: any) {
      setDriverProfileErrorMsg(err?.message || 'Falha ao salvar perfil. Tente novamente.');
    } finally {
      setIsSavingDriverProfile(false);
    }
  };

  const handleCnhDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await compressImageToMax200KB(file);
      if (base64) setCnhDocPreview(base64);
    } catch (err) {
      console.log('Erro ao comprimir CNH:', err);
    }
  };

  const handleVehicleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base64 = await compressImageToMax200KB(file);
      if (base64) setVehicleDocPreview(base64);
    } catch (err) {
      console.log('Erro ao comprimir foto do veículo:', err);
    }
  };

  // Driver's own PIX key where they receive 85% of ride earnings
  const [driverPixKey, setDriverPixKey] = useState<string>(
    currentDriver.pixKey || currentDriver.cpf || ''
  );
  const [savedDriverPixNotice, setSavedDriverPixNotice] = useState(false);

  // Carteira e Saques (Saldo líquido do motorista)
  const [walletPixKey, setWalletPixKey] = useState<string>(
    currentDriver.pixKey || currentDriver.cpf || ''
  );
  const [withdrawalSuccessMessage, setWithdrawalSuccessMessage] = useState<string | null>(null);
  const [withdrawalErrorMessage, setWithdrawalErrorMessage] = useState<string | null>(null);
  const [driverWithdrawals, setDriverWithdrawals] = useState<WithdrawalRequest[]>(() => {
    const drvEmail = (currentDriver.email || '').trim().toLowerCase();
    return getWithdrawals().filter(
      (w) =>
        (currentDriver.id && w.driverId === currentDriver.id) ||
        (drvEmail && (w.driverEmail || '').trim().toLowerCase() === drvEmail)
    );
  });

  const [referralBonuses, setReferralBonuses] = useState<SupabasePagamentoRow[]>([]);
  const [driverAllPayments, setDriverAllPayments] = useState<SupabasePagamentoRow[]>([]);
  const [referredDrivers, setReferredDrivers] = useState<ReferralCandidateItem[]>([]);
  const [isLoadingReferrals, setIsLoadingReferrals] = useState(false);
  const [copiedReferralLink, setCopiedReferralLink] = useState(false);
  const [copiedReferralWhatsapp, setCopiedReferralWhatsapp] = useState(false);
  const [driverReferralCode, setDriverReferralCode] = useState<string>(
    currentDriver.codigoIndicacao || currentUser?.codigoIndicacao || ''
  );
  const [copiedDriverCode, setCopiedDriverCode] = useState(false);
  const [showDownloadLogoFallback, setShowDownloadLogoFallback] = useState(false);
  const [logoDownloadedNotice, setLogoDownloadedNotice] = useState(false);

  useEffect(() => {
    preloadRaceLogoBlob().catch(() => {});
  }, []);

  // Carrega exclusivamente os saques, bônus de indicação e indicados do motorista logado direto do Supabase
  useEffect(() => {
    const drvId = currentDriver?.id || currentUser?.id || '';
    const drvEmail = (currentDriver?.email || currentUser?.email || '').trim().toLowerCase();
    if (!drvId && !drvEmail) {
      setDriverWithdrawals([]);
      setReferralBonuses([]);
      setDriverAllPayments([]);
      setReferredDrivers([]);
      return;
    }

    let mounted = true;
    const resolvedCode = String(
      driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao || ''
    )
      .trim()
      .toUpperCase();
    const callerForPayments: AppUser = currentUser
      ? { ...currentUser, codigoIndicacao: resolvedCode || currentUser.codigoIndicacao }
      : {
          id: drvId,
          name: currentDriver.name,
          email: drvEmail,
          phone: currentDriver.phone || '',
          role: 'driver',
          tipo: 'motorista',
          rating: currentDriver.rating || 0,
          codigoIndicacao: resolvedCode || undefined,
        };

    setIsLoadingReferrals(true);
    Promise.all([
      getPagamentosSupabase(callerForPayments).catch(() => [] as SupabasePagamentoRow[]),
      getDriverReferralsAndBonusesSupabase(callerForPayments).catch(() => [] as ReferralCandidateItem[]),
      drvEmail ? getUsuarioSupabase(drvEmail).catch(() => null) : Promise.resolve(null),
    ])
      .then(([rows, refs, cloudRow]) => {
        if (!mounted) return;
        const ownWithdrawals: WithdrawalRequest[] = rows
          .filter((p) =>
            ['saque', 'repasse', 'repasse_sexta', 'repasse_garantido'].includes(
              String(p.tipo || '').toLowerCase().trim()
            )
          )
          .map((p) => ({
            id: p.id !== undefined && p.id !== null ? String(p.id) : '',
            driverId: p.id_motorista !== undefined && p.id_motorista !== null ? String(p.id_motorista) : drvId,
            driverName: p.nome_motorista || currentDriver.name || 'Condutor',
            driverEmail: (p.email_motorista || drvEmail).toLowerCase(),
            driverPhone: currentDriver.phone || '',
            pixKey: p.chave_pix || '',
            grossAmount: Number(((Number(p.valor || 0)) / 0.85).toFixed(2)),
            platformFee15: Number((((Number(p.valor || 0)) / 0.85) * 0.15).toFixed(2)),
            weeklyFeeDeducted: 0,
            netAmount: Number(p.valor || 0),
            status: (p.status === 'paid' || p.status === 'pago' || p.status === 'approved' || p.status === 'aprovado' || p.status === 'pago_sexta' || p.status === 'confirmed') ? 'paid' : 'pending',
            requestedAt: p.data || new Date().toISOString(),
            paidAt: (p.status === 'paid' || p.status === 'pago' || p.status === 'approved' || p.status === 'aprovado' || p.status === 'pago_sexta' || p.status === 'confirmed') ? p.data : undefined,
          }));
        setDriverWithdrawals(ownWithdrawals);
        setDriverAllPayments(rows);
        setReferralBonuses(rows.filter((p) => p.tipo === 'bonus_indicacao'));
        setReferredDrivers(refs);

        if (cloudRow && typeof cloudRow.saldo === 'number' && drvId) {
          const cloudSaldo = Number(cloudRow.saldo);
          const localBal = getDriverBalance(drvId, currentDriver.walletBalance || 0);
          if (cloudSaldo > localBal) {
            setDriverBalance(drvId, cloudSaldo);
          }
        }

        const existingCode = String(
          cloudRow?.codigo_indicacao ||
            currentDriver.codigoIndicacao ||
            currentUser?.codigoIndicacao ||
            ''
        )
          .trim()
          .toUpperCase();
        if (existingCode) {
          setDriverReferralCode(existingCode);
        }
        ensureUserReferralCodeSupabase({
          id: drvId,
          email: drvEmail,
          name: currentDriver.name || currentUser?.name,
          currentCode: existingCode || undefined,
        }).then((ensured) => {
          if (!mounted || !ensured) return;
          setDriverReferralCode(ensured);
          if (ensured !== currentDriver.codigoIndicacao) {
            onUpdateDriver({ ...currentDriver, codigoIndicacao: ensured });
          }
          if (currentUser && ensured !== currentUser.codigoIndicacao) {
            const updatedUser: AppUser = {
              ...currentUser,
              codigoIndicacao: ensured,
              driverData: { ...(currentUser.driverData || currentDriver), codigoIndicacao: ensured },
            };
            saveSessionUser(updatedUser);
            if (onUpdateUserProfile) {
              onUpdateUserProfile(updatedUser);
            }
          }
        });
      })
      .finally(() => {
        if (mounted) setIsLoadingReferrals(false);
      });

    return () => {
      mounted = false;
    };
  }, [currentUser?.id, currentUser?.email, currentDriver?.id, currentDriver?.email, dashboardSection]);

  useEffect(() => {
    if (currentDriver && currentDriver.id) {
      const res = checkMondayAutoDeduction(currentDriver);
      if (res.deducted) {
        onUpdateDriver({
          ...currentDriver,
          walletBalance: res.newBalance,
          weeklyPlanActive: true,
        });
        if (onTriggerToast && res.message) {
          onTriggerToast('Carteira Race', res.message, 'financial');
        }
      }
    }
  }, [currentDriver?.id]);

  const walletSummary = calculateWalletSummary(currentDriver);
  const ratingStats = getDriverRatingStats(currentDriver?.id);

  const handleRequestWithdrawalAction = (summary: ReturnType<typeof calculateWalletSummary>) => {
    setWithdrawalErrorMessage(null);
    setWithdrawalSuccessMessage(null);

    if (!walletPixKey || !walletPixKey.trim()) {
      setWithdrawalErrorMessage('Por favor, informe sua chave PIX para receber a transferência.');
      return;
    }

    const res = requestWithdrawal(currentDriver, walletPixKey);
    if (!res.success) {
      setWithdrawalErrorMessage(res.error || 'Não foi possível solicitar o saque.');
      return;
    }

    setWithdrawalSuccessMessage(
      `Saque de ${formatBRL(res.withdrawal!.netAmount)} solicitado - Admin vai enviar em até 24h`
    );
    const drvEmail = (currentDriver.email || '').trim().toLowerCase();
    setDriverWithdrawals(
      getWithdrawals().filter(
        (w) =>
          (currentDriver.id && w.driverId === currentDriver.id) ||
          (drvEmail && (w.driverEmail || '').trim().toLowerCase() === drvEmail)
      )
    );

    // Atualiza o motorista com o novo saldo e chave PIX
    const updated: Driver = {
      ...currentDriver,
      walletBalance: 0,
      pixKey: walletPixKey.trim(),
      weeklyPlanActive: true,
    };
    onUpdateDriver(updated);
    if (onTriggerToast) {
      onTriggerToast(
        '💰 Saque Solicitado',
        `Saque de ${formatBRL(res.withdrawal!.netAmount)} solicitado - Admin vai enviar em até 24h`,
        'financial'
      );
    }
  };

  // Modelo de repasse 85% / 15% sem taxa fixa
  const [copiedRacePix, setCopiedRacePix] = useState(false);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginFeedback, setLoginFeedback] = useState<string | null>(null);
  const [loginSuccessNotice, setLoginSuccessNotice] = useState<string | null>(null);

  // Registration form state
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regCpf, setRegCpf] = useState('');
  const [regCnh, setRegCnh] = useState('');
  const [regCategory, setRegCategory] = useState<VehicleCategory>('economica');
  const [regModel, setRegModel] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [regYear, setRegYear] = useState('');
  const [regColor, setRegColor] = useState('');
  const [regPixKey, setRegPixKey] = useState('');
  const [regTrunkType, setRegTrunkType] = useState('Baú 90 Litros');
  const [regRequirementsConfirmed, setRegRequirementsConfirmed] = useState(false);
  const [regAvatar, setRegAvatar] = useState('');
  const [regCnhFrontPhoto, setRegCnhFrontPhoto] = useState('');
  const [regCnhBackPhoto, setRegCnhBackPhoto] = useState('');
  const [regCrlvPhoto, setRegCrlvPhoto] = useState('');
  const [regVehiclePhoto, setRegVehiclePhoto] = useState('');
  const [acceptedContract, setAcceptedContract] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedLgpd, setAcceptedLgpd] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const [registeredSuccess, setRegisteredSuccess] = useState(false);

  const [uploadingRegDoc, setUploadingRegDoc] = useState<string | null>(null);

  const handleRegAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRegDoc('foto_perfil');
    try {
      const res = await uploadConductorDocumentPhotoSupabase({
        photo: file,
        docType: 'foto_perfil',
        identifier: regEmail.trim().toLowerCase() || 'condutor_reg',
      });
      const resolved = res.url || res.compressedDataUrl || '';
      if (resolved) setRegAvatar(resolved);
    } finally {
      setUploadingRegDoc((prev) => (prev === 'foto_perfil' ? null : prev));
    }
  };

  const handleRegDocPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    docType: ConductorPhotoType,
    setter: (v: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRegDoc(docType);
    try {
      const res = await uploadConductorDocumentPhotoSupabase({
        photo: file,
        docType,
        identifier: regEmail.trim().toLowerCase() || 'condutor_reg',
      });
      const resolved = res.url || res.compressedDataUrl || '';
      if (resolved) setter(resolved);
    } finally {
      setUploadingRegDoc((prev) => (prev === docType ? null : prev));
    }
  };

  const handleCategoryChange = (newCat: VehicleCategory) => {
    setRegCategory(newCat);
    setRegError(null);
    setComfortWarning(null);
    setRegRequirementsConfirmed(false);
    // Auto-fill default vehicle for that category if using another category's default
    const presets = CATEGORY_PRESETS[newCat];
    if (presets && presets.length > 0) {
      setRegModel(presets[0].name);
      setRegYear(presets[0].year);
    }
  };

  // Live evaluation of Confort eligibility
  const comfortCheck: ComfortValidationResult = validateComfortEligibility(
    regModel,
    parseInt(regYear, 10) || 0
  );

  // Conta sempre liberada (sem bloqueio por mensalidade)

  // Economia comparativa semanal vs outros aplicativos
  const weeklyEarnings = currentDriver.earningsWeek || 0;
  const uberCut = Math.round(weeklyEarnings * 0.28);
  const raceFee = Math.round(weeklyEarnings * 0.15);
  const driverSavingsVsUber99 = Math.max(0, uberCut - raceFee);

  const executeToggleOnline = async (nextStatus: boolean) => {
    const nextStatusStr: 'online' | 'offline' = nextStatus ? 'online' : 'offline';
    if (!nextStatus) {
      stopIncomingCallRingtone();
      setCloudSearchingRide(null);
      setOnlineSyncDiagnostic({
        synced: true,
        statusText: 'ONLINE SALVO NO BANCO: OFFLINE',
      });
    } else {
      setCloudSearchingRide(null);
    }
    setIsOnline(nextStatus);
    onUpdateDriver({
      ...currentDriver,
      status: nextStatusStr,
    });

    let currentLat = currentDriver.lat || -23.0902;
    let currentLng = currentDriver.lng || -47.2182;

    if (nextStatus && typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 8000 });
        });
        currentLat = pos.coords.latitude;
        currentLng = pos.coords.longitude;
        setDriverCurrentLat(currentLat);
        setDriverCurrentLng(currentLng);
      } catch {}
    }

    const res = await updateDriverOnlineStatusDetailedSupabase({
      id: currentDriver.id,
      email: currentDriver.email,
      status: nextStatusStr,
      lat: currentLat,
      lng: currentLng,
      approvalStatus: currentDriver.approvalStatus,
      documentosAceitos: currentDriver.documentosAceitos,
    });

    setOnlineSyncDiagnostic({
      synced: res.success,
      statusText: res.success ? 'ONLINE SALVO NO BANCO: SIM' : 'ONLINE SALVO NO BANCO: NÃO',
      error: res.error,
    });

    onUpdateDriver({
      ...currentDriver,
      status: nextStatusStr,
      lat: currentLat,
      lng: currentLng,
    });
  };

  const toggleOnline = () => {
    if (!isCategoryConfigured || !isDocumentsAccepted) {
      setIsOnline(false);
      setOnlineBlockNotice('Marque os 4 documentos para trabalhar');
      setIsEditingCategory(true);
      return;
    }
    if (!isApprovedDriver) {
      setIsOnline(false);
      setOnlineBlockNotice(
        approvalStatus === 'reprovado'
          ? (currentDriver.rejectionReason ||
            'Seu documento [CNH Frente] foi reprovado. Envie novamente.')
          : 'Cadastro enviado! Aguardando aprovação do ADM. Você será avisado quando for aprovado.'
      );
      return;
    }
    setOnlineBlockNotice(null);
    const nextStatus = !isOnline;

    if (nextStatus) {
      // Destravar áudio imediatamente no clique de FICAR ONLINE + tocar 1 beep curto de confirmação
      markDriverSoundPermissionAsked();
      setAudioEnabled(true);
      setIsSoundPermissionPromptOpen(false);
      const unlockPromise = unlockDriverCallAudio(true);
      playOnlineConfirmationBeep();
      startOnlineAudioKeepalive();
      setSoundActivatedNotice('Som ativado!');
      setTimeout(() => setSoundActivatedNotice(null), 5000);
      unlockPromise.then((res) => {
        setIsLowVolumeWarning(res.lowVolume || res.blocked || !isAudioEnabled());
      });
    } else {
      stopOnlineAudioKeepalive();
      setSoundActivatedNotice(null);
    }

    executeToggleOnline(nextStatus);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail || !loginPassword) {
      setLoginFeedback('Por favor, informe seu login (e-mail) e sua senha.');
      return;
    }

    const verification = await verifyUserLoginAsync(loginEmail, loginPassword);
    if (!verification.success || !verification.user) {
      setLoginFeedback(verification.error || 'E-mail ou senha incorretos.');
      return;
    }

    setLoginFeedback(null);
    setLoginSuccessNotice(null);
    const loggedUser = verification.user;

    const rawDriver = verification.driver || loggedUser.driverData;
    const appsMap = await fetchDriverApplicationsSupabase(loggedUser.email).catch(() => ({} as Record<string, any>));
    const appRec = appsMap[loggedUser.email.toLowerCase()];
    const resolvedDriver = rawDriver ? mergeDriverWithApplication(rawDriver, appRec) : rawDriver;
    const syncedUser: AppUser = resolvedDriver
      ? { ...loggedUser, avatar: resolvedDriver.avatar || loggedUser.avatar, driverData: resolvedDriver }
      : loggedUser;
    saveSessionUser(syncedUser);

    if (onLoginDriverSuccess) {
      onLoginDriverSuccess(syncedUser, resolvedDriver || currentDriver);
    }

    if (resolvedDriver) {
      onUpdateDriver(resolvedDriver);
    } else {
      onUpdateDriver({
        ...currentDriver,
        email: syncedUser.email,
        name: syncedUser.name,
        phone: syncedUser.phone,
        status: 'offline',
      });
    }
    const canStartOnline = Boolean(
      resolvedDriver?.approvalStatus === 'aprovado' &&
      (resolvedDriver?.requirementsConfirmed === true || resolvedDriver?.documentosAceitos !== false) &&
      resolvedDriver?.documentosAceitos !== false &&
      resolvedDriver?.vehiclePlate?.trim() &&
      resolvedDriver?.vehicleModel?.trim()
    );
    setIsOnline(canStartOnline);
    setActiveSubTab('dashboard');

    try {
      confetti({ particleCount: 40, spread: 60, origin: { y: 0.6 } });
    } catch {
      // safe
    }

    // Direct transition to ride attendance page
    if (onNavigateToRides) {
      setTimeout(() => {
        onNavigateToRides();
      }, 400);
    }
  };

  const handleSelectPresetModel = (model: { name: string; year?: string; minYear?: number }) => {
    setRegModel(model.name);
    if (model.year) {
      setRegYear(model.year);
    } else if (model.minYear) {
      setRegYear(model.minYear.toString());
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setComfortWarning(null);

    const cleanEmail = regEmail.replace(/\s+/g, '').trim().toLowerCase();
    const cleanWhatsApp = regPhone.replace(/\D/g, '');

    if (!regName) {
      setRegError('Faltando: Nome completo. Preencha seu nome para continuar.');
      return;
    }
    if (!cleanWhatsApp) {
      setRegError('Faltando: WhatsApp. Preencha seu WhatsApp para continuar.');
      return;
    }
    if (!cleanEmail) {
      setRegError('Faltando: E-mail. Preencha seu e-mail para continuar.');
      return;
    }
    if (!regPassword) {
      setRegError('Faltando: Senha. Informe uma senha de no mínimo 6 dígitos.');
      return;
    }
    if (!regCpf.trim()) {
      setRegError('Faltando: CPF. Preencha seu CPF para continuar.');
      return;
    }
    if (!regCnh.trim()) {
      setRegError('Faltando: Número da CNH. Preencha o número da sua CNH para continuar.');
      return;
    }
    if (!regModel.trim()) {
      setRegError('Faltando: Modelo do veículo. Preencha o modelo para continuar.');
      return;
    }
    if (!regColor.trim()) {
      setRegError('Faltando: Cor do veículo. Preencha a cor para continuar.');
      return;
    }
    if (!regPlate.trim()) {
      setRegError('Faltando: Placa do veículo. Preencha a placa para continuar.');
      return;
    }
    if (!regYear.trim() || Number.isNaN(parseInt(regYear, 10)) || regYear.trim().length !== 4) {
      setRegError('Faltando: Ano do veículo. Informe o ano com 4 dígitos para continuar.');
      return;
    }

    if (!regAvatar) {
      setRegError('Faltando: Foto de perfil. Envie sua foto de perfil obrigatória para continuar.');
      return;
    }

    if (!regCnhFrontPhoto) {
      setRegError('Faltando: Foto da CNH Frente. Envie a foto da frente da CNH para continuar.');
      return;
    }
    if (!regCnhBackPhoto) {
      setRegError('Faltando: Foto da CNH Verso. Envie a foto do verso da CNH para continuar.');
      return;
    }
    if (!regCrlvPhoto) {
      setRegError('Faltando: Foto do CRLV. Envie a foto do CRLV para continuar.');
      return;
    }
    if (!regVehiclePhoto) {
      setRegError(
        regCategory === 'moto_entrega'
          ? 'Faltando: Foto da moto. Envie a foto da moto para continuar.'
          : 'Faltando: Foto do carro. Envie a foto do carro para continuar.'
      );
      return;
    }

    if (!isValidEmail(cleanEmail)) {
      setRegError('E-mail inválido! Informe um e-mail válido com @ e .com (ex: nome@dominio.com).');
      return;
    }

    if (!isValidWhatsApp11(cleanWhatsApp)) {
      setRegError('WhatsApp inválido! Digite exatamente 11 dígitos com DDD + 9 (ex: 19999999999).');
      return;
    }

    const cpfCheck = validateCPF(regCpf);
    if (!cpfCheck.valid) {
      setRegError(cpfCheck.error || 'CPF inválido. Digite o CPF correto.');
      return;
    }

    const cnhCheck = validateCNH(regCnh);
    if (!cnhCheck.valid) {
      setRegError(cnhCheck.error || 'CNH inválida.');
      return;
    }

    const plateCheck = validatePlate(regPlate);
    if (!plateCheck.valid) {
      setRegError(plateCheck.error || 'Placa inválida. Digite ABC-1234 ou ABC1D23.');
      return;
    }

    if (!isValidPassword(regPassword)) {
      setRegError('A senha deve conter no mínimo 6 dígitos para sua segurança.');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setRegError('A confirmação de senha não confere com a senha digitada.');
      return;
    }

    const yearNum = parseInt(regYear, 10);
    if (regCategory === 'economica' && yearNum < 2015) {
      setRegError('Seu veículo não atende aos requisitos de Motorista Econômico (mínimo 2015). Escolha outra modalidade ou cadastre outro veículo.');
      return;
    }
    if (regCategory === 'confort') {
      const check = validateComfortEligibility(regModel, yearNum);
      if (!check.eligible) {
        setRegError(check.feedbackMessage);
        return;
      }
    }
    if (regCategory === 'moto_entrega' && yearNum < 2015) {
      setRegError('Sua moto não atende aos requisitos de Motoboy Entregas (mínimo 2015, 125cc+). Cadastre uma moto a partir de 2015.');
      return;
    }

    if (!regRequirementsConfirmed) {
      setRegError('Marque a caixa obrigatória: "Li e confirmo que meu veículo atende a todas as exigências acima".');
      return;
    }

    if (!acceptedContract || !acceptedTerms || !acceptedLgpd || !acceptedPrivacy) {
      setRegError('Marque os 4 documentos para trabalhar');
      return;
    }

    const validatedCpf = cpfCheck.normalized || regCpf;
    const validatedCnh = cnhCheck.normalized || regCnh;
    const validatedPlate = plateCheck.normalized || regPlate.toUpperCase();

    setIsRegistering(true);
    try {
      const dupCheck = await checkDuplicateRegistrationSupabase({
        email: cleanEmail,
        whatsapp: cleanWhatsApp,
      });
      if (dupCheck.isDuplicate) {
        setRegError(dupCheck.message || 'Este e-mail já está cadastrado. Clique em Entrar ou em Esqueci minha senha.');
        return;
      }

      const finalCategory = regCategory;
      const comfortEligible = finalCategory === 'confort';
      const reason = comfortEligible ? 'Aprovado para Confort (2020+).' : '';
      const isMotoReg = finalCategory === 'moto_entrega';

      const ensureRegRemoteUrl = async (raw: string, docType: ConductorPhotoType) => {
        if (!raw) return '';
        if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
        const up = await uploadConductorDocumentPhotoSupabase({
          photo: raw,
          docType,
          identifier: cleanEmail,
        }).catch(() => null);
        return up?.url || up?.compressedDataUrl || raw;
      };

      const [
        finalRegAvatar,
        finalRegCnhFront,
        finalRegCnhBack,
        finalRegCrlv,
        finalRegVehicle,
      ] = await Promise.all([
        ensureRegRemoteUrl(regAvatar, 'foto_perfil'),
        ensureRegRemoteUrl(regCnhFrontPhoto, 'cnh_frente'),
        ensureRegRemoteUrl(regCnhBackPhoto, 'cnh_verso'),
        ensureRegRemoteUrl(regCrlvPhoto, 'crlv'),
        ensureRegRemoteUrl(regVehiclePhoto, isMotoReg ? 'foto_moto' : 'foto_carro'),
      ]);

      const confirmedNow = new Date().toISOString();
      const newDriver: Driver = {
        id: '',
        name: regName.trim(),
        avatar: finalRegAvatar,
        phone: cleanWhatsApp,
        email: cleanEmail,
        cpf: validatedCpf,
        cnh: validatedCnh,
        category: finalCategory,
        categoryConfigured: true,
        requirementsConfirmed: true,
        requirementsConfirmedAt: confirmedNow,
        documentosAceitos: true,
        dataAceite: confirmedNow,
        vehicleModel: regModel.trim(),
        vehiclePlate: validatedPlate,
        vehicleColor: regColor.trim(),
        vehicleYear: yearNum,
        vehiclePhoto: finalRegVehicle,
        cnhPhoto: finalRegCnhFront,
        cnhFrontPhoto: finalRegCnhFront,
        cnhBackPhoto: finalRegCnhBack,
        crlvPhoto: finalRegCrlv,
        approvalStatus: 'pendente',
        rating: 0,
        totalRides: 0,
        status: 'pending_approval',
        lat: -23.0903,
        lng: -47.2180,
        weeklyPlanActive: true,
        weeklyFeePaidAt: confirmedNow,
        weeklyFeeExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        weeklyPlanExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        weeklyPlanPrice: WEEKLY_FEE,
        pixKey: regPixKey.trim() || validatedCpf,
        trunkType: finalCategory === 'moto_entrega' ? regTrunkType : undefined,
        earningsToday: 0,
        earningsWeek: 0,
        cnhVerified: false,
        vehicleVerified: false,
        criminalRecordClear: true,
        registrationDate: confirmedNow.split('T')[0],
        comfortEligible,
        comfortEligibilityReason: reason,
      };

      // Determinar perfil e tipo para isolamento no sistema (motoboy / driver + categoria em minúsculo)
      const userRole: UserRole = isMotoReg ? 'motoboy' : 'driver';
      const userTipo: UserTipo = isMotoReg ? 'motoboy' : 'driver';

      // Salvar no Supabase Auth + usuarios juntos (rollback automático se um falhar), SEM auto-login
      const saveRes = await saveUserAccount({
        id: newDriver.id,
        name: newDriver.name,
        email: cleanEmail,
        phone: cleanWhatsApp,
        whatsapp: cleanWhatsApp,
        password: regPassword,
        role: userRole,
        tipo: userTipo,
        placa: newDriver.vehiclePlate,
        avatar: newDriver.avatar || '',
        rating: newDriver.rating,
        driverData: newDriver,
        createdAt: confirmedNow,
        documentos_aceitos: true,
        aceitou_contrato: true,
        aceitou_termos: true,
        aceitou_lgpd: true,
        data_aceite: confirmedNow,
      }, false);

      if (!saveRes.success) {
        setRegError(saveRes.error || 'Erro ao salvar cadastro de motorista no Supabase.');
        return;
      }

      if (saveRes.data?.id !== undefined && saveRes.data?.id !== null) {
        newDriver.id = String(saveRes.data.id);
      }

      await saveDriverApplicationSupabase({
        id: newDriver.id,
        email: cleanEmail,
        name: newDriver.name,
        phone: cleanWhatsApp,
        whatsapp: cleanWhatsApp,
        category: finalCategory,
        vehicleModel: newDriver.vehicleModel,
        vehicleColor: newDriver.vehicleColor,
        vehiclePlate: newDriver.vehiclePlate,
        vehicleYear: newDriver.vehicleYear,
        cnh: newDriver.cnh,
        cpf: newDriver.cpf,
        pixKey: newDriver.pixKey,
        avatar: finalRegAvatar,
        cnhFrontPhoto: finalRegCnhFront,
        cnhBackPhoto: finalRegCnhBack,
        crlvPhoto: finalRegCrlv,
        vehiclePhoto: finalRegVehicle,
        approvalStatus: 'pendente',
        online: false,
        driverStatus: 'pending_approval',
        documentosAceitos: true,
        dataAceite: confirmedNow,
      }).catch(() => {});

      await saveUsuarioDocPhotoColumnsSupabase({
        email: cleanEmail,
        userId: newDriver.id,
        isMoto: isMotoReg,
        foto_perfil: finalRegAvatar,
        cnh_frente: finalRegCnhFront,
        cnh_verso: finalRegCnhBack,
        crlv: finalRegCrlv,
        foto_veiculo: finalRegVehicle,
      }).catch(() => {});

      onRegisterDriver(newDriver);
      setRegisteredSuccess(false);

      // Conforme solicitado: após cadastro, entrar com login e senha dentro do aplicativo
      setLoginEmail(cleanEmail);
      setLoginPassword('');
      setLoginFeedback(null);
      setLoginSuccessNotice(
        `Cadastro de condutor (${newDriver.name}) enviado para análise do ADM! Assim que aprovado, você poderá ficar ONLINE.`
      );
      setActiveSubTab('login');

      try {
        confetti({
          particleCount: 70,
          spread: 75,
          origin: { y: 0.6 },
        });
      } catch {
        // safe
      }
    } finally {
      setIsRegistering(false);
    }
  };

  const handleCopyRacePixKey = () => {
    navigator.clipboard?.writeText(RACE_PIX_KEY);
    setCopiedRacePix(true);
    setTimeout(() => setCopiedRacePix(false), 2500);
  };

  const handleSaveDriverPixKey = () => {
    const cleanKey = driverPixKey.trim();
    onUpdateDriver({
      ...currentDriver,
      pixKey: cleanKey,
    });
    setSavedDriverPixNotice(true);
    setTimeout(() => setSavedDriverPixNotice(false), 3000);
    if (onTriggerToast) {
      onTriggerToast(
        'Chave PIX Salva',
        'Sua chave PIX para receber seus 85% das corridas toda sexta-feira foi atualizada com sucesso.',
        'financial'
      );
    }
  };

  const activePropSearchingRide =
    activeRide && isValidFreshSearchingRide(activeRide) ? activeRide : null;

  const validCloudSearchingRide =
    cloudSearchingRide && isValidFreshSearchingRide(cloudSearchingRide)
      ? cloudSearchingRide
      : null;

  const openIncomingRide: Ride | null =
    isOnline && isApprovedDriver && !acceptedDriverRide
      ? (activePropSearchingRide || validCloudSearchingRide)
      : null;

  const openIncomingRideKey = openIncomingRide ? getRideUniqueKey(openIncomingRide) : null;

  // Expira chamada em exibição no radar assim que completar 2 minutos sem aceite
  useEffect(() => {
    if (!openIncomingRide) return;
    const createdMs = Date.parse(openIncomingRide.createdAt || '');
    if (!Number.isFinite(createdMs)) return;
    const remainingMs = createdMs + 2 * 60 * 1000 - Date.now();
    const expireCallNow = () => {
      stopIncomingCallRingtone();
      if (openIncomingRide.id && /^\d+$/.test(String(openIncomingRide.id))) {
        updateCorridaStatusSupabase(openIncomingRide.id, 'expirada').catch(() => {});
      }
      setCloudSearchingRide(null);
    };
    if (remainingMs <= 0) {
      expireCallNow();
      return;
    }
    const timer = setTimeout(expireCallNow, remainingMs + 150);
    return () => clearTimeout(timer);
  }, [openIncomingRide?.id, openIncomingRide?.createdAt]);

  useEffect(() => {
    if (!openIncomingRideKey) {
      stopIncomingCallRingtone();
      return;
    }
    announcedRideIdsRef.current.add(openIncomingRideKey);
    startIncomingCallRingtone({
      rideKey: openIncomingRideKey,
      maxDurationMs: 0,
      onPlaybackBlocked: () => {
        setIsLowVolumeWarning(true);
      },
    });
    if (isAudioBlockedOrLowVolume()) {
      setIsLowVolumeWarning(true);
    }
  }, [openIncomingRideKey]);

  useEffect(() => {
    if (!isOnline) return;
    const handleFirstGestureUnlock = () => {
      unlockDriverCallAudio(false).then((res) => {
        if (!res.blocked && isAudioEnabled() && !res.lowVolume) {
          setIsLowVolumeWarning(false);
        }
      });
    };
    window.addEventListener('pointerdown', handleFirstGestureUnlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGestureUnlock);
    };
  }, [isOnline]);

  const acceptIncomingRideHandler = async (rideToAccept: Ride) => {
    stopIncomingCallRingtone();
    const price = rideToAccept.price || 0;
    const grossFare = rideToAccept.originalPrice ?? price;
    const split = calculateRideSplitForDriver(grossFare, currentDriver, rideToAccept.createdAt);
    const driverEarns = split.driverEarnings;
    const raceCommission = split.platformFee;
    const isCash =
      rideToAccept.paymentMethod === 'money' ||
      rideToAccept.paymentMethod === 'dinheiro';

    let driverForRide: Driver = {
      ...currentDriver,
      avatar: currentDriver.avatar || currentUser?.avatar || '',
      lat: driverCurrentLat || currentDriver.lat,
      lng: driverCurrentLng || currentDriver.lng,
    };
    if (!driverForRide.avatar && (driverForRide.email || driverForRide.id)) {
      const prof = await fetchUsuarioPhotoByIdentity({
        id: driverForRide.id,
        email: driverForRide.email,
      }).catch(() => null);
      if (prof?.avatar) {
        driverForRide = { ...driverForRide, avatar: prof.avatar };
        onUpdateDriver(driverForRide);
      }
    }

    if (rideToAccept.id && /^\d+$/.test(String(rideToAccept.id))) {
      await acceptCorridaSupabase(rideToAccept.id, driverForRide).catch(() => {});
    }

    let hydratedRideToAccept = rideToAccept;
    if (rideToAccept.id && /^\d+$/.test(String(rideToAccept.id))) {
      const [fullRide, counterpart] = await Promise.all([
        getCorridaByIdSupabase(rideToAccept.id).catch(() => null),
        fetchRideCounterpartProfileSupabase(rideToAccept.id).catch(() => null),
      ]);
      if (fullRide) {
        hydratedRideToAccept = { ...rideToAccept, ...fullRide };
      }
      if (counterpart) {
        hydratedRideToAccept = {
          ...hydratedRideToAccept,
          passengerAvatar: hydratedRideToAccept.passengerAvatar || counterpart.avatar || '',
          passengerName:
            hydratedRideToAccept.passengerName && hydratedRideToAccept.passengerName !== 'Passageiro RACE'
              ? hydratedRideToAccept.passengerName
              : counterpart.name || hydratedRideToAccept.passengerName || 'Passageiro',
          passengerPhone: hydratedRideToAccept.passengerPhone || counterpart.phone || '',
        };
      }
    }

    if (!hydratedRideToAccept.passengerAvatar) {
      const [hydrated] = await hydrateRidesWithUserPhotosSupabase([hydratedRideToAccept]).catch(() => [
        hydratedRideToAccept,
      ]);
      if (hydrated) hydratedRideToAccept = hydrated;
    }

    const acceptedRideObj: Ride = {
      ...hydratedRideToAccept,
      driverEarnings: driverEarns,
      platformFee: raceCommission,
      driver: driverForRide,
      status: 'aceita',
    };
    setAcceptedDriverRide(acceptedRideObj);
    setCloudSearchingRide(null);
    if (onAcceptIncomingRide) {
      onAcceptIncomingRide(acceptedRideObj);
    }
    setAcceptedRideNotice(
      isCash
        ? `Corrida em dinheiro aceita! VOCÊ RECEBE: ${formatBRL(driverEarns)}`
        : `Corrida aceita! VOCÊ RECEBE: ${formatBRL(driverEarns)}`
    );
    setIsDriverGpsOpen(true);
    try {
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.6 } });
    } catch {}
  };

  const rejectIncomingRideHandler = (rideToReject: Ride) => {
    stopIncomingCallRingtone();
    const key = getRideUniqueKey(rideToReject);
    dismissedRideIdsRef.current.add(key);
    setCloudSearchingRide(null);
    setDismissedTick((t) => t + 1);
  };

  return (
    <div className="space-y-5">
      {/* TELA CHEIA DE CHAMADA PISCANDO: NOVA CORRIDA / NOVA ENTREGA! */}
      {openIncomingRide && (() => {
        const alertPrice = openIncomingRide.price || 0;
        const alertGrossFare = openIncomingRide.originalPrice ?? alertPrice;
        const alertSplit = calculateRideSplitForDriver(alertGrossFare, currentDriver, openIncomingRide.createdAt);
        const driverNetAlert = alertSplit.driverEarnings;
        const isMotoIncoming = normalizeRideCategory(openIncomingRide.category) === 'moto_entrega' || isMotoboy;
        const isCashAlert = isCashPaymentMethod(openIncomingRide.paymentMethod);
        const paymentLabel = formatPaymentMethodUpper(openIncomingRide.paymentMethod);
        return (
          <div className="fixed inset-0 z-[1500] bg-black/95 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
            <div className="bg-zinc-950 text-white border-4 border-emerald-400 rounded-3xl p-5 sm:p-7 max-w-xl w-full shadow-2xl space-y-4 my-auto warning-gentle-blink">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-zinc-800 pb-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center animate-bounce shrink-0 shadow-lg">
                    {isMotoIncoming ? <Bike className="w-7 h-7" /> : <PhoneIncoming className="w-7 h-7" />}
                  </div>
                  <div>
                    <span className="text-2xl sm:text-3xl font-heading font-black text-emerald-400 tracking-wide block leading-none animate-pulse">
                      {isMotoIncoming ? 'NOVA ENTREGA!' : 'NOVA CORRIDA!'}
                    </span>
                    <span className="text-xs font-mono font-bold text-amber-300 uppercase tracking-wider mt-1 block">
                      {isRingingCall ? 'Chamando... toque para responder' : 'Chamada recebida'}
                    </span>
                  </div>
                </div>

                <div className="text-left sm:text-right bg-emerald-950/80 border border-emerald-400/70 rounded-2xl px-4 py-2.5 shrink-0">
                  <span className="text-[11px] font-bold uppercase text-emerald-300 block">
                    VOCÊ RECEBE ({paymentLabel}):
                  </span>
                  <span className="text-2xl sm:text-3xl font-heading font-black text-white block leading-tight">
                    {formatBRL(driverNetAlert)}
                  </span>
                </div>
              </div>

              {(isLowVolumeWarning || !isAudioEnabled()) && (
                <div className="bg-yellow-300 text-slate-950 border-2 border-yellow-500 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-black flex items-center justify-between gap-2">
                  <span>⚠️ Aumente o volume do celular para ouvir a chamada!</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAudioEnabled(true);
                      unlockDriverCallAudio(true).then((res) => {
                        setIsLowVolumeWarning(res.lowVolume || res.blocked);
                      });
                    }}
                    className="px-3 py-1 rounded-xl bg-slate-950 text-white text-xs font-black shrink-0 cursor-pointer"
                  >
                    Ativar Som
                  </button>
                </div>
              )}

              {isCashAlert && (
                <div className="bg-emerald-600 text-white rounded-2xl px-4 py-3 text-center font-heading font-black text-base sm:text-lg shadow-md">
                  PAGAMENTO EM DINHEIRO • VOCÊ RECEBE: {formatBRL(driverNetAlert)}
                </div>
              )}

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 text-sm space-y-3">
                {/* Dados pessoais do cliente ficam ocultos até aceitar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-full bg-emerald-500/20 text-emerald-300 border-2 border-emerald-400 shadow-lg shrink-0 flex items-center justify-center font-heading font-black">
                      <User className="w-6 h-6 opacity-90" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono font-bold uppercase text-emerald-400 tracking-wider block">
                        Novo Chamado Próximo
                      </span>
                      <p className="font-heading font-black text-lg text-amber-400 truncate">
                        {isMotoIncoming ? 'Cliente RACE' : 'Passageiro RACE'}
                      </p>
                      <p className="text-xs text-zinc-400 font-mono truncate">
                        Nome e contato liberados após aceitar
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 bg-zinc-950/90 border border-zinc-700 rounded-2xl px-3 py-2 shrink-0">
                    {(currentDriver.avatar || currentUser?.avatar) ? (
                      <img
                        src={currentDriver.avatar || currentUser?.avatar}
                        alt={currentDriver.name}
                        className="w-10 h-10 rounded-full object-cover border-2 border-[#ff6a00] shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-[#ff6a00]/20 text-[#ff6a00] border-2 border-[#ff6a00] shrink-0 flex items-center justify-center font-heading font-black text-base">
                        {(currentDriver.name || 'M').trim().charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono text-zinc-400 block truncate max-w-[130px]">
                        {currentDriver.name}
                      </span>
                      <span className="text-xs font-mono font-black text-[#ff6a00] block">
                        {currentDriver.vehiclePlate || 'Sem placa'}
                      </span>
                    </div>
                  </div>
                </div>

                <p className="text-zinc-100 font-semibold text-sm sm:text-base leading-snug whitespace-normal break-words">
                  <strong className="text-emerald-400">{isMotoIncoming ? 'Coleta:' : 'Origem:'}</strong> {openIncomingRide.pickup?.address}
                </p>
                <p className="text-zinc-100 font-semibold text-sm sm:text-base leading-snug whitespace-normal break-words">
                  <strong className="text-[#ff6a00]">{isMotoIncoming ? 'Entrega:' : 'Destino:'}</strong> {openIncomingRide.destination?.address}
                </p>

                {openIncomingRide.modalityDetails && (
                  <div className="mt-2 pt-2 border-t border-zinc-800 text-xs text-zinc-200 space-y-1">
                    {normalizeRideCategory(openIncomingRide.category) === 'moto_entrega' ? (
                      <>
                        <p>
                          <strong className="text-amber-400">Entrega:</strong>{' '}
                          {openIncomingRide.modalityDetails.deliveryDescription} ({openIncomingRide.modalityDetails.deliveryWeight})
                        </p>
                        <p>
                          <strong className="text-amber-400">Destinatário:</strong>{' '}
                          {openIncomingRide.modalityDetails.recipientName} (contato liberado após aceitar)
                        </p>
                        <p>
                          <strong className="text-amber-400">Quem paga:</strong>{' '}
                          {openIncomingRide.modalityDetails.whoPays === 'destinatario' ? 'Quem recebe (Destinatário)' : 'Quem envia (Remetente)'}
                        </p>
                      </>
                    ) : openIncomingRide.modalityDetails.passengerCount ? (
                      <p className="text-emerald-300 font-bold">
                        Passageiros: {openIncomingRide.modalityDetails.passengerCount}{' '}
                        {openIncomingRide.modalityDetails.passengerCount === 1 ? 'pessoa' : 'pessoas'}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => acceptIncomingRideHandler(openIncomingRide)}
                  className="sm:col-span-2 min-h-[76px] bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-heading font-black text-2xl sm:text-3xl rounded-2xl shadow-xl border-2 border-emerald-400 flex items-center justify-center gap-3 cursor-pointer transition-all uppercase tracking-wider"
                >
                  <CheckCircle2 className="w-8 h-8 shrink-0" />
                  <span>ACEITAR</span>
                </button>
                <button
                  type="button"
                  onClick={() => rejectIncomingRideHandler(openIncomingRide)}
                  className="min-h-[68px] bg-rose-700 hover:bg-rose-600 active:scale-95 text-white font-heading font-black text-xl rounded-2xl shadow-lg border-2 border-rose-500 flex items-center justify-center gap-2 cursor-pointer transition-all uppercase"
                >
                  <XCircle className="w-6 h-6 shrink-0" />
                  <span>RECUSAR</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Driver Portal Submenu Navigation in White */}
      <div className="bg-white border border-slate-200 p-2 rounded-2xl flex items-center gap-2 shadow-sm overflow-x-auto">
        <button
          onClick={() => setActiveSubTab('dashboard')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer whitespace-nowrap ${
            activeSubTab === 'dashboard'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          {isMotoboy ? 'Meu Painel Motoboy Entregas' : 'Meu Painel Motorista'}
        </button>
        <button
          onClick={() => setActiveSubTab('login')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeSubTab === 'login'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <LogIn className="w-4 h-4" />
          <span>Login / Entrar</span>
        </button>
        <button
          onClick={() => setActiveSubTab('register')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer whitespace-nowrap ${
            activeSubTab === 'register'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          Novo Cadastro
        </button>
        <button
          onClick={() => setActiveSubTab('subscription')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
            activeSubTab === 'subscription'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <span>Ganhos & Repasse</span>
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
        </button>
      </div>

      {/* SUBTAB 1: DRIVER DASHBOARD */}
      {activeSubTab === 'dashboard' && (
        <div className="space-y-4">
          {/* Em modo CORRIDA: faixa compacta de status (Online/Offline se ajusta em OPÇÃO) */}
          {portalMode === 'calls' && isCategoryConfigured && !isEditingCategory && (
            <div
              className={`rounded-2xl px-4 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-heading font-black ${
                isOnline
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-900 text-white border border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    isOnline ? 'bg-white radar-pulse' : 'bg-rose-500'
                  }`}
                />
                <span>
                  {isOnline
                    ? `ONLINE • ${conductorLabel} pronto para chamadas`
                    : `OFFLINE • Vá em OPÇÃO para ficar online`}
                </span>
              </div>
              {isOnline && (
                <span className="text-[11px] font-mono bg-black/20 px-2.5 py-0.5 rounded-full">
                  GPS e SOM ativos
                </span>
              )}
            </div>
          )}

          {/* Aviso obrigatório no topo do Painel Motorista e Painel Motoboy (acima do FICAR ONLINE) */}
          {portalMode !== 'calls' && (
          <>
          {isOnline ? (
            <div className="space-y-2">
              <div className="bg-emerald-600 text-white rounded-2xl px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-heading font-black">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-white radar-pulse shrink-0" />
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  <span>Você está ONLINE - GPS e SOM ativos!</span>
                </div>
                <div className="flex items-center gap-2">
                  {soundActivatedNotice && (
                    <span className="bg-black/25 text-white text-xs font-black px-2.5 py-1 rounded-xl">
                      {soundActivatedNotice}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await testIncomingCallRingtone(3000);
                      setIsLowVolumeWarning(res.lowVolume);
                      setChecklistActionFeedback(
                        res.lowVolume
                          ? '⚠️ Aumente o volume do celular para ouvir a chamada!'
                          : '🔊 Som de chamada tocando por 3 segundos!'
                      );
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-slate-950 font-heading font-black text-xs flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95 transition-all"
                  >
                    <span>🔊 TESTAR SOM</span>
                  </button>
                </div>
              </div>
              {checklistActionFeedback && (
                <p className="text-xs font-black text-slate-950 bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2">
                  {checklistActionFeedback}
                </p>
              )}
            </div>
          ) : (
            <div className="bg-yellow-300 border-2 border-yellow-600 text-slate-950 rounded-3xl p-4 sm:p-5 shadow-lg space-y-3 warning-gentle-blink">
              <div className="space-y-1.5">
                <h4 className="font-heading font-black text-sm sm:text-base tracking-tight text-slate-950">
                  ⚠️ ANTES DE FICAR ONLINE, ATIVE TUDO:
                </h4>
                <div className="space-y-1 text-xs sm:text-sm font-extrabold text-slate-950 leading-snug">
                  <p>✅ 1. GPS LIGADO - Senão o passageiro não te acha!</p>
                  <p>✅ 2. SOM DE CHAMADA LIGADO - Senão você não ouve a chamada!</p>
                  <p>✅ 3. CLIQUE EM FICAR ONLINE - Senão nenhuma corrida chega pra você!</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const openedSettings = openAppLocationSettings();
                    if (openedSettings) {
                      setChecklistActionFeedback('Abrindo configurações de localização do celular...');
                    } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
                      setChecklistActionFeedback('Verificando GPS do celular...');
                      navigator.geolocation.getCurrentPosition(
                        () => {
                          setChecklistActionFeedback('GPS ligado e funcionando!');
                        },
                        () => {
                          setChecklistActionFeedback('Ative a localização nas configurações do celular.');
                        },
                        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
                      );
                    } else {
                      setChecklistActionFeedback('Ative a localização nas configurações do celular.');
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 active:scale-[0.98] text-white font-heading font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-all"
                >
                  <MapPin className="w-4 h-4 text-yellow-300 shrink-0" />
                  <span>ATIVAR GPS</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const res = await testIncomingCallRingtone(3000);
                    setIsLowVolumeWarning(res.lowVolume);
                    setChecklistActionFeedback(
                      res.lowVolume
                        ? '⚠️ Aumente o volume do celular para ouvir a chamada!'
                        : '🔊 Som de chamada tocando por 3 segundos!'
                    );
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-yellow-50 active:scale-[0.98] text-slate-950 border-2 border-slate-950 font-heading font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer transition-all"
                >
                  <span>🔊 TESTAR SOM</span>
                </button>
              </div>

              {checklistActionFeedback && (
                <p className="text-xs font-black text-slate-950 bg-yellow-100/90 border border-yellow-600/40 rounded-xl px-3 py-2">
                  {checklistActionFeedback}
                </p>
              )}
            </div>
          )}

          {/* Status & Online Toggle Card in White */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="relative">
                  {(currentDriver.avatar || currentUser?.avatar) ? (
                    <img
                      src={currentDriver.avatar || currentUser?.avatar}
                      alt={currentDriver.name}
                      className="w-16 h-16 rounded-full object-cover border-2 border-amber-500 shadow-md"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-800 border-2 border-amber-500 shadow-md flex flex-col items-center justify-center font-heading font-black">
                      <span className="text-xl leading-none">
                        {(currentDriver.name || 'M').trim().charAt(0).toUpperCase()}
                      </span>
                      <User className="w-3.5 h-3.5 opacity-75 mt-0.5" />
                    </div>
                  )}
                  <span
                    className={`absolute bottom-0 right-0 w-4 h-4 rounded-full border-2 border-white ${
                      isOnline ? 'bg-emerald-500 radar-pulse' : 'bg-slate-400'
                    }`}
                  />
                </div>
                <div>
                  <span className="text-[11px] font-mono font-black uppercase tracking-wider text-[#ff6a00] block mb-0.5">
                    {isMotoboy ? 'Painel do Motoboy Entregas' : 'Painel do Motorista'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                      {currentDriver.name}
                    </h3>
                    {!isCategoryConfigured ? (
                      <span className="bg-amber-100 text-amber-900 text-xs font-black px-2.5 py-0.5 rounded-md border border-amber-300 flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5" /> Escolha sua categoria
                      </span>
                    ) : (
                      <>
                        {currentDriver.category === 'economica' && (
                          <span className="bg-slate-100 text-slate-800 text-xs font-black px-2 py-0.5 rounded-md border border-slate-300 flex items-center gap-1">
                            <Car className="w-3.5 h-3.5 text-slate-600" /> Motorista Econômico
                          </span>
                        )}
                        {currentDriver.category === 'confort' && (
                          <span className="bg-[#ff6a00]/15 text-[#ff6a00] text-xs font-black px-2 py-0.5 rounded-md border border-[#ff6a00]/30 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" /> Motorista Confort
                          </span>
                        )}
                        {currentDriver.category === 'moto_entrega' && (
                          <span className="bg-amber-100 text-amber-900 text-xs font-black px-2 py-0.5 rounded-md border border-amber-200 flex items-center gap-1">
                            <Bike className="w-3.5 h-3.5" /> Motoboy Entregas {currentDriver.trunkType ? `(${currentDriver.trunkType})` : ''}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                  <p className="text-sm text-amber-700 font-mono font-bold">
                    {isCategoryConfigured
                      ? `${currentDriver.vehicleModel} ${currentDriver.vehicleYear ? `(${currentDriver.vehicleYear})` : ''} • ${currentDriver.vehiclePlate}`
                      : 'Categoria e veículo ainda não cadastrados'}
                  </p>
                  {(driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao) && (
                    <div className="mt-1.5 inline-flex items-center gap-2 flex-wrap bg-orange-50 border border-orange-300 rounded-xl px-2.5 py-1">
                      <span className="text-xs font-bold text-slate-800">
                        Seu código de indicação:{' '}
                        <strong className="font-mono font-black text-[#ff6a00] tracking-wider">
                          {driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const code = driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao || '';
                          if (!code) return;
                          try { navigator.clipboard.writeText(code); } catch {}
                          setCopiedDriverCode(true);
                          setTimeout(() => setCopiedDriverCode(false), 2500);
                        }}
                        className="px-2 py-0.5 rounded-lg bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-[11px] inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-all"
                      >
                        {copiedDriverCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedDriverCode ? 'Copiado!' : 'Copiar'}</span>
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className="text-sm text-slate-700 font-bold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                      {ratingStats.average.toFixed(1)} ★ ({ratingStats.totalReviews} avaliações)
                    </span>
                    <span className="text-xs text-slate-500 font-mono">
                      Login: {currentDriver.email}
                    </span>
                    {isCategoryConfigured && !isOnline && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isAppUserAdmin(currentUser)) {
                            onOpenAdminPanel?.();
                            return;
                          }
                          setIsEditingCategory(true);
                        }}
                        className="text-xs font-bold text-[#ff6a00] hover:underline cursor-pointer"
                      >
                        Trocar categoria
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Online Button (Bloqueado em cinza enquanto não escolher categoria ou aguarda ADM) */}
              {!isCategoryConfigured ? (
                <button
                  type="button"
                  onClick={() => {
                    if (isAppUserAdmin(currentUser)) {
                      onOpenAdminPanel?.();
                      return;
                    }
                    setIsEditingCategory(true);
                  }}
                  className="flex items-center gap-2 px-4 sm:px-5 py-3 rounded-2xl font-heading font-black text-xs sm:text-sm bg-[#ff6a00] hover:bg-[#e05e00] text-white border border-[#ff6a00] cursor-pointer shrink-0 shadow-md transition-all"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Completar cadastro para trabalhar</span>
                </button>
              ) : !isApprovedDriver ? (
                <button
                  type="button"
                  disabled={approvalStatus !== 'reprovado'}
                  onClick={approvalStatus === 'reprovado' ? toggleOnline : undefined}
                  className={`flex items-center gap-2 px-4 sm:px-5 py-3 rounded-2xl font-heading font-black text-xs sm:text-sm border-2 shrink-0 ${
                    approvalStatus === 'reprovado'
                      ? 'bg-rose-100 text-rose-800 border-rose-300 cursor-pointer'
                      : 'bg-slate-300 text-slate-500 border-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    {approvalStatus === 'reprovado'
                      ? 'Cadastro Reprovado'
                      : 'FICAR ONLINE'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={toggleOnline}
                  className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-heading font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 shrink-0 ${
                    isOnline
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500 ring-2 ring-emerald-300'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500'
                  }`}
                >
                  <Power className="w-4 h-4" />
                  <span>{isOnline ? 'ONLINE' : 'FICAR ONLINE'}</span>
                </button>
              )}
            </div>

            {onlineBlockNotice && (
              <div className="mt-4 bg-rose-50 border border-rose-300 text-rose-900 rounded-2xl p-3 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{onlineBlockNotice}</span>
              </div>
            )}

            {onlineSyncDiagnostic && (
              <div className={`mt-4 p-3.5 rounded-2xl text-xs font-mono font-bold border ${onlineSyncDiagnostic.synced ? 'bg-emerald-50 text-emerald-950 border-emerald-300' : 'bg-rose-50 text-rose-950 border-rose-300'}`}>
                <p className="font-black text-sm mb-1">{onlineSyncDiagnostic.statusText}</p>
                {!onlineSyncDiagnostic.synced && onlineSyncDiagnostic.error && (
                  <div className="mt-1 text-[11px] text-rose-900 bg-rose-100 p-2.5 rounded-xl whitespace-pre-wrap overflow-x-auto">
                    Erro Supabase completo: {typeof onlineSyncDiagnostic.error === 'string' ? onlineSyncDiagnostic.error : JSON.stringify(onlineSyncDiagnostic.error, null, 2)}
                  </div>
                )}
              </div>
            )}

            {/* MAPA DO CONDUTOR & RADAR QUANDO ONLINE */}
            {isOnline && !acceptedDriverRide && (
              <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-md space-y-3 mt-4">
                <div className="bg-emerald-600 text-white rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-xs sm:text-sm font-heading font-black">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-white radar-pulse shrink-0" />
                    <span>ONLINE • {conductorLabel} ativo em Indaiatuba</span>
                  </div>
                  <span className="font-mono bg-black/20 px-2.5 py-0.5 rounded-full text-[11px]">GPS Ativo</span>
                </div>

                <div className="relative w-full h-[320px] sm:h-[380px] rounded-2xl overflow-hidden border border-slate-200 shadow-inner">
                  <div ref={driverWaitingMapRef} className="w-full h-full z-10" />
                  <div className="absolute bottom-4 right-4 z-20 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (driverWaitingMapInstanceRef.current) {
                          driverWaitingMapInstanceRef.current.zoomIn();
                        }
                      }}
                      className="w-10 h-10 rounded-xl bg-white shadow-md border border-slate-300 text-slate-900 font-black text-lg flex items-center justify-center cursor-pointer hover:bg-slate-50 active:scale-95"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (driverWaitingMapInstanceRef.current) {
                          driverWaitingMapInstanceRef.current.zoomOut();
                        }
                      }}
                      className="w-10 h-10 rounded-xl bg-white shadow-md border border-slate-300 text-slate-900 font-black text-lg flex items-center justify-center cursor-pointer hover:bg-slate-50 active:scale-95"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (driverWaitingMapInstanceRef.current && driverCurrentLat && driverCurrentLng) {
                          driverWaitingMapInstanceRef.current.setView([driverCurrentLat, driverCurrentLng], 16, { animate: true });
                        }
                      }}
                      className="w-10 h-10 rounded-xl bg-amber-500 shadow-md border border-amber-600 text-slate-950 font-black flex items-center justify-center cursor-pointer hover:bg-amber-400 active:scale-95"
                      title="Centralizar no GPS"
                    >
                      📍
                    </button>
                  </div>
                </div>

                <div className="bg-slate-900 text-white rounded-2xl p-3.5 flex items-center justify-between gap-3 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shrink-0">
                      <span className="radar-pulse w-3 h-3 rounded-full bg-emerald-400 block"></span>
                    </div>
                    <div>
                      <h5 className="font-heading font-black text-xs uppercase tracking-wider text-white">Radar de Corridas Ativo</h5>
                      <p className="text-[11px] text-slate-300 font-bold">
                        {cloudSearchingRide ? '⚠️ Chamada recebida! Toque para aceitar.' : `Procurando chamadas de ${conductorLabel}...`}
                      </p>
                    </div>
                  </div>
                  {cloudSearchingRide && (
                    <button
                      type="button"
                      onClick={() => handleNewOrFoundRide(cloudSearchingRide)}
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl font-heading font-black text-xs shadow-md animate-bounce cursor-pointer shrink-0"
                    >
                      VER CHAMADA
                    </button>
                  )}
                </div>
              </div>
            )}

            {isOnline && (isLowVolumeWarning || !isAudioEnabled()) && (
              <div className="mt-4 bg-amber-50 border-2 border-amber-400 text-amber-950 rounded-2xl p-3.5 text-xs sm:text-sm font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <VolumeX className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>⚠️ Aumente o volume do celular para ouvir a chamada!</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    setAudioEnabled(true);
                    const res = await unlockDriverCallAudio(true);
                    playOnlineConfirmationBeep();
                    setIsLowVolumeWarning(res.lowVolume || res.blocked);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-heading font-black text-xs shrink-0 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>Ativar Som Agora</span>
                </button>
              </div>
            )}

            {!isApprovedDriver && !isEditingCategory && (
              <div
                className={`mt-4 rounded-2xl p-4 border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  approvalStatus === 'reprovado'
                    ? 'bg-rose-50 border-rose-300 text-rose-950'
                    : driverMissingCheck.isComplete
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Clock
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      approvalStatus === 'reprovado'
                        ? 'text-rose-600'
                        : driverMissingCheck.isComplete
                        ? 'text-emerald-600'
                        : 'text-amber-600'
                    }`}
                  />
                  <div className="space-y-1 text-xs sm:text-sm">
                    <strong className="font-heading font-black block uppercase tracking-wide">
                      {approvalStatus === 'reprovado'
                        ? 'Documento Reprovado pelo ADM'
                        : driverMissingCheck.isComplete
                        ? 'AGUARDANDO APROVAÇÃO'
                        : 'FALTANDO DOCUMENTOS • Aguardando Completar Cadastro'}
                    </strong>
                    <p className="font-semibold leading-snug">
                      {approvalStatus === 'reprovado'
                        ? currentDriver.rejectionReason ||
                          'Seu documento [CNH Frente] foi reprovado. Envie novamente.'
                        : driverMissingCheck.message}
                    </p>
                    {statusRefreshMessage && (
                      <p className="text-xs font-bold text-slate-800 pt-0.5">
                        {statusRefreshMessage}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isRefreshingStatus}
                    onClick={() => refreshDriverStatusFromSupabase(true)}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-heading font-black text-xs shrink-0 cursor-pointer flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingStatus ? 'animate-spin' : ''}`} />
                    <span>{isRefreshingStatus ? 'Atualizando...' : 'Atualizar status'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isAppUserAdmin(currentUser)) {
                        onOpenAdminPanel?.();
                        return;
                      }
                      setIsEditingCategory(true);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-heading font-black text-xs shrink-0 cursor-pointer"
                  >
                    {approvalStatus === 'reprovado'
                      ? 'Reenviar Documentos'
                      : driverMissingCheck.isComplete
                      ? 'Editar Documentos'
                      : 'Completar Cadastro'}
                  </button>
                </div>
              </div>
            )}
          </div>
          </>
          )}

          {/* TELA OBRIGATÓRIA DE ESCOLHA DE CATEGORIA ANTES DE FICAR ONLINE (NUNCA PARA ADM) */}
          {!isAppUserAdmin(currentUser) && (!isCategoryConfigured || isEditingCategory) && (
            <DriverWorkSelectionView
              currentUser={
                currentUser || {
                  id: currentDriver.id,
                  name: currentDriver.name,
                  email: currentDriver.email,
                  phone: currentDriver.phone,
                  role:
                    currentDriver.category === 'moto_entrega'
                      ? 'motoboy'
                      : 'driver',
                  avatar: currentDriver.avatar,
                  rating: currentDriver.rating,
                  driverData: currentDriver,
                }
              }
              isMandatorySetup={!isCategoryConfigured}
              hideCurrentModality={isEditingCategory}
              hideLockedOnlineButton={!isCategoryConfigured}
              onOpenPrivacyPage={onOpenPrivacyPage}
              onNotifyRaceMessage={onTriggerToast}
              onBackToRides={isEditingCategory ? () => setIsEditingCategory(false) : undefined}
              onCompleteDriverRegister={(updatedDriver) => {
                const approved = updatedDriver.approvalStatus === 'aprovado';
                onUpdateDriver(updatedDriver);
                setIsOnline(approved && updatedDriver.status === 'online');
                setIsEditingCategory(false);
                if (onTriggerToast) {
                  onTriggerToast(
                    approved ? 'RACE • Modalidade Atualizada' : 'RACE • Cadastro Completo',
                    approved
                      ? 'Sua modalidade e dados do veículo foram salvos no Supabase. - Equipe RACE'
                      : 'Cadastro completo! AGUARDANDO APROVAÇÃO! - Equipe RACE',
                    'system'
                  );
                }
              }}
            />
          )}

          {/* Navegação entre as 5 Seções do Dashboard do Condutor (apenas no modo completo) */}
          {isCategoryConfigured && !isEditingCategory && (
            <>
          {portalMode === 'options' && (
            <div className="bg-white border-2 border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-mono font-black uppercase tracking-wider text-[#ff6a00] block">
                    Modalidade Atual
                  </span>
                  <h4 className="font-heading font-black text-slate-950 text-lg mt-0.5">
                    {currentDriver.category === 'confort'
                      ? 'Motorista Confort'
                      : currentDriver.category === 'moto_entrega'
                      ? 'Motoboy Entregas'
                      : 'Motorista Econômico'}
                  </h4>
                  <p className="text-xs sm:text-sm font-mono font-bold text-slate-600 mt-1">
                    {currentDriver.vehicleModel} {currentDriver.vehicleYear ? `(${currentDriver.vehicleYear})` : ''} • {currentDriver.vehiclePlate}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-heading font-black border shrink-0 ${
                    isOnline
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-slate-100 text-slate-700 border-slate-300'
                  }`}
                >
                  {isOnline ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>
              {!isOnline ? (
                <button
                  type="button"
                  onClick={() => {
                    if (isAppUserAdmin(currentUser)) {
                      onOpenAdminPanel?.();
                      return;
                    }
                    setIsEditingCategory(true);
                  }}
                  className="w-full py-3.5 px-4 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white font-heading font-black text-sm uppercase tracking-wider cursor-pointer active:scale-[0.99] transition-all"
                >
                  Trocar modalidade / veículo
                </button>
              ) : (
                <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
                  Para trocar de modalidade, fique OFFLINE primeiro clicando no botão acima.
                </p>
              )}
            </div>
          )}

          {portalMode === 'full' && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={() => setDashboardSection('corridas')}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                dashboardSection === 'corridas'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
              }`}
            >
              <Car className="w-4 h-4 shrink-0" />
              <span>Minhas corridas</span>
            </button>
            <button
              type="button"
              onClick={() => setDashboardSection('ganhos')}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                dashboardSection === 'ganhos'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
              }`}
            >
              <Wallet className="w-4 h-4 shrink-0" />
              <span>Meu Saldo</span>
            </button>
            <button
              type="button"
              onClick={() => setDashboardSection('indicar')}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                dashboardSection === 'indicar'
                  ? 'bg-[#ff6a00] text-white shadow-sm'
                  : 'text-orange-700 hover:text-orange-950 hover:bg-orange-50'
              }`}
            >
              <Gift className="w-4 h-4 shrink-0" />
              <span>Indicar e Ganhar</span>
            </button>
            <button
              type="button"
              onClick={() => setDashboardSection('assinatura')}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                dashboardSection === 'assinatura'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
              }`}
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span>Repasses</span>
            </button>
            <button
              type="button"
              onClick={() => setDashboardSection('perfil')}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 col-span-2 sm:col-span-1 ${
                dashboardSection === 'perfil'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>Meu perfil</span>
            </button>
          </div>
          )}

          {/* SEÇÃO 1: MINHAS CORRIDAS */}
          {(portalMode === 'calls' || (portalMode === 'full' && dashboardSection === 'corridas')) && (
            <div className="space-y-4">
              {/* Active Radar & Simulated Incoming Ride */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-4 shadow-md">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <h4 className="font-heading font-black text-slate-950 text-sm sm:text-base uppercase tracking-wider flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-amber-500 radar-pulse" />
                    <span>Radar de Chamados Próximos (Indaiatuba)</span>
                  </h4>
                  <span className="text-xs text-slate-600 font-mono font-bold">GPS Otimizado</span>
                </div>

                {isOnline ? (
                  (acceptedDriverRide || openIncomingRide) ? (
                    (() => {
                      const incomingRideSnapshot: Ride = (acceptedDriverRide || openIncomingRide)!;
                      const isAcceptedCall = Boolean(acceptedDriverRide);
                      const isMotoSnapshot = normalizeRideCategory(incomingRideSnapshot.category) === 'moto_entrega' || isMotoboy;
                      const clientTerm = isMotoSnapshot ? 'Cliente' : 'Passageiro';
                      const pickupTerm = isMotoSnapshot ? 'Coleta' : 'Embarque';
                      const destTerm = isMotoSnapshot ? 'Entrega' : 'Destino';
                      const incomingPassengerAvatar = isAcceptedCall ? (incomingRideSnapshot.passengerAvatar || '') : '';
                      const incomingPassengerName = isAcceptedCall ? (incomingRideSnapshot.passengerName || clientTerm) : `${clientTerm} RACE`;
                      const incomingPassengerPhone = isAcceptedCall ? (incomingRideSnapshot.passengerPhone || '') : '';
                      const incomingPickupAddress = incomingRideSnapshot.pickup?.address || '';
                      const incomingDestAddress = incomingRideSnapshot.destination?.address || '';
                      const incomingPrice = incomingRideSnapshot.price || 0;
                      const incomingGrossFare = incomingRideSnapshot.originalPrice ?? incomingPrice;
                      const incomingSplit = calculateRideSplitForDriver(incomingGrossFare, currentDriver, incomingRideSnapshot.createdAt);
                      const incomingDriverEarns = incomingSplit.driverEarnings;
                      const isCashCall = isCashPaymentMethod(incomingRideSnapshot.paymentMethod);
                      const callPaymentLabel = formatPaymentMethodUpper(incomingRideSnapshot.paymentMethod);
                      const wazeTargetUrl = `https://waze.com/ul?ll=${incomingRideSnapshot.pickup?.lat || -23.0902},${incomingRideSnapshot.pickup?.lng || -47.2182}&navigate=yes`;

                      return (
                        <div className="bg-gradient-to-b from-white via-slate-50 to-slate-100 p-4 sm:p-5 rounded-3xl border-2 border-[#ff6a00] shadow-xl space-y-4 relative">
                          {/* Banner Destacado para Dinheiro */}
                          {isCashCall && (
                            <div className="bg-emerald-600 text-white border-2 border-emerald-400 rounded-2xl p-3.5 text-center shadow-lg space-y-0.5">
                              <div className="text-base sm:text-xl font-heading font-black uppercase tracking-wider">
                                PAGAMENTO EM DINHEIRO • VOCÊ RECEBE: {formatBRL(incomingDriverEarns)}
                              </div>
                              <p className="text-xs sm:text-sm font-extrabold text-emerald-50">
                                Confirme o recebimento em espécie no final
                              </p>
                            </div>
                          )}

                          {/* Header da Chamada com Cancelar pequeno discreto no canto */}
                          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                            <div className="flex items-center gap-2.5">
                              <span className="w-3 h-3 rounded-full bg-emerald-500 radar-pulse shrink-0" />
                              <div>
                                <span className="bg-emerald-600 text-white font-heading font-black text-xs px-3 py-1 rounded-full uppercase tracking-wider shadow-sm">
                                  {isAcceptedCall
                                    ? isMotoSnapshot ? 'Entrega Aceita! ' : 'Corrida Aceita! '
                                    : isMotoSnapshot ? 'Nova entrega! ' : 'Nova corrida! '}
                                  VOCÊ RECEBE ({callPaymentLabel}): {formatBRL(incomingDriverEarns)}
                                </span>
                                <p className="text-xs text-slate-600 font-mono font-bold mt-0.5">
                                  PAGAMENTO: {callPaymentLabel} • Tempo real
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 self-end sm:self-auto">
                              <div className="text-right space-y-0.5">
                                <span className="text-[11px] font-heading font-black uppercase text-emerald-700 block">
                                  VOCÊ RECEBE:
                                </span>
                                <span className="text-xl sm:text-2xl font-heading font-black text-[#ff6a00] block">
                                  {formatBRL(incomingDriverEarns)}
                                </span>
                              </div>
                              {isAcceptedCall && (
                                <button
                                  type="button"
                                  onClick={() => setIsPortalCancelConfirmOpen(true)}
                                  className="text-xs font-bold text-rose-600 hover:bg-rose-50 px-2.5 py-1 rounded-lg cursor-pointer shrink-0"
                                >
                                  Cancelar
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Card do Cliente + Condutor */}
                          <div className="bg-white rounded-2xl p-3.5 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="relative shrink-0">
                                {incomingPassengerAvatar ? (
                                  <img
                                    src={incomingPassengerAvatar}
                                    alt={incomingPassengerName}
                                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-emerald-500 shadow-md"
                                  />
                                ) : (
                                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-emerald-100 text-emerald-800 flex flex-col items-center justify-center font-heading font-black border-2 border-emerald-500 shadow-md">
                                    {isAcceptedCall ? (
                                      <span className="text-xl leading-none">
                                        {incomingPassengerName.trim().charAt(0).toUpperCase()}
                                      </span>
                                    ) : null}
                                    <User className="w-5 h-5 opacity-80" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <span className="text-[10px] font-mono font-bold text-emerald-700 uppercase tracking-wider block">
                                  {isAcceptedCall ? `${clientTerm} da ${isMotoSnapshot ? 'Entrega' : 'Corrida'}` : 'Chamado na Região'}
                                </span>
                                <h5 className="font-heading font-black text-slate-950 text-base sm:text-lg truncate">
                                  {incomingPassengerName}
                                </h5>
                                {isAcceptedCall && incomingPassengerPhone ? (
                                  <p className="text-xs text-slate-600 font-mono mt-0.5">
                                    Contato: <span className="font-bold text-slate-900">{incomingPassengerPhone}</span>
                                  </p>
                                ) : !isAcceptedCall ? (
                                  <p className="text-xs text-slate-500 font-mono mt-0.5">
                                    Dados completos liberados ao aceitar
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-2.5">
                              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-3 py-1.5">
                                {(currentDriver.avatar || currentUser?.avatar) ? (
                                  <img
                                    src={currentDriver.avatar || currentUser?.avatar}
                                    alt={currentDriver.name}
                                    className="w-10 h-10 rounded-full object-cover border-2 border-[#ff6a00] shrink-0"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 border-2 border-[#ff6a00] shrink-0 flex items-center justify-center font-heading font-black text-base">
                                    {(currentDriver.name || 'M').trim().charAt(0).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <span className="text-[11px] font-heading font-black text-slate-900 block truncate max-w-[130px]">
                                    {currentDriver.name}
                                  </span>
                                  <span className="text-[11px] font-mono font-bold text-[#ff6a00] block">
                                    {currentDriver.vehiclePlate || conductorLabel}
                                  </span>
                                </div>
                              </div>

                              {isAcceptedCall && incomingPassengerPhone && (
                                <a
                                  href={`https://wa.me/55${incomingPassengerPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                                    `Olá ${incomingPassengerName}! Sou seu ${conductorLabel.toLowerCase()} da RACE e estou a caminho!`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-2xl border border-emerald-300 shadow-sm transition-all active:scale-95 shrink-0"
                                  title={`Ligar ou conversar no WhatsApp com o ${clientTerm.toLowerCase()}`}
                                >
                                  <Phone className="w-5 h-5" />
                                </a>
                              )}
                            </div>
                          </div>

                          {/* Endereço completo de Coleta e Entrega (sem cortar) */}
                          <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-3 shadow-xs">
                            <div className="flex items-start gap-3">
                              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-300 shadow-xs">
                                <MapPin className="w-4 h-4 text-emerald-600" />
                              </div>
                              <div className="space-y-0.5 min-w-0 flex-1">
                                <span className="text-[11px] font-mono font-bold uppercase text-emerald-800 tracking-wider block">
                                  {pickupTerm} (endereço completo):
                                </span>
                                <p className="font-heading font-bold text-slate-900 text-sm sm:text-base leading-snug whitespace-normal break-words">
                                  {incomingPickupAddress}
                                </p>
                              </div>
                            </div>

                            <div className="border-t border-dashed border-slate-200 my-1 ml-11" />

                            <div className="flex items-start gap-3">
                              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5 border border-amber-300 shadow-xs">
                                <Navigation className="w-4 h-4 text-[#ff6a00]" />
                              </div>
                              <div className="space-y-0.5 min-w-0 flex-1">
                                <span className="text-[11px] font-mono font-bold uppercase text-amber-800 tracking-wider block">
                                  {destTerm} (endereço completo):
                                </span>
                                <p className="font-heading font-bold text-slate-900 text-sm sm:text-base leading-snug whitespace-normal break-words">
                                  {incomingDestAddress}
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Detalhes obrigatórios da modalidade */}
                          {incomingRideSnapshot.modalityDetails && (
                            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 text-xs sm:text-sm text-slate-900 space-y-1.5 shadow-xs">
                              <span className="text-[11px] font-mono font-black uppercase text-amber-900 block">
                                {isMotoSnapshot ? 'Detalhes da Entrega' : 'Requisitos Confirmados'}
                              </span>
                              {normalizeRideCategory(incomingRideSnapshot.category) === 'moto_entrega' ? (
                                <div className="space-y-1 font-medium">
                                  <p>
                                    <strong>O que vai entregar:</strong> {incomingRideSnapshot.modalityDetails.deliveryDescription}
                                  </p>
                                  <p>
                                    <strong>Peso aproximado:</strong> {incomingRideSnapshot.modalityDetails.deliveryWeight}
                                  </p>
                                  <p>
                                    <strong>Quem recebe:</strong> {incomingRideSnapshot.modalityDetails.recipientName}
                                    {isAcceptedCall && incomingRideSnapshot.modalityDetails.recipientPhone
                                      ? ` (${incomingRideSnapshot.modalityDetails.recipientPhone})`
                                      : ' (contato liberado após aceitar)'}
                                  </p>
                                  <p>
                                    <strong>Quem paga:</strong>{' '}
                                    {incomingRideSnapshot.modalityDetails.whoPays === 'destinatario' ? 'Quem recebe' : 'Quem envia'}
                                  </p>
                                </div>
                              ) : incomingRideSnapshot.modalityDetails.passengerCount ? (
                                <p className="font-bold text-slate-900">
                                  • Quantidade de passageiros: {incomingRideSnapshot.modalityDetails.passengerCount}{' '}
                                  {incomingRideSnapshot.modalityDetails.passengerCount === 1 ? 'passageiro' : 'passageiros'}
                                </p>
                              ) : null}
                            </div>
                          )}

                          {acceptedRideNotice && (
                            <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 p-3.5 rounded-xl font-bold text-sm flex items-center justify-between animate-fade-in flex-wrap gap-2">
                              <div className="flex items-center gap-2">
                                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                                <span>{acceptedRideNotice}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => setIsDriverGpsOpen(true)}
                                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-heading font-black cursor-pointer flex items-center gap-1 shadow-xs"
                                >
                                  <Navigation className="w-3.5 h-3.5" />
                                  <span>Abrir GPS / CHEGUEI</span>
                                </button>
                                <button
                                  onClick={() => setAcceptedRideNotice(null)}
                                  className="text-xs text-emerald-700 hover:text-emerald-900 font-bold ml-1 cursor-pointer"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="flex flex-col sm:flex-row items-center gap-2.5 pt-1">
                            {isAcceptedCall ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setIsDriverGpsOpen(true)}
                                  className="w-full sm:flex-1 min-h-[54px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-400 text-white font-heading font-black py-3.5 rounded-2xl text-base transition-all cursor-pointer shadow-lg active:scale-95 flex items-center justify-center gap-2 uppercase tracking-wider"
                                >
                                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                                  <span>ABRIR MAPA E CHEGUEI</span>
                                </button>
                                <a
                                  href={wazeTargetUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-full sm:w-auto min-h-[54px] px-5 py-3.5 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-2xl text-sm font-heading font-black flex items-center justify-center gap-2 shadow-md uppercase"
                                >
                                  <Navigation className="w-4 h-4" />
                                  <span>ABRIR NO WAZE</span>
                                </a>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => acceptIncomingRideHandler(incomingRideSnapshot)}
                                  className="w-full sm:flex-1 min-h-[56px] bg-emerald-600 hover:bg-emerald-500 border-2 border-emerald-400 text-white font-heading font-black py-3.5 rounded-2xl text-base sm:text-lg transition-all cursor-pointer shadow-xl active:scale-95 text-center flex items-center justify-center gap-2 uppercase tracking-wider"
                                >
                                  <CheckCircle2 className="w-6 h-6 shrink-0" />
                                  <span>
                                    {isCashCall
                                      ? `Aceitar (VOCÊ RECEBE: ${formatBRL(incomingDriverEarns)} • DINHEIRO)`
                                      : `Aceitar (VOCÊ RECEBE: ${formatBRL(incomingDriverEarns)})`}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => rejectIncomingRideHandler(incomingRideSnapshot)}
                                  className="w-full sm:w-auto min-h-[56px] px-5 py-3.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-2xl text-sm font-heading font-black cursor-pointer flex items-center justify-center gap-2"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span>Recusar</span>
                                </button>
                              </>
                            )}
                          </div>

                          {isPortalCancelConfirmOpen && isAcceptedCall && (
                            <div className="fixed inset-0 z-[1600] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
                              <div className="w-full max-w-sm bg-white text-slate-950 rounded-3xl border border-slate-200 p-5 shadow-2xl space-y-4">
                                <h4 className="font-heading font-black text-base text-slate-950">
                                  {isMotoSnapshot ? 'Cancelar entrega?' : 'Cancelar corrida?'}
                                </h4>
                                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                                  Tem certeza que deseja cancelar este atendimento?
                                </p>
                                <div className="grid grid-cols-2 gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setIsPortalCancelConfirmOpen(false)}
                                    className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-heading font-bold text-xs cursor-pointer"
                                  >
                                    Voltar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsPortalCancelConfirmOpen(false);
                                      if (incomingRideSnapshot.id) {
                                        updateCorridaStatusSupabase(incomingRideSnapshot.id, 'cancelada').catch(() => {});
                                      }
                                      setAcceptedDriverRide(null);
                                      setIsDriverGpsOpen(false);
                                      setAcceptedRideNotice('Atendimento cancelado.');
                                    }}
                                    className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-heading font-black text-xs cursor-pointer"
                                  >
                                    Sim, cancelar
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-2">
                      {isMotoboy ? (
                        <Bike className="w-10 h-10 text-emerald-600 mx-auto" />
                      ) : (
                        <Car className="w-10 h-10 text-emerald-600 mx-auto" />
                      )}
                      <p className="text-sm font-heading font-black text-slate-800">
                        {isMotoboy ? 'Nenhuma entrega ainda' : 'Nenhuma corrida ainda'}
                      </p>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        Você está ONLINE e pronto para atender. Assim que um {isMotoboy ? 'cliente' : 'passageiro'} confirmar no Supabase, o chamado aparecerá aqui.
                      </p>
                    </div>
                  )
                ) : !isApprovedDriver ? (
                  <div className="text-center py-8 text-amber-900 bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm space-y-1">
                    <p className="font-heading font-black uppercase">
                      {approvalStatus === 'reprovado'
                        ? 'Cadastro Reprovado pelo ADM'
                        : 'Aguardando Aprovação do Administrador'}
                    </p>
                    <p className="text-xs font-medium text-amber-800">
                      Seu radar de chamados será liberado assim que o ADM conferir sua CNH (frente e verso), CRLV e dados do veículo.
                    </p>
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-600 text-sm">
                    <p>Você está atualmente <strong className="text-rose-600">OFFLINE</strong>.</p>
                    <p className="mt-1 text-slate-500 font-medium">
                      Clique em "Ficar Online" no topo para receber novas corridas.
                    </p>
                  </div>
                )}
              </div>

              {/* Lista isolada de corridas deste condutor */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <h4 className="font-heading font-black text-slate-950 text-base">
                      Minhas Corridas Atendidas
                    </h4>
                    <p className="text-xs text-slate-500">
                      Total registrado: {currentDriver.totalRides} corridas • Repasse via PIX toda sexta-feira
                    </p>
                  </div>
                  <span className="text-xs bg-amber-100 text-amber-900 font-bold px-2.5 py-1 rounded-full border border-amber-300">
                    Histórico Pessoal
                  </span>
                </div>

                {rides.filter((r) => (currentDriver.id && r.driver?.id === currentDriver.id) || (currentDriver.email && r.driver?.email?.toLowerCase() === currentDriver.email.toLowerCase())).length === 0 ? (
                  <div className="text-center py-8 bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-6">
                    <Car className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-700">Nenhuma corrida finalizada ainda</p>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                      Suas corridas atendidas aparecerão exclusivamente aqui, com pagamento toda sexta-feira via PIX.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {rides
                      .filter((r) => (currentDriver.id && r.driver?.id === currentDriver.id) || (currentDriver.email && r.driver?.email?.toLowerCase() === currentDriver.email.toLowerCase()))
                      .map((ride) => {
                        const st = String(ride.status || '').toLowerCase().trim();
                        const isCancelled = st === 'cancelled' || st === 'cancelada' || st === 'expirada';
                        const isFinalized = st === 'completed' || st === 'finalizada';
                        const rSplit = calculateRideSplitForDriver(ride.originalPrice ?? ride.price, currentDriver, ride.createdAt);
                        const driverEarns = isCancelled ? 0 : rSplit.driverEarnings;
                        const ridePayLabel = formatPaymentMethodUpper(ride.paymentMethod);
                        return (
                          <div key={ride.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-mono font-bold text-slate-500">#{ride.id}</span>
                                <span className={`text-xs font-black px-2 py-0.5 rounded ${
                                  isCancelled
                                    ? 'bg-rose-100 text-rose-800'
                                    : isFinalized
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-900'
                                }`}>
                                  {isCancelled ? 'Cancelada' : isFinalized ? 'Finalizada' : 'Em andamento'}
                                </span>
                                <span className={`text-[10px] font-heading font-black px-2 py-0.5 rounded border ${
                                  ridePayLabel === 'DINHEIRO'
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : ridePayLabel === 'NÃO INFORMADO'
                                    ? 'bg-slate-200 text-slate-700 border-slate-300'
                                    : 'bg-blue-100 text-blue-900 border-blue-300'
                                }`}>
                                  {ridePayLabel}
                                </span>
                              </div>
                              <p className="text-sm font-bold text-slate-900">{ride.pickup.address} → {ride.destination.address}</p>
                              <p className="text-xs text-slate-500">
                                {ride.category === 'moto_entrega' ? 'Cliente' : 'Passageiro'}: {ride.passengerName || (ride.category === 'moto_entrega' ? 'Cliente' : 'Passageiro')} • {ride.distanceKm} km
                              </p>
                            </div>
                            <div className="text-right shrink-0 space-y-0.5">
                              <span className={`text-[10px] font-heading font-black uppercase block ${
                                isCancelled ? 'text-rose-700' : 'text-emerald-700'
                              }`}>
                                {isCancelled ? 'Sem ganho - cancelada' : 'VOCÊ RECEBE:'}
                              </span>
                              <span className={`text-base font-heading font-black block ${
                                isCancelled ? 'text-rose-700' : 'text-emerald-700'
                              }`}>
                                {formatBRL(driverEarns)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SEÇÃO 2: MEU SALDO (CARTEIRA DO MOTORISTA) */}
          {portalMode === 'full' && dashboardSection === 'ganhos' && (() => {
            const summary = calculateWalletSummary(currentDriver);
            const totalReferralBonusesValue = referralBonuses.reduce(
              (acc, b) => acc + Number(b.valor || REFERRAL_BONUS_AMOUNT),
              0
            );
            const ownDriverRides = rides.filter((r) => {
              if (!isFinalizedRideStatus(r.status)) return false;
              return (
                (currentDriver.id && r.driver?.id === currentDriver.id) ||
                (currentDriver.email && r.driver?.email?.toLowerCase() === currentDriver.email.toLowerCase())
              );
            });
            const paidCashCommissionRideIds = extractPaidCashCommissionRideIds(driverAllPayments, ownDriverRides);
            const unpaidCashRides = ownDriverRides.filter(
              (r) => isCashPaymentMethod(r.paymentMethod) && !paidCashCommissionRideIds.has(String(r.id))
            );
            const cashCommissionOwed15 = Number(
              unpaidCashRides.reduce((acc, r) => acc + getRideCashSplit(r).commission15, 0).toFixed(2)
            );
            const cashFridayInfo = getNextFridaySettlementInfo(unpaidCashRides);
            const totalPaidWithdrawals = Number(
              driverWithdrawals
                .filter((w) => w.status === 'paid')
                .reduce((acc, w) => acc + Number(w.netAmount || 0), 0)
                .toFixed(2)
            );
            const pixCardPendingGross = Number(
              ownDriverRides
                .filter((r) => isDigitalPixOrCardPaymentMethod(r.paymentMethod) && !r.repassado)
                .reduce((acc, r) => acc + getRideCashSplit(r).driverNet85, 0)
                .toFixed(2)
            );
            const pixCardPayoutAvailable = Number(
              Math.max(0, pixCardPendingGross - totalPaidWithdrawals).toFixed(2)
            );
            const cashDiscountOnFridayPayout = Number(
              Math.min(pixCardPayoutAvailable, cashCommissionOwed15).toFixed(2)
            );
            const finalFridayPixPayout = Number(
              Math.max(0, pixCardPayoutAvailable - cashCommissionOwed15).toFixed(2)
            );
            const remainingCashCommissionToPay = Number(
              Math.max(0, cashCommissionOwed15 - pixCardPayoutAvailable).toFixed(2)
            );

            return (
              <div className="space-y-4">
                {/* 1. Card Grande "Meu Saldo" */}
                <div className="bg-gradient-to-br from-[#111111] via-[#1a1a1a] to-[#0d0d0d] text-white border-2 border-[#ff6a00] rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[#ff6a00]/20 text-[#ff6a00] flex items-center justify-center border border-[#ff6a00]/40">
                        <Wallet className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider block">
                          Carteira do {conductorLabel}
                        </span>
                        <h3 className="font-heading font-black text-white text-lg">Meu Saldo</h3>
                      </div>
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-zinc-400 font-medium block">Saldo Disponível:</span>
                    <div className="text-4xl sm:text-5xl font-heading font-black text-[#ff6a00] mt-1 tracking-tight">
                      {formatBRL(summary.gross)}
                    </div>
                    <p className="mt-2 text-xs text-zinc-400 font-medium">
                      Pagamento toda sexta via PIX
                    </p>
                  </div>

                  {/* Resumo de Ganhos */}
                  <div className="bg-zinc-900/90 border border-zinc-700/80 rounded-2xl p-4 space-y-2">
                    <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider block">
                      Resumo de Ganhos • Pagamento toda sexta via PIX
                    </span>
                    <div className="grid grid-cols-1 gap-3 pt-1">
                      <div className="p-3 bg-black/40 rounded-xl border border-zinc-800 flex items-center justify-between">
                        <span className="text-xs text-zinc-400 uppercase font-bold">
                          Seu Ganho Líquido
                        </span>
                        <span className="text-lg sm:text-xl font-heading font-black text-emerald-400">{formatBRL(summary.gross)}</span>
                      </div>
                    </div>
                  </div>

                  {/* COMISSÃO A PAGAR PARA A RACE (15% EM DINHEIRO) */}
                  <div className="bg-amber-950/40 border border-amber-500/60 rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2 border-b border-amber-500/30 pb-2.5">
                      <div>
                        <span className="text-xs font-heading font-black uppercase text-amber-300 block">
                          Comissão a pagar para a RACE
                        </span>
                        <p className="text-[11px] text-zinc-300 mt-0.5">
                          15% das corridas em dinheiro • Semana fecha quinta 23:59, acerto sexta ({cashFridayInfo.settlementFridayLabel})
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-heading font-black px-2 py-1 rounded-lg border shrink-0 ${
                          cashCommissionOwed15 > 0
                            ? 'bg-rose-500/20 text-rose-200 border-rose-400/50'
                            : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                        }`}
                      >
                        {cashCommissionOwed15 > 0 ? 'PENDENTE' : 'EM DIA'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="bg-black/40 border border-amber-500/30 rounded-xl p-3">
                        <span className="text-[10px] font-bold uppercase text-zinc-400 block">
                          Total 15% em dinheiro
                        </span>
                        <span className="text-lg font-heading font-black text-rose-400 block mt-0.5">
                          {formatBRL(cashCommissionOwed15)}
                        </span>
                      </div>
                      <div className="bg-black/40 border border-amber-500/30 rounded-xl p-3">
                        <span className="text-[10px] font-bold uppercase text-zinc-400 block">
                          Corridas em dinheiro
                        </span>
                        <span className="text-lg font-heading font-black text-white block mt-0.5">
                          {unpaidCashRides.length} {unpaidCashRides.length === 1 ? 'corrida' : 'corridas'}
                        </span>
                      </div>
                      <div className="bg-black/40 border border-amber-500/30 rounded-xl p-3">
                        <span className="text-[10px] font-bold uppercase text-zinc-400 block">
                          Vencimento sexta
                        </span>
                        <span className="text-base font-heading font-black text-amber-300 block mt-0.5">
                          {cashFridayInfo.settlementFridayLabel}
                        </span>
                      </div>
                    </div>

                    {pixCardPayoutAvailable > 0 && (
                      <div className="bg-black/50 border border-emerald-500/40 rounded-xl p-3 space-y-1.5 text-xs">
                        <p className="font-heading font-black uppercase text-[11px] text-emerald-300">
                          Desconto automático no repasse Pix/Cartão de sexta
                        </p>
                        <div className="flex items-center justify-between text-zinc-300">
                          <span>Repasse Pix/Cartão a receber (85%):</span>
                          <span className="font-mono font-bold text-white">{formatBRL(pixCardPayoutAvailable)}</span>
                        </div>
                        {cashDiscountOnFridayPayout > 0 && (
                          <div className="flex items-center justify-between text-rose-300">
                            <span>(-) Comissão 15% em dinheiro devida:</span>
                            <span className="font-mono font-bold">-{formatBRL(cashDiscountOnFridayPayout)}</span>
                          </div>
                        )}
                        <div className="flex items-center justify-between border-t border-zinc-700 pt-1.5 font-heading font-black text-emerald-400">
                          <span>(=) Repasse final na sexta:</span>
                          <span className="font-mono text-sm">{formatBRL(finalFridayPixPayout)}</span>
                        </div>
                        {remainingCashCommissionToPay > 0 && (
                          <div className="flex items-center justify-between text-rose-300 font-bold pt-0.5">
                            <span>Restante a pagar para a RACE:</span>
                            <span className="font-mono">{formatBRL(remainingCashCommissionToPay)}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {unpaidCashRides.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-heading font-black uppercase text-amber-300 block">
                          Corridas em dinheiro da semana
                        </span>
                        <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                          {unpaidCashRides.map((cr) => {
                            const split = getRideCashSplit(cr);
                            const dt = cr.createdAt
                              ? new Date(cr.createdAt).toLocaleString('pt-BR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : '';
                            return (
                              <div
                                key={`cash-drv-${cr.id}`}
                                className="bg-black/40 border border-zinc-800 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-bold text-white truncate">
                                    {cr.passengerName || 'Cliente'} • {cr.destination?.address || cr.pickup?.address || 'Entrega/Corrida'}
                                  </p>
                                  <p className="text-[11px] text-zinc-400">
                                    {dt ? `${dt} • ` : ''}Total: {formatBRL(split.total)}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="text-[10px] font-bold uppercase text-rose-300 block">15% RACE</span>
                                  <span className="font-mono font-black text-rose-400">{formatBRL(split.commission15)}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bônus de Indicação Recebidos */}
                  {referralBonuses.length > 0 && (
                    <div className="bg-emerald-950/50 border border-emerald-500/60 rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-heading font-black text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                          <Gift className="w-4 h-4 text-[#ff6a00]" />
                          <span>Bônus de Indicação ({referralBonuses.length})</span>
                        </span>
                        <span className="text-xs font-mono font-black text-emerald-300">
                          +{formatBRL(totalReferralBonusesValue)}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {referralBonuses.map((bonus, idx) => {
                          const meta = parseReferralBonusMeta(bonus.comprovante_url, bonus.chave_pix, bonus.valor);
                          return (
                            <div
                              key={bonus.id || `bonus-${idx}`}
                              className="p-3 rounded-xl bg-black/40 border border-emerald-500/40 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="font-bold text-emerald-200">
                                {meta.indicatedRole === 'passenger'
                                  ? formatPassengerReferralBonusMessage(meta.indicatedName)
                                  : formatReferralBonusMessage(meta.indicatedName)}
                              </span>
                              <span className="font-mono font-black text-emerald-400 shrink-0">
                                +{formatBRL(Number(bonus.valor || (meta.indicatedRole === 'passenger' ? PASSENGER_REFERRAL_BONUS_AMOUNT : REFERRAL_BONUS_AMOUNT)))}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Feedback de Sucesso */}
                  {withdrawalSuccessMessage && (
                    <div className="bg-emerald-950/70 border border-emerald-500/80 rounded-2xl p-4 text-emerald-200 text-sm font-bold flex items-center gap-2.5 animate-fade-in">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      <span>{withdrawalSuccessMessage}</span>
                    </div>
                  )}

                  {/* Feedback de Erro */}
                  {withdrawalErrorMessage && (
                    <div className="bg-rose-950/70 border border-rose-500/80 rounded-2xl p-4 text-rose-200 text-sm font-bold flex items-center gap-2.5 animate-fade-in">
                      <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                      <span>{withdrawalErrorMessage}</span>
                    </div>
                  )}

                  {/* 3. Área de Saque */}
                  <div className="pt-2 border-t border-zinc-800 space-y-3">
                    <div>
                      <label className="text-xs font-bold text-zinc-300 block mb-1">
                        Sua Chave PIX para receber o Saque ({formatBRL(summary.net)}):
                      </label>
                      <input
                        type="text"
                        value={walletPixKey}
                        onChange={(e) => setWalletPixKey(e.target.value)}
                        placeholder="Informe seu CPF, Celular, E-mail ou Chave Aleatória"
                        className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-3 text-sm font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-[#ff6a00]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRequestWithdrawalAction(summary)}
                      disabled={!summary.canWithdraw}
                      className={`w-full py-4 px-5 rounded-2xl font-heading font-black text-base uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-xl ${
                        summary.canWithdraw
                          ? 'bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-600 hover:brightness-110 active:scale-95 text-white border border-emerald-400 cursor-pointer'
                          : 'bg-zinc-800 text-zinc-500 border border-zinc-700 cursor-not-allowed opacity-60'
                      }`}
                    >
                      <ArrowDownCircle className="w-5 h-5" />
                      <span>Sacar {formatBRL(summary.net)}</span>
                    </button>
                    {summary.canWithdraw && (
                      <p className="text-[11px] text-center text-zinc-400 font-medium">
                        Admin vai enviar o pagamento para sua chave PIX em até 24h.
                      </p>
                    )}
                  </div>
                </div>

                {/* 4. Histórico de Saques do Motorista */}
                <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-3">
                  <h4 className="font-heading font-black text-slate-950 text-base flex items-center gap-2">
                    <Clock className="w-5 h-5 text-[#ff6a00]" />
                    <span>Meus Saques Solicitados</span>
                  </h4>
                  {driverWithdrawals.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      Nenhum saque solicitado ainda. Seu saldo acumula automaticamente a cada corrida paga pelos passageiros.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {driverWithdrawals.map((w) => (
                        <div
                          key={w.id}
                          className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-xs text-slate-900">{w.id}</span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  w.status === 'paid'
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                    : 'bg-amber-100 text-amber-800 border border-amber-300'
                                }`}
                              >
                                {w.status === 'paid' ? '✓ Pago via PIX' : '⏳ Pendente (Admin envia em até 24h)'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              VOCÊ RECEBE: {formatBRL(w.netAmount)} &bull; Chave PIX: {w.pixKey}
                            </p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              Solicitado em: {new Date(w.requestedAt).toLocaleString('pt-BR')}
                            </p>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-slate-500 uppercase block font-bold">Valor do Saque</span>
                            <span className="font-heading font-black text-emerald-700 text-lg sm:text-xl">
                              {formatBRL(w.netAmount)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* SEÇÃO NOVA: INDICAR E GANHAR (R$50 POR INDICAÇÃO) */}
          {portalMode === 'full' && dashboardSection === 'indicar' && (() => {
            const myWhatsappRaw = currentDriver.phone || currentUser?.whatsapp || currentUser?.phone || '';
            const myWhatsappCode = normalizeReferralDigits(myWhatsappRaw) || currentUser?.email || currentDriver.email || '';
            const myPersonalCode = (
              driverReferralCode ||
              currentDriver.codigoIndicacao ||
              currentUser?.codigoIndicacao ||
              myWhatsappCode
            )
              .trim()
              .toUpperCase();
            const myReferralLink = buildReferralLink(myPersonalCode || myWhatsappCode);
            const unifiedShareText = buildReferralWhatsappShareText(myPersonalCode);
            const raceLogoUrl = getRaceLogoPublicUrl();

            return (
              <div className="space-y-4">
                <div className="bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 text-white rounded-3xl p-5 sm:p-6 shadow-xl space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-black uppercase tracking-widest bg-black/25 px-3 py-1 rounded-full inline-block">
                        Indicação Premiada RACE
                      </span>
                      <h3 className="text-2xl sm:text-3xl font-heading font-black leading-tight">
                        Indicar e Ganhar R$ 50,00
                      </h3>
                      <p className="text-xs sm:text-sm font-black text-yellow-200">
                        {RACE_BENEFITS_TITLE}
                      </p>
                      <div className="space-y-1 text-xs sm:text-sm font-semibold text-amber-50 leading-snug">
                        {RACE_BENEFITS_LINES.map((line, i) => (
                          <p key={i}>{line}</p>
                        ))}
                      </div>
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-black/20 border border-white/30 flex items-center justify-center shrink-0">
                      <Gift className="w-6 h-6 text-white" />
                    </div>
                  </div>

                  {/* Bloco único de compartilhamento com logo RACE, 3 abas e link APK */}
                  {myPersonalCode && (
                    <PersonalReferralShareBox
                      code={myPersonalCode}
                      role={currentUser?.role === 'motoboy' ? 'motoboy' : 'driver'}
                    />
                  )}

                  <div className="bg-black/40 border border-yellow-400/60 rounded-xl p-3 text-center">
                    <p className="text-xs sm:text-sm font-black text-yellow-300 tracking-wide">
                      SEM LIMITE DE INDICAÇÃO - Quanto mais você indicar, mais você ganha!
                    </p>
                  </div>
                </div>

                {/* Bônus já creditados */}
                {referralBonuses.length > 0 && (
                  <div className="bg-white border border-emerald-300 rounded-3xl p-5 shadow-md space-y-3">
                    <h4 className="font-heading font-black text-emerald-900 text-base flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      <span>Meus Bônus de Indicação Creditados</span>
                    </h4>
                    <div className="space-y-2">
                      {referralBonuses.map((bonus, idx) => {
                        const meta = parseReferralBonusMeta(bonus.comprovante_url, bonus.chave_pix, bonus.valor);
                        return (
                          <div
                            key={bonus.id || `ind-bonus-${idx}`}
                            className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3"
                          >
                            <span className="text-xs sm:text-sm font-bold text-emerald-950">
                              {meta.indicatedRole === 'passenger'
                                ? formatPassengerReferralBonusMessage(meta.indicatedName)
                                : formatReferralBonusMessage(meta.indicatedName)}
                            </span>
                            <span className="font-mono font-black text-emerald-700 text-sm shrink-0">
                              +{formatBRL(Number(bonus.valor || (meta.indicatedRole === 'passenger' ? PASSENGER_REFERRAL_BONUS_AMOUNT : REFERRAL_BONUS_AMOUNT)))}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Controle completo dos Beneficiados / Minhas Indicações (R$50 Laranja + R$10 Azul) */}
                <MyReferralsControlSection
                  referrals={referredDrivers}
                  bonusPayments={referralBonuses}
                  creditBalance={Number(currentUser?.creditBalance || 0)}
                  isLoading={isLoadingReferrals}
                  onRefresh={() => {
                    const resolvedCode = String(
                      driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao || ''
                    )
                      .trim()
                      .toUpperCase();
                    const callerForPayments: AppUser = currentUser
                      ? { ...currentUser, codigoIndicacao: resolvedCode || currentUser.codigoIndicacao }
                      : {
                          id: currentDriver.id,
                          name: currentDriver.name,
                          email: currentDriver.email,
                          phone: currentDriver.phone || '',
                          role: 'driver',
                          tipo: 'motorista',
                          rating: currentDriver.rating || 0,
                          codigoIndicacao: resolvedCode || undefined,
                        };
                    setIsLoadingReferrals(true);
                    Promise.all([
                      getPagamentosSupabase(callerForPayments).catch(() => [] as SupabasePagamentoRow[]),
                      getDriverReferralsAndBonusesSupabase(callerForPayments).catch(() => [] as ReferralCandidateItem[]),
                    ])
                      .then(([rows, refs]) => {
                        setReferralBonuses(rows.filter((p) => p.tipo === 'bonus_indicacao'));
                        setReferredDrivers(refs);
                      })
                      .finally(() => setIsLoadingReferrals(false));
                  }}
                  titleSubtitle="TODO MUNDO GANHA: Passageiro R$10 (ele ganha R$10) • Motorista e Motoboy Entregas R$50 nas 10 corridas (ele ganha R$20)."
                />
              </div>
            );
          })()}

          {/* SEÇÃO 3: COMISSÕES & PROMOÇÃO LANÇAMENTO */}
          {portalMode === 'full' && dashboardSection === 'assinatura' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-md space-y-5">
                <div className="flex items-center justify-between border-b border-slate-200 pb-4 flex-wrap gap-2">
                  <div>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full border uppercase tracking-wider inline-block mb-1 text-emerald-700 bg-emerald-50 border-emerald-200">
                      MODELO OFICIAL RACE
                    </span>
                    <h3 className="font-heading font-black text-xl sm:text-2xl text-slate-950">
                      {getDriverEarningsStatusText(false)}
                    </h3>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-heading font-black flex items-center gap-1.5 bg-emerald-100 text-emerald-800 border border-emerald-300">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>REPASSE VIA PIX TODA SEXTA</span>
                  </span>
                </div>


                <div className="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600 font-medium">Taxa fixa semanal:</span>
                    <span className="font-bold text-emerald-700">R$ 0,00</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600 font-medium">Repasse líquido por corrida:</span>
                    <span className="font-black text-emerald-700">
                      85% para você
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600 font-medium">Regra de Pagamento:</span>
                    <span className="font-bold text-slate-900">Pagamento toda sexta via PIX</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDashboardSection('ganhos')}
                  className="w-full py-4 rounded-2xl bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-sm sm:text-base shadow-md cursor-pointer transition-all active:scale-[0.99] flex items-center justify-center gap-2"
                >
                  <Wallet className="w-5 h-5" />
                  <span>IR PARA MEU SALDO & SOLICITAR SAQUE</span>
                </button>
              </div>
            </div>
          )}

          {/* SEÇÃO 4: MEU PERFIL */}
          {portalMode === 'full' && dashboardSection === 'perfil' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-md space-y-5">
                <input
                  ref={driverAvatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleDriverAvatarUpload}
                  className="hidden"
                  id="driver-profile-photo-input"
                />
                <input
                  ref={cnhDocInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCnhDocUpload}
                  className="hidden"
                  id="driver-cnh-photo-input"
                />
                <input
                  ref={vehicleDocInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleVehicleDocUpload}
                  className="hidden"
                  id="driver-vehicle-photo-input"
                />

                {driverProfileSuccessMsg && (
                  <div className="bg-emerald-50 border-2 border-emerald-500 text-emerald-950 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <span className="font-heading font-black text-sm">{driverProfileSuccessMsg}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDriverProfileSuccessMsg(null)}
                      className="text-emerald-700 hover:text-emerald-950 p-1 rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {driverProfileErrorMsg && !isEditingDriverProfile && (
                  <div className="bg-rose-50 border-2 border-rose-500 text-rose-950 rounded-2xl p-3.5 shadow-sm flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold">{driverProfileErrorMsg}</span>
                    <button
                      type="button"
                      onClick={() => setDriverProfileErrorMsg(null)}
                      className="text-rose-700 hover:text-rose-950 p-1 rounded-lg cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                  <div className="flex items-center gap-4">
                    <div 
                      onClick={() => driverAvatarInputRef.current?.click()}
                      className="relative group cursor-pointer shrink-0"
                    >
                      {((isEditingDriverProfile || hasPendingDriverAvatar ? (draftDriverAvatar || currentDriver.avatar || currentUser?.avatar) : (currentDriver.avatar || currentUser?.avatar))) ? (
                        <img
                          src={(isEditingDriverProfile || hasPendingDriverAvatar ? (draftDriverAvatar || currentDriver.avatar || currentUser?.avatar) : (currentDriver.avatar || currentUser?.avatar)) || ''}
                          alt={currentDriver.name}
                          className="w-20 h-20 rounded-full object-cover border-4 border-amber-500 shadow-md group-hover:opacity-90 transition-opacity"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-full bg-amber-100 text-amber-800 border-4 border-amber-500 shadow-md flex flex-col items-center justify-center font-heading font-black">
                          <span className="text-2xl leading-none">
                            {(currentDriver.name || 'M').trim().charAt(0).toUpperCase()}
                          </span>
                          <User className="w-4 h-4 opacity-75 mt-0.5" />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          driverAvatarInputRef.current?.click();
                        }}
                        className="absolute bottom-0 right-0 p-1.5 rounded-full bg-[#ff6a00] hover:bg-[#e05e00] text-white shadow-md border-2 border-white transition-all cursor-pointer active:scale-95"
                        title="Trocar foto pela galeria do celular"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div>
                      <h3 className="font-heading font-black text-xl text-slate-950">{currentDriver.name}</h3>
                      <p className="text-xs sm:text-sm text-slate-500 font-mono">{currentDriver.email}</p>
                      {(driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao) && (
                        <div className="mt-2 inline-flex items-center gap-2 flex-wrap bg-orange-50 border border-orange-300 rounded-xl px-3 py-1">
                          <span className="text-xs font-bold text-slate-800">
                            Seu código de indicação:{' '}
                            <strong className="font-mono font-black text-[#ff6a00] tracking-wider">
                              {driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const code = driverReferralCode || currentDriver.codigoIndicacao || currentUser?.codigoIndicacao || '';
                              if (!code) return;
                              try { navigator.clipboard.writeText(code); } catch {}
                              setCopiedDriverCode(true);
                              setTimeout(() => setCopiedDriverCode(false), 2500);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-[11px] inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-all"
                          >
                            {copiedDriverCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedDriverCode ? 'Copiado!' : 'Copiar'}</span>
                          </button>
                        </div>
                      )}
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => driverAvatarInputRef.current?.click()}
                          className="text-xs font-heading font-black text-[#ff6a00] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Camera className="w-3 h-3" />
                          <span>Trocar foto de perfil</span>
                        </button>
                        <span className="text-slate-300">•</span>
                        <button
                          type="button"
                          onClick={handleOpenDriverProfileEdit}
                          className="text-xs font-heading font-black text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Editar perfil</span>
                        </button>
                        <span className="text-slate-300">•</span>
                        <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2 py-0.5 rounded-full border border-emerald-300">
                          CNH EAR Homologada
                        </span>
                        <span className="bg-slate-100 text-slate-800 text-xs font-bold px-2 py-0.5 rounded-full border border-slate-300">
                          {ratingStats.average.toFixed(1)} ★ ({ratingStats.totalReviews} avaliações)
                        </span>
                      </div>
                    </div>
                  </div>

                  {!isEditingDriverProfile && (
                    <button
                      type="button"
                      onClick={handleOpenDriverProfileEdit}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar perfil</span>
                    </button>
                  )}
                </div>

                {isEditingDriverProfile && (
                  <form
                    onSubmit={handleSaveDriverProfileChanges}
                    className="bg-slate-50 border-2 border-emerald-500 rounded-2xl p-4 sm:p-5 space-y-4 shadow-md animate-fade-in"
                  >
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                      <h4 className="font-heading font-black text-slate-950 text-base flex items-center gap-2">
                        <Pencil className="w-4 h-4 text-[#ff6a00]" />
                        <span>Editar Perfil do {conductorLabel}</span>
                      </h4>
                      <button
                        type="button"
                        onClick={handleCancelDriverProfileEdit}
                        className="px-3 py-1 rounded-xl bg-white border border-slate-300 text-slate-700 font-heading font-bold text-xs cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row items-center gap-4">
                      <div
                        onClick={() => driverAvatarInputRef.current?.click()}
                        className="relative cursor-pointer shrink-0"
                      >
                        {draftDriverAvatar ? (
                          <img
                            src={draftDriverAvatar}
                            alt="Prévia da foto"
                            className="w-20 h-20 rounded-full object-cover border-4 border-[#ff6a00] shadow"
                          />
                        ) : (
                          <div className="w-20 h-20 rounded-full bg-amber-100 text-amber-900 border-4 border-[#ff6a00] flex flex-col items-center justify-center font-heading font-black text-2xl">
                            <span>{(draftDriverName || currentDriver.name || 'M').charAt(0).toUpperCase()}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex-1 text-center sm:text-left space-y-2">
                        {hasPendingDriverAvatar ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-heading font-black text-emerald-700 bg-emerald-100 border border-emerald-300 px-3 py-1 rounded-full">
                            <Check className="w-3.5 h-3.5" />
                            Prévia da nova foto pronta — clique em SALVAR ALTERAÇÕES
                          </span>
                        ) : (
                          <p className="text-xs font-bold text-slate-600">
                            Clique na foto para escolher uma imagem da galeria e ver a prévia antes de salvar.
                          </p>
                        )}
                        <div>
                          <button
                            type="button"
                            onClick={() => driverAvatarInputRef.current?.click()}
                            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-heading font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5 text-[#ff6a00]" />
                            <span>{hasPendingDriverAvatar ? 'Escolher Outra Foto' : 'Escolher Foto na Galeria'}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1">
                        <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                          Nome Completo
                        </label>
                        <input
                          type="text"
                          value={draftDriverName}
                          onChange={(e) => setDraftDriverName(e.target.value)}
                          required
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-bold text-sm outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                          E-mail
                        </label>
                        <input
                          type="email"
                          value={draftDriverEmail}
                          onChange={(e) => setDraftDriverEmail(e.target.value)}
                          required
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                          WhatsApp / Celular
                        </label>
                        <input
                          type="tel"
                          value={draftDriverPhone}
                          onChange={(e) => setDraftDriverPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-heading font-black text-slate-500 uppercase block">
                          Login (não alterável)
                        </label>
                        <div className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 font-mono font-bold text-sm">
                          {currentUser?.login || currentDriver.email}
                        </div>
                      </div>
                    </div>

                    {driverProfileErrorMsg && (
                      <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-xl p-3 text-xs font-bold">
                        {driverProfileErrorMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSavingDriverProfile}
                      className="w-full py-4 px-6 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-black text-base rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 uppercase tracking-wider cursor-pointer disabled:opacity-60"
                    >
                      {isSavingDriverProfile ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>Salvando alterações...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-5 h-5" />
                          <span>SALVAR ALTERAÇÕES</span>
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* Card de Avaliações e Últimos 3 Comentários dos Passageiros */}
                <div className="bg-white border-2 border-amber-300 rounded-3xl p-5 shadow-sm space-y-3.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <span className="text-[11px] font-mono font-black text-[#ff6a00] uppercase tracking-wider block">
                        Reputação & Feedback Oficial
                      </span>
                      <h4 className="font-heading font-black text-slate-950 text-base sm:text-lg flex items-center gap-2">
                        <span>Média das avaliações:</span>
                        <span className="text-amber-500 font-mono font-black">
                          {ratingStats.average.toFixed(1)} ★
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-500">
                          - {ratingStats.totalReviews} avaliações
                        </span>
                      </h4>
                    </div>
                    <span className="bg-amber-100 text-amber-900 text-xs font-mono font-black px-3 py-1 rounded-full border border-amber-300 shrink-0">
                      ★ {ratingStats.average.toFixed(1)}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-heading font-bold text-slate-700 block">
                      Últimos 3 comentários dos passageiros:
                    </span>
                    {ratingStats.recentReviews.length > 0 ? (
                      <div className="space-y-2">
                        {ratingStats.recentReviews.map((rev) => (
                          <div
                            key={rev.id}
                            className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 text-xs space-y-1 shadow-2xs"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-amber-500 font-mono font-bold tracking-widest text-sm">
                                {'★'.repeat(rev.rating)}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {new Date(rev.createdAt).toLocaleDateString('pt-BR')}
                              </span>
                            </div>
                            <p className="text-slate-900 font-bold text-xs sm:text-sm">
                              "{rev.comment}"
                            </p>
                            <span className="text-[11px] text-slate-500 font-medium block">
                              Passageiro(a): {rev.passengerName}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-xs text-slate-500 font-medium">
                        Nenhuma avaliação recebida ainda. As notas reais dos passageiros aparecerão aqui após as corridas.
                      </div>
                    )}
                  </div>
                </div>

                {/* Banner de Saldo e Carteira */}
                <div 
                  onClick={() => setDashboardSection('ganhos')}
                  className="bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/10 border-2 border-[#ff6a00]/30 rounded-2xl p-4 flex items-center justify-between cursor-pointer hover:border-[#ff6a00] transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#ff6a00] text-white flex items-center justify-center font-bold">
                      <Wallet className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 font-bold uppercase block">Carteira do {conductorLabel}</span>
                      <span className="text-xl font-heading font-black text-slate-900 block">
                        Seu saldo: R$ {walletSummary.gross.toFixed(2)}
                      </span>
                      <span className="text-xs text-emerald-700 font-bold block mt-0.5">
                        Pagamento toda sexta via PIX
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDashboardSection('ganhos');
                    }}
                    className="text-xs font-black bg-[#ff6a00] hover:bg-[#e05e00] text-white px-3 py-1.5 rounded-xl shadow-sm transition-transform active:scale-95 cursor-pointer"
                  >
                    Gerenciar Carteira & Saque →
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">Celular / WhatsApp</span>
                    <span className="font-bold text-slate-900">{currentDriver.phone || 'Não informado'}</span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">CPF</span>
                    <span className="font-bold text-slate-900">{currentDriver.cpf || '***.***.***-**'}</span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">Veículo / Modelo</span>
                    <span className="font-bold text-slate-900">{currentDriver.vehicleModel} ({currentDriver.vehicleYear || '2022'})</span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">Placa do Veículo</span>
                    <span className="font-mono font-black text-amber-700">{currentDriver.vehiclePlate || 'Não informada'}</span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold text-slate-500 uppercase block">Modalidade / Categoria</span>
                      <span className="font-bold text-slate-900 capitalize">
                        {currentDriver.category === 'economica'
                          ? 'Motorista Econômico'
                          : currentDriver.category === 'confort'
                          ? 'Motorista Confort'
                          : currentDriver.category === 'moto_entrega'
                          ? 'Motoboy Entregas'
                          : String(currentDriver.category || '').replace('_', ' ')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (isAppUserAdmin(currentUser)) {
                          onOpenAdminPanel?.();
                          return;
                        }
                        setDashboardSection('corridas');
                        setIsEditingCategory(true);
                      }}
                      className="text-xs font-black bg-[#ff6a00]/10 hover:bg-[#ff6a00]/20 text-[#ff6a00] px-3 py-1.5 rounded-xl border border-[#ff6a00]/30 transition-colors cursor-pointer shrink-0"
                    >
                      Trocar modalidade
                    </button>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">Cor do Veículo</span>
                    <span className="font-bold text-slate-900">{currentDriver.vehicleColor || 'Não informada'}</span>
                  </div>
                </div>

                {/* Documentos & Fotos do Motorista (CNH, Veículo, etc.) */}
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <h4 className="font-heading font-black text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                    <FileCheck className="w-4 h-4 text-[#ff6a00]" />
                    <span>Documentos e Fotos do Veículo</span>
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {/* CNH com foto */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-2">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-heading font-black text-slate-900">
                            Foto da CNH com EAR
                          </span>
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                            Validada
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 font-mono">
                          Número: {currentDriver.cnh || 'Não informado'}
                        </p>
                      </div>

                      {cnhDocPreview && (
                        <div className="w-full h-24 rounded-xl overflow-hidden border border-slate-300 mt-2">
                          <img src={cnhDocPreview} alt="Preview CNH" className="w-full h-full object-cover" />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => cnhDocInputRef.current?.click()}
                        className="w-full py-2.5 px-3 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl text-xs font-heading font-black text-slate-800 transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#ff6a00]" />
                        <span>{cnhDocPreview ? 'Trocar Foto da CNH' : 'Atualizar Foto da CNH'}</span>
                      </button>
                    </div>

                    {/* Foto do Veículo (Carro / Moto) */}
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-2">
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-heading font-black text-slate-900">
                            Foto do Veículo ({currentDriver.vehicleModel})
                          </span>
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                            Regular
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 font-mono">
                          Placa: {currentDriver.vehiclePlate} &bull; Cor: {currentDriver.vehicleColor}
                        </p>
                      </div>

                      {vehicleDocPreview && (
                        <div className="w-full h-24 rounded-xl overflow-hidden border border-slate-300 mt-2">
                          <img src={vehicleDocPreview} alt="Preview Veículo" className="w-full h-full object-cover" />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => vehicleDocInputRef.current?.click()}
                        className="w-full py-2.5 px-3 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl text-xs font-heading font-black text-slate-800 transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#ff6a00]" />
                        <span>{vehicleDocPreview ? 'Trocar Foto do Veículo' : 'Atualizar Foto do Veículo'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center gap-3">
                  <ShieldCheck className="w-8 h-8 text-emerald-600 shrink-0" />
                  <div>
                    <h5 className="font-heading font-black text-emerald-950 text-xs sm:text-sm">
                      Privacidade e Isolamento de Dados Garantidos
                    </h5>
                    <p className="text-xs text-emerald-800">
                      Sua conta é 100% individual. Nenhum outro {conductorLabel.toLowerCase()} tem acesso aos seus dados, corridas, ganhos ou chave PIX.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
            </>
          )}

          {/* Quick Support & Help Card */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
            <div className="flex items-start sm:items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-amber-700 flex items-center justify-center shrink-0">
                <Headphones className="w-6 h-6" />
              </div>
              <div className="space-y-0.5">
                <h5 className="font-heading font-black text-slate-950 text-sm sm:text-base">
                  Suporte RACE - Precisa de ajuda?
                </h5>
                <p className="text-xs sm:text-sm text-slate-700 font-bold">
                  📞 Ligar: {supportPhone}
                </p>
                <p className="text-xs sm:text-sm text-slate-700 font-bold">
                  💬 WhatsApp: {supportPhone}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={getSupportTelHref()}
                className="px-3.5 py-2.5 bg-slate-950 hover:bg-slate-800 text-white text-xs sm:text-sm font-heading font-black rounded-xl transition-all flex items-center gap-1.5"
              >
                <Phone className="w-4 h-4 text-amber-400" />
                <span>LIGAR</span>
              </a>
              <a
                href={getSupportWhatsappUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-heading font-black rounded-xl transition-all flex items-center gap-1.5"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WHATSAPP</span>
              </a>
              <button
                type="button"
                onClick={onOpenSupport}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-950 text-xs sm:text-sm font-extrabold rounded-xl border border-slate-300 transition-all cursor-pointer"
              >
                Suporte RACE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: LOGIN DO CONDUTOR (DESIGN PRETO E LARANJA #ff6a00) */}
      {activeSubTab === 'login' && (
        <div className="bg-[#000000] border-2 border-[#1a1a1a] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 max-w-md mx-auto text-white">
          <div className="text-center space-y-1.5 pb-2">
            <h1 className="text-5xl font-heading font-black text-[#ff6a00] tracking-tighter uppercase select-none">
              RACE
            </h1>
            <p className="text-zinc-300 font-medium text-sm tracking-wide">
              App do {conductorLabel}
            </p>
          </div>

          {loginSuccessNotice && (
            <div className="bg-emerald-950/80 border border-emerald-500/80 text-emerald-200 text-xs sm:text-sm p-3.5 rounded-xl font-medium flex items-start gap-2.5">
              <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <span>{loginSuccessNotice}</span>
            </div>
          )}

          {loginFeedback && (
            <div className="bg-red-950/80 border border-red-500/80 text-red-200 text-xs sm:text-sm p-3.5 rounded-xl font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{loginFeedback}</span>
            </div>
          )}

          <form onSubmit={handleLoginSubmit} className="space-y-5">
            <div className="space-y-2">
              <label className="text-white text-xs font-bold uppercase tracking-wider block">
                EMAIL
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="seu.email@exemplo.com"
                className="w-full bg-[#1a1a1a] border border-[#2a2a2a] text-white placeholder-zinc-500 rounded-xl px-4 py-3.5 text-base focus:outline-none focus:border-[#ff6a00] transition-colors"
              />
            </div>

            <div className="space-y-2">
              <label className="text-white text-xs font-bold uppercase tracking-wider block">
                SENHA
              </label>
              <div className="relative">
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#1a1a1a] border border-[#2a2a2a] text-white placeholder-zinc-500 rounded-xl px-4 py-3.5 text-base focus:outline-none focus:border-[#ff6a00] transition-colors pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  className="absolute right-4 top-4 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  {showLoginPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.99] text-white font-heading font-black text-lg py-4 px-6 rounded-xl transition-all cursor-pointer shadow-lg shadow-[#ff6a00]/20 uppercase tracking-wider block mt-6"
            >
              ENTRAR
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setIsForgotPasswordOpen(true)}
                className="text-xs font-bold text-zinc-300 hover:text-[#ff6a00] underline underline-offset-4 transition-colors cursor-pointer"
              >
                Esqueci a senha
              </button>
            </div>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => setActiveSubTab('register')}
                className="text-[#ff6a00] hover:underline text-sm font-bold transition-all cursor-pointer inline-block"
              >
                Criar conta de motorista
              </button>
            </div>
          </form>


        </div>
      )}

      {/* SUBTAB 3: REGISTRATION BY CATEGORY WITH ALL REQUIRED OPERATIONAL INFORMATION */}
      {activeSubTab === 'register' && (() => {
        const selectedGuide = CATEGORY_GUIDES[regCategory] || CATEGORY_GUIDES.economica;
        const presets = CATEGORY_PRESETS[regCategory] || [];

        return (
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-md space-y-6">
            {/* Header da Aba de Cadastro */}
            <div className="border-b border-slate-200 pb-5">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-amber-500/20 text-[#ff6a00] rounded-2xl flex items-center justify-center font-bold border border-[#ff6a00]/30 shadow-xs shrink-0">
                  <UserCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-xl sm:text-2xl">
                    Novo Cadastro de Parceiro RACE - Indaiatuba
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 font-medium mt-0.5">
                    Escolha a sua categoria de atuação para conferir todas as exigências, regras, remuneração e preencher o cadastro para exercer as atividades.
                  </p>
                </div>
              </div>
            </div>

            {/* SELETOR DAS 3 OPÇÕES DE CATEGORIA */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-heading font-black uppercase tracking-wider text-slate-700">
                  Selecione a Categoria de Atividade para Cadastro:
                </span>
                <span className="text-[11px] font-mono font-bold text-[#ff6a00] bg-orange-50 px-2 py-0.5 rounded border border-orange-200">
                  Repasse via PIX toda sexta
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: 'economica' as VehicleCategory,
                    title: 'Motorista Econômico',
                    desc: 'Carro comum 4 portas',
                    rate: 'R$ 2,50/km',
                    icon: Car,
                    accent: 'border-slate-800 bg-slate-900 text-white',
                    inactive: 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-400',
                  },
                  {
                    id: 'confort' as VehicleCategory,
                    title: 'Motorista Confort',
                    desc: 'Carro novo 2020+ (Sedã/SUV)',
                    rate: 'R$ 3,50/km',
                    icon: Sparkles,
                    accent: 'border-[#ff6a00] bg-gradient-to-br from-[#ff6a00] to-orange-600 text-white',
                    inactive: 'border-orange-200 bg-orange-50/50 text-slate-800 hover:border-orange-400',
                  },
                  {
                    id: 'moto_entrega' as VehicleCategory,
                    title: 'Motoboy Entregas',
                    desc: 'Flash & Delivery até 20kg',
                    rate: 'R$ 2,00/km',
                    icon: Package,
                    accent: 'border-amber-600 bg-gradient-to-br from-amber-600 to-yellow-600 text-white',
                    inactive: 'border-amber-200 bg-amber-50/50 text-slate-800 hover:border-amber-400',
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  const isSelected = regCategory === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleCategoryChange(item.id)}
                      className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer relative shadow-xs flex flex-col justify-between gap-3 ${
                        isSelected ? `${item.accent} shadow-md scale-[1.02]` : item.inactive
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${isSelected ? 'bg-white/20 text-white' : 'bg-white text-slate-900 border border-slate-200 shadow-xs'}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-white text-slate-950 flex items-center justify-center font-bold text-xs shadow-xs">
                            ✓
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="font-heading font-black text-xs sm:text-sm leading-snug">
                          {item.title}
                        </div>
                        <div className={`text-[11px] font-medium leading-tight mt-0.5 ${isSelected ? 'text-white/80' : 'text-slate-600'}`}>
                          {item.desc}
                        </div>
                        <div className={`text-xs font-mono font-black mt-2 inline-block px-2 py-0.5 rounded ${isSelected ? 'bg-black/30 text-white' : 'bg-white text-slate-900 border border-slate-200'}`}>
                          {item.rate}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PAINEL OFICIAL DE INFORMAÇÕES DA CATEGORIA SELECIONADA */}
            <div className="bg-slate-50 border-2 border-slate-300 rounded-3xl p-5 sm:p-6 space-y-5">
              {/* Banner Topo da Categoria */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500">
                      Informações Oficiais para Atuação
                    </span>
                    <span className={`text-xs font-heading font-black px-2.5 py-0.5 rounded-full border ${selectedGuide.badgeColor}`}>
                      {selectedGuide.badge}
                    </span>
                  </div>
                  <h4 className="font-heading font-black text-slate-950 text-lg sm:text-xl mt-1">
                    {selectedGuide.title} — {selectedGuide.tagline}
                  </h4>
                </div>

                <div className="bg-white border border-slate-300 rounded-2xl p-3 shrink-0 flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Tarifa Oficial</span>
                    <span className="text-base sm:text-lg font-heading font-black text-[#ff6a00]">{selectedGuide.pricePerKm}/km</span>
                  </div>
                  <div className="h-8 w-px bg-slate-200" />
                  <div className="text-left">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Repasse</span>
                    <span className="text-xs font-heading font-black text-emerald-700">
                      85% para Você
                    </span>
                  </div>
                </div>
              </div>

              {/* 3 Blocos Rápidos: Remuneração, Modelo e Área */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1">
                  <div className="flex items-center gap-2 text-emerald-700 font-heading font-black text-xs uppercase">
                    <DollarSign className="w-4 h-4" />
                    <span>Você Fica com 85%</span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium">
                    {selectedGuide.earningsDescription}
                  </p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1">
                  <div className="flex items-center gap-2 text-[#ff6a00] font-heading font-black text-xs uppercase">
                    <QrCode className="w-4 h-4" />
                    <span>Pagamento Toda Sexta via PIX</span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium">
                    Pagamento toda sexta via PIX.
                  </p>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1">
                  <div className="flex items-center gap-2 text-blue-700 font-heading font-black text-xs uppercase">
                    <Navigation className="w-4 h-4" />
                    <span>Área de Atuação</span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium">
                    Município de <strong>Indaiatuba-SP</strong>: Centro, bairros, distritos industriais e condomínios fechados.
                  </p>
                </div>
              </div>

              {/* 4 Cards Detalhados de Exigências Operacionais */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 1. Atividades Práticas */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-heading font-black text-xs uppercase border-b border-slate-100 pb-1.5">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>1. Rotina de Atividades na Prática</span>
                  </div>
                  <ul className="space-y-1.5">
                    {selectedGuide.activitiesList.map((item, idx) => (
                      <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 2. Exigências do Condutor */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-heading font-black text-xs uppercase border-b border-slate-100 pb-1.5">
                    <UserCheck className="w-4 h-4 text-emerald-600" />
                    <span>2. Exigências do Condutor (Documentos)</span>
                  </div>
                  <ul className="space-y-1.5">
                    {selectedGuide.driverRequirements.map((item, idx) => (
                      <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 3. Requisitos do Veículo / Moto */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-heading font-black text-xs uppercase border-b border-slate-100 pb-1.5">
                    <Car className="w-4 h-4 text-blue-600" />
                    <span>3. Critérios Obrigatórios do Veículo</span>
                  </div>
                  <ul className="space-y-1.5">
                    {selectedGuide.vehicleRequirements.map((item, idx) => (
                      <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 mt-0.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 4. Equipamentos Obrigatórios */}
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-slate-900 font-heading font-black text-xs uppercase border-b border-slate-100 pb-1.5">
                    <ShieldCheck className="w-4 h-4 text-purple-600" />
                    <span>4. Equipamentos Obrigatórios para Rodar</span>
                  </div>
                  <ul className="space-y-1.5">
                    {selectedGuide.mandatoryEquipment.map((item, idx) => (
                      <li key={idx} className="text-xs text-slate-700 flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-purple-600 mt-0.5 shrink-0" />
                        <span className="font-medium">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Banner Confort Específico (Regulamento de Modelos 2020+) */}
              {regCategory === 'confort' && (
                <div className="bg-purple-50 border-2 border-purple-200 rounded-2xl p-4 space-y-2">
                  <div className="flex items-center gap-2 text-purple-950 font-heading font-black text-xs uppercase">
                    <Sparkles className="w-4 h-4 text-purple-700" />
                    <span>Motorista Confort - Requisitos (Mínimo 2020)</span>
                  </div>
                  <p className="text-xs text-purple-950 font-medium">
                    <strong>Automóvel a partir de 2020</strong> (até 5 anos de uso): <strong>SUV, Sedã ou Hatch Premium</strong> (Corolla, Civic, T-Cross, Creta, Compass, Nivus, Virtus, Onix Plus). <strong>NÃO aceita carro popular 1.0 básico</strong>. Avaliação mínima <strong>4.8</strong> para continuar no Confort.
                  </p>
                </div>
              )}
            </div>

            {comfortWarning && (
              <div className="bg-amber-50 border-2 border-amber-300 text-amber-950 text-xs sm:text-sm p-4 rounded-2xl font-bold flex items-center gap-2.5 shadow-sm">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>{comfortWarning}</span>
              </div>
            )}

            {/* SUCESSO DE CADASTRO */}
            {registeredSuccess ? (
              <div className="bg-emerald-50 border-2 border-emerald-400 rounded-3xl p-6 sm:p-7 text-center space-y-5 shadow-md">
                <div className="w-16 h-16 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto shadow-inner">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-heading font-black text-slate-900 text-xl sm:text-2xl">
                    Cadastro de {selectedGuide.title} Criado com Sucesso!
                  </h4>
                  <p className="text-sm sm:text-base text-slate-700 max-w-lg mx-auto font-medium">
                    Suas credenciais de acesso (<strong className="font-mono text-slate-950">{regEmail}</strong>) e dados do veículo foram homologados.
                  </p>
                </div>

                {/* Modelo de Repasse Oficial Race */}
                <div className="bg-white border-2 border-emerald-300 rounded-2xl p-4 max-w-md mx-auto text-left space-y-2 shadow-xs">
                  <div className="flex items-center justify-between text-xs font-heading font-black text-slate-700">
                    <span>MODELO OFICIAL RACE</span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium">
                    Pagamento toda sexta via PIX.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRegisteredSuccess(false);
                      setActiveSubTab('subscription');
                    }}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-heading font-black text-sm sm:text-base px-7 py-3.5 rounded-2xl transition-all cursor-pointer shadow-md border border-amber-400 flex items-center justify-center gap-2 active:scale-95"
                  >
                    <span>VER DETALHES DE GANHOS E REPASSE</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRegisteredSuccess(false);
                      setActiveSubTab('dashboard');
                    }}
                    className="bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs sm:text-sm px-5 py-3 rounded-2xl transition-all cursor-pointer border border-slate-300"
                  >
                    Ir para Meu Painel{' '}
                    {regCategory === 'moto_entrega' || isMotoboy
                      ? 'Motoboy'
                      : 'Motorista'}
                  </button>
                </div>
              </div>
            ) : (
              /* FORMULÁRIO DE CADASTRO ADAPTADO PARA A CATEGORIA */
              <form onSubmit={handleRegisterSubmit} className="space-y-5">
                {regError && (
                  <div className="bg-rose-50 border border-rose-300 text-rose-800 text-sm p-4 rounded-2xl font-bold flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                    <span>{regError}</span>
                  </div>
                )}

                {/* Seção 1: Credenciais de Acesso */}
                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                    <Lock className="w-5 h-5 text-amber-700" />
                    <h4 className="font-heading font-black text-slate-950 text-base">
                      1. Dados de Acesso (Login e Senha do Parceiro)
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Login / E-mail de Acesso *
                      </label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="seu.email@exemplo.com"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Senha de Acesso (mín. 6 dígitos) *
                      </label>
                      <div className="relative">
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          required
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="Crie sua senha segura"
                          className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium pr-10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          className="absolute right-3 top-3 text-slate-400 hover:text-slate-800 cursor-pointer"
                        >
                          {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Confirmar Senha *
                      </label>
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        required
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="Repita sua senha"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>
                  </div>
                </div>

                {/* Seção 2: Dados Pessoais & Documentos */}
                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                    <UserCheck className="w-5 h-5 text-amber-700" />
                    <h4 className="font-heading font-black text-slate-950 text-base">
                      2. Dados Pessoais, Habilitação e Recebimento
                    </h4>
                  </div>

                  <div className="flex items-center gap-3 bg-white border border-slate-300 rounded-xl p-3">
                    <label className="w-12 h-12 rounded-full bg-slate-100 border-2 border-amber-500 flex items-center justify-center overflow-hidden cursor-pointer shrink-0">
                      {regAvatar ? (
                        <img src={regAvatar} alt="Foto do condutor" className="w-full h-full object-cover" />
                      ) : (
                        <Camera className="w-5 h-5 text-amber-700" />
                      )}
                      <input type="file" accept="image/*" onChange={handleRegAvatarUpload} className="hidden" />
                    </label>
                    <div className="text-xs">
                      <span className="font-bold text-slate-900 block">Foto de Perfil * (Obrigatória)</span>
                      <span className="text-slate-600">
                        {uploadingRegDoc === 'foto_perfil'
                          ? 'Enviando foto...'
                          : regAvatar
                          ? 'Foto anexada com sucesso ✓'
                          : 'Toque ao lado para enviar sua foto'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Nome Completo *
                      </label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Ex: João da Silva"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        WhatsApp / Celular com DDD *
                      </label>
                      <input
                        type="tel"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="(19) 98765-4321"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        CPF do Titular *
                      </label>
                      <input
                        type="text"
                        required
                        value={regCpf}
                        onChange={(e) => setRegCpf(e.target.value)}
                        placeholder="000.000.000-00"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Número da CNH (com EAR "Exerce Atividade Remunerada" Ativo) *
                      </label>
                      <input
                        type="text"
                        required
                        value={regCnh}
                        onChange={(e) => setRegCnh(e.target.value)}
                        placeholder={
                          regCategory === 'moto_entrega'
                            ? 'Ex: 01234567890 - Categoria A (EAR Ativo)'
                            : 'Ex: 01234567890 - Categoria B (EAR Ativo)'
                        }
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Sua Chave PIX Pessoal (para receber seus 85%)
                      </label>
                      <input
                        type="text"
                        value={regPixKey}
                        onChange={(e) => setRegPixKey(e.target.value)}
                        placeholder="CPF, E-mail ou Celular"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>
                  </div>
                </div>

                {/* Seção 3: Veículo e Equipamentos da Categoria Selecionada */}
                <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-2">
                      {regCategory === 'moto_entrega' ? <Bike className="w-5 h-5 text-amber-700" /> : <Car className="w-5 h-5 text-amber-700" />}
                      <h4 className="font-heading font-black text-slate-950 text-base">
                        3. Dados do Veículo & Equipamentos de {selectedGuide.title}
                      </h4>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-700 bg-white px-2.5 py-0.5 rounded-full border border-slate-300">
                      Categoria Ativa: {selectedGuide.title}
                    </span>
                  </div>

                  {/* Modelos Sugeridos da Categoria para Seleção Rápida */}
                  {presets.length > 0 && (
                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 block mb-1.5">
                        Modelos Populares de {selectedGuide.title} (Clique para preencher rápido):
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {presets.map((pm, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleSelectPresetModel(pm)}
                            className={`text-xs px-2.5 py-1.5 rounded-lg border font-semibold cursor-pointer transition-all ${
                              regModel === pm.name
                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-amber-500'
                            }`}
                          >
                            {pm.name} {pm.year ? `(${pm.year})` : ''} {pm.highlight ? `• ${pm.highlight}` : ''}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        {regCategory === 'moto_entrega'
                          ? 'Modelo da Motocicleta (ex: Honda CG 160 Titan) *'
                          : 'Modelo do Veículo (ex: Toyota Corolla / Onix / Argo) *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={regModel}
                        onChange={(e) => setRegModel(e.target.value)}
                        placeholder="Ex: Honda CG 160 / Toyota Corolla / Onix"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Ano de Fabricação *
                      </label>
                      <input
                        type="number"
                        required
                        value={regYear}
                        onChange={(e) => setRegYear(e.target.value)}
                        placeholder="Ex: 2022"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Placa do Veículo *
                      </label>
                      <input
                        type="text"
                        required
                        value={regPlate}
                        onChange={(e) => setRegPlate(e.target.value)}
                        placeholder="ABC-1234 ou Mercosul"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium uppercase"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                        Cor Predominante *
                      </label>
                      <input
                        type="text"
                        required
                        value={regColor}
                        onChange={(e) => setRegColor(e.target.value)}
                        placeholder="Ex: Prata, Preto, Branco, Cinza, Vermelho"
                        className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                      />
                    </div>

                    {/* Campo Específico para Motoboy de Entregas: Tipo de Baú / Bag */}
                    {regCategory === 'moto_entrega' && (
                      <div className="sm:col-span-2">
                        <label className="text-xs sm:text-sm font-bold text-slate-700 mb-1 block">
                          Tipo de Compartimento de Carga / Baú *
                        </label>
                        <select
                          value={regTrunkType}
                          onChange={(e) => setRegTrunkType(e.target.value)}
                          className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium cursor-pointer"
                        >
                          <option value="Baú 90 Litros">Baú 90 Litros (Mínimo Entregas)</option>
                          <option value="Baú 100 Litros">Baú 100 Litros</option>
                          <option value="Baú 120 Litros">Baú 120 Litros</option>
                          <option value="Baú 135 Litros">Baú 135 Litros</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Fotos Obrigatórias: CNH (Frente), CNH (Verso), CRLV e Veículo */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                    <label className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border-2 border-dashed cursor-pointer text-center gap-2 transition-colors ${regCnhFrontPhoto ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-300 hover:border-amber-500'}`}>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleRegDocPhotoUpload(e, 'cnh_frente', setRegCnhFrontPhoto)}
                      />
                      {uploadingRegDoc === 'cnh_frente' ? (
                        <span className="text-xs font-bold text-amber-700">Enviando CNH Frente...</span>
                      ) : regCnhFrontPhoto ? (
                        <>
                          <img src={regCnhFrontPhoto} alt="CNH Frente" className="w-full h-24 object-cover rounded-xl" />
                          <span className="text-xs font-bold text-emerald-700">CNH (Frente) ✓</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-5 h-5 text-amber-600" />
                          <span className="text-xs font-bold text-slate-800">Foto da CNH (Frente) *</span>
                          <span className="text-[11px] text-rose-600 font-bold">Obrigatória</span>
                        </>
                      )}
                    </label>

                    <label className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border-2 border-dashed cursor-pointer text-center gap-2 transition-colors ${regCnhBackPhoto ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-300 hover:border-amber-500'}`}>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleRegDocPhotoUpload(e, 'cnh_verso', setRegCnhBackPhoto)}
                      />
                      {uploadingRegDoc === 'cnh_verso' ? (
                        <span className="text-xs font-bold text-amber-700">Enviando CNH Verso...</span>
                      ) : regCnhBackPhoto ? (
                        <>
                          <img src={regCnhBackPhoto} alt="CNH Verso" className="w-full h-24 object-cover rounded-xl" />
                          <span className="text-xs font-bold text-emerald-700">CNH (Verso) ✓</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-5 h-5 text-amber-600" />
                          <span className="text-xs font-bold text-slate-800">Foto da CNH (Verso) *</span>
                          <span className="text-[11px] text-rose-600 font-bold">Obrigatória</span>
                        </>
                      )}
                    </label>

                    <label className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border-2 border-dashed cursor-pointer text-center gap-2 transition-colors ${regCrlvPhoto ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-300 hover:border-amber-500'}`}>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleRegDocPhotoUpload(e, 'crlv', setRegCrlvPhoto)}
                      />
                      {uploadingRegDoc === 'crlv' ? (
                        <span className="text-xs font-bold text-amber-700">Enviando CRLV...</span>
                      ) : regCrlvPhoto ? (
                        <>
                          <img src={regCrlvPhoto} alt="CRLV" className="w-full h-24 object-cover rounded-xl" />
                          <span className="text-xs font-bold text-emerald-700">CRLV do Veículo ✓</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-5 h-5 text-amber-600" />
                          <span className="text-xs font-bold text-slate-800">Foto do CRLV *</span>
                          <span className="text-[11px] text-rose-600 font-bold">Obrigatória</span>
                        </>
                      )}
                    </label>

                    <label className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border-2 border-dashed cursor-pointer text-center gap-2 transition-colors ${regVehiclePhoto ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-300 hover:border-amber-500'}`}>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          handleRegDocPhotoUpload(
                            e,
                            regCategory === 'moto_entrega'
                              ? 'foto_moto'
                              : 'foto_carro',
                            setRegVehiclePhoto
                          )
                        }
                      />
                      {uploadingRegDoc === 'foto_moto' || uploadingRegDoc === 'foto_carro' ? (
                        <span className="text-xs font-bold text-amber-700">Enviando foto...</span>
                      ) : regVehiclePhoto ? (
                        <>
                          <img src={regVehiclePhoto} alt="Veículo" className="w-full h-24 object-cover rounded-xl" />
                          <span className="text-xs font-bold text-emerald-700">
                            {regCategory === 'moto_entrega' ? 'Foto da Moto ✓' : 'Foto do Carro ✓'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-5 h-5 text-amber-600" />
                          <span className="text-xs font-bold text-slate-800">
                            {regCategory === 'moto_entrega' ? 'Foto da Moto *' : 'Foto do Carro (Frente) *'}
                          </span>
                          <span className="text-[11px] text-rose-600 font-bold">Obrigatória</span>
                        </>
                      )}
                    </label>
                  </div>

                  {/* Alerta em tempo real de ano mínimo por modalidade */}
                  {(() => {
                    const y = parseInt(regYear, 10);
                    if (!regYear || Number.isNaN(y)) return null;
                    if (regCategory === 'economica' && y < 2015) {
                      return (
                        <div className="bg-rose-50 border-2 border-rose-400 text-rose-950 text-xs sm:text-sm p-3.5 rounded-2xl font-bold flex items-center gap-2">
                          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                          <span>Seu veículo não atende aos requisitos de Motorista Econômico (mínimo 2015). Escolha outra modalidade ou cadastre outro veículo.</span>
                        </div>
                      );
                    }
                    if (regCategory === 'moto_entrega' && y < 2015) {
                      return (
                        <div className="bg-rose-50 border-2 border-rose-400 text-rose-950 text-xs sm:text-sm p-3.5 rounded-2xl font-bold flex items-center gap-2">
                          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                          <span>Sua moto não atende aos requisitos de Motoboy Entregas (mínimo 2015, 125cc+). Cadastre uma moto a partir de 2015.</span>
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {/* Validador Visual do Modelo Confort em Tempo Real */}
                  {regCategory === 'confort' && (
                    <div
                      className={`p-4 rounded-2xl border-2 transition-all space-y-1.5 ${
                        comfortCheck.eligible
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                          : 'bg-rose-50 border-rose-400 text-rose-950'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {comfortCheck.eligible ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                          )}
                          <span className="font-heading font-black text-sm sm:text-base">
                            {comfortCheck.eligible
                              ? 'VEÍCULO APROVADO PARA O MODELO CONFORT'
                              : 'VEÍCULO NÃO ATENDE EXIGÊNCIAS DO CONFORT'}
                          </span>
                        </div>
                        <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white border shadow-sm">
                          Ano mínimo: {comfortCheck.minYearRequired}+
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm font-medium">
                        {comfortCheck.feedbackMessage}
                      </p>
                    </div>
                  )}

                  {/* Checkbox Obrigatório de Confirmação das Exigências */}
                  <label className="bg-amber-50 border-2 border-amber-400 rounded-xl p-3.5 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regRequirementsConfirmed}
                      onChange={(e) => setRegRequirementsConfirmed(e.target.checked)}
                      className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-amber-500 cursor-pointer shrink-0"
                    />
                    <span className="text-xs sm:text-sm text-slate-950 font-black cursor-pointer">
                      Li e confirmo que meu veículo atende a todas as exigências acima
                    </span>
                  </label>
                </div>

                {/* Selo de Auditoria e Criptografia */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm text-slate-700 font-medium">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                    <span>Auditoria automática de antecedentes criminais, dados veiculares e CNH válida</span>
                  </div>
                  <span className="text-xs text-emerald-700 font-bold bg-emerald-50 px-2.5 py-0.5 rounded border border-emerald-200 shrink-0">
                    Criptografia Segura
                  </span>
                </div>

                <LegalConsentSection
                  acceptedContract={acceptedContract}
                  acceptedTerms={acceptedTerms}
                  acceptedLgpd={acceptedLgpd}
                  acceptedPrivacy={acceptedPrivacy}
                  onChangeContract={setAcceptedContract}
                  onChangeTerms={setAcceptedTerms}
                  onChangeLgpd={setAcceptedLgpd}
                  onChangePrivacy={setAcceptedPrivacy}
                  onOpenPrivacyPage={onOpenPrivacyPage}
                  theme="light"
                />

                {regError && (
                  <div className="bg-rose-50 border-2 border-rose-400 text-rose-800 text-sm p-4 rounded-2xl font-bold flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                      <span>{regError}</span>
                    </div>
                    {(regError.includes('cadastrado') || regError.includes('Entrar')) && (
                      <div className="flex flex-wrap gap-2 pl-7">
                        <button
                          type="button"
                          onClick={() => {
                            setLoginEmail(regEmail.replace(/\s+/g, '').trim().toLowerCase());
                            setActiveSubTab('login');
                            setRegError(null);
                          }}
                          className="text-xs px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
                        >
                          Ir para Entrar
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsForgotPasswordOpen(true)}
                          className="text-xs px-3 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 font-bold cursor-pointer"
                        >
                          Esqueci minha senha
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Botão de Finalização com Categoria Específica */}
                <button
                  type="submit"
                  disabled={isRegistering}
                  className={`w-full font-heading font-black py-4 px-6 rounded-2xl transition-all text-sm sm:text-base border uppercase tracking-wider ${
                    isRegistering
                      ? 'bg-slate-300 text-slate-600 border-slate-400 cursor-not-allowed opacity-80'
                      : !regRequirementsConfirmed || !acceptedContract || !acceptedTerms || !acceptedLgpd || !acceptedPrivacy
                      ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-amber-500 cursor-pointer'
                      : 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer shadow-lg shadow-blue-600/25 border-blue-500 active:scale-[0.99]'
                  }`}
                >
                  {isRegistering
                    ? 'VERIFICANDO E ENVIANDO PARA APROVAÇÃO...'
                    : regRequirementsConfirmed && acceptedContract && acceptedTerms && acceptedLgpd && acceptedPrivacy
                    ? `Enviar cadastro para aprovação (${selectedGuide.title})`
                    : 'Marque os 4 documentos para trabalhar'}
                </button>
              </form>
            )}
          </div>
        );
      })()}

      {/* SUBTAB 4: GANHOS DO CONDUTOR */}
      {activeSubTab === 'subscription' && (
        <div className="space-y-4">
          {/* Card Principal de Ganhos */}
          <div className="bg-white border-2 border-slate-200 rounded-3xl p-6 sm:p-7 shadow-lg space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <span className="text-xs font-mono font-black uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 inline-block mb-1">
                  MODELO OFICIAL DE REPASSE RACE
                </span>
                <h2 className="font-heading font-black text-slate-950 text-xl sm:text-2xl">
                  {getDriverEarningsStatusText(false)}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 font-medium mt-1">
                  Pagamento toda sexta via PIX
                </p>
              </div>

              <div className="flex flex-col items-start sm:items-end gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-heading font-black tracking-wider uppercase border shadow-xs bg-emerald-100 text-emerald-800 border-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>CONTA ATIVA E LIBERADA</span>
                </span>
                <span className="text-xs sm:text-sm font-heading font-bold text-slate-700">
                  Pronto para receber chamados
                </span>
              </div>
            </div>

            {/* Exemplos Práticos de Ganhos Líquidos */}
            <div className="space-y-3">
              <h4 className="font-heading font-black text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#ff6a00]" />
                <span>Exemplos de Ganhos Líquidos por Categoria</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Exemplo 1: Motorista */}
                <div className="p-4 bg-orange-50/60 rounded-2xl border border-orange-200 space-y-2">
                  <span className="text-xs font-heading font-black text-[#ff6a00] uppercase block">
                    Motorista Econômico / Confort
                  </span>
                  <div className="space-y-1 text-xs pt-1 border-t border-orange-200">
                    <p className="font-black text-emerald-700 flex items-center justify-between">
                      <span>VOCÊ RECEBE:</span>
                      <span className="font-mono text-base">R$ 17,00</span>
                    </p>
                  </div>
                </div>

                {/* Exemplo 2: Motoboy Entregas */}
                <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200 space-y-2">
                  <span className="text-xs font-heading font-black text-amber-700 uppercase block">
                    Motoboy Entregas
                  </span>
                  <div className="space-y-1 text-xs pt-1 border-t border-amber-200">
                    <p className="font-black text-emerald-700 flex items-center justify-between">
                      <span>VOCÊ RECEBE:</span>
                      <span className="font-mono text-base">R$ 10,20</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Cadastro da Chave PIX do Condutor para Saques */}
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs sm:text-sm font-heading font-black text-slate-900 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-emerald-600" />
                  <span>Sua Chave PIX Cadastrada para Recebimento de Saques</span>
                </label>
                <span className="text-[11px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Repasse Direto 85%
                </span>
              </div>
              <p className="text-xs text-slate-600 font-medium">
                Mantenha sua chave PIX atualizada (CPF, telefone, e-mail ou aleatória) para envio dos saques:
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={driverPixKey}
                  onChange={(e) => setDriverPixKey(e.target.value)}
                  placeholder="Ex: 123.456.789-00 ou motorista@banco.com.br"
                  className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono text-slate-800 focus:outline-hidden focus:border-emerald-500 shadow-xs"
                />
                <button
                  type="button"
                  onClick={handleSaveDriverPixKey}
                  className="bg-slate-900 hover:bg-slate-800 text-white font-heading font-black px-5 py-2.5 rounded-xl text-xs sm:text-sm transition-all cursor-pointer shadow-sm flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Salvar Chave PIX</span>
                </button>
              </div>
              {savedDriverPixNotice && (
                <p className="text-xs text-emerald-700 font-bold flex items-center gap-1 animate-fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Chave PIX salva e vinculada ao seu perfil de {conductorLabel.toLowerCase()} com sucesso!</span>
                </p>
              )}
            </div>

            {/* Ação: Ir para Carteira e Saques */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('dashboard');
                  setDashboardSection('ganhos');
                }}
                className="w-full bg-[#ff6a00] hover:bg-[#e05e00] active:scale-98 text-white font-heading font-black py-4 px-6 rounded-2xl shadow-xl transition-all cursor-pointer text-base sm:text-lg flex items-center justify-center gap-3"
              >
                <Wallet className="w-6 h-6 text-white" />
                <span>VER MEU SALDO E SOLICITAR SAQUE</span>
              </button>
            </div>
          </div>
        </div>
      )}



      {/* Modal de Permissão de Som na primeira vez que clicar em FICAR ONLINE */}
      {isSoundPermissionPromptOpen && (
        <div className="fixed inset-0 z-[1300] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#ff6a00] rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 text-center animate-fade-in">
            <div className="w-14 h-14 rounded-2xl bg-[#ff6a00]/15 text-[#ff6a00] border border-[#ff6a00]/30 flex items-center justify-center mx-auto">
              <Volume2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-heading font-black text-slate-950 text-lg sm:text-xl">
                Permitir som para ouvir as chamadas?
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                Quando chegar uma nova corrida, o aplicativo vai tocar um som alto de chamada e vibrar o celular até você aceitar ou recusar.
              </p>
            </div>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  markDriverSoundPermissionAsked();
                  setAudioEnabled(true);
                  const res = await unlockDriverCallAudio(true);
                  setIsLowVolumeWarning(res.lowVolume || res.blocked);
                  setIsSoundPermissionPromptOpen(false);
                  executeToggleOnline(true);
                }}
                className="w-full py-3.5 px-4 rounded-2xl bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-sm uppercase tracking-wider shadow-lg cursor-pointer"
              >
                Permitir Som e Ficar Online
              </button>
              <button
                type="button"
                onClick={() => {
                  markDriverSoundPermissionAsked();
                  setIsSoundPermissionPromptOpen(false);
                  setIsLowVolumeWarning(true);
                  executeToggleOnline(true);
                }}
                className="w-full py-2.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-heading font-bold text-xs cursor-pointer"
              >
                Agora não
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Navegação GPS com Card Fixo da Corrida embaixo para o Condutor */}
      {isDriverGpsOpen && (
        <DriverGpsNavigationModal
          driver={currentDriver}
          ride={acceptedDriverRide || activeRide}
          onClose={() => setIsDriverGpsOpen(false)}
          onOpenSupport={onOpenSupport}
          onCancelRide={() => {
            const rid = acceptedDriverRide?.id || activeRide?.id;
            if (rid) updateCorridaStatusSupabase(rid, 'cancelada').catch(() => {});
            setIsDriverGpsOpen(false);
            setAcceptedDriverRide(null);
            setAcceptedRideNotice('Corrida cancelada.');
          }}
          onCompleteRide={(finishedRide) => {
            const targetRide = finishedRide || acceptedDriverRide || activeRide;
            const isCash =
              targetRide?.paymentMethod === 'money' || targetRide?.paymentMethod === 'dinheiro';
            const totalRideVal = targetRide?.price || 0;
            const grossFareForSplit = targetRide?.originalPrice ?? totalRideVal;
            const split = calculateRideSplitForDriver(grossFareForSplit, currentDriver, targetRide?.createdAt);
            const driverEarns = split.driverEarnings;
            const raceCommission = split.platformFee;
            const didPassengerNotPay = Boolean(finishedRide?.nonPaymentReported);
            let updatedWalletSaldo = getDriverBalance(currentDriver.id, currentDriver.walletBalance || 0);

            if (isCash && didPassengerNotPay && targetRide) {
              reportPassengerCashNonPaymentSupabase({
                ride: targetRide,
                driver: currentDriver,
              }).catch(() => {});
              updatedWalletSaldo = addDriverEarnings(currentDriver.id, driverEarns);
              syncDriverWalletSaldoSupabase({
                driverId: currentDriver.id,
                driverEmail: currentDriver.email,
                saldo: updatedWalletSaldo,
              }).catch(() => {});
              if (onTriggerToast) {
                onTriggerToast(
                  `Calote registrado • Repasse garantido!`,
                  `Dívida registrada no passageiro. A Race garante seu repasse (VOCÊ RECEBE: ${formatBRL(driverEarns)}) na sexta-feira mesmo assim!`,
                  'financial'
                );
              }
            } else {
              if (!isCash && driverEarns > 0) {
                updatedWalletSaldo = addDriverEarnings(currentDriver.id, driverEarns);
                syncDriverWalletSaldoSupabase({
                  driverId: currentDriver.id,
                  driverEmail: currentDriver.email,
                  saldo: updatedWalletSaldo,
                }).catch(() => {});
              }
            }

            checkAndAwardReferralBonusSupabase({
              driverId: currentDriver.id,
              driverEmail: currentDriver.email,
            }).catch(() => {});
            if (targetRide?.passengerId || targetRide?.passengerEmail) {
              checkAndAwardReferralBonusSupabase({
                userId: targetRide.passengerId,
                userEmail: targetRide.passengerEmail,
              }).catch(() => {});
            }

            const updatedDriverPayload: Driver = {
              ...currentDriver,
              status: 'online',
              lat: driverCurrentLat || currentDriver.lat,
              lng: driverCurrentLng || currentDriver.lng,
              walletBalance: updatedWalletSaldo,
              earningsToday: currentDriver.earningsToday + driverEarns,
              earningsWeek: currentDriver.earningsWeek + driverEarns,
              totalRides: currentDriver.totalRides + 1,
            };
            onUpdateDriver(updatedDriverPayload);

            // Volta imediatamente para ONLINE no radar e grava no Supabase pronto para próxima chamada
            setIsOnline(true);
            setCloudSearchingRide(null);
            setAcceptedDriverRide(null);
            setIsDriverGpsOpen(false);
            startOnlineAudioKeepalive();
            updateDriverOnlineStatusDetailedSupabase({
              id: currentDriver.id,
              email: currentDriver.email,
              status: 'online',
              lat: driverCurrentLat || currentDriver.lat,
              lng: driverCurrentLng || currentDriver.lng,
              approvalStatus: currentDriver.approvalStatus,
              documentosAceitos: currentDriver.documentosAceitos,
            })
              .then((res) => {
                setOnlineSyncDiagnostic({
                  synced: res.success,
                  statusText: res.success ? 'ONLINE SALVO NO BANCO: SIM' : 'ONLINE SALVO NO BANCO: NÃO',
                  error: res.error,
                });
              })
              .catch(() => {});

            if (targetRide && onRideFinalized) {
              onRideFinalized({
                ...targetRide,
                status: 'finalizada',
                driverEarnings: driverEarns,
                platformFee: raceCommission,
                completedAt: targetRide.completedAt || new Date().toISOString(),
              });
            }

            setAcceptedRideNotice(
              isCash
                ? didPassengerNotPay
                  ? `Passageiro NÃO pagou. Dívida bloqueou o passageiro no app e VOCÊ RECEBE: ${formatBRL(driverEarns)} na sexta-feira mesmo assim! Você voltou para ONLINE no radar.`
                  : `Corrida finalizada! VOCÊ RECEBE: ${formatBRL(driverEarns)}. Você voltou para ONLINE no radar.`
                : `Corrida finalizada! VOCÊ RECEBE: ${formatBRL(driverEarns)}. Você voltou para ONLINE no radar.`
            );
          }}
        />
      )}

      {/* Modal Esqueci a senha */}
      <ForgotPasswordModal
        isOpen={isForgotPasswordOpen}
        onClose={() => setIsForgotPasswordOpen(false)}
        initialIdentifier={loginEmail}
        onPasswordResetSuccess={(resolvedIdentifier, successMessage) => {
          setLoginFeedback(null);
          setLoginEmail(resolvedIdentifier);
          setLoginPassword('');
          setLoginSuccessNotice(successMessage);
          setActiveSubTab('login');
        }}
      />
    </div>
  );
};
