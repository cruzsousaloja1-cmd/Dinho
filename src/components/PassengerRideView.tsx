import React, { useState, useEffect, useRef } from 'react';
import { 
  AppUser,
  Driver, 
  LocationPoint, 
  Ride, 
  RideModalityDetails,
  VehicleCategory 
} from '../types';
import { VEHICLE_CATEGORIES, calculateFare, formatBRL, generateUniqueRideConfirmationCode } from '../services/pricingService';
import { computePassengerCreditBreakdown } from '../services/promoService';
import { isAppUserDriver } from '../services/userService';
import { FINAL_RIDE_MESSAGE, WEEKLY_FEE_TEXT } from '../config/pricing';
import { fetchUsuarioPhotoByIdentity, normalizeRideCategory, getOnlineDriversDiagnosticSupabase } from '../supabase';
import { 
  searchAddressAutocomplete, 
  calculateDistanceKm, 
  requestCurrentLocationFast,
  parseStructuredIndaiatubaAddress,
  correctNeighborhoodForIndaiatubaStreet,
  saveStreetAddressOverride,
  clearSavedPickupGpsStorage,
  hasAddressNumber,
  extractAddressNumber,
  openAppLocationSettings,
  GPS_CHROME_PRECISE_RETRY_MESSAGE,
  GPS_PERMISSION_DENIED_MESSAGE,
  AddressSuggestion,
  NearbyKnownGpsPlace,
  POPULAR_DATABASE_LOCATIONS,
  getAddressSuggestionDisplay
} from '../services/addressSearchService';
import { 
  Car, 
  Sparkles, 
  Bike, 
  PackageCheck, 
  MapPin, 
  Navigation, 
  Clock, 
  CreditCard, 
  QrCode, 
  Wallet, 
  CheckCircle2, 
  ShieldCheck, 
  Star, 
  Phone, 
  Lock,
  Search,
  Loader2,
  Crosshair,
  X,
  Zap,
  ArrowRight,
  Power,
  Maximize2,
  AlertTriangle,
  Route,
  Volume2,
  VolumeX,
  ArrowLeft,
  Copy,
  Check,
  ExternalLink,
  Users,
  Package,
  Scale,
  User,
  Banknote,
  Mic
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  isAudioEnabled,
  toggleAudio,
  notifyDriverArrived,
  notifyRideFinished
} from '../services/audioNotificationService';
import {
  VOICE_NOT_UNDERSTOOD_MESSAGE,
  VOICE_PLACE_NOT_FOUND_MESSAGE,
  cancelVoiceFeedbackPtBr,
  ensureMicrophonePermission,
  searchVoiceDestinationPlaces,
  speakVoiceFeedbackPtBr,
  startPortugueseVoiceCapture,
  stopActiveVoiceRecognition,
  type ParsedVoiceRideCommand,
  type VoicePlaceCandidate,
} from '../services/voiceRideService';
import {
  linkTypedAddressToLastMissingPlace,
  loadApprovedReferencePlaces,
  recordMissingPlaceSearch,
} from '../services/missingPlacesLearningService';
import {
  createAsaasPixPayment,
  createAsaasCardPayment,
  payAsaasPaymentWithCreditCard,
  checkAsaasPaymentStatus,
  generateFallbackPixCopiaECola,
  AsaasPaymentResult,
} from '../services/asaasService';

interface PassengerRideViewProps {
  onStartRide: (
    ride: Ride
  ) =>
    | Promise<{ success: boolean; error?: string } | boolean | void>
    | { success: boolean; error?: string }
    | boolean
    | void;
  activeRide: Ride | null;
  onCancelRide: () => void;
  onCompleteRide: () => void;
  onReturnToHome?: () => void;
  onSubmitRating: (rating: number, comment: string) => void;
  pickup: LocationPoint | null;
  destination: LocationPoint | null;
  setPickup: (p: LocationPoint | null) => void;
  setDestination: (d: LocationPoint | null) => void;
  onSelectOnMap: (type: 'pickup' | 'destination') => void;
  availableDrivers: Driver[];
  mapElement?: React.ReactNode;
  currentUser?: AppUser | null;
  currentDriver?: Driver;
  loginSuccessBanner?: string | null;
  onClearLoginBanner?: () => void;
  onOpenFullMap?: () => void;
  passengerDebt?: {
    debtAmount: number;
    isBlocked: boolean;
    unpaidRideIds: string[];
  };
  onClearPassengerDebt?: (
    asaasPaymentId: string,
    asaasStatus: 'RECEIVED' | 'CONFIRMED'
  ) => Promise<void> | void;
  selectedCategoryProp?: VehicleCategory;
  onCategoryChange?: (category: VehicleCategory) => void;
  paymentMethodProp?: 'pix' | 'credit_card' | 'dinheiro';
  onPaymentMethodChange?: (method: 'pix' | 'credit_card' | 'dinheiro') => void;
  optionsLaunchNonce?: number;
  hasSearchedRoute?: boolean;
  onRouteSearched?: (searched: boolean) => void;
}

export const PassengerRideView: React.FC<PassengerRideViewProps> = ({
  onStartRide,
  activeRide,
  onCancelRide,
  onCompleteRide,
  onReturnToHome,
  onSubmitRating,
  pickup,
  destination,
  setPickup,
  setDestination,
  onSelectOnMap,
  availableDrivers,
  mapElement,
  currentUser,
  currentDriver,
  loginSuccessBanner,
  onClearLoginBanner,
  onOpenFullMap,
  passengerDebt,
  onClearPassengerDebt,
  selectedCategoryProp,
  onCategoryChange,
  paymentMethodProp,
  onPaymentMethodChange,
  optionsLaunchNonce = 0,
  hasSearchedRoute = false,
  onRouteSearched,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<VehicleCategory>(
    selectedCategoryProp || 'economica'
  );
  const [paymentMethod, setPaymentMethod] = useState<
    'pix' | 'credit_card' | 'money' | 'dinheiro' | 'race_pay'
  >(paymentMethodProp || 'pix');
  const [pickupInput, setPickupInput] = useState(pickup?.address || '');
  const [destInput, setDestInput] = useState(destination?.address || '');

  const isCashMethod = (m?: string) => m === 'money' || m === 'dinheiro';
  const isRideMapAllowed = Boolean(
    activeRide && (activeRide.paymentStatus === 'paid' || isCashMethod(activeRide.paymentMethod))
  );

  // Estados do Fluxo do Passageiro:
  // 1. 'search': Entrada dos endereços de embarque e destino com número + botão "Buscar corrida"
  // 2. 'options': Mostra as 3 modalidades com VALOR FINAL (Confort bloqueia se 0 motoristas Confort online)
  // 3. 'details': Campos obrigatórios EXCLUSIVOS da modalidade escolhida (botão cinza desabilitado se faltar algo)
  // 4. 'payment': Página de Pagamento ("Você escolheu [Categoria] - R$ [Valor]") -> aprovado vai DIRETO para FullMapView
  const [passengerStep, setPassengerStep] = useState<'search' | 'options' | 'details' | 'payment'>('search');

  // Campos obrigatórios por modalidade
  const [passengerCount, setPassengerCount] = useState<number | null>(null);
  const [deliveryDescription, setDeliveryDescription] = useState('');
  const [deliveryWeight, setDeliveryWeight] = useState<'' | 'Até 1 kg' | '1 a 5 kg' | '5 a 10 kg'>('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [whoPays, setWhoPays] = useState<'' | 'remetente' | 'destinatario'>('');

  const [isPaidInApp, setIsPaidInApp] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [isSubmittingRide, setIsSubmittingRide] = useState(false);
  const [pixCopied, setPixCopied] = useState(false);
  const [rideCodeCopied, setRideCodeCopied] = useState(false);
  const [livePassengerAvatar, setLivePassengerAvatar] = useState('');
  const [liveDriverAvatar, setLiveDriverAvatar] = useState('');
  const [liveDriverProfile, setLiveDriverProfile] = useState<{
    name?: string;
    avatar?: string;
    vehicleModel?: string;
    vehiclePlate?: string;
    vehicleColor?: string;
    phone?: string;
  } | null>(null);
  const [driverImgError, setDriverImgError] = useState(false);
  const prevActiveRideRef = useRef<Ride | null>(activeRide);

  useEffect(() => {
    const hadRide = Boolean(prevActiveRideRef.current);
    prevActiveRideRef.current = activeRide;
    if (hadRide && !activeRide) {
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
      setPassengerStep('search');
      setDestInput('');
      setRideDiagnosticInfo(null);
      setDeliveryDescription('');
      setDeliveryWeight('');
      setRecipientName('');
      setRecipientPhone('');
      setWhoPays('');
      setPassengerCount(null);
      setIsPaidInApp(false);
      setIsProcessingPayment(false);
      setAsaasConfirmedStatus('PENDING');
      setAsaasPayment(null);
      setPaymentBlockedError(null);
      autoConfirmedPaymentIdRef.current = null;
      setLiveDriverProfile(null);
      setDriverImgError(false);
    }
  }, [activeRide]);

  useEffect(() => {
    setDriverImgError(false);
  }, [activeRide?.id, activeRide?.driver?.avatar, liveDriverAvatar]);

  useEffect(() => {
    if (!activeRide) {
      setLivePassengerAvatar('');
      setLiveDriverAvatar('');
      setLiveDriverProfile(null);
      return;
    }
    const knownPassenger = activeRide.passengerAvatar || currentUser?.avatar || '';
    const knownDriver = activeRide.driver?.avatar || '';
    if (knownPassenger) setLivePassengerAvatar(knownPassenger);
    if (knownDriver) setLiveDriverAvatar(knownDriver);

    let cancelled = false;
    const sync = async () => {
      if (!knownPassenger && (activeRide.passengerName || currentUser?.name)) {
        try {
          const p = await fetchUsuarioPhotoByIdentity({
            id: currentUser?.id,
            email: currentUser?.email,
            phone: activeRide.passengerPhone || currentUser?.phone,
            name: activeRide.passengerName || currentUser?.name,
          });
          if (!cancelled && p?.avatar) setLivePassengerAvatar(p.avatar);
        } catch {}
      }
      const dNameLower = String(activeRide.driver?.name || '').trim().toLowerCase();
      const isGenericName =
        !dNameLower ||
        dNameLower === 'motorista' ||
        dNameLower === 'motorista race' ||
        dNameLower === 'condutor' ||
        dNameLower === 'condutor race' ||
        dNameLower === 'motoboy' ||
        dNameLower === 'motoboy entregas';
      const needsDriverHydration =
        !knownDriver ||
        isGenericName ||
        !activeRide.driver?.vehiclePlate ||
        !activeRide.driver?.vehicleModel;

      if (
        needsDriverHydration &&
        (activeRide.driver?.id ||
          activeRide.driver?.email ||
          activeRide.driver?.phone ||
          (!isGenericName && activeRide.driver?.name))
      ) {
        try {
          const d = await fetchUsuarioPhotoByIdentity({
            id: activeRide.driver.id,
            email: activeRide.driver.email,
            phone: activeRide.driver.phone,
            name: !isGenericName ? activeRide.driver.name : undefined,
          });
          if (!cancelled && d) {
            if (d.avatar) setLiveDriverAvatar(d.avatar);
            setLiveDriverProfile(d);
          }
        } catch {}
      }
    };
    sync();
    return () => {
      cancelled = true;
    };
  }, [
    activeRide?.id,
    activeRide?.status,
    activeRide?.passengerAvatar,
    activeRide?.passengerName,
    activeRide?.passengerPhone,
    activeRide?.driver?.id,
    activeRide?.driver?.email,
    activeRide?.driver?.phone,
    activeRide?.driver?.name,
    activeRide?.driver?.avatar,
    activeRide?.driver?.vehiclePlate,
    activeRide?.driver?.vehicleModel,
    currentUser?.id,
    currentUser?.email,
    currentUser?.phone,
    currentUser?.name,
    currentUser?.avatar,
  ]);

  // Estados Asaas (somente libera após RECEIVED ou CONFIRMED real)
  const [asaasPayment, setAsaasPayment] = useState<AsaasPaymentResult | null>(null);
  const [asaasConfirmedStatus, setAsaasConfirmedStatus] = useState<
    'PENDING' | 'RECEIVED' | 'CONFIRMED' | 'OVERDUE' | 'REFUNDED'
  >('PENDING');
  const [paymentBlockedError, setPaymentBlockedError] = useState<string | null>(null);
  const [rideDiagnosticInfo, setRideDiagnosticInfo] = useState<{
    saved: boolean | null;
    rideId?: string;
    error?: any;
    searchedCategory: string;
    categoryCount: number;
    categorySummary: string;
    rawDbRows: any[];
  } | null>(null);
  const [isLoadingAsaas, setIsLoadingAsaas] = useState(false);
  const [isPollingAsaas, setIsPollingAsaas] = useState(false);
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardHolderCpf, setCardHolderCpf] = useState('');
  const [cardHolderCep, setCardHolderCep] = useState('');
  const pollingTimerRef = useRef<any>(null);
  const autoConfirmedPaymentIdRef = useRef<string | null>(null);

  // Estados de quitação de dívida de corrida em dinheiro não paga (PIX Asaas obrigatório)
  const [asaasDebtPayment, setAsaasDebtPayment] = useState<AsaasPaymentResult | null>(null);
  const [asaasDebtStatus, setAsaasDebtStatus] = useState<'PENDING' | 'RECEIVED' | 'CONFIRMED'>('PENDING');
  const [isLoadingDebtAsaas, setIsLoadingDebtAsaas] = useState(false);
  const [isDebtPaid, setIsDebtPaid] = useState(false);
  const [debtPixCopied, setDebtPixCopied] = useState(false);
  const [isClearingDebt, setIsClearingDebt] = useState(false);
  const debtPollingRef = useRef<any>(null);

  const hasOpenDebt = Boolean(passengerDebt?.isBlocked && (passengerDebt?.debtAmount || 0) > 0);

  // Address validation banner state
  const [addressValidationError, setAddressValidationError] = useState<string | null>(null);

  // Automatic search and suggestions state
  const [pickupSuggestions, setPickupSuggestions] = useState<AddressSuggestion[]>([]);
  const [destSuggestions, setDestSuggestions] = useState<AddressSuggestion[]>([]);
  const [activeDropdown, setActiveDropdown] = useState<'pickup' | 'destination' | null>(null);
  const [isSearchingPickup, setIsSearchingPickup] = useState(false);
  const [isSearchingDest, setIsSearchingDest] = useState(false);
  const [isLocatingUser, setIsLocatingUser] = useState(false);
  const [gpsButtonText, setGpsButtonText] = useState('Buscando seu GPS...');
  const [gpsDetectedNotice, setGpsDetectedNotice] = useState<string | null>(null);
  const [gpsAccuracyMeters, setGpsAccuracyMeters] = useState<number | null>(null);
  const [gpsErrorNotice, setGpsErrorNotice] = useState<string | null>(null);
  const [gpsPermissionDenied, setGpsPermissionDenied] = useState(false);
  const [gpsFallbackNotice, setGpsFallbackNotice] = useState<string | null>(null);
  const [gpsPinCoords, setGpsPinCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsKnownPlacePrompt, setGpsKnownPlacePrompt] = useState<{
    place: NearbyKnownGpsPlace;
    gpsAddress: string;
    gpsLat: number;
    gpsLng: number;
    accuracyMeters: number | null;
  } | null>(null);
  const [manualPickupNumber, setManualPickupNumber] = useState('');
  const pickupNumberInputRef = useRef<HTMLInputElement | null>(null);
  const pickupTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const destTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [fullscreenAddressField, setFullscreenAddressField] = useState<'pickup' | 'destination' | null>(null);

  // Rating modal state
  const [ratingVal, setRatingVal] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingCompliments, setRatingCompliments] = useState<string[]>([]);

  const searchTimeoutRef = useRef<any>(null);

  // Pedido de corrida por voz (Passageiro)
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'listening' | 'searching' | 'confirm' | 'error'>('idle');
  const [voiceSpokenText, setVoiceSpokenText] = useState('');
  const [voiceInterimText, setVoiceInterimText] = useState('');
  const [voiceDestCandidates, setVoiceDestCandidates] = useState<VoicePlaceCandidate[]>([]);
  const [selectedVoiceCandidateIdx, setSelectedVoiceCandidateIdx] = useState(0);
  const [voiceOriginCandidate, setVoiceOriginCandidate] = useState<VoicePlaceCandidate | null>(null);
  const [voiceErrorMessage, setVoiceErrorMessage] = useState('');
  const stopVoiceCaptureRef = useRef<(() => void) | null>(null);
  const voiceAttemptIdRef = useRef(0);
  const voiceHasTranscriptAttemptRef = useRef<number | null>(null);
  const voiceFoundDestAttemptRef = useRef<number | null>(null);
  const voiceErrorSpokenAttemptRef = useRef<number | null>(null);
  const voiceErrorAutoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const missingPlaceLogTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const voiceStatusRef = useRef<'idle' | 'listening' | 'searching' | 'confirm' | 'error'>('idle');

  const clearMissingPlaceLogTimer = () => {
    if (missingPlaceLogTimeoutRef.current) {
      clearTimeout(missingPlaceLogTimeoutRef.current);
      missingPlaceLogTimeoutRef.current = null;
    }
  };

  const clearVoiceErrorAutoCloseTimer = () => {
    if (voiceErrorAutoCloseTimerRef.current) {
      clearTimeout(voiceErrorAutoCloseTimerRef.current);
      voiceErrorAutoCloseTimerRef.current = null;
    }
  };

  useEffect(() => {
    voiceStatusRef.current = voiceStatus;
  }, [voiceStatus]);

  useEffect(() => {
    clearSavedPickupGpsStorage();
    void loadApprovedReferencePlaces();
    return () => {
      voiceAttemptIdRef.current += 1;
      clearVoiceErrorAutoCloseTimer();
      clearMissingPlaceLogTimer();
      cancelVoiceFeedbackPtBr();
      stopActiveVoiceRecognition();
      if (stopVoiceCaptureRef.current) {
        stopVoiceCaptureRef.current();
        stopVoiceCaptureRef.current = null;
      }
    };
  }, []);

  // Calculate actual dynamic distance between points (default 1.2 km para as rotas centrais de Indaiatuba)
  const dynamicDistanceKm = pickup && destination
    ? Number(calculateDistanceKm(pickup.lat, pickup.lng, destination.lat, destination.lng).toFixed(1)) || 1.2
    : 1.2;

  // Keep inputs synced when pickup/destination change from map clicks
  useEffect(() => {
    if (pickup?.address && pickup.address !== pickupInput) {
      setPickupInput(pickup.address);
    }
  }, [pickup]);

  useEffect(() => {
    if (destination?.address && destination.address !== destInput) {
      setDestInput(destination.address);
    }
  }, [destination]);

  // Ajusta altura do campo de destino para mostrar o endereço inteiro em múltiplas linhas sem corte nem barra de rolagem
  useEffect(() => {
    const el = destTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(64, el.scrollHeight)}px`;
  }, [destInput, passengerStep]);

  // Keep category & payment method synced from OPÇÃO tab
  useEffect(() => {
    if (selectedCategoryProp) {
      setSelectedCategory(selectedCategoryProp);
    }
  }, [selectedCategoryProp]);

  useEffect(() => {
    if (paymentMethodProp) {
      setPaymentMethod(paymentMethodProp);
    }
  }, [paymentMethodProp]);

  const onlineConfortDriversCount = availableDrivers.filter(
    (d) =>
      d.status === 'online' &&
      d.approvalStatus === 'aprovado' &&
      d.categoryConfigured !== false &&
      normalizeRideCategory(d.category) === 'confort'
  ).length;

  const getModalityValidation = (cat: VehicleCategory = selectedCategory) => {
    const hasPickupNum = hasAddressNumber(pickupInput);
    const hasDestNum = hasAddressNumber(destInput);
    const missing: string[] = [];

    if (!hasPickupNum) missing.push('endereço de saída com número');
    if (!hasDestNum) missing.push('endereço de chegada com número');

    if (cat === 'economica') {
      if (!passengerCount || passengerCount < 1 || passengerCount > 4) {
        missing.push('quantidade de passageiros (1 a 4)');
      }
      if (missing.length > 0) {
        return {
          isValid: false,
          missingLabel: missing.join(', '),
          errorMessage: 'Complete endereço com número e quantidade de passageiros para continuar',
        };
      }
      return { isValid: true, missingLabel: '', errorMessage: '' };
    }

    if (cat === 'confort') {
      if (onlineConfortDriversCount === 0) {
        return {
          isValid: false,
          missingLabel: 'motorista Confort online',
          errorMessage: 'Sem motorista Confort agora, quer ir de Econômico?',
        };
      }
      if (!passengerCount || passengerCount < 1 || passengerCount > 4) {
        missing.push('quantidade de passageiros (1 a 4)');
      }
      if (missing.length > 0) {
        return {
          isValid: false,
          missingLabel: missing.join(', '),
          errorMessage: 'Complete endereço com número e quantidade de passageiros para continuar',
        };
      }
      return { isValid: true, missingLabel: '', errorMessage: '' };
    }

    // moto_entrega
    if (!deliveryDescription.trim()) missing.push('descrição do que vai entregar');
    if (!deliveryWeight) missing.push('peso aproximado');
    if (!recipientName.trim()) missing.push('nome de quem recebe');
    if (recipientPhone.replace(/\D/g, '').length < 8) missing.push('telefone de quem recebe');
    if (!whoPays) missing.push('quem vai pagar');

    if (missing.length > 0) {
      return {
        isValid: false,
        missingLabel: missing.join(', '),
        errorMessage: 'Falta preencher para entrega: descrição, peso, nome e telefone de quem recebe',
      };
    }
    return { isValid: true, missingLabel: '', errorMessage: '' };
  };

  const modalityValidation = getModalityValidation(selectedCategory);

  const buildModalityDetailsPayload = (cat: VehicleCategory): RideModalityDetails => {
    if (cat === 'moto_entrega') {
      return {
        deliveryDescription: deliveryDescription.trim(),
        deliveryWeight,
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim(),
        whoPays: whoPays === 'destinatario' ? 'destinatario' : 'remetente',
      };
    }
    return {
      passengerCount: passengerCount || 1,
    };
  };

  const lastLaunchNonceRef = useRef<number>(optionsLaunchNonce);
  useEffect(() => {
    if (optionsLaunchNonce > 0 && optionsLaunchNonce !== lastLaunchNonceRef.current) {
      lastLaunchNonceRef.current = optionsLaunchNonce;
      if (
        hasSearchedRoute &&
        !hasOpenDebt &&
        !activeRide &&
        hasAddressNumber(pickupInput) &&
        hasAddressNumber(destInput)
      ) {
        const cat = selectedCategoryProp || selectedCategory;
        const method = paymentMethodProp || paymentMethod;
        setSelectedCategory(cat);
        setPaymentMethod(method);
        setIsPaidInApp(false);
        setAsaasConfirmedStatus('PENDING');
        setPaymentBlockedError(null);
        if (cat === 'confort' && onlineConfortDriversCount === 0) {
          setPassengerStep('options');
        } else {
          setPassengerStep('details');
        }
      }
    }
  }, [optionsLaunchNonce, hasSearchedRoute]);

  // Salva edições manuais de rua, número e bairro por nome da rua no localStorage
  const persistPickupStreetEdits = (
    rawAddress: string,
    _coordsOverride?: { lat: number; lng: number }
  ) => {
    const parsed = parseStructuredIndaiatubaAddress(rawAddress);
    if (parsed.road.length >= 4 && (parsed.number || parsed.neighborhood.length >= 3)) {
      const cleanNeighborhood = parsed.neighborhood
        ? correctNeighborhoodForIndaiatubaStreet(parsed.road, parsed.neighborhood)
        : '';
      saveStreetAddressOverride(parsed.road, parsed.number, cleanNeighborhood);
    }
  };

  // Foca automaticamente o campo Nº quando o endereço ainda não possui número (ex: retorno de GPS sem número)
  const focusManualNumberField = () => {
    setTimeout(() => {
      const el = pickupNumberInputRef.current || (document.getElementById('pickup-number-input') as HTMLInputElement | null);
      if (el) {
        el.focus();
        el.select?.();
      }
    }, 90);
  };

  // Aplica número digitado no campo Nº e salva número + bairro para a rua atual no localStorage
  const applyManualPickupNumber = () => {
    const rawNum =
      manualPickupNumber.trim() ||
      pickupNumberInputRef.current?.value?.trim() ||
      ((document.getElementById('pickup-number-input') as HTMLInputElement | null)?.value?.trim() ?? '');
    if (!rawNum) {
      focusManualNumberField();
      return;
    }

    const parsed = parseStructuredIndaiatubaAddress(pickupInput);
    const roadPart = parsed.road || pickupInput.replace(/,\s*Indaiatuba\s*-?\s*SP\s*$/i, '').trim();
    const rawNeighborhood = parsed.neighborhood || '';
    const finalNeighborhood = rawNeighborhood
      ? correctNeighborhoodForIndaiatubaStreet(roadPart, rawNeighborhood)
      : correctNeighborhoodForIndaiatubaStreet(roadPart, 'Centro');

    const updated = `${roadPart}, ${rawNum} - ${finalNeighborhood}, Indaiatuba-SP`;
    const nextLat = gpsPinCoords?.lat ?? pickup?.lat ?? -23.0842;
    const nextLng = gpsPinCoords?.lng ?? pickup?.lng ?? -47.2118;

    setPickupInput(updated);
    setPickup({
      address: updated,
      lat: nextLat,
      lng: nextLng,
    });
    setManualPickupNumber('');
    if (gpsDetectedNotice) setGpsDetectedNotice(updated);
    if (addressValidationError) setAddressValidationError(null);

    saveStreetAddressOverride(roadPart, rawNum, finalNeighborhood);
  };

  // Handle Automatic Search for Pickup (100% editável, preservando bairro/número editados)
  const handlePickupChange = (value: string) => {
    setPickupInput(value);
    const nextLat = gpsPinCoords?.lat ?? pickup?.lat ?? -23.0842;
    const nextLng = gpsPinCoords?.lng ?? pickup?.lng ?? -47.2118;
    setPickup({
      address: value,
      lat: nextLat,
      lng: nextLng,
    });
    if (gpsDetectedNotice) {
      setGpsDetectedNotice(value);
    }
    if (value.includes(' - ') && value.toLowerCase().includes('indaiatuba')) {
      persistPickupStreetEdits(value, { lat: nextLat, lng: nextLng });
    }
    onRouteSearched?.(false);
    if (addressValidationError) setAddressValidationError(null);
    if (gpsErrorNotice) setGpsErrorNotice(null);
    if (gpsKnownPlacePrompt) setGpsKnownPlacePrompt(null);
    setActiveDropdown('pickup');

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    if (value.trim().length >= 2) {
      setIsSearchingPickup(true);
      searchTimeoutRef.current = setTimeout(async () => {
        const results = await searchAddressAutocomplete(value);
        setPickupSuggestions(results);
        setIsSearchingPickup(false);
      }, 250);
    } else {
      setPickupSuggestions(POPULAR_DATABASE_LOCATIONS.slice(0, 8));
      setIsSearchingPickup(false);
    }
  };

  // Handle Automatic Search for Destination
  const handleDestChange = (value: string) => {
    setDestInput(value);
    if (voiceStatus === 'confirm' || voiceStatus === 'error') {
      setVoiceStatus('idle');
      setVoiceErrorMessage('');
    }
    onRouteSearched?.(false);
    if (addressValidationError) setAddressValidationError(null);
    setActiveDropdown('destination');

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    clearMissingPlaceLogTimer();

    if (value.trim().length >= 2) {
      setIsSearchingDest(true);
      const querySnapshot = value.trim();
      searchTimeoutRef.current = setTimeout(async () => {
        const results = await searchAddressAutocomplete(querySnapshot);
        setDestSuggestions(results);
        setIsSearchingDest(false);
        const hasRealMatch = results.some(
          (r) => !r.id.startsWith('custom-ind-') && !r.id.startsWith('remote-ind-alt')
        );
        if (!hasRealMatch && querySnapshot.length >= 3 && !hasAddressNumber(querySnapshot)) {
          clearMissingPlaceLogTimer();
          missingPlaceLogTimeoutRef.current = setTimeout(() => {
            void recordMissingPlaceSearch(querySnapshot);
          }, 1200);
        }
      }, 250);
    } else {
      setDestSuggestions(POPULAR_DATABASE_LOCATIONS.slice(0, 8));
      setIsSearchingDest(false);
    }
  };

  // Select a suggestion
  const handleSelectSuggestion = (type: 'pickup' | 'destination', suggestion: AddressSuggestion) => {
    clearMissingPlaceLogTimer();
    if (addressValidationError) setAddressValidationError(null);
    if (type === 'pickup') {
      setPickup({
        address: suggestion.label,
        lat: suggestion.lat,
        lng: suggestion.lng,
      });
      setPickupInput(suggestion.label);
      persistPickupStreetEdits(suggestion.label, { lat: suggestion.lat, lng: suggestion.lng });
    } else {
      setDestination({
        address: suggestion.label,
        lat: suggestion.lat,
        lng: suggestion.lng,
      });
      setDestInput(suggestion.label);
      if (voiceStatus === 'confirm') {
        setVoiceStatus('idle');
      }
    }
    setActiveDropdown(null);
  };

  // Cancelar captura / cartão de voz e ir digitar manualmente
  const handleSwitchVoiceToTyping = () => {
    voiceAttemptIdRef.current += 1;
    clearVoiceErrorAutoCloseTimer();
    cancelVoiceFeedbackPtBr();
    stopActiveVoiceRecognition();
    if (stopVoiceCaptureRef.current) {
      stopVoiceCaptureRef.current();
      stopVoiceCaptureRef.current = null;
    }
    setVoiceInterimText('');
    setVoiceDestCandidates([]);
    setSelectedVoiceCandidateIdx(0);
    setVoiceOriginCandidate(null);
    setVoiceErrorMessage('');
    setVoiceStatus('idle');
    setTimeout(() => {
      const el = destTextareaRef.current;
      if (el) {
        el.focus();
        try {
          const len = el.value.length;
          el.setSelectionRange(len, len);
        } catch {}
      }
    }, 60);
  };

  // Cancelar captura de voz ativa
  const handleCancelVoiceListening = () => {
    voiceAttemptIdRef.current += 1;
    clearVoiceErrorAutoCloseTimer();
    cancelVoiceFeedbackPtBr();
    stopActiveVoiceRecognition();
    if (stopVoiceCaptureRef.current) {
      stopVoiceCaptureRef.current();
      stopVoiceCaptureRef.current = null;
    }
    setVoiceErrorMessage('');
    setVoiceInterimText('');
    setVoiceDestCandidates([]);
    setSelectedVoiceCandidateIdx(0);
    setVoiceOriginCandidate(null);
    setVoiceStatus('idle');
  };

  // Fecha a caixa de erro sozinho após 3 segundos quando já existe destino preenchido
  const scheduleVoiceErrorAutoClose = (attemptId: number) => {
    clearVoiceErrorAutoCloseTimer();
    voiceErrorAutoCloseTimerRef.current = setTimeout(() => {
      voiceErrorAutoCloseTimerRef.current = null;
      if (attemptId === voiceAttemptIdRef.current && voiceStatusRef.current === 'error') {
        setVoiceErrorMessage('');
        setVoiceStatus('idle');
      }
    }, 3000);
  };

  // Fala aviso de erro no máximo 1 vez por tentativa, nunca se já houve resultado certo
  const speakVoiceErrorOnce = (attemptId: number, text: string, isNotUnderstood = false) => {
    if (attemptId !== voiceAttemptIdRef.current) return;
    if (voiceFoundDestAttemptRef.current === attemptId) return;
    if (isNotUnderstood && voiceHasTranscriptAttemptRef.current === attemptId) return;
    if (voiceErrorSpokenAttemptRef.current === attemptId) return;
    voiceErrorSpokenAttemptRef.current = attemptId;
    speakVoiceFeedbackPtBr(text);
  };

  // Iniciar pedido de corrida por voz (pt-BR)
  const handleStartVoiceDestination = async () => {
    if (voiceStatus === 'listening') {
      handleCancelVoiceListening();
      return;
    }

    const attemptId = ++voiceAttemptIdRef.current;
    const hadFilledDestination = Boolean(destInput.trim() || destination);
    const failedChangeMessage =
      'Não foi possível trocar o destino agora. Mantivemos o endereço atual.';
    voiceHasTranscriptAttemptRef.current = null;
    voiceFoundDestAttemptRef.current = null;
    voiceErrorSpokenAttemptRef.current = null;

    clearVoiceErrorAutoCloseTimer();
    cancelVoiceFeedbackPtBr();
    stopActiveVoiceRecognition();
    if (stopVoiceCaptureRef.current) {
      stopVoiceCaptureRef.current();
      stopVoiceCaptureRef.current = null;
    }

    setVoiceErrorMessage('');
    setVoiceInterimText('');
    setVoiceSpokenText('');
    setVoiceDestCandidates([]);
    setSelectedVoiceCandidateIdx(0);
    setVoiceOriginCandidate(null);
    setVoiceStatus('listening');

    const perm = await ensureMicrophonePermission();
    if (attemptId !== voiceAttemptIdRef.current) return;

    if (perm === 'denied') {
      setVoiceStatus('error');
      if (hadFilledDestination) {
        setVoiceErrorMessage(failedChangeMessage);
        speakVoiceErrorOnce(attemptId, failedChangeMessage, true);
        scheduleVoiceErrorAutoClose(attemptId);
      } else {
        setVoiceErrorMessage(
          `${VOICE_NOT_UNDERSTOOD_MESSAGE} Permita o acesso ao microfone no navegador.`
        );
        speakVoiceErrorOnce(attemptId, VOICE_NOT_UNDERSTOOD_MESSAGE, true);
      }
      return;
    }

    stopVoiceCaptureRef.current = startPortugueseVoiceCapture({
      onListeningStart: () => {
        if (attemptId !== voiceAttemptIdRef.current) return;
        clearVoiceErrorAutoCloseTimer();
        setVoiceErrorMessage('');
        setVoiceStatus('listening');
      },
      onInterimText: (interim) => {
        if (attemptId !== voiceAttemptIdRef.current) return;
        if (interim.trim()) {
          clearVoiceErrorAutoCloseTimer();
          cancelVoiceFeedbackPtBr();
          setVoiceErrorMessage('');
        }
        setVoiceInterimText(interim);
      },
      onResult: async (parsed: ParsedVoiceRideCommand) => {
        if (attemptId !== voiceAttemptIdRef.current) return;
        voiceHasTranscriptAttemptRef.current = attemptId;
        stopVoiceCaptureRef.current = null;
        clearVoiceErrorAutoCloseTimer();
        cancelVoiceFeedbackPtBr();
        setVoiceErrorMessage('');
        setVoiceInterimText('');
        setVoiceSpokenText(parsed.rawTranscript);
        setVoiceStatus('searching');
        if (addressValidationError) setAddressValidationError(null);
        setActiveDropdown(null);

        try {
          const [originResults, destResults] = await Promise.all([
            parsed.originText ? searchVoiceDestinationPlaces(parsed.originText) : Promise.resolve([]),
            searchVoiceDestinationPlaces(parsed.destinationText),
          ]);

          if (attemptId !== voiceAttemptIdRef.current) return;

          if (!destResults || destResults.length === 0) {
            void recordMissingPlaceSearch(parsed.destinationText);
            setVoiceStatus('error');
            setVoiceErrorMessage(VOICE_PLACE_NOT_FOUND_MESSAGE);
            speakVoiceErrorOnce(attemptId, VOICE_PLACE_NOT_FOUND_MESSAGE, false);
            if (hadFilledDestination) {
              scheduleVoiceErrorAutoClose(attemptId);
            }
            return;
          }

          voiceFoundDestAttemptRef.current = attemptId;
          clearVoiceErrorAutoCloseTimer();
          cancelVoiceFeedbackPtBr();
          setVoiceErrorMessage('');
          setVoiceOriginCandidate(originResults[0] || null);
          setVoiceDestCandidates(destResults.slice(0, 15));
          setSelectedVoiceCandidateIdx(destResults.length === 1 ? 0 : -1);
          setVoiceStatus('confirm');
        } catch {
          if (attemptId !== voiceAttemptIdRef.current) return;
          setVoiceStatus('error');
          setVoiceErrorMessage(VOICE_PLACE_NOT_FOUND_MESSAGE);
          speakVoiceErrorOnce(attemptId, VOICE_PLACE_NOT_FOUND_MESSAGE, false);
          if (hadFilledDestination) {
            scheduleVoiceErrorAutoClose(attemptId);
          }
        }
      },
      onError: (reason) => {
        stopVoiceCaptureRef.current = null;
        // Ignora qualquer erro que chegar após nova tentativa, fala reconhecida ou destino encontrado
        if (
          attemptId !== voiceAttemptIdRef.current ||
          voiceHasTranscriptAttemptRef.current === attemptId ||
          voiceFoundDestAttemptRef.current === attemptId ||
          voiceStatusRef.current === 'searching' ||
          voiceStatusRef.current === 'confirm'
        ) {
          return;
        }
        setVoiceInterimText('');
        setVoiceStatus('error');
        if (hadFilledDestination) {
          setVoiceErrorMessage(failedChangeMessage);
          speakVoiceErrorOnce(attemptId, failedChangeMessage, true);
          scheduleVoiceErrorAutoClose(attemptId);
        } else {
          const msg =
            reason === 'permission-denied'
              ? `${VOICE_NOT_UNDERSTOOD_MESSAGE} Permita o acesso ao microfone no navegador.`
              : VOICE_NOT_UNDERSTOOD_MESSAGE;
          setVoiceErrorMessage(msg);
          speakVoiceErrorOnce(attemptId, VOICE_NOT_UNDERSTOOD_MESSAGE, true);
        }
      },
    });
  };

  // Só preenche origem/destino quando o passageiro tocar em CONFIRMAR
  const handleConfirmVoiceDestination = () => {
    if (selectedVoiceCandidateIdx < 0) return;
    const chosenDest = voiceDestCandidates[selectedVoiceCandidateIdx];
    if (!chosenDest) {
      handleSwitchVoiceToTyping();
      return;
    }
    voiceAttemptIdRef.current += 1;
    clearVoiceErrorAutoCloseTimer();
    cancelVoiceFeedbackPtBr();
    setVoiceErrorMessage('');

    if (voiceOriginCandidate) {
      setPickup({
        address: voiceOriginCandidate.fullAddress,
        lat: voiceOriginCandidate.lat,
        lng: voiceOriginCandidate.lng,
      });
      setPickupInput(voiceOriginCandidate.fullAddress);
      persistPickupStreetEdits(voiceOriginCandidate.fullAddress, {
        lat: voiceOriginCandidate.lat,
        lng: voiceOriginCandidate.lng,
      });
    }

    setDestination({
      address: chosenDest.fullAddress,
      lat: chosenDest.lat,
      lng: chosenDest.lng,
    });
    setDestInput(chosenDest.fullAddress);
    onRouteSearched?.(false);

    if (addressValidationError) setAddressValidationError(null);
    setVoiceDestCandidates([]);
    setSelectedVoiceCandidateIdx(0);
    setVoiceOriginCandidate(null);
    setVoiceStatus('idle');
    setActiveDropdown(null);
  };

  // Detecta a localização GPS REAL via Median Bridge (median_geolocation_ready) + fallback Chrome/AI Studio
  // Erro de GPS: nunca preenche endereço inventado, deixa vazio e orienta liberar localização precisa no Chrome
  const applyManualAddressFallback = (permissionDenied: boolean, customMessage?: string) => {
    setPickup(null);
    setPickupInput('');
    setGpsDetectedNotice(null);
    setGpsAccuracyMeters(null);
    setGpsPinCoords(null);
    setGpsFallbackNotice(null);
    setGpsPermissionDenied(permissionDenied);
    setGpsErrorNotice(
      customMessage ||
        (permissionDenied ? GPS_PERMISSION_DENIED_MESSAGE : GPS_CHROME_PRECISE_RETRY_MESSAGE)
    );
  };

  const handleOpenLocationSettings = () => {
    const openedNative = openAppLocationSettings();
    if (!openedNative) {
      void handleUseCurrentLocation();
    }
  };

  const handleAcceptNearbyKnownPlace = () => {
    if (!gpsKnownPlacePrompt) return;
    const { place, accuracyMeters } = gpsKnownPlacePrompt;
    setPickup({
      address: place.fullAddress,
      lat: place.lat,
      lng: place.lng,
    });
    setPickupInput(place.fullAddress);
    setGpsDetectedNotice(place.fullAddress);
    setGpsAccuracyMeters(accuracyMeters);
    setGpsPinCoords({ lat: place.lat, lng: place.lng });
    setGpsPermissionDenied(false);
    setGpsErrorNotice(null);
    setGpsFallbackNotice(null);
    setGpsKnownPlacePrompt(null);
    if (addressValidationError) setAddressValidationError(null);
    onRouteSearched?.(false);
  };

  const handleUseRawGpsStreet = () => {
    if (!gpsKnownPlacePrompt) return;
    const { gpsAddress, gpsLat, gpsLng, accuracyMeters } = gpsKnownPlacePrompt;
    setPickup({
      address: gpsAddress,
      lat: gpsLat,
      lng: gpsLng,
    });
    setPickupInput(gpsAddress);
    setGpsDetectedNotice(gpsAddress);
    setGpsAccuracyMeters(accuracyMeters);
    setGpsPinCoords({ lat: gpsLat, lng: gpsLng });
    setGpsPermissionDenied(false);
    setGpsErrorNotice(null);
    setGpsFallbackNotice(null);
    setGpsKnownPlacePrompt(null);
    onRouteSearched?.(false);

    if (!hasAddressNumber(gpsAddress)) {
      setAddressValidationError(
        'Endereço encontrado sem número. Digite o número da casa ou local abaixo para continuar.'
      );
      focusManualNumberField();
    }
  };

  const handleUseCurrentLocation = async () => {
    if (isLocatingUser) return;

    // Apaga imediatamente qualquer endereço anterior e cache salvo antes de buscar posição NOVA
    clearSavedPickupGpsStorage();
    setPickup(null);
    setPickupInput('');
    setPickupSuggestions([]);
    setIsLocatingUser(true);
    setGpsButtonText('Buscando seu GPS...');
    setGpsDetectedNotice(null);
    setGpsAccuracyMeters(null);
    setGpsErrorNotice(null);
    setGpsPermissionDenied(false);
    setGpsFallbackNotice(null);
    setGpsPinCoords(null);
    setGpsKnownPlacePrompt(null);
    setManualPickupNumber('');
    if (addressValidationError) setAddressValidationError(null);
    setActiveDropdown(null);

    try {
      const result = await requestCurrentLocationFast({
        maxWaitMs: 15000,
        onStatusMessage: (msg) => setGpsButtonText(msg),
      });

      if (
        result.status === 'ok' &&
        result.fullAddress &&
        typeof result.lat === 'number' &&
        typeof result.lng === 'number'
      ) {
        const accMeters =
          typeof result.accuracy === 'number' && Number.isFinite(result.accuracy)
            ? Math.round(result.accuracy)
            : null;

        // Se estiver a até 200m de um lugar conhecido de Indaiatuba, pergunta antes de preencher (nunca troca sozinho)
        if (result.nearbyKnownPlace) {
          setGpsKnownPlacePrompt({
            place: result.nearbyKnownPlace,
            gpsAddress: result.fullAddress,
            gpsLat: result.lat,
            gpsLng: result.lng,
            accuracyMeters: accMeters,
          });
          setGpsPermissionDenied(false);
          setGpsErrorNotice(null);
          setGpsFallbackNotice(null);
          return;
        }

        setPickup({
          address: result.fullAddress,
          lat: result.lat,
          lng: result.lng,
        });
        setPickupInput(result.fullAddress);
        setGpsDetectedNotice(result.fullAddress);
        setGpsAccuracyMeters(accMeters);
        setGpsPinCoords({ lat: result.lat, lng: result.lng });
        setGpsPermissionDenied(false);
        setGpsErrorNotice(null);
        setGpsFallbackNotice(null);
        onRouteSearched?.(false);

        if (!hasAddressNumber(result.fullAddress)) {
          setAddressValidationError(
            'Endereço encontrado sem número. Digite o número da casa ou local abaixo para continuar.'
          );
          focusManualNumberField();
        }
        return;
      }

      applyManualAddressFallback(
        result.errorCode === 'PERMISSION_DENIED',
        result.errorMessage
      );
    } catch {
      applyManualAddressFallback(false, GPS_CHROME_PRECISE_RETRY_MESSAGE);
    } finally {
      setIsLocatingUser(false);
    }
  };

  const passengerCredit = !isAppUserDriver(currentUser)
    ? Math.max(0, Number(currentUser?.creditBalance || 0))
    : 0;

  const getCategoryCreditPricing = (cat: VehicleCategory) => {
    const fare = calculateFare(cat, dynamicDistanceKm);
    const credit = computePassengerCreditBreakdown(fare.totalPrice, passengerCredit);
    return { fare, ...credit };
  };

  const formatCreditSummaryText = (credit: {
    availableCredit: number;
    originalPrice: number;
    creditUsed: number;
    finalPayable: number;
  }) =>
    `Você tem ${formatBRL(credit.availableCredit)} de crédito - essa corrida vai sair por ${formatBRL(credit.originalPrice)} - ${formatBRL(credit.creditUsed)} de crédito = ${formatBRL(credit.finalPayable)}`;

  const handleRequestRideWithCategory = async (
    catId?: VehicleCategory,
    methodOverride?: 'pix' | 'credit_card' | 'money' | 'dinheiro' | 'race_pay',
    confirmedAsaasStatusOverride?: 'RECEIVED' | 'CONFIRMED'
  ): Promise<boolean> => {
    if (isSubmittingRide) return false;
    if (hasOpenDebt) {
      setPaymentBlockedError(
        `Você possui uma corrida em aberto de ${formatBRL(passengerDebt?.debtAmount || 0)}. Pague via PIX Asaas abaixo para liberar novas corridas.`
      );
      return false;
    }
    // 3. Validação estrita: se endereço não tiver número, mostrar alerta e bloquear pedido
    if (!hasAddressNumber(pickupInput)) {
      setAddressValidationError('Coloque o número do endereço de saída (embarque) para o motorista te achar.');
      const el = document.getElementById('route-details');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      return false;
    }

    if (!hasAddressNumber(destInput)) {
      setAddressValidationError('Coloque o número do endereço de chegada (destino) para o motorista te achar.');
      const el = document.getElementById('route-details');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      return false;
    }

    const finalCategory = catId || selectedCategory;
    const validation = getModalityValidation(finalCategory);
    if (!validation.isValid) {
      setPaymentBlockedError(`Falta preencher: ${validation.missingLabel}`);
      return false;
    }

    setAddressValidationError(null);
    setSelectedCategory(finalCategory);

    const calculated = calculateFare(finalCategory, dynamicDistanceKm);
    const creditBreakdown = computePassengerCreditBreakdown(calculated.totalPrice, passengerCredit);

    const effectiveMethod = methodOverride || paymentMethod;
    const isCash = isCashMethod(effectiveMethod);
    const isCreditCovered =
      creditBreakdown.creditUsed > 0 && creditBreakdown.finalPayable <= 0;
    const effectiveAsaasStatus = confirmedAsaasStatusOverride || asaasConfirmedStatus;
    const isAsaasConfirmed =
      effectiveAsaasStatus === 'RECEIVED' || effectiveAsaasStatus === 'CONFIRMED';

    if (
      !isCash &&
      !isCreditCovered &&
      (!isAsaasConfirmed || !asaasPayment?.id || (!confirmedAsaasStatusOverride && !isPaidInApp))
    ) {
      setPaymentBlockedError('Pague o PIX primeiro, estamos aguardando confirmação do Asaas');
      return false;
    }

    const modalityDetailsPayload = buildModalityDetailsPayload(finalCategory);

    const finalPickup: LocationPoint = pickup || {
      address: pickupInput.trim(),
      lat: -23.0842,
      lng: -47.2118,
    };

    const finalDest: LocationPoint = destination || {
      address: destInput || 'Av. dos Trabalhadores, 350 - Jardim América, Indaiatuba-SP',
      lat: -23.0805,
      lng: -47.2050,
    };

    // Dinheiro: cria com status 'pendente' e forma_pagamento 'dinheiro' (SEM Asaas)
    // Crédito 100%: cria com forma_pagamento 'race_pay' (SEM Asaas)
    // PIX / Cartão: criado apenas após confirmação real no Asaas (RECEIVED ou CONFIRMED)
    const confirmationCodeVal = generateUniqueRideConfirmationCode();
    const newRide: Ride = {
      id: '',
      passengerId: currentUser?.id,
      passengerEmail: currentUser?.email,
      passengerName: currentUser?.name || 'Passageiro RACE',
      passengerPhone: currentUser?.whatsapp || currentUser?.phone || '',
      passengerAvatar: currentUser?.avatar || '',
      passengerRating: currentUser?.rating || 0,
      driver: undefined,
      category: finalCategory,
      pickup: finalPickup,
      destination: finalDest,
      distanceKm: dynamicDistanceKm,
      durationMinutes: Math.round(dynamicDistanceKm * 2.2),
      price: creditBreakdown.finalPayable,
      originalPrice: creditBreakdown.originalPrice,
      creditUsed: creditBreakdown.creditUsed,
      driverEarnings: calculated.driverEarnings, // 85% ou 100% sobre valor cheio da corrida
      platformFee: calculated.platformFee,
      paymentMethod: isCreditCovered ? 'race_pay' : isCash ? 'dinheiro' : effectiveMethod,
      paymentStatus: isCash ? 'pending' : 'paid',
      asaasPaymentId: isCash || isCreditCovered ? undefined : asaasPayment?.id,
      asaasStatus: isCash || isCreditCovered ? undefined : (effectiveAsaasStatus as 'RECEIVED' | 'CONFIRMED'),
      status: 'pendente',
      confirmationCode: confirmationCodeVal,
      modalityDetails: modalityDetailsPayload,
      deliveryDetails:
        finalCategory === 'moto_entrega'
          ? {
              packageType: `${modalityDetailsPayload.deliveryDescription || 'Encomenda'} (${modalityDetailsPayload.deliveryWeight || ''})`,
              instructions: `Tel: ${modalityDetailsPayload.recipientPhone || ''} • Quem paga: ${modalityDetailsPayload.whoPays === 'destinatario' ? 'Quem recebe' : 'Quem envia'}`,
              deliveryCode: confirmationCodeVal,
              recipientName: modalityDetailsPayload.recipientName || '',
            }
          : undefined,
      createdAt: new Date().toISOString(),
    };

    clearMissingPlaceLogTimer();
    void linkTypedAddressToLastMissingPlace(finalDest.address);

    setIsSubmittingRide(true);
    setRideDiagnosticInfo(null);
    try {
      const searchedCategory = newRide.category || 'moto_entrega';
      const normSearched = normalizeRideCategory(searchedCategory);

      const startResult = await onStartRide(newRide);
      const saved = Boolean(startResult && typeof startResult === 'object' && startResult.success === true);
      const rideId = startResult && typeof startResult === 'object' ? (startResult as any).id : undefined;
      const error = startResult && typeof startResult === 'object' && startResult.success === false ? startResult.error : null;

      const diag = await getOnlineDriversDiagnosticSupabase().catch(() => ({
        table: 'public.usuarios & public.motoristas',
        filters: 'status.eq.online OR online.eq.true',
        totalFound: 0,
        drivers: [],
        rawDbRows: [],
      }));

      const matchingDrivers = diag.drivers.filter(d => normalizeRideCategory(d.category) === normSearched);
      const categoryCount = matchingDrivers.length;
      const categorySummary = categoryCount > 0
        ? `${categoryCount} online (${matchingDrivers.map(d => d.name || d.email || 'Condutor').join(', ')})`
        : 'NENHUM CONDUTOR ONLINE NO BANCO NESSA CATEGORIA';

      setRideDiagnosticInfo({
        saved,
        rideId,
        error,
        searchedCategory,
        categoryCount,
        categorySummary,
        rawDbRows: diag.rawDbRows || [],
      });

      if (!saved) {
        setPaymentBlockedError(typeof error === 'string' ? error : JSON.stringify(error, null, 2));
        return false;
      }
      setPaymentBlockedError(null);
      return true;
    } catch (err: any) {
      setRideDiagnosticInfo({
        saved: false,
        error: err,
        searchedCategory: newRide.category || 'moto_entrega',
        categoryCount: 0,
        categorySummary: 'NENHUM CONDUTOR ONLINE NO BANCO NESSA CATEGORIA',
        rawDbRows: [],
      });
      setPaymentBlockedError(typeof err === 'string' ? err : JSON.stringify(err, null, 2));
      return false;
    } finally {
      setIsSubmittingRide(false);
    }
  };

  const getCategoryDisplayName = (cat: VehicleCategory) => {
    switch (cat) {
      case 'confort':
        return 'Motorista Confort';
      case 'moto_entrega':
        return 'Motoboy Entregas';
      case 'economica':
      default:
        return 'Motorista Econômico';
    }
  };

  const handleSearchRides = async () => {
    if (hasOpenDebt) {
      setAddressValidationError(
        `Novas corridas bloqueadas até o pagamento da dívida de ${formatBRL(passengerDebt?.debtAmount || 0)} via PIX Asaas.`
      );
      return;
    }
    if (!hasAddressNumber(pickupInput)) {
      setAddressValidationError('Coloque o número do endereço de saída (embarque) para o motorista te achar.');
      const el = document.getElementById('route-details');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    if (!hasAddressNumber(destInput)) {
      setAddressValidationError('Coloque o número do endereço de chegada (destino) para o motorista te achar.');
      const el = document.getElementById('route-details');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    persistPickupStreetEdits(pickupInput);

    if (!pickup || pickup.address !== pickupInput) {
      const keepGpsCoords = Boolean(
        gpsPinCoords && pickup && pickup.lat === gpsPinCoords.lat && pickup.lng === gpsPinCoords.lng
      );
      let pLat = keepGpsCoords ? gpsPinCoords!.lat : pickup?.lat ?? -23.0842;
      let pLng = keepGpsCoords ? gpsPinCoords!.lng : pickup?.lng ?? -47.2118;
      if (!keepGpsCoords) {
        try {
          const matches = await searchAddressAutocomplete(pickupInput);
          if (matches.length > 0) {
            pLat = matches[0].lat;
            pLng = matches[0].lng;
          }
        } catch {}
      }
      setPickup({ address: pickupInput, lat: pLat, lng: pLng });
    }

    if (!destination || destination.address !== destInput) {
      let dLat = destination?.lat ?? -23.0805;
      let dLng = destination?.lng ?? -47.2050;
      try {
        const matches = await searchAddressAutocomplete(destInput);
        if (matches.length > 0) {
          dLat = matches[0].lat;
          dLng = matches[0].lng;
        }
      } catch {}
      setDestination({ address: destInput, lat: dLat, lng: dLng });
    }

    setAddressValidationError(null);
    onRouteSearched?.(true);
    setPassengerStep('options');
  };

  const initAsaasPayment = async (
    method: 'pix' | 'credit_card' | 'money' | 'dinheiro' | 'race_pay',
    cat: VehicleCategory = selectedCategory
  ) => {
    setIsPaidInApp(false);
    setAsaasConfirmedStatus('PENDING');
    setPaymentBlockedError(null);
    setAsaasPayment(null);

    const { finalPayable } = getCategoryCreditPricing(cat);
    if (finalPayable <= 0) {
      setIsLoadingAsaas(false);
      setIsPaidInApp(true);
      return;
    }

    if (isCashMethod(method)) {
      setIsLoadingAsaas(false);
      return;
    }
    setIsLoadingAsaas(true);
    try {
      if (method === 'pix') {
        const res = await createAsaasPixPayment({
          value: finalPayable,
          categoryName: getCategoryDisplayName(cat),
          passengerName: currentUser?.name,
          passengerEmail: currentUser?.email,
          passengerPhone: currentUser?.phone || currentUser?.whatsapp,
        });
        setAsaasPayment(res);
      } else {
        const res = await createAsaasCardPayment({
          value: finalPayable,
          categoryName: getCategoryDisplayName(cat),
          passengerName: currentUser?.name,
          passengerEmail: currentUser?.email,
          passengerPhone: currentUser?.phone || currentUser?.whatsapp,
        });
        setAsaasPayment(res);
      }
    } catch (err) {
      console.error('[Asaas] Falha ao gerar cobrança:', err);
    } finally {
      setIsLoadingAsaas(false);
    }
  };

  // Monitora e pesquisa aprovação REAL no Asaas a cada 3 segundos (RECEIVED ou CONFIRMED)
  // Ao confirmar pagamento + requisitos da modalidade preenchidos, cria a corrida e vai DIRETO para FullMapView
  useEffect(() => {
    if (
      passengerStep !== 'payment' ||
      isCashMethod(paymentMethod) ||
      !asaasPayment?.id ||
      isPaidInApp
    ) {
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
      setIsPollingAsaas(false);
      return;
    }

    setIsPollingAsaas(true);
    pollingTimerRef.current = setInterval(async () => {
      try {
        const check = await checkAsaasPaymentStatus(asaasPayment.id);
        if (check.isPaid && (check.status === 'RECEIVED' || check.status === 'CONFIRMED')) {
          clearInterval(pollingTimerRef.current);
          setIsPollingAsaas(false);
          setAsaasConfirmedStatus(check.status);
          setIsPaidInApp(true);
          setPaymentBlockedError(null);
          try {
            confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
          } catch {}
          if (autoConfirmedPaymentIdRef.current !== asaasPayment.id) {
            autoConfirmedPaymentIdRef.current = asaasPayment.id;
            const created = await handleRequestRideWithCategory(selectedCategory, paymentMethod, check.status);
            if (created) {
              setPassengerStep('search');
            } else {
              autoConfirmedPaymentIdRef.current = null;
            }
          }
        }
      } catch {}
    }, 3000);

    return () => {
      if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
    };
  }, [passengerStep, paymentMethod, asaasPayment?.id, isPaidInApp]);

  // Gera PIX Asaas automático e monitora a cada 3 segundos quando passageiro tiver dívida em aberto
  useEffect(() => {
    if (!hasOpenDebt) {
      if (debtPollingRef.current) clearInterval(debtPollingRef.current);
      setAsaasDebtPayment(null);
      setIsDebtPaid(false);
      setAsaasDebtStatus('PENDING');
      return;
    }

    let cancelled = false;
    if (!asaasDebtPayment && !isLoadingDebtAsaas && (passengerDebt?.debtAmount || 0) > 0) {
      setIsLoadingDebtAsaas(true);
      createAsaasPixPayment({
        value: passengerDebt!.debtAmount,
        categoryName: 'Quitação de Corrida em Dinheiro (RACE)',
        passengerName: currentUser?.name,
        passengerEmail: currentUser?.email,
        passengerPhone: currentUser?.phone || currentUser?.whatsapp,
      })
        .then((res) => {
          if (!cancelled) setAsaasDebtPayment(res);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsLoadingDebtAsaas(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [hasOpenDebt, passengerDebt?.debtAmount, asaasDebtPayment, isLoadingDebtAsaas, currentUser?.email]);

  useEffect(() => {
    if (!hasOpenDebt || !asaasDebtPayment?.id || isDebtPaid) {
      if (debtPollingRef.current) clearInterval(debtPollingRef.current);
      return;
    }

    debtPollingRef.current = setInterval(async () => {
      try {
        const check = await checkAsaasPaymentStatus(asaasDebtPayment.id);
        if (check.isPaid && (check.status === 'RECEIVED' || check.status === 'CONFIRMED')) {
          clearInterval(debtPollingRef.current);
          setAsaasDebtStatus(check.status);
          setIsDebtPaid(true);
          try {
            confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
          } catch {}
        }
      } catch {}
    }, 3000);

    return () => {
      if (debtPollingRef.current) clearInterval(debtPollingRef.current);
    };
  }, [hasOpenDebt, asaasDebtPayment?.id, isDebtPaid]);

  const handleSelectCategory = (cat: VehicleCategory) => {
    if (cat === 'confort' && onlineConfortDriversCount === 0) {
      return;
    }
    setSelectedCategory(cat);
    onCategoryChange?.(cat);
    setIsPaidInApp(false);
    setAsaasConfirmedStatus('PENDING');
    setPaymentBlockedError(null);
    setPassengerStep('details');
  };

  const handleProceedFromDetailsToPayment = () => {
    const validation = getModalityValidation(selectedCategory);
    if (!validation.isValid) {
      setPaymentBlockedError(`Falta preencher: ${validation.missingLabel}`);
      return;
    }
    autoConfirmedPaymentIdRef.current = null;
    setIsPaidInApp(false);
    setAsaasConfirmedStatus('PENDING');
    setPaymentBlockedError(null);
    setPassengerStep('payment');
    initAsaasPayment(paymentMethod, selectedCategory);
  };

  // Fluxo DINHEIRO: grava primeiro no Supabase e só mostra "Procurando..." se INSERT der sucesso
  const handleConfirmMoneyRide = async () => {
    const validation = getModalityValidation(selectedCategory);
    if (!validation.isValid) {
      setPaymentBlockedError(`Falta preencher: ${validation.missingLabel}`);
      return;
    }

    if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
    setIsProcessingPayment(false);
    setIsPaidInApp(false);
    setPaymentBlockedError(null);
    const created = await handleRequestRideWithCategory(selectedCategory, 'dinheiro');
    if (created) {
      setPassengerStep('search');
    }
  };

  // Fluxo CRÉDITO 100%: grava primeiro no Supabase e só mostra "Procurando..." se INSERT der sucesso
  const handleConfirmCreditRide = async () => {
    const validation = getModalityValidation(selectedCategory);
    if (!validation.isValid) {
      setPaymentBlockedError(`Falta preencher: ${validation.missingLabel}`);
      return;
    }

    if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
    setIsProcessingPayment(false);
    setPaymentBlockedError(null);
    const created = await handleRequestRideWithCategory(selectedCategory, 'race_pay');
    if (created) {
      setPassengerStep('search');
    }
  };

  // Pagamento real com Cartão na API Asaas (só libera se retornar RECEIVED ou CONFIRMED)
  const handlePayCardWithAsaas = async () => {
    const validation = getModalityValidation(selectedCategory);
    if (!validation.isValid) {
      setPaymentBlockedError(`Falta preencher: ${validation.missingLabel}`);
      return;
    }
    if (!asaasPayment?.id) {
      setPaymentBlockedError('Pague o PIX primeiro, estamos aguardando confirmação do Asaas');
      return;
    }
    const cleanNum = cardNumber.replace(/\D/g, '');
    const cleanExpiry = cardExpiry.replace(/\D/g, '');
    const cleanCpf = cardHolderCpf.replace(/\D/g, '');
    const cleanCep = cardHolderCep.replace(/\D/g, '');

    if (
      cleanNum.length < 13 ||
      !cardHolder.trim() ||
      cleanExpiry.length < 4 ||
      cardCvv.trim().length < 3 ||
      cleanCpf.length < 11 ||
      cleanCep.length < 8
    ) {
      setPaymentBlockedError(
        'Preencha todos os dados do cartão, CPF e CEP para cobrar no Asaas ou pague pelo Link de Pagamento Asaas acima.'
      );
      return;
    }

    const expiryMonth = cleanExpiry.slice(0, 2);
    const rawYear = cleanExpiry.slice(2);
    const expiryYear = rawYear.length === 2 ? `20${rawYear}` : rawYear;

    setIsProcessingPayment(true);
    setPaymentBlockedError(null);
    try {
      const result = await payAsaasPaymentWithCreditCard({
        paymentId: asaasPayment.id,
        cardHolder: cardHolder.trim().toUpperCase(),
        cardNumber: cleanNum,
        expiryMonth,
        expiryYear,
        ccv: cardCvv.trim(),
        holderName: cardHolder.trim() || currentUser?.name || 'Passageiro RACE',
        holderEmail: currentUser?.email || 'passageiro@race.com.br',
        holderCpfCnpj: cleanCpf,
        holderPostalCode: cleanCep,
        holderAddressNumber: extractAddressNumber(pickupInput) || '100',
        holderPhone: currentUser?.whatsapp || currentUser?.phone || '19999999999',
      });

      if (result.isPaid && (result.status === 'RECEIVED' || result.status === 'CONFIRMED')) {
        setAsaasConfirmedStatus(result.status);
        setIsPaidInApp(true);
        setPaymentBlockedError(null);
        try {
          confetti({ particleCount: 60, spread: 70, origin: { y: 0.6 } });
        } catch {}
        if (autoConfirmedPaymentIdRef.current !== asaasPayment.id) {
          autoConfirmedPaymentIdRef.current = asaasPayment.id;
          const created = await handleRequestRideWithCategory(selectedCategory, 'credit_card', result.status);
          if (created) {
            setPassengerStep('search');
          } else {
            autoConfirmedPaymentIdRef.current = null;
          }
        }
      } else {
        setPaymentBlockedError(
          result.errorMessage || 'Pague o PIX primeiro, estamos aguardando confirmação do Asaas'
        );
      }
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Só executa após pagamento confirmado de verdade pelo Asaas (RECEIVED ou CONFIRMED)
  const handleConfirmRideAfterPayment = async () => {
    const validation = getModalityValidation(selectedCategory);
    if (!validation.isValid) {
      setPaymentBlockedError(`Falta preencher: ${validation.missingLabel}`);
      return;
    }
    const isAsaasConfirmed =
      asaasConfirmedStatus === 'RECEIVED' || asaasConfirmedStatus === 'CONFIRMED';
    if (!isCashMethod(paymentMethod) && (!isPaidInApp || !isAsaasConfirmed)) {
      setPaymentBlockedError('Pague o PIX primeiro, estamos aguardando confirmação do Asaas');
      return;
    }
    setPaymentBlockedError(null);
    const created = await handleRequestRideWithCategory(selectedCategory);
    if (created) {
      setPassengerStep('search');
    }
  };

  const handleToggleCompliment = (item: string) => {
    setRatingCompliments((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  const handleFinishRating = () => {
    const commentFull = [
      ...ratingCompliments,
      ratingComment.trim(),
    ]
      .filter(Boolean)
      .join(' • ');

    onSubmitRating(ratingVal, commentFull || 'Excelente viagem com a RACE!');
  };

  // Audio state
  const [audioEnabled, setAudioEnabledState] = useState(() => isAudioEnabled());

  useEffect(() => {
    const handleAudioSync = (e: any) => {
      if (e?.detail?.enabled !== undefined) {
        setAudioEnabledState(e.detail.enabled);
      } else {
        setAudioEnabledState(isAudioEnabled());
      }
    };
    window.addEventListener('race_audio_toggle', handleAudioSync);
    return () => window.removeEventListener('race_audio_toggle', handleAudioSync);
  }, []);

  const handleToggleAudio = () => {
    const next = toggleAudio();
    setAudioEnabledState(next);
  };

  // Fluxo direto: ao confirmar o pagamento, abre direto o FullMapView fullscreen
  // Sem tela cheia intermediária do motorista na aba do passageiro

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden box-border space-y-5">
      {/* 2. Mini Card de Corrida Ativa: MODO PROCURANDO vs MODO A CAMINHO */}
      {activeRide && (() => {
        const isMotoRide =
          activeRide.driver?.category === 'moto_entrega' ||
          activeRide.category === 'moto_entrega';
        const isGenericDriverLabel = (val?: string) => {
          const s = String(val || '').trim().toLowerCase();
          return (
            !s ||
            s === 'motorista' ||
            s === 'motorista race' ||
            s === 'condutor' ||
            s === 'condutor race' ||
            s === 'motoboy' ||
            s === 'motoboy entregas'
          );
        };
        const driverDisplayName =
          (!isGenericDriverLabel(activeRide.driver?.name) ? activeRide.driver?.name : '') ||
          (!isGenericDriverLabel(liveDriverProfile?.name) ? liveDriverProfile?.name : '') ||
          activeRide.driver?.name ||
          liveDriverProfile?.name ||
          (isMotoRide ? 'Motoboy Entregas' : 'Condutor RACE');
        const driverVehicleModel = activeRide.driver?.vehicleModel || liveDriverProfile?.vehicleModel || '';
        const driverVehicleColor = activeRide.driver?.vehicleColor || liveDriverProfile?.vehicleColor || '';
        const driverVehiclePlate = activeRide.driver?.vehiclePlate || liveDriverProfile?.vehiclePlate || '';
        const driverPhone = activeRide.driver?.phone || liveDriverProfile?.phone || '';
        const driverDisplayAvatar = activeRide.driver?.avatar || liveDriverAvatar || liveDriverProfile?.avatar || '';
        const driverInitial = (driverDisplayName.trim().charAt(0) || 'M').toUpperCase();
        const statusRaw = String(activeRide.status || '').toLowerCase();
        const isRideDone = statusRaw === 'completed' || statusRaw === 'finalizada';
        const isRideInProgress = statusRaw === 'in_progress' || statusRaw === 'em_andamento';
        const isDriverArrived = statusRaw === 'driver_arriving' || statusRaw === 'chegou_coleta';
        const isRideAccepted =
          statusRaw === 'accepted' ||
          statusRaw === 'aceita' ||
          statusRaw === 'driver_assigned' ||
          isDriverArrived ||
          isRideInProgress ||
          isRideDone;

        if (!isRideAccepted) {
          const rideNormCat = normalizeRideCategory(activeRide.category);
          const searchingText =
            rideNormCat === 'moto_entrega'
              ? 'Procurando motoboy entregas...'
              : rideNormCat === 'confort'
              ? 'Procurando motorista confort...'
              : 'Procurando motorista econômico...';
          const matchingOnlineCount = availableDrivers.filter(
            (d) =>
              d.status === 'online' &&
              d.approvalStatus === 'aprovado' &&
              d.categoryConfigured !== false &&
              normalizeRideCategory(d.category) === rideNormCat
          ).length;
          return (
            <div className="bg-zinc-950 border-2 border-[#ff6a00] text-white rounded-2xl px-3.5 py-2.5 shadow-xl flex flex-col gap-2 animate-fade-in">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-4 h-4 text-[#ff6a00] animate-spin shrink-0" />
                  <span className="font-heading font-black text-xs sm:text-sm text-white truncate">
                    🔍 {searchingText} {matchingOnlineCount} online
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCancelRide}
                  className="text-[11px] font-bold text-zinc-400 hover:text-red-400 px-2 py-0.5 rounded-lg border border-zinc-700 hover:border-red-500/50 transition-colors cursor-pointer shrink-0"
                >
                  Cancelar
                </button>
              </div>

              {onOpenFullMap && (
                <button
                  type="button"
                  onClick={onOpenFullMap}
                  className="w-full px-4 py-2 bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-xs rounded-xl transition-all cursor-pointer shadow flex items-center justify-center gap-1.5 active:scale-95"
                >
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                  <span>VER O MAPA TELA INTEIRA</span>
                </button>
              )}
            </div>
          );
        }

        // TELA FINALIZADA PARA CLIENTE/PASSAGEIRO: Sai na hora de "Coleta confirmada • Em entrega"
        if (isRideDone) {
          return (
            <div className="bg-zinc-950 border-2 border-emerald-500 text-white rounded-3xl p-4 sm:p-5 shadow-2xl space-y-4 animate-fade-in">
              <div className="flex items-center gap-3 border-b border-zinc-800 pb-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-heading font-black text-base sm:text-lg text-emerald-400 uppercase tracking-wide">
                    {isMotoRide ? 'ENTREGA FINALIZADA' : 'CORRIDA FINALIZADA'}
                  </h3>
                  <p className="text-xs text-zinc-400 font-semibold">
                    {isMotoRide
                      ? 'Sua entrega foi concluída com sucesso!'
                      : 'Sua viagem foi concluída com sucesso!'}
                  </p>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-2.5 text-xs sm:text-sm">
                <div>
                  <span className="text-[10px] font-mono font-bold text-zinc-400 uppercase block">
                    {isMotoRide ? 'Endereço de entrega' : 'Destino final'}
                  </span>
                  <p className="text-white font-semibold break-words mt-0.5">
                    {activeRide.destination?.address || 'Endereço informado'}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
                  <span className="text-xs font-bold text-zinc-400 uppercase">Valor pago</span>
                  <span className="font-heading font-black text-xl text-emerald-400">
                    {formatBRL(activeRide.price)}
                  </span>
                </div>
              </div>

              {/* Dados reais do condutor (nome real, foto ou inicial, placa completa sem cortar) */}
              <div className="flex items-center gap-3 bg-zinc-900/70 border border-zinc-800 rounded-2xl p-3">
                {driverDisplayAvatar && !driverImgError ? (
                  <img
                    src={driverDisplayAvatar}
                    alt={driverDisplayName}
                    onError={() => setDriverImgError(true)}
                    className="w-12 h-12 rounded-full object-cover border-2 border-emerald-500 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#ff6a00] text-white border-2 border-white/20 shrink-0 flex items-center justify-center font-heading font-black text-lg">
                    {driverInitial}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <h4 className="font-heading font-black text-sm text-white truncate">
                    {driverDisplayName}
                  </h4>
                  <div className="flex items-center gap-1.5 flex-wrap text-xs text-zinc-300">
                    <span className="font-semibold">
                      {isMotoRide ? 'Moto' : 'Carro'}
                      {driverVehicleModel ? ` • ${driverVehicleModel}` : ''}
                      {driverVehicleColor ? ` • ${driverVehicleColor}` : ''}
                    </span>
                    {driverVehiclePlate && (
                      <span className="font-mono font-black text-[11px] bg-white text-slate-950 px-2 py-0.5 rounded border border-slate-300 whitespace-nowrap select-text">
                        {driverVehiclePlate}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (onReturnToHome) {
                      onReturnToHome();
                    } else {
                      onCompleteRide();
                    }
                  }}
                  className="w-full py-3.5 px-4 bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.99] text-white font-heading font-black text-sm uppercase tracking-wide rounded-2xl shadow-lg cursor-pointer flex items-center justify-center gap-2 transition-all"
                >
                  <span>VOLTAR PARA O INÍCIO</span>
                </button>
                <button
                  type="button"
                  onClick={onCompleteRide}
                  className="w-full py-2 px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-xs rounded-xl cursor-pointer transition-colors"
                >
                  Avaliar {isMotoRide ? 'motoboy' : 'motorista'}
                </button>
              </div>
            </div>
          );
        }

        // Distância e tempo reais calculados pelas coordenadas reais salvas no banco
        const driverLat = activeRide.driver?.lat;
        const driverLng = activeRide.driver?.lng;
        const targetPoint =
          isRideInProgress && activeRide.destination?.lat && activeRide.destination?.lng
            ? activeRide.destination
            : activeRide.pickup;
        const hasRealCoords =
          typeof driverLat === 'number' &&
          typeof driverLng === 'number' &&
          driverLat !== 0 &&
          driverLng !== 0 &&
          typeof targetPoint?.lat === 'number' &&
          typeof targetPoint?.lng === 'number' &&
          targetPoint.lat !== 0;

        const realDistKm = hasRealCoords
          ? calculateDistanceKm(driverLat!, driverLng!, targetPoint.lat, targetPoint.lng)
          : null;
        const realEtaMin = realDistKm !== null ? Math.max(1, Math.round((realDistKm / 28) * 60)) : null;

        const stageLabel = isRideInProgress
          ? isMotoRide
            ? 'COLETA CONFIRMADA • A CAMINHO DA ENTREGA'
            : 'EM VIAGEM PARA O DESTINO'
          : isDriverArrived
          ? isMotoRide
            ? 'MOTOBOY CHEGOU NA COLETA'
            : 'MOTORISTA CHEGOU NO EMBARQUE'
          : isMotoRide
          ? 'MOTOBOY ENTREGAS ACEITOU'
          : 'MOTORISTA ACEITOU';

        const distanceText = isDriverArrived
          ? isMotoRide
            ? 'Passe o código de coleta abaixo'
            : 'Aguardando no local'
          : realDistKm !== null
          ? `${realDistKm.toFixed(1)} km • ~${realEtaMin} min ${isRideInProgress ? (isMotoRide ? 'até entrega' : 'até destino') : isMotoRide ? 'até coleta' : 'até embarque'}`
          : isMotoRide
          ? 'A caminho da coleta'
          : 'A caminho do embarque';

        return (
          <div className="bg-zinc-950 border-2 border-[#ff6a00] text-white rounded-3xl p-4 shadow-2xl space-y-3 animate-fade-in">
            {/* Cabeçalho limpo de status + cancelar pequeno e discreto no canto */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {isMotoRide ? (
                  <Bike className="w-4 h-4 text-[#ff6a00] shrink-0" />
                ) : (
                  <Car className="w-4 h-4 text-[#ff6a00] shrink-0" />
                )}
                <span className={`text-[11px] font-heading font-black uppercase tracking-wide truncate ${isDriverArrived ? 'text-amber-300' : 'text-emerald-400'}`}>
                  {stageLabel}
                </span>
              </div>

              {!isRideInProgress && (
                <button
                  type="button"
                  onClick={onCancelRide}
                  className="text-[11px] font-bold text-zinc-400 hover:text-red-400 px-2 py-0.5 rounded-lg border border-zinc-700 hover:border-red-500/50 transition-colors cursor-pointer shrink-0"
                >
                  Cancelar
                </button>
              )}
            </div>

            {/* Código de 4 dígitos (destacado quando chegou na coleta; oculto depois que confirmou coleta/iniciou entrega) */}
            {activeRide.confirmationCode && !isRideInProgress && (
              <div className={`bg-amber-300 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-slate-950 shadow ${isDriverArrived ? 'border-4 border-white ring-2 ring-amber-400 animate-pulse' : 'border-2 border-amber-500'}`}>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-slate-950 shrink-0" />
                  <div>
                    <span className="text-[10px] font-heading font-black uppercase block">
                      {isMotoRide ? 'CÓDIGO DE COLETA' : 'Código para iniciar corrida'}
                    </span>
                    <span className="font-mono font-black text-2xl tracking-[0.2em] select-text">
                      {activeRide.confirmationCode}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(activeRide.confirmationCode || '');
                    setRideCodeCopied(true);
                    setTimeout(() => setRideCodeCopied(false), 2500);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-950 hover:bg-slate-800 active:scale-95 text-white font-heading font-black text-xs rounded-xl cursor-pointer"
                >
                  {rideCodeCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-3 w-full sm:w-auto min-w-0">
                {driverDisplayAvatar && !driverImgError ? (
                  <img
                    src={driverDisplayAvatar}
                    alt={driverDisplayName}
                    onError={() => setDriverImgError(true)}
                    className="w-14 h-14 rounded-full object-cover border-2 border-[#ff6a00] shrink-0 shadow-lg"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[#ff6a00] text-white border-2 border-white/25 shrink-0 flex items-center justify-center font-heading font-black text-xl shadow-lg">
                    <span>{driverInitial}</span>
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-mono text-zinc-300 font-bold">
                      {distanceText}
                    </span>
                  </div>
                  <h4 className="font-heading font-black text-base text-white truncate">
                    {driverDisplayName}
                  </h4>
                  <div className="flex items-center gap-1.5 flex-wrap text-xs text-zinc-300">
                    <span className="font-mono">
                      {isMotoRide ? 'Moto' : 'Carro'}
                      {driverVehicleModel ? ` • ${driverVehicleModel}` : ''}
                      {driverVehicleColor ? ` • ${driverVehicleColor}` : ''}
                    </span>
                    {driverVehiclePlate && (
                      <span className="font-mono font-black text-[11px] bg-white text-slate-950 px-2 py-0.5 rounded border border-slate-300 whitespace-nowrap select-text">
                        {driverVehiclePlate}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                {onOpenFullMap && (
                  <button
                    type="button"
                    onClick={onOpenFullMap}
                    className="flex-1 sm:flex-none px-4 py-2.5 bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-xs rounded-xl transition-all cursor-pointer shadow-lg flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Maximize2 className="w-4 h-4 shrink-0" />
                    <span>VER O MAPA TELA INTEIRA</span>
                  </button>
                )}

                {driverPhone && (
                  <a
                    href={`tel:${driverPhone.replace(/\D/g, '')}`}
                    className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs rounded-xl flex items-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{isMotoRide ? 'Ligar para motoboy' : 'Ligar para motorista'}</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* BLOQUEIO POR NÃO PAGAMENTO EM DINHEIRO: Só libera novas corridas após quitar via PIX Asaas */}
      {hasOpenDebt && !activeRide && (() => {
        const debtValue = passengerDebt?.debtAmount || 0;
        const debtPixPayload = (
          asaasDebtPayment?.pixQrCode?.payload ||
          (asaasDebtPayment?.pixQrCode as any)?.pixCopyPaste ||
          generateFallbackPixCopiaECola(debtValue, `DIVIDA${Math.round(debtValue * 100)}`)
        ).trim();

        return (
          <div className="bg-white border-2 border-rose-500 rounded-3xl p-4 sm:p-6 shadow-xl space-y-4 animate-fade-in min-w-0 w-full box-border">
            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <h3 className="font-heading font-black text-rose-950 text-base sm:text-lg">
                  Conta bloqueada para novas corridas
                </h3>
                <p className="text-xs sm:text-sm text-rose-900 font-bold mt-1">
                  Foi registrado o não pagamento em dinheiro da sua última corrida no valor de{' '}
                  <span className="font-black text-rose-700">{formatBRL(debtValue)}</span>. Pague este PIX via Asaas para desbloquear suas corridas imediatamente.
                </p>
              </div>
            </div>

            {isLoadingDebtAsaas ? (
              <div className="py-10 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-9 h-9 animate-spin text-[#ff6a00]" />
                <p className="text-xs sm:text-sm font-bold text-slate-700">
                  Gerando PIX Asaas no valor de {formatBRL(debtValue)}...
                </p>
              </div>
            ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-3xl p-4 sm:p-5 text-center space-y-4 min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <span className="font-heading font-black text-slate-900 text-sm">
                    Quitação de Corrida Pendente (PIX Asaas)
                  </span>
                  <span className="text-xs font-mono font-black text-rose-700 bg-rose-100 px-3 py-1 rounded-full border border-rose-300">
                    {formatBRL(debtValue)}
                  </span>
                </div>

                {asaasDebtPayment?.pixQrCode?.encodedImage ? (
                  <img
                    src={asaasDebtPayment.pixQrCode.encodedImage}
                    alt="QR Code Quitação PIX Asaas"
                    className="w-48 h-48 sm:w-52 sm:h-52 mx-auto rounded-2xl border-2 border-emerald-500 shadow-md p-2 bg-white object-contain"
                  />
                ) : (
                  <div className="w-48 h-48 sm:w-52 sm:h-52 mx-auto bg-white p-3 border-2 border-emerald-500 rounded-2xl flex items-center justify-center">
                    <QrCode className="w-32 h-32 text-slate-900" />
                  </div>
                )}

                <div className="space-y-2 text-left bg-white p-3.5 sm:p-4 rounded-2xl border-2 border-emerald-500 min-w-0 overflow-hidden">
                  <div className="w-full max-w-full min-w-0 bg-slate-50 border border-slate-300 rounded-xl p-2.5 overflow-x-auto whitespace-nowrap">
                    <code className="text-xs font-mono font-bold text-slate-900 select-all">
                      {debtPixPayload}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!debtPixPayload) return;
                      try {
                        await navigator?.clipboard?.writeText(debtPixPayload);
                        setDebtPixCopied(true);
                        setTimeout(() => setDebtPixCopied(false), 3500);
                      } catch {}
                    }}
                    className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-heading font-black text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                    <span>{debtPixCopied ? 'Código PIX copiado!' : 'Copiar Código PIX Completo'}</span>
                  </button>
                </div>

                {!(isDebtPaid && (asaasDebtStatus === 'RECEIVED' || asaasDebtStatus === 'CONFIRMED')) && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-emerald-900">
                    <Loader2 className="w-4 h-4 text-emerald-600 shrink-0 animate-spin" />
                    <span>Aguardando confirmação do Asaas em tempo real...</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    !(isDebtPaid && (asaasDebtStatus === 'RECEIVED' || asaasDebtStatus === 'CONFIRMED')) ||
                    isClearingDebt
                  }
                  onClick={async () => {
                    if (!asaasDebtPayment?.id || !isDebtPaid || !onClearPassengerDebt) return;
                    setIsClearingDebt(true);
                    try {
                      await onClearPassengerDebt(asaasDebtPayment.id, asaasDebtStatus as 'RECEIVED' | 'CONFIRMED');
                    } finally {
                      setIsClearingDebt(false);
                    }
                  }}
                  className={`w-full font-heading font-black text-sm sm:text-base py-4 px-6 rounded-2xl shadow-md flex items-center justify-center gap-2.5 border-2 transition-all uppercase tracking-wider ${
                    isDebtPaid && (asaasDebtStatus === 'RECEIVED' || asaasDebtStatus === 'CONFIRMED')
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 cursor-pointer shadow-xl'
                      : 'bg-slate-300 text-slate-600 border-slate-400 cursor-not-allowed opacity-85'
                  }`}
                >
                  {isDebtPaid && (asaasDebtStatus === 'RECEIVED' || asaasDebtStatus === 'CONFIRMED') ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-white" />
                      <span>{isClearingDebt ? 'Liberando conta...' : 'Pagamento confirmado! Liberar minhas corridas'}</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-5 h-5 text-slate-500 shrink-0" />
                      <span>Aguardando pagamento...</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        );
      })()}

      {/* ETAPA 1: BUSCA DE CORRIDA (Origem com Meu GPS e Destino com Número) */}
      {!hasOpenDebt && passengerStep === 'search' && (
        <div id="route-details" className="w-full max-w-full min-w-0 box-border bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-md space-y-4 animate-fade-in">
        {/* Banner de Erro de Validação de Número */}
        {addressValidationError && (
          <div className="bg-rose-50 border-2 border-rose-400 p-3.5 sm:p-4 rounded-2xl flex items-center justify-between gap-2 text-rose-950 font-bold text-xs sm:text-sm shadow-md animate-bounce min-w-0">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              <span className="break-words">{addressValidationError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAddressValidationError(null)}
              className="text-rose-700 hover:text-rose-950 p-1 cursor-pointer font-bold text-sm shrink-0"
            >
              ✕
            </button>
          </div>
        )}

        <div className="flex flex-col items-start gap-2.5 pb-3 border-b border-slate-200 w-full min-w-0">
          <h2 className="w-full font-heading font-black text-slate-950 text-[clamp(21px,6.2vw,28px)] leading-tight tracking-tight whitespace-nowrap flex items-center gap-2">
            <Navigation className="w-5 h-5 sm:w-6 sm:h-6 text-amber-600 shrink-0" />
            <span>Para onde vamos hoje?</span>
          </h2>
          <p className="w-full text-xs sm:text-sm text-slate-600 font-medium leading-snug">
            Informe o ponto de embarque e destino com o número exato para o trajeto em Indaiatuba
          </p>
          <div className="w-full flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center text-xs font-mono text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 font-extrabold">
              {availableDrivers.filter((d) => d.status === 'online' && d.approvalStatus === 'aprovado').length} condutores online
            </span>
            {!isAppUserDriver(currentUser) && (
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border ${
                  passengerCredit > 0
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                    : 'bg-blue-50 text-blue-900 border-blue-200'
                }`}
              >
                <Wallet className={`w-3.5 h-3.5 shrink-0 ${passengerCredit > 0 ? 'text-emerald-100' : 'text-blue-600'}`} />
                <span>Seu crédito: {formatBRL(passengerCredit)} - Use na próxima corrida</span>
              </span>
            )}
          </div>
        </div>

        {/* Pickup Input com Busca Automática & Geolocalização */}
        <div className="relative w-full min-w-0">
          {/* Título em 1 linha + Botão 'Meu GPS' embaixo do título */}
          <div className="flex flex-col items-start gap-2 mb-2.5 w-full min-w-0">
            <label className="w-full flex items-center justify-between gap-2 text-[11px] min-[390px]:text-xs sm:text-sm font-heading font-black text-slate-900 uppercase tracking-tight">
              <span className="flex items-center gap-1.5 min-w-0">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Endereço de Saída / Embarque (Com Número)</span>
              </span>
              {pickupInput.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setFullscreenAddressField('pickup')}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold normal-case cursor-pointer"
                  title="Ver endereço completo em tela cheia"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Tela cheia</span>
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              title="Detectar Minha Localização GPS Atual"
              disabled={isLocatingUser}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs sm:text-sm font-black rounded-xl cursor-pointer shadow-xs inline-flex items-center gap-1.5 transition-all disabled:opacity-75"
            >
              {isLocatingUser ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                  <span>{gpsButtonText || 'Buscando seu GPS...'}</span>
                </>
              ) : (
                <>
                  <Crosshair className="w-4 h-4 text-emerald-100 shrink-0" />
                  <span>Meu GPS</span>
                </>
              )}
            </button>
          </div>

          <div className="relative w-full min-w-0">
            <textarea
              ref={pickupTextareaRef}
              rows={2}
              value={pickupInput}
              onChange={(e) => handlePickupChange(e.target.value.replace(/\r?\n/g, ' '))}
              onBlur={() => persistPickupStreetEdits(pickupInput)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  persistPickupStreetEdits(pickupInput);
                  setActiveDropdown(null);
                }
              }}
              onFocus={() => {
                setActiveDropdown('pickup');
                if (!pickupSuggestions.length) setPickupSuggestions(POPULAR_DATABASE_LOCATIONS.slice(0, 8));
              }}
              placeholder="Toque em Meu GPS ou digite seu endereço de saída"
              style={{
                width: '100%',
                whiteSpace: 'normal',
                wordWrap: 'break-word',
                overflowWrap: 'anywhere',
                textAlign: 'left',
                paddingLeft: '16px',
              }}
              className={`w-full min-w-0 box-border bg-white border-2 ${
                !hasAddressNumber(pickupInput) && pickupInput.trim().length > 3
                  ? 'border-amber-400 focus:border-amber-500'
                  : 'border-slate-300 hover:border-emerald-400 focus:border-emerald-600'
              } rounded-2xl py-3.5 pl-4 ${pickupInput || isSearchingPickup ? 'pr-11' : 'pr-4'} text-[14px] sm:text-base leading-snug text-slate-950 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 font-bold shadow-xs transition-all resize-none whitespace-normal break-words text-left`}
            />
            {isSearchingPickup && (
              <Loader2 className="w-5 h-5 text-emerald-600 animate-spin absolute right-3.5 top-4" />
            )}
            {pickupInput && !isSearchingPickup && (
              <button
                type="button"
                onClick={() => {
                  clearSavedPickupGpsStorage();
                  setPickupInput('');
                  setPickup(null);
                  setPickupSuggestions([]);
                  setGpsDetectedNotice(null);
                  setGpsAccuracyMeters(null);
                  setGpsErrorNotice(null);
                  setGpsPermissionDenied(false);
                  setGpsFallbackNotice(null);
                  setGpsPinCoords(null);
                  setGpsKnownPlacePrompt(null);
                  setManualPickupNumber('');
                  onRouteSearched?.(false);
                }}
                className="absolute right-3 top-3.5 text-slate-400 hover:text-slate-800 cursor-pointer p-1"
                title="Limpar endereço de saída"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Lista de sugestões de endereço para Saída / Embarque (empurra a tela para baixo, nunca sobrepõe outro campo) */}
          {activeDropdown === 'pickup' && (
            <div className="w-full mt-2 bg-white border-2 border-emerald-500 rounded-2xl shadow-lg overflow-hidden animate-fade-in">
              <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2.5 text-xs sm:text-sm font-black text-emerald-950 flex items-center justify-between gap-2">
                <span>Sugestões de Endereço (Indaiatuba-SP)</span>
                <button
                  type="button"
                  onClick={() => setActiveDropdown(null)}
                  className="text-emerald-800 hover:text-emerald-950 bg-emerald-100 hover:bg-emerald-200 px-2.5 py-1 rounded-lg text-xs font-black shrink-0 cursor-pointer transition-colors"
                >
                  Fechar ✕
                </button>
              </div>

              <div className="divide-y divide-slate-200 max-h-[395px] overflow-y-auto overscroll-contain">
                {pickupSuggestions.map((sug) => {
                  const display = getAddressSuggestionDisplay(sug);
                  return (
                    <button
                      key={sug.id}
                      type="button"
                      onClick={() => handleSelectSuggestion('pickup', sug)}
                      className="w-full text-left px-4 py-3.5 sm:py-4 min-h-[72px] bg-white hover:bg-emerald-50/80 active:bg-emerald-100/80 cursor-pointer transition-colors flex items-center gap-3.5"
                    >
                      <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                        <MapPin className="w-5 h-5 text-emerald-600" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="font-black text-slate-950 text-[15px] sm:text-base block whitespace-normal break-words leading-snug">
                          {display.primaryLine}
                        </span>
                        <span className="text-[13px] sm:text-sm font-semibold text-slate-600 block whitespace-normal break-words leading-snug mt-0.5">
                          {display.secondaryLine}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Barra rápida: Usar minha localização + status de busca/erro */}
          <div className="mt-2 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={isLocatingUser}
                className="px-3 py-1.5 bg-slate-100 hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 text-slate-800 hover:text-emerald-800 text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all disabled:opacity-60"
              >
                {isLocatingUser ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
                ) : (
                  <Navigation className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
                <span>
                  {isLocatingUser
                    ? 'Buscando seu GPS...'
                    : gpsErrorNotice
                    ? 'Tentar de novo'
                    : 'Usar minha localização'}
                </span>
              </button>

              {gpsPermissionDenied && (
                <button
                  type="button"
                  onClick={handleOpenLocationSettings}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-1.5 transition-all shadow-xs"
                >
                  <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Abrir Configurações</span>
                </button>
              )}
            </div>

            {(gpsPermissionDenied || gpsErrorNotice) && (
              <div className="bg-amber-50 border-2 border-amber-400 rounded-xl px-3 py-2.5 text-xs font-bold text-amber-950 leading-relaxed flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  {gpsErrorNotice || GPS_PERMISSION_DENIED_MESSAGE}
                </span>
              </div>
            )}
          </div>

          {/* Confirmação de lugar conhecido em até 200m (nunca troca sem confirmação) */}
          {gpsKnownPlacePrompt && (
            <div className="mt-2.5 p-4 bg-emerald-50 border-2 border-emerald-500 rounded-2xl space-y-3 animate-fade-in shadow-md">
              <div className="space-y-1">
                <p className="text-sm sm:text-base font-black text-slate-950 leading-snug">
                  Você está {gpsKnownPlacePrompt.place.preposition} {gpsKnownPlacePrompt.place.name}?
                </p>
                <p className="text-xs sm:text-sm font-bold text-emerald-900 leading-snug">
                  {gpsKnownPlacePrompt.place.shortAddress}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAcceptNearbyKnownPlace}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs sm:text-sm font-black uppercase tracking-wide cursor-pointer shadow-xs inline-flex items-center gap-1.5 transition-all"
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>SIM, USAR ESSE</span>
                </button>
                <button
                  type="button"
                  onClick={handleUseRawGpsStreet}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 active:scale-95 border-2 border-slate-300 text-slate-900 text-xs sm:text-sm font-black uppercase tracking-wide cursor-pointer shadow-xs inline-flex items-center gap-1.5 transition-all"
                >
                  <Crosshair className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>NÃO, USAR GPS</span>
                </button>
              </div>

              <p className="text-[11px] sm:text-xs font-semibold text-slate-600 leading-snug break-words">
                GPS detectou: {gpsKnownPlacePrompt.gpsAddress}
                {gpsKnownPlacePrompt.accuracyMeters !== null
                  ? ` - Precisão: ${gpsKnownPlacePrompt.accuracyMeters} metros`
                  : ''}
              </p>
            </div>
          )}

          {/* 3. Alerta de Validação: Se endereço não tiver número */}
          {!hasAddressNumber(pickupInput) && pickupInput.trim().length > 3 && (
            <div className="mt-2.5 p-3.5 bg-amber-50 border-2 border-amber-400 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-amber-950 font-bold animate-fade-in shadow-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>Endereço sem número. Digite o número para o motorista te achar</span>
              </div>
              <div className="flex items-center gap-1.5 self-end sm:self-center">
                <input
                  id="pickup-number-input"
                  ref={pickupNumberInputRef}
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  placeholder="Nº"
                  value={manualPickupNumber}
                  onChange={(e) => setManualPickupNumber(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyManualPickupNumber();
                    }
                  }}
                  className="w-24 px-2.5 py-1.5 bg-white border-2 border-amber-500 focus:border-emerald-600 rounded-xl text-xs sm:text-sm font-black text-slate-900 focus:outline-none text-center shadow-xs"
                />
                <button
                  type="button"
                  onClick={applyManualPickupNumber}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 rounded-xl font-black text-xs cursor-pointer shadow-xs transition-all uppercase"
                >
                  Inserir Nº
                </button>
              </div>
            </div>
          )}

          {/* Endereço de Saída detectado pelo Meu GPS (com precisão em metros) */}
          {gpsDetectedNotice && (
            <div className="mt-2.5 animate-fade-in">
              <div className="flex items-start justify-between gap-2 bg-emerald-50 border-2 border-emerald-300 px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm text-emerald-950 font-bold shadow-xs min-w-0">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 radar-pulse shrink-0 mt-1" />
                  <div className="min-w-0 flex-1 space-y-0.5 text-left">
                    <div className="flex items-start gap-1.5 flex-wrap">
                      <span className="text-emerald-800 font-black uppercase font-mono shrink-0">GPS:</span>
                      <span className="text-slate-900 font-extrabold whitespace-normal break-words leading-snug">
                        {gpsDetectedNotice}
                      </span>
                    </div>
                    {gpsAccuracyMeters !== null && (
                      <p className="text-[11px] sm:text-xs font-bold text-emerald-800">
                        Precisão: {gpsAccuracyMeters} metros
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearSavedPickupGpsStorage();
                    setGpsDetectedNotice(null);
                    setGpsAccuracyMeters(null);
                    setGpsPinCoords(null);
                  }}
                  className="text-emerald-700 hover:text-emerald-950 font-bold text-xs ml-1 cursor-pointer p-0.5 shrink-0"
                  title="Fechar"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Destination Input com Busca Automática */}
        <div className="relative w-full min-w-0">
          {/* Barra Superior do Destino */}
          <div className="flex flex-col items-start mb-2.5 w-full min-w-0">
            <label className="w-full flex items-center justify-between gap-2 text-[11px] min-[390px]:text-xs sm:text-sm font-heading font-black text-slate-900 uppercase tracking-tight">
              <span className="flex items-center gap-1.5 min-w-0">
                <Navigation className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Endereço de Chegada / Destino (Com Número)</span>
              </span>
              {destInput.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => setFullscreenAddressField('destination')}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold normal-case cursor-pointer"
                  title="Ver destino completo em tela cheia"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Tela cheia</span>
                </button>
              )}
            </label>
          </div>

          <div className="flex flex-col gap-2 w-full min-w-0">
            <button
              type="button"
              onClick={handleStartVoiceDestination}
              className={`w-full py-2 px-4 rounded-xl font-heading font-black text-xs sm:text-sm uppercase tracking-wide flex items-center justify-center gap-2 shadow-xs border-2 transition-all cursor-pointer active:scale-[0.99] ${
                voiceStatus === 'listening'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-400 animate-pulse'
                  : 'bg-slate-950 hover:bg-slate-900 text-white border-amber-400'
              }`}
              title="Falar destino por voz"
            >
              <span className="text-sm sm:text-base leading-none" aria-hidden="true">
                🎤
              </span>
              <span className="leading-none">
                {voiceStatus === 'listening' ? 'OUVINDO... TOQUE PARA CANCELAR' : 'FALAR DESTINO'}
              </span>
            </button>

            <div className="relative w-full min-w-0">
              <textarea
                ref={destTextareaRef}
                rows={2}
                value={destInput}
                onChange={(e) => handleDestChange(e.target.value.replace(/\r?\n/g, ' '))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    setActiveDropdown(null);
                  }
                }}
                onFocus={() => {
                  setActiveDropdown('destination');
                  if (!destSuggestions.length) setDestSuggestions(POPULAR_DATABASE_LOCATIONS.slice(0, 8));
                }}
                placeholder="Para onde você vai? Ex: Av. Presidente Vargas, 1550 - Cidade Nova, Indaiatuba-SP"
                style={{
                  width: '100%',
                  whiteSpace: 'normal',
                  wordWrap: 'break-word',
                  overflowWrap: 'anywhere',
                  textAlign: 'left',
                  paddingLeft: '16px',
                }}
                className={`w-full min-w-0 min-h-[64px] box-border bg-white border-2 ${
                  !hasAddressNumber(destInput) && destInput.trim().length > 3
                    ? 'border-amber-400 focus:border-amber-500'
                    : 'border-slate-300 hover:border-amber-400 focus:border-amber-500'
                } rounded-2xl py-3.5 pl-4 ${destInput || isSearchingDest ? 'pr-11' : 'pr-4'} text-[14px] sm:text-base leading-snug text-slate-950 placeholder-slate-400 focus:outline-none focus:ring-4 focus:ring-amber-500/10 font-bold shadow-xs transition-all resize-none overflow-hidden whitespace-normal break-words text-left`}
              />
              {isSearchingDest && (
                <Loader2 className="w-5 h-5 text-amber-600 animate-spin absolute right-3.5 top-4" />
              )}
              {destInput && !isSearchingDest && (
                <button
                  type="button"
                  onClick={() => {
                    voiceAttemptIdRef.current += 1;
                    clearVoiceErrorAutoCloseTimer();
                    cancelVoiceFeedbackPtBr();
                    stopActiveVoiceRecognition();
                    if (stopVoiceCaptureRef.current) {
                      stopVoiceCaptureRef.current();
                      stopVoiceCaptureRef.current = null;
                    }
                    setDestInput('');
                    setDestination(null);
                    setVoiceErrorMessage('');
                    setVoiceInterimText('');
                    setVoiceDestCandidates([]);
                    setSelectedVoiceCandidateIdx(0);
                    setVoiceOriginCandidate(null);
                    setVoiceStatus('idle');
                    onRouteSearched?.(false);
                  }}
                  className="absolute right-3 top-3.5 text-slate-400 hover:text-slate-800 cursor-pointer p-1"
                  title="Limpar destino"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {/* Lista de sugestões de endereço para Destino (empurra a tela para baixo, nunca sobrepõe outro campo) */}
          {activeDropdown === 'destination' && (
            <div className="w-full mt-2 bg-white border-2 border-amber-500 rounded-2xl shadow-lg overflow-hidden animate-fade-in">
              <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs sm:text-sm font-black text-amber-950 flex items-center justify-between gap-2">
                <span>Sugestões de Endereço (Indaiatuba-SP)</span>
                <button
                  type="button"
                  onClick={() => setActiveDropdown(null)}
                  className="text-amber-800 hover:text-amber-950 bg-amber-100 hover:bg-amber-200 px-2.5 py-1 rounded-lg text-xs font-black shrink-0 cursor-pointer transition-colors"
                >
                  Fechar ✕
                </button>
              </div>

              <div className="divide-y divide-slate-200 max-h-[395px] overflow-y-auto overscroll-contain">
                {destSuggestions.map((sug) => {
                  const display = getAddressSuggestionDisplay(sug);
                  return (
                    <button
                      key={sug.id}
                      type="button"
                      onClick={() => handleSelectSuggestion('destination', sug)}
                      className="w-full text-left px-4 py-3.5 sm:py-4 min-h-[72px] bg-white hover:bg-amber-50/80 active:bg-amber-100/80 cursor-pointer transition-colors flex items-center gap-3.5"
                    >
                      <span className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                        <Navigation className="w-5 h-5 text-amber-600" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <span className="font-black text-slate-950 text-[15px] sm:text-base block whitespace-normal break-words leading-snug">
                          {display.primaryLine}
                        </span>
                        <span className="text-[13px] sm:text-sm font-semibold text-slate-600 block whitespace-normal break-words leading-snug mt-0.5">
                          {display.secondaryLine}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Feedback de escuta ativa por voz */}
          {voiceStatus === 'listening' && (
            <div className="mt-2.5 p-3.5 bg-rose-50 border-2 border-rose-400 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-fade-in shadow-sm">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 animate-pulse">
                  <Mic className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-rose-950">
                    Estou ouvindo... Fale o endereço ou lugar!
                  </p>
                  {voiceInterimText ? (
                    <p className="text-xs font-bold text-rose-700 mt-0.5 break-words">
                      “{voiceInterimText}”
                    </p>
                  ) : (
                    <p className="text-[11px] font-semibold text-rose-800 mt-0.5">
                      Ex: “Quero ir no Hospital Dia”, “Polo Shopping” ou “Rua Adélia Philomena Mattioni 420”
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelVoiceListening}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-100 border border-rose-300 text-rose-800 text-xs font-black uppercase cursor-pointer self-end sm:self-center shrink-0"
              >
                Cancelar
              </button>
            </div>
          )}

          {/* Buscando lugar completo em Indaiatuba */}
          {voiceStatus === 'searching' && (
            <div className="mt-2.5 p-3.5 bg-amber-50 border-2 border-amber-400 rounded-2xl flex items-center gap-2.5 animate-fade-in shadow-sm">
              <Loader2 className="w-5 h-5 text-amber-600 animate-spin shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-black text-slate-950 break-words">
                  Você disse: {voiceSpokenText}
                </p>
                <p className="text-xs font-bold text-amber-900">
                  Buscando endereço completo com número e bairro em Indaiatuba...
                </p>
              </div>
            </div>
          )}

          {/* Confirmação com endereço COMPLETO antes de preencher o campo */}
          {voiceStatus === 'confirm' && voiceSpokenText && voiceDestCandidates.length > 0 && (
            <div className="mt-2.5 p-4 bg-emerald-50 border-2 border-emerald-500 rounded-2xl space-y-3 animate-fade-in shadow-md">
              <div className="flex items-start gap-2 min-w-0">
                <Mic className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm font-black text-emerald-950 break-words">
                  Você disse: <span className="text-slate-950">{voiceSpokenText}</span>
                </p>
              </div>

              {voiceOriginCandidate && (
                <div className="bg-white border border-emerald-300 rounded-xl p-2.5 space-y-0.5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-emerald-800">
                    Origem encontrada:
                  </p>
                  <p className="text-xs sm:text-sm font-black text-slate-950">
                    {voiceOriginCandidate.placeName}
                  </p>
                  <p className="text-xs font-semibold text-slate-700">
                    {voiceOriginCandidate.fullAddress}
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-black uppercase tracking-wider text-emerald-900">
                  {voiceDestCandidates.length > 1
                    ? 'Destinos encontrados (toque para escolher):'
                    : 'Destino encontrado:'}
                </p>

                <div className="space-y-2.5 max-h-[420px] overflow-y-auto overscroll-contain">
                  {voiceDestCandidates.slice(0, 15).map((cand, idx) => {
                    const isSelected = idx === selectedVoiceCandidateIdx;
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => setSelectedVoiceCandidateIdx(idx)}
                        className={`w-full text-left px-4 py-4 min-h-[82px] rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'bg-white border-emerald-600 shadow-xs'
                            : 'bg-white/95 hover:bg-white border-emerald-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-base font-black text-slate-950 leading-snug whitespace-normal break-words">
                            {cand.placeName}
                          </p>
                          <p className="text-sm font-bold text-slate-800 leading-snug whitespace-normal break-words">
                            {cand.streetWithNumber}
                          </p>
                          {cand.neighborhood && (
                            <p className="text-[13px] sm:text-sm font-black text-emerald-900 leading-snug whitespace-normal break-words">
                              Bairro: {cand.neighborhood}
                            </p>
                          )}
                        </div>
                        {voiceDestCandidates.length > 1 && (
                          <span
                            className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase ${
                              isSelected
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {isSelected ? 'Selecionado' : 'Escolher'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {voiceDestCandidates.length > 1 && selectedVoiceCandidateIdx < 0 && (
                <p className="text-xs font-black text-emerald-900">
                  Toque em uma opção acima para escolher antes de confirmar.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleConfirmVoiceDestination}
                  disabled={selectedVoiceCandidateIdx < 0}
                  className={`px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-black uppercase tracking-wide shadow-xs inline-flex items-center gap-1.5 transition-all ${
                    selectedVoiceCandidateIdx < 0
                      ? 'bg-emerald-600/40 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-700 active:scale-95 cursor-pointer'
                  }`}
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span>CONFIRMAR</span>
                </button>
                <button
                  type="button"
                  onClick={handleStartVoiceDestination}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 active:scale-95 border-2 border-slate-300 text-slate-900 text-xs sm:text-sm font-black uppercase tracking-wide cursor-pointer shadow-xs inline-flex items-center gap-1.5 transition-all"
                >
                  <Mic className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>FALAR DE NOVO</span>
                </button>
                <button
                  type="button"
                  onClick={handleSwitchVoiceToTyping}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 active:scale-95 border-2 border-slate-300 text-slate-800 text-xs sm:text-sm font-black uppercase tracking-wide cursor-pointer shadow-xs inline-flex items-center gap-1.5 transition-all"
                >
                  <span>DIGITAR</span>
                </button>
              </div>
            </div>
          )}

          {/* Erro / aviso temporário de voz (nunca mostra "Não entendi" junto com destino já preenchido) */}
          {voiceStatus === 'error' &&
            voiceDestCandidates.length === 0 &&
            !(
              Boolean(destInput.trim() || destination) &&
              (!voiceErrorMessage || voiceErrorMessage.includes(VOICE_NOT_UNDERSTOOD_MESSAGE))
            ) && (
            <div className="mt-2.5 p-3.5 bg-amber-50 border-2 border-amber-500 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-fade-in shadow-sm">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm font-black text-amber-950 leading-snug">
                  {voiceErrorMessage || VOICE_NOT_UNDERSTOOD_MESSAGE}
                </p>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                <button
                  type="button"
                  onClick={handleStartVoiceDestination}
                  className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-black uppercase cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Mic className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>FALAR DE NOVO</span>
                </button>
                <button
                  type="button"
                  onClick={handleSwitchVoiceToTyping}
                  className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-black uppercase cursor-pointer"
                >
                  DIGITAR
                </button>
              </div>
            </div>
          )}

          {/* 3. Alerta de Validação: Se endereço não tiver número */}
          {voiceStatus !== 'listening' &&
            voiceStatus !== 'searching' &&
            voiceStatus !== 'confirm' &&
            !hasAddressNumber(destInput) &&
            destInput.trim().length > 3 && (
            <div className="mt-2.5 p-3.5 bg-amber-50 border-2 border-amber-400 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-amber-950 font-bold animate-fade-in shadow-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>Coloque o número do endereço para o motorista te achar</span>
              </div>
              <div className="flex items-center gap-1.5 self-end sm:self-center">
                <input
                  id="dest-number-input"
                  type="text"
                  placeholder="Nº"
                  defaultValue="350"
                  className="w-20 px-2.5 py-1.5 bg-white border-2 border-amber-400 rounded-xl text-xs font-black text-slate-900 focus:outline-none text-center"
                />
                <button
                  type="button"
                  onClick={() => {
                    const inputEl = document.getElementById('dest-number-input') as HTMLInputElement;
                    const num = inputEl?.value?.trim() || '350';
                    const updated = `${destInput}, ${num} - Indaiatuba-SP`;
                    setDestInput(updated);
                    setDestination({
                      address: updated,
                      lat: destination?.lat ?? -23.0805,
                      lng: destination?.lng ?? -47.2050,
                    });
                    if (addressValidationError) setAddressValidationError(null);
                  }}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 rounded-xl font-black text-xs cursor-pointer shadow-xs transition-all uppercase"
                >
                  Inserir Nº
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Quick Popular Addresses */}
        <div className="pt-1 w-full min-w-0 overflow-hidden">
          <p className="text-xs text-slate-500 font-extrabold mb-2 uppercase tracking-wider flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>Destinos Frequentes de Indaiatuba com Número</span>
          </p>
          <div className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-none w-full min-w-0">
            {POPULAR_DATABASE_LOCATIONS.slice(0, 5).map((loc) => (
              <button
                key={loc.id}
                type="button"
                onClick={() => {
                  setDestination({ address: loc.label, lat: loc.lat, lng: loc.lng });
                  setDestInput(loc.label);
                  setActiveDropdown(null);
                  if (addressValidationError) setAddressValidationError(null);
                }}
                className="shrink-0 bg-slate-50 hover:bg-amber-50 border border-slate-300 hover:border-amber-400 text-slate-800 hover:text-amber-900 text-xs sm:text-sm font-semibold px-3 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shadow-sm max-w-[230px]"
              >
                <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="truncate">{loc.mainText}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Botão Buscar Corrida */}
        <button
          type="button"
          onClick={handleSearchRides}
          className="w-full min-w-0 box-border bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.98] text-white font-heading font-black text-base sm:text-lg py-4 px-4 rounded-2xl shadow-xl flex items-center justify-center gap-2.5 border-2 border-[#ff8533] cursor-pointer transition-all uppercase tracking-wider mt-4"
        >
          <Search className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.5] shrink-0" />
          <span>Buscar corrida</span>
        </button>

        {/* Botão DESABILITADO no início (cinza, não clicável) */}
        <div className="pt-2 w-full min-w-0">
          <button
            type="button"
            disabled
            className="w-full min-w-0 box-border bg-slate-100 border-2 border-slate-300 text-slate-400 font-heading font-black text-xs sm:text-sm py-3.5 px-3 rounded-2xl flex items-center justify-center gap-2 cursor-not-allowed uppercase tracking-wider shadow-none select-none text-center leading-snug"
          >
            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Complete endereço e pagamento para ver o mapa</span>
          </button>
        </div>
      </div>
      )}

      {/* ETAPA 2: ESCOLHA DA CATEGORIA COM VALOR FINAL */}
      {!hasOpenDebt && passengerStep === 'options' && (
        <div className="space-y-4 animate-fade-in min-w-0 w-full">
          {/* Card Resumo do Trajeto com Botão Alterar Endereços */}
          <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0 w-full box-border">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 font-bold uppercase tracking-wider font-mono">
                <span>Trajeto Selecionado</span>
                <span>•</span>
                <span className="text-[#ff6a00] font-black">{dynamicDistanceKm} km</span>
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 flex items-start gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span className="whitespace-normal break-words leading-snug">{pickupInput}</span>
              </div>
              <div className="text-xs sm:text-sm font-bold text-slate-900 flex items-start gap-2 min-w-0">
                <Navigation className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span className="whitespace-normal break-words leading-snug">{destInput}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onRouteSearched?.(false);
                setPassengerStep('search');
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-heading font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-slate-300 self-start sm:self-center shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Alterar endereços</span>
            </button>
          </div>

          {/* BOTÃO BLOQUEADO: Só libera após as 4 etapas (Endereço início com número + Chegada com número + Escolha da opção + Pagamento/Dinheiro confirmado) */}
          <div className="w-full min-w-0">
            {isRideMapAllowed ? (
              onOpenFullMap && (
                <button
                  type="button"
                  onClick={onOpenFullMap}
                  className="w-full min-w-0 box-border bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.98] text-white font-heading font-black text-base sm:text-lg py-4 px-4 rounded-2xl shadow-xl flex items-center justify-center gap-3 border-2 border-[#ff8533] cursor-pointer transition-all uppercase tracking-wider animate-fade-in"
                >
                  <Maximize2 className="w-6 h-6 stroke-[2.5] shrink-0" />
                  <span>VER O MAPA TELA INTEIRA</span>
                </button>
              )
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled
                  className="w-full min-w-0 box-border bg-slate-100 border-2 border-slate-300 text-slate-400 font-heading font-black text-xs sm:text-sm py-4 px-3 rounded-2xl flex items-center justify-center gap-2 cursor-not-allowed shadow-none select-none uppercase tracking-wider text-center leading-snug"
                >
                  <Lock className="w-5 h-5 text-slate-400 shrink-0" />
                  <span>Complete endereço e pagamento para ver o mapa</span>
                </button>
                <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500 font-mono text-center flex-wrap">
                  <span className="text-emerald-700 font-bold">✓ 1. Endereço com número</span>
                  <span>&bull;</span>
                  <span className="text-[#ff6a00] font-black">2. Escolha a modalidade</span>
                  <span>&bull;</span>
                  <span className="text-slate-400 font-bold">3. Requisitos & Pagamento</span>
                </div>
              </div>
            )}
          </div>

          {/* Opções de Corrida para Passageiro (3 Opções com VALOR FINAL e desconto de crédito) */}
          <div className="space-y-3 min-w-0">
            {passengerCredit > 0 && (
              <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-3.5 flex items-center gap-2.5 text-xs sm:text-sm font-black text-emerald-950 shadow-xs">
                <Wallet className="w-5 h-5 text-emerald-600 shrink-0" />
                <span>
                  Você tem {formatBRL(passengerCredit)} de crédito! O desconto já está aplicado automaticamente nas corridas abaixo.
                </span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-sm font-heading font-black text-slate-950 uppercase tracking-wider">
                Escolha sua Categoria de Viagem
              </label>
              <span className="text-xs text-slate-600 font-mono font-bold bg-slate-100 px-3 py-1 rounded-full border border-slate-200 self-start sm:self-auto shrink-0">
                Distância da rota: {dynamicDistanceKm} km
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
              {/* 1. Motorista Econômico */}
              {(() => {
                const cat = VEHICLE_CATEGORIES.economica;
                const creditInfo = getCategoryCreditPricing('economica');
                return (
                  <div
                    onClick={() => handleSelectCategory('economica')}
                    className="p-4 sm:p-5 rounded-2xl border-2 border-slate-200 hover:border-amber-500 bg-white transition-all cursor-pointer flex flex-col justify-between shadow-md hover:shadow-lg group min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 min-w-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 border border-amber-300">
                            <Car className="w-6 h-6 sm:w-7 sm:h-7" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-heading font-black text-slate-950 text-base sm:text-lg leading-tight">
                                Motorista Econômico
                              </span>
                              <span className="bg-emerald-100 text-emerald-800 font-bold text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full border border-emerald-300 font-mono shrink-0">
                                Mais Pedida
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-600 font-medium leading-tight mt-1">
                              {cat.capacity} &bull; {cat.estimatedTimeMin} min de espera
                            </p>
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          {creditInfo.creditUsed > 0 && (
                            <span className="block text-xs font-mono text-slate-400 line-through">
                              {formatBRL(creditInfo.originalPrice)}
                            </span>
                          )}
                          <span className="font-heading font-black text-2xl sm:text-3xl text-amber-600 whitespace-nowrap">
                            {formatBRL(creditInfo.finalPayable)}
                          </span>
                          <p className="text-[10px] sm:text-xs text-slate-500 font-bold uppercase font-mono">
                            {creditInfo.creditUsed > 0 ? 'Com Crédito' : 'Preço Final'}
                          </p>
                        </div>
                      </div>

                      {creditInfo.creditUsed > 0 && (
                        <div className="mt-2.5 p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-[11px] sm:text-xs font-bold text-emerald-950 leading-snug">
                          {formatCreditSummaryText(creditInfo)}
                        </div>
                      )}

                      <div className="mt-3 text-xs text-slate-600 border-t border-slate-100 pt-2 flex flex-wrap items-center justify-between gap-1 font-medium">
                        <span>{cat.tagline}</span>
                        <span className="text-slate-500 font-mono">Ar-condicionado</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectCategory('economica');
                      }}
                      className="w-full mt-4 py-3.5 px-4 rounded-2xl font-heading font-black text-sm flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-400 uppercase tracking-wide"
                    >
                      <span>Escolher Econômico ({formatBRL(creditInfo.finalPayable)})</span>
                    </button>
                  </div>
                );
              })()}

              {/* 2. Motorista Confort (Bloqueia se 0 motoristas Confort ONLINE) */}
              {(() => {
                const cat = VEHICLE_CATEGORIES.confort;
                const creditInfo = getCategoryCreditPricing('confort');
                const hasConfortOnline = onlineConfortDriversCount > 0;
                return (
                  <div
                    onClick={() => hasConfortOnline && handleSelectCategory('confort')}
                    className={`p-4 sm:p-5 rounded-2xl border-2 transition-all flex flex-col justify-between min-w-0 ${
                      hasConfortOnline
                        ? 'border-purple-200 hover:border-purple-500 bg-white cursor-pointer shadow-md hover:shadow-lg group'
                        : 'border-slate-300 bg-slate-100 cursor-not-allowed shadow-none'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 min-w-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className={`w-11 h-11 sm:w-13 sm:h-13 rounded-2xl flex items-center justify-center shrink-0 border ${
                            hasConfortOnline
                              ? 'bg-purple-100 text-purple-800 border-purple-300'
                              : 'bg-slate-200 text-slate-500 border-slate-300'
                          }`}>
                            <Sparkles className="w-6 h-6 sm:w-7 sm:h-7" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`font-heading font-black text-base sm:text-lg leading-tight ${
                                hasConfortOnline ? 'text-slate-950' : 'text-slate-600'
                              }`}>
                                Motorista Confort
                              </span>
                              <span className={`font-bold text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full border font-mono shrink-0 ${
                                hasConfortOnline
                                  ? 'bg-purple-100 text-purple-900 border-purple-300'
                                  : 'bg-rose-100 text-rose-800 border-rose-300'
                              }`}>
                                {hasConfortOnline ? `${onlineConfortDriversCount} Online` : '0 Online'}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-600 font-medium leading-tight mt-1">
                              Sedans e SUVs novos &bull; {cat.estimatedTimeMin} min
                            </p>
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          {creditInfo.creditUsed > 0 && hasConfortOnline && (
                            <span className="block text-xs font-mono text-slate-400 line-through">
                              {formatBRL(creditInfo.originalPrice)}
                            </span>
                          )}
                          <span className={`font-heading font-black text-2xl sm:text-3xl whitespace-nowrap ${
                            hasConfortOnline ? 'text-purple-900' : 'text-slate-400'
                          }`}>
                            {formatBRL(creditInfo.finalPayable)}
                          </span>
                          <p className="text-[10px] sm:text-xs text-slate-500 font-bold uppercase font-mono">
                            {creditInfo.creditUsed > 0 && hasConfortOnline ? 'Com Crédito' : 'Preço Final'}
                          </p>
                        </div>
                      </div>

                      {creditInfo.creditUsed > 0 && hasConfortOnline && (
                        <div className="mt-2.5 p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-[11px] sm:text-xs font-bold text-emerald-950 leading-snug">
                          {formatCreditSummaryText(creditInfo)}
                        </div>
                      )}

                      <div className="mt-3 text-xs text-slate-600 border-t border-slate-200/80 pt-2 flex flex-wrap items-center justify-between gap-1 font-medium">
                        <span>{cat.tagline}</span>
                        <span className={hasConfortOnline ? 'text-purple-700 font-bold' : 'text-slate-500 font-bold'}>
                          Ar-condicionado • Mais espaço
                        </span>
                      </div>
                    </div>

                    {hasConfortOnline ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectCategory('confort');
                        }}
                        className="w-full mt-4 py-3.5 px-4 rounded-2xl font-heading font-black text-sm flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer bg-purple-700 hover:bg-purple-600 text-white border border-purple-600 uppercase tracking-wide"
                      >
                        <span>Escolher Confort ({formatBRL(creditInfo.finalPayable)})</span>
                      </button>
                    ) : (
                      <div className="mt-4 space-y-2.5 bg-amber-50 border border-amber-300 rounded-2xl p-3">
                        <div className="flex items-start gap-2 text-xs font-black text-amber-950">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span>Sem motorista Confort agora, quer ir de Econômico?</span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectCategory('economica');
                          }}
                          className="w-full py-2.5 px-3 rounded-xl font-heading font-black text-xs sm:text-sm bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-400 cursor-pointer transition-all uppercase tracking-wide flex items-center justify-center gap-1.5"
                        >
                          <span>Trocar para Econômico</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 3. Motoboy Entregas */}
              {(() => {
                const cat = VEHICLE_CATEGORIES.moto_entrega;
                const creditInfo = getCategoryCreditPricing('moto_entrega');
                return (
                  <div
                    onClick={() => handleSelectCategory('moto_entrega')}
                    className="sm:col-span-2 p-4 sm:p-5 rounded-2xl border-2 border-amber-200 hover:border-amber-500 bg-white transition-all cursor-pointer flex flex-col justify-between shadow-md hover:shadow-lg group min-w-0"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 min-w-0">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 border border-amber-300">
                            <PackageCheck className="w-6 h-6 sm:w-7 sm:h-7" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-heading font-black text-slate-950 text-base sm:text-lg leading-tight">
                                Motoboy Entregas
                              </span>
                              <span className="bg-amber-100 text-amber-900 font-bold text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full border border-amber-300 font-mono shrink-0">
                                Flash Delivery
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-slate-600 font-medium leading-tight mt-1">
                              Delivery & Encomendas &bull; {cat.estimatedTimeMin} min
                            </p>
                          </div>
                        </div>

                        <div className="text-left sm:text-right shrink-0">
                          {creditInfo.creditUsed > 0 && (
                            <span className="block text-xs font-mono text-slate-400 line-through">
                              {formatBRL(creditInfo.originalPrice)}
                            </span>
                          )}
                          <span className="font-heading font-black text-2xl sm:text-3xl text-amber-600 whitespace-nowrap">
                            {formatBRL(creditInfo.finalPayable)}
                          </span>
                          <p className="text-[10px] sm:text-xs text-slate-500 font-bold uppercase font-mono">
                            {creditInfo.creditUsed > 0 ? 'Com Crédito' : 'Preço Final'}
                          </p>
                        </div>
                      </div>

                      {creditInfo.creditUsed > 0 && (
                        <div className="mt-2.5 p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-[11px] sm:text-xs font-bold text-emerald-950 leading-snug">
                          {formatCreditSummaryText(creditInfo)}
                        </div>
                      )}

                      <div className="mt-3 text-xs text-slate-600 border-t border-slate-100 pt-2 flex flex-wrap items-center justify-between gap-1 font-medium">
                        <span>{cat.tagline}</span>
                        <span className="text-amber-700 font-bold">Baú até 20kg</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectCategory('moto_entrega');
                      }}
                      className="w-full mt-4 py-3.5 px-4 rounded-2xl font-heading font-black text-sm flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:brightness-105 text-slate-950 border border-amber-400 uppercase tracking-wide"
                    >
                      <span>Escolher Entregas ({formatBRL(creditInfo.finalPayable)})</span>
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ETAPA 3 (PASSO 2 e 3): CAMPOS OBRIGATÓRIOS EXCLUSIVOS DA MODALIDADE ESCOLHIDA */}
      {!hasOpenDebt && passengerStep === 'details' && (() => {
        const creditInfo = getCategoryCreditPricing(selectedCategory);
        const isMoto = selectedCategory === 'moto_entrega';
        const isValid = modalityValidation.isValid;

        return (
          <div className="space-y-4 animate-fade-in min-w-0 w-full">
            <button
              type="button"
              onClick={() => {
                setPaymentBlockedError(null);
                setPassengerStep('options');
              }}
              className="inline-flex items-center gap-2 text-slate-700 hover:text-slate-950 font-heading font-bold text-sm bg-slate-100 hover:bg-slate-200 px-4 py-2.5 rounded-xl border border-slate-300 transition-all cursor-pointer shadow-2xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar às modalidades</span>
            </button>

            {/* Botão VER O MAPA TELA INTEIRA bloqueado até preencher modalidade e pagar */}
            <div className="w-full min-w-0">
              <button
                type="button"
                disabled
                className="w-full min-w-0 box-border bg-slate-100 border-2 border-slate-300 text-slate-400 font-heading font-black text-xs sm:text-sm py-3.5 px-3 rounded-2xl flex items-center justify-center gap-2 cursor-not-allowed shadow-none select-none uppercase tracking-wider text-center leading-snug"
              >
                <Lock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Complete os dados da modalidade e pagamento para ver o mapa</span>
              </button>
            </div>

            {/* Card Principal da Modalidade */}
            <div className="bg-white border-2 border-[#ff6a00] rounded-3xl p-4 sm:p-6 shadow-md space-y-5 min-w-0 w-full box-border">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4 min-w-0">
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold text-[#ff6a00] uppercase tracking-wider block font-mono">
                    Passo 2 • Requisitos da Modalidade
                  </span>
                  <h3 className="text-lg sm:text-2xl font-heading font-black text-slate-950 mt-1 break-words">
                    {getCategoryDisplayName(selectedCategory)} • {formatBRL(creditInfo.finalPayable)}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1 font-medium">
                    Preencha todos os dados abaixo para liberar o pagamento e o mapa.
                  </p>
                </div>
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#ff6a00] text-white flex items-center justify-center font-bold shrink-0 shadow-md">
                  {isMoto ? <Bike className="w-6 h-6" /> : <Car className="w-6 h-6" />}
                </div>
              </div>

              {creditInfo.creditUsed > 0 && (
                <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-3.5 text-xs sm:text-sm font-black text-emerald-950 flex items-center gap-2.5">
                  <Wallet className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>{formatCreditSummaryText(creditInfo)}</span>
                </div>
              )}

              {/* 1. MOTORISTA ECONÔMICO ou 2. MOTORISTA CONFORT */}
              {(selectedCategory === 'economica' || selectedCategory === 'confort') && (
                <div className="space-y-4">
                  <div className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2.5 ${
                    selectedCategory === 'confort'
                      ? 'bg-purple-50 border-purple-200 text-purple-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}>
                    <Sparkles className="w-5 h-5 shrink-0" />
                    <span>
                      {selectedCategory === 'confort'
                        ? `Carro confortável com ar-condicionado (${onlineConfortDriversCount} motorista Confort online agora)`
                        : 'Carro econômico com 4 portas e ar-condicionado'}
                    </span>
                  </div>

                  <div>
                    <label className="text-xs sm:text-sm font-heading font-black text-slate-900 uppercase tracking-wider flex items-center gap-2 mb-2.5">
                      <Users className="w-4 h-4 text-[#ff6a00]" />
                      <span>Quantidade de Passageiros (Obrigatório: 1 a 4)</span>
                    </label>
                    <div className="grid grid-cols-4 gap-2.5">
                      {[1, 2, 3, 4].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => {
                            setPassengerCount(num);
                            setPaymentBlockedError(null);
                          }}
                          className={`py-3.5 px-2 rounded-2xl border-2 font-heading font-black text-sm sm:text-base transition-all cursor-pointer flex flex-col items-center justify-center ${
                            passengerCount === num
                              ? 'bg-[#ff6a00] border-[#ff6a00] text-white shadow-md ring-2 ring-orange-500/20'
                              : 'bg-slate-50 border-slate-300 text-slate-800 hover:border-amber-500'
                          }`}
                        >
                          <span>{num}</span>
                          <span className="text-[10px] font-mono uppercase opacity-90">
                            {num === 1 ? 'pessoa' : 'pessoas'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* 3. MOTOBOY ENTREGAS */}
              {selectedCategory === 'moto_entrega' && (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-heading font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                      <Package className="w-4 h-4 text-amber-600" />
                      <span>O que vai entregar (Obrigatório)</span>
                    </label>
                    <input
                      type="text"
                      value={deliveryDescription}
                      onChange={(e) => setDeliveryDescription(e.target.value)}
                      placeholder="Ex: Documento, comida, caixa pequena, chaves..."
                      className="w-full box-border bg-slate-50 border-2 border-slate-300 focus:border-[#ff6a00] rounded-2xl px-4 py-3 text-sm font-bold text-slate-950 placeholder-slate-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-heading font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                      <Scale className="w-4 h-4 text-amber-600" />
                      <span>Peso Aproximado (Obrigatório)</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Até 1 kg', '1 a 5 kg', '5 a 10 kg'] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setDeliveryWeight(w)}
                          className={`py-3 px-2 rounded-2xl border-2 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer ${
                            deliveryWeight === w
                              ? 'bg-[#ff6a00] border-[#ff6a00] text-white shadow-md'
                              : 'bg-slate-50 border-slate-300 text-slate-800 hover:border-amber-500'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-heading font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                        <User className="w-4 h-4 text-amber-600" />
                        <span>Nome de quem vai receber</span>
                      </label>
                      <input
                        type="text"
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="Nome completo do destinatário"
                        className="w-full box-border bg-slate-50 border-2 border-slate-300 focus:border-[#ff6a00] rounded-2xl px-4 py-3 text-sm font-bold text-slate-950 placeholder-slate-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-heading font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                        <Phone className="w-4 h-4 text-amber-600" />
                        <span>WhatsApp / Telefone de quem recebe</span>
                      </label>
                      <input
                        type="tel"
                        value={recipientPhone}
                        onChange={(e) => setRecipientPhone(e.target.value)}
                        placeholder="(19) 99999-9999"
                        className="w-full box-border bg-slate-50 border-2 border-slate-300 focus:border-[#ff6a00] rounded-2xl px-4 py-3 text-sm font-bold text-slate-950 placeholder-slate-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-heading font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                      <Banknote className="w-4 h-4 text-amber-600" />
                      <span>Quem vai pagar</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setWhoPays('remetente')}
                        className={`py-3 px-3 rounded-2xl border-2 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer ${
                          whoPays === 'remetente'
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-md'
                            : 'bg-slate-50 border-slate-300 text-slate-800 hover:border-amber-500'
                        }`}
                      >
                        Quem envia
                      </button>
                      <button
                        type="button"
                        onClick={() => setWhoPays('destinatario')}
                        className={`py-3 px-3 rounded-2xl border-2 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer ${
                          whoPays === 'destinatario'
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-md'
                            : 'bg-slate-50 border-slate-300 text-slate-800 hover:border-amber-500'
                        }`}
                      >
                        Quem recebe
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Resumo Ampliado dos Endereços — sempre visível antes e depois de escolher passageiros, acima de CONFIRMAR E PAGAR */}
              <div className="bg-slate-50 border-2 border-slate-300 rounded-2xl p-5 sm:p-6 space-y-5 min-w-0 w-full box-border shadow-2xs">
                <div className="flex items-start gap-3 min-w-0">
                  <MapPin className="w-5 h-5 text-emerald-600 shrink-0 mt-1" />
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-mono font-black text-emerald-700 uppercase tracking-wide block mb-1">
                      {selectedCategory === 'moto_entrega' ? 'Endereço de Coleta (com número)' : 'Endereço de Saída / Meu GPS'}
                    </span>
                    <p className="text-lg sm:text-xl font-heading font-black text-slate-950 leading-snug whitespace-normal break-words">
                      {pickupInput}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 pt-5 border-t-2 border-slate-200 min-w-0">
                  <Navigation className="w-5 h-5 text-amber-600 shrink-0 mt-1" />
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-mono font-black text-amber-700 uppercase tracking-wide block mb-1">
                      {selectedCategory === 'moto_entrega' ? 'Endereço de Entrega (com número)' : 'Endereço de Chegada (com número)'}
                    </span>
                    <p className="text-lg sm:text-xl font-heading font-black text-slate-950 leading-snug whitespace-normal break-words">
                      {destInput}
                    </p>
                  </div>
                </div>
              </div>

              {/* Alerta de bloqueio claro quando faltar qualquer item obrigatório */}
              {!isValid && (
                <div className="p-3.5 bg-amber-50 border-2 border-amber-400 rounded-2xl flex items-start gap-2.5 text-xs sm:text-sm text-amber-950 font-black">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <span>{modalityValidation.errorMessage}</span>
                </div>
              )}

              {/* Botão Confirmar / Pagar - CINZA E DESABILITADO SE FALTAR QUALQUER CAMPO */}
              {isValid ? (
                <button
                  type="button"
                  onClick={handleProceedFromDetailsToPayment}
                  className="w-full bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.98] text-white font-heading font-black text-base sm:text-lg py-4 px-5 rounded-2xl shadow-xl flex items-center justify-center gap-2.5 border-2 border-[#ff8533] cursor-pointer transition-all uppercase tracking-wider"
                >
                  <CheckCircle2 className="w-6 h-6 text-white stroke-[2.5] shrink-0" />
                  <span>
                    {creditInfo.finalPayable <= 0
                      ? `CONFIRMAR CORRIDA COM CRÉDITO (${formatBRL(0)})`
                      : `CONFIRMAR E PAGAR (${formatBRL(creditInfo.finalPayable)})`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="w-full bg-slate-300 border-2 border-slate-400 text-slate-600 font-heading font-black text-xs sm:text-sm py-4 px-4 rounded-2xl flex items-center justify-center gap-2 cursor-not-allowed shadow-none select-none opacity-90 text-center leading-snug"
                >
                  <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Falta preencher: {modalityValidation.missingLabel}</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* ETAPA 4: PÁGINA DE PAGAMENTO NO APP */}
      {!hasOpenDebt && passengerStep === 'payment' && (() => {
        const creditInfo = getCategoryCreditPricing(selectedCategory);
        const isFullyCoveredByCredit = creditInfo.creditUsed > 0 && creditInfo.finalPayable <= 0;
        const isMoto = selectedCategory === 'moto_entrega';
        // Código PIX completo retornado pelo Asaas (sem nenhum corte por slice ou substring)
        const pixPayloadCompleto = (
          asaasPayment?.pixQrCode?.payload ||
          (asaasPayment?.pixQrCode as any)?.pixCopyPaste ||
          generateFallbackPixCopiaECola(creditInfo.finalPayable, `RACE${Math.round(creditInfo.finalPayable * 100)}`)
        ).trim();

        return (
          <div className="space-y-4 animate-fade-in min-w-0 w-full">
            {/* Botão Voltar aos Requisitos da Modalidade */}
            <button
              type="button"
              onClick={() => {
                setPassengerStep('details');
                setIsPaidInApp(false);
              }}
              className="inline-flex items-center gap-2 text-slate-700 hover:text-slate-950 font-heading font-bold text-sm bg-slate-100 hover:bg-slate-200 px-4 py-2.5 rounded-xl border border-slate-300 transition-all cursor-pointer shadow-2xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Alterar dados da modalidade</span>
            </button>

            {/* Card Principal: "Você escolheu [Categoria] - R$ [Valor]" */}
            <div className="bg-gradient-to-br from-amber-500/10 via-orange-500/10 to-amber-500/10 border-2 border-[#ff6a00] rounded-3xl p-4 sm:p-6 shadow-md space-y-4 min-w-0 w-full box-border">
              <div className="flex items-start justify-between gap-3 border-b border-orange-200/80 pb-3 min-w-0">
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block font-mono">
                    Resumo do Pedido de Corrida
                  </span>
                  <h3 className="text-lg sm:text-2xl font-heading font-black text-slate-950 mt-1 break-words">
                    Você escolheu {getCategoryDisplayName(selectedCategory)} - {formatBRL(creditInfo.finalPayable)}
                  </h3>
                </div>
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#ff6a00] text-white flex items-center justify-center font-bold shrink-0 shadow-md">
                  {isMoto ? <Bike className="w-6 h-6" /> : <Car className="w-6 h-6" />}
                </div>
              </div>

              {creditInfo.creditUsed > 0 && (
                <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-3.5 text-xs sm:text-sm font-black text-emerald-950 flex items-center gap-2.5 shadow-xs">
                  <Wallet className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>{formatCreditSummaryText(creditInfo)}</span>
                </div>
              )}

              {/* Rota e Detalhes da Modalidade */}
              <div className="space-y-2 text-xs sm:text-sm text-slate-800 bg-white/80 rounded-2xl p-3.5 sm:p-4 border border-orange-200 min-w-0">
                <div className="flex items-start gap-2.5 min-w-0">
                  <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-emerald-700 uppercase block font-mono">Embarque</span>
                    <span className="font-bold text-slate-950 break-words">{pickupInput}</span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 pt-2 border-t border-slate-100 min-w-0">
                  <Navigation className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-bold text-amber-700 uppercase block font-mono">Destino</span>
                    <span className="font-bold text-slate-950 break-words">{destInput}</span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 font-mono">
                  <span>Distância: <strong className="text-[#ff6a00]">{dynamicDistanceKm} km</strong></span>
                  {selectedCategory === 'moto_entrega' ? (
                    <span className="text-amber-800 font-bold">
                      {deliveryDescription || 'Transporte / Entrega'} &bull; Rastreamento em tempo real
                    </span>
                  ) : (
                    <span className="text-slate-800 font-bold">
                      {passengerCount || 1} {(passengerCount || 1) === 1 ? 'passageiro' : 'passageiros'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Formas de Pagamento no App (Crédito 100% ou PIX / Cartão / Dinheiro) */}
            {isFullyCoveredByCredit ? (
              <div className="bg-white border-2 border-emerald-500 rounded-3xl p-5 sm:p-6 shadow-md space-y-4 text-center">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center border border-emerald-300">
                  <Wallet className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="font-heading font-black text-slate-950 text-base sm:text-lg uppercase">
                    Corrida 100% Paga com Seu Crédito RACE!
                  </h4>
                  <p className="text-xs sm:text-sm font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                    {formatCreditSummaryText(creditInfo)}
                  </p>
                </div>
                {paymentBlockedError && (
                  <div className="bg-rose-50 border-2 border-rose-500 rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 text-rose-950 shadow-sm animate-fade-in min-w-0 text-left">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                    <span className="text-xs sm:text-sm font-black break-words whitespace-pre-line">{paymentBlockedError}</span>
                  </div>
                )}
                {rideDiagnosticInfo && (
                  <div className="bg-slate-900 text-emerald-300 font-mono text-xs rounded-2xl p-4 space-y-2 border border-emerald-500/40 text-left shadow-md">
                    <p className="font-black text-amber-300 uppercase tracking-wider mb-1">🔍 Diagnóstico Real da Chamada:</p>
                    <p>1. Gravou na tabela <strong className="text-white">corridas</strong>: <strong className={rideDiagnosticInfo.saved ? 'text-emerald-400' : 'text-rose-400'}>{rideDiagnosticInfo.saved ? 'SIM' : 'NÃO'}</strong> {rideDiagnosticInfo.rideId ? `(ID: ${rideDiagnosticInfo.rideId})` : ''}</p>
                    {rideDiagnosticInfo.saved === false && rideDiagnosticInfo.error && (
                      <div className="bg-rose-950/90 text-rose-200 p-2.5 rounded-xl border border-rose-600/50 space-y-1 text-[11px] whitespace-pre-wrap overflow-x-auto">
                        <p className="font-bold text-rose-300">Erro Supabase original (JSON):</p>
                        <p>{typeof rideDiagnosticInfo.error === 'string' ? rideDiagnosticInfo.error : JSON.stringify(rideDiagnosticInfo.error, null, 2)}</p>
                      </div>
                    )}
                    <p>2. Categoria procurada: <strong className="text-white">{rideDiagnosticInfo.searchedCategory === 'moto_entrega' ? 'MOTOBOY' : rideDiagnosticInfo.searchedCategory}</strong> ({rideDiagnosticInfo.searchedCategory})</p>
                    <p>3. Condutores online encontrados nessa categoria: <strong className={rideDiagnosticInfo.categoryCount > 0 ? 'text-emerald-400' : 'text-rose-400'}>{rideDiagnosticInfo.categorySummary}</strong></p>
                    {rideDiagnosticInfo.categoryCount === 0 && rideDiagnosticInfo.rawDbRows && rideDiagnosticInfo.rawDbRows.length > 0 && (
                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-700 text-[11px] space-y-1 overflow-x-auto">
                        <p className="font-bold text-amber-300">Valores reais salvos no banco para comparação:</p>
                        <pre className="text-slate-300 text-[10px]">{JSON.stringify(rideDiagnosticInfo.rawDbRows, null, 2)}</pre>
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  disabled={isSubmittingRide}
                  onClick={handleConfirmCreditRide}
                  className="w-full bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-heading font-black text-base sm:text-lg py-4 px-6 rounded-2xl shadow-xl flex items-center justify-center gap-3 border-2 border-emerald-400 cursor-pointer transition-all uppercase tracking-wider disabled:opacity-60"
                >
                  {isSubmittingRide ? (
                    <Loader2 className="w-6 h-6 text-white animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-6 h-6 text-white stroke-[2.5]" />
                  )}
                  <span>
                    {isSubmittingRide
                      ? 'Registrando corrida no Supabase...'
                      : 'Confirmar e chamar motorista (Pago com Crédito)'}
                  </span>
                </button>
              </div>
            ) : (
            <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-md space-y-4 min-w-0 w-full box-border overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <Lock className="w-5 h-5 text-emerald-600 shrink-0" />
                  <h4 className="font-heading font-black text-slate-950 text-sm sm:text-base uppercase tracking-wider">
                    Forma de Pagamento no App
                  </h4>
                </div>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 font-mono self-start sm:self-auto shrink-0">
                  100% SEGURO
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 w-full min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('pix');
                    onPaymentMethodChange?.('pix');
                    initAsaasPayment('pix', selectedCategory);
                  }}
                  className={`min-w-0 p-3.5 sm:p-4 rounded-2xl border-2 flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-1 transition-all cursor-pointer text-left sm:text-center ${
                    paymentMethod === 'pix'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-black shadow-sm ring-2 ring-emerald-500/20'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center sm:flex-col gap-2.5 sm:gap-1">
                    <QrCode className="w-6 h-6 text-emerald-600 shrink-0" />
                    <span className="text-sm font-black leading-tight">PIX no app</span>
                  </div>
                  <span className="text-xs text-emerald-700 font-bold leading-tight">Asaas Instantâneo</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('credit_card');
                    onPaymentMethodChange?.('credit_card');
                    initAsaasPayment('credit_card', selectedCategory);
                  }}
                  className={`min-w-0 p-3.5 sm:p-4 rounded-2xl border-2 flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-1 transition-all cursor-pointer text-left sm:text-center ${
                    paymentMethod === 'credit_card'
                      ? 'bg-amber-50 border-amber-500 text-amber-950 font-black shadow-sm ring-2 ring-amber-500/20'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center sm:flex-col gap-2.5 sm:gap-1">
                    <CreditCard className="w-6 h-6 text-amber-600 shrink-0" />
                    <span className="text-sm font-black leading-tight">Cartão no app</span>
                  </div>
                  <span className="text-xs text-amber-700 font-bold leading-tight">Link Seguro Asaas</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (pollingTimerRef.current) clearInterval(pollingTimerRef.current);
                    setIsPollingAsaas(false);
                    setPaymentMethod('dinheiro');
                    onPaymentMethodChange?.('dinheiro');
                  }}
                  className={`min-w-0 p-3.5 sm:p-4 rounded-2xl border-2 flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-1 transition-all cursor-pointer text-left sm:text-center ${
                    isCashMethod(paymentMethod)
                      ? 'bg-blue-50 border-blue-500 text-blue-950 font-black shadow-sm ring-2 ring-blue-500/20'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center sm:flex-col gap-2.5 sm:gap-1">
                    <Wallet className="w-6 h-6 text-blue-600 shrink-0" />
                    <span className="text-sm font-black leading-tight">Dinheiro</span>
                  </div>
                  <span className="text-xs text-blue-700 font-bold leading-tight">Ao condutor</span>
                </button>
              </div>

              {/* Alerta de erro (pagamento pendente ou falha ao gravar corrida no Supabase) */}
              {paymentBlockedError && (
                <div className="bg-rose-50 border-2 border-rose-500 rounded-2xl p-3.5 sm:p-4 flex items-center gap-3 text-rose-950 shadow-sm animate-fade-in min-w-0">
                  <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                  <span className="text-xs sm:text-sm font-black break-words whitespace-pre-line">{paymentBlockedError}</span>
                </div>
              )}
              {rideDiagnosticInfo && (
                <div className="bg-slate-900 text-emerald-300 font-mono text-xs rounded-2xl p-4 space-y-2 border border-emerald-500/40 text-left shadow-md">
                  <p className="font-black text-amber-300 uppercase tracking-wider mb-1">🔍 Diagnóstico Real da Chamada:</p>
                  <p>1. Gravou na tabela <strong className="text-white">corridas</strong>: <strong className={rideDiagnosticInfo.saved ? 'text-emerald-400' : 'text-rose-400'}>{rideDiagnosticInfo.saved ? 'SIM' : 'NÃO'}</strong> {rideDiagnosticInfo.rideId ? `(ID: ${rideDiagnosticInfo.rideId})` : ''}</p>
                  {rideDiagnosticInfo.saved === false && rideDiagnosticInfo.error && (
                    <div className="bg-rose-950/90 text-rose-200 p-2.5 rounded-xl border border-rose-600/50 space-y-1 text-[11px] whitespace-pre-wrap overflow-x-auto">
                      <p className="font-bold text-rose-300">Erro Supabase original (JSON):</p>
                      <p>{typeof rideDiagnosticInfo.error === 'string' ? rideDiagnosticInfo.error : JSON.stringify(rideDiagnosticInfo.error, null, 2)}</p>
                    </div>
                  )}
                  <p>2. Categoria procurada: <strong className="text-white">{rideDiagnosticInfo.searchedCategory === 'moto_entrega' ? 'MOTOBOY' : rideDiagnosticInfo.searchedCategory}</strong> ({rideDiagnosticInfo.searchedCategory})</p>
                  <p>3. Condutores online encontrados nessa categoria: <strong className={rideDiagnosticInfo.categoryCount > 0 ? 'text-emerald-400' : 'text-rose-400'}>{rideDiagnosticInfo.categorySummary}</strong></p>
                  {rideDiagnosticInfo.categoryCount === 0 && rideDiagnosticInfo.rawDbRows && rideDiagnosticInfo.rawDbRows.length > 0 && (
                    <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-700 text-[11px] space-y-1 overflow-x-auto">
                      <p className="font-bold text-amber-300">Valores reais salvos no banco para comparação:</p>
                      <pre className="text-slate-300 text-[10px]">{JSON.stringify(rideDiagnosticInfo.rawDbRows, null, 2)}</pre>
                    </div>
                  )}
                </div>
              )}

              {/* FLUXO PIX NO APP VIA ASAAS */}
              {paymentMethod === 'pix' && (
                <div className="space-y-4 pt-2 min-w-0">
                  <div className="bg-slate-50 border border-slate-200 rounded-3xl p-4 sm:p-5 text-center space-y-4 min-w-0 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                      <div className="text-left">
                        <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">Gateway de Pagamento</span>
                        <span className="font-heading font-black text-slate-900 text-sm flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> PIX Asaas Integrado
                        </span>
                      </div>
                      <span className="text-xs font-mono font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full border border-emerald-300 shrink-0">
                        {formatBRL(creditInfo.finalPayable)}
                      </span>
                    </div>

                    {isLoadingAsaas ? (
                      <div className="py-12 flex flex-col items-center justify-center gap-3">
                        <Loader2 className="w-10 h-10 animate-spin text-[#ff6a00]" />
                        <p className="text-xs sm:text-sm font-bold text-slate-700">
                          Gerando cobrança PIX no Asaas com valor de {formatBRL(creditInfo.finalPayable)}...
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Imagem do QR Code Asaas */}
                        <div className="py-2">
                          {asaasPayment?.pixQrCode?.encodedImage ? (
                            <img
                              src={asaasPayment.pixQrCode.encodedImage}
                              alt="QR Code PIX Asaas"
                              className="w-52 h-52 sm:w-64 sm:h-64 mx-auto rounded-2xl border-2 border-emerald-500 shadow-md p-2 bg-white object-contain"
                            />
                          ) : (
                            <div className="w-52 h-52 sm:w-56 sm:h-56 mx-auto bg-white p-3 border-2 border-emerald-500 rounded-2xl shadow-inner flex items-center justify-center">
                              <QrCode className="w-32 h-32 sm:w-36 sm:h-36 text-slate-900" />
                            </div>
                          )}
                          <p className="text-xs text-slate-500 mt-2 font-medium">
                            Escaneie com o app do seu banco ou copie o código abaixo
                          </p>
                        </div>

                        {/* Código PIX Copia e Cola Completo do Asaas */}
                        <div className="space-y-3 text-left bg-white p-3.5 sm:p-5 rounded-2xl border-2 border-emerald-500 shadow-sm min-w-0 max-w-full overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <label className="text-xs font-heading font-black text-slate-900 uppercase flex items-center gap-1.5">
                              <Copy className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>PIX Copia e Cola Completo ({formatBRL(creditInfo.finalPayable)})</span>
                            </label>
                            <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300 shrink-0">
                              {pixPayloadCompleto.length} CARACTERES
                            </span>
                          </div>

                          <p className="text-xs text-slate-600">
                            Copie o código completo abaixo e cole no seu banco (opção <strong>PIX Copia e Cola</strong>):
                          </p>

                          {/* Caixa com scroll horizontal visível para o passageiro ver o código inteiro */}
                          <div className="w-full max-w-full min-w-0 bg-slate-50 border-2 border-slate-300 rounded-xl p-3 overflow-x-auto whitespace-nowrap scrollbar-thin scrollbar-thumb-emerald-500 box-border">
                            <code className="text-xs font-mono font-bold text-slate-900 select-all tracking-tight inline-block cursor-text">
                              {pixPayloadCompleto}
                            </code>
                          </div>

                          {/* Botão Copiar o pixPayloadCompleto inteiro */}
                          <button
                            type="button"
                            onClick={async () => {
                              if (!pixPayloadCompleto) return;
                              try {
                                if (navigator?.clipboard?.writeText) {
                                  await navigator.clipboard.writeText(pixPayloadCompleto);
                                } else {
                                  const ta = document.createElement('textarea');
                                  ta.value = pixPayloadCompleto;
                                  ta.style.position = 'fixed';
                                  ta.style.opacity = '0';
                                  document.body.appendChild(ta);
                                  ta.focus();
                                  ta.select();
                                  document.execCommand('copy');
                                  document.body.removeChild(ta);
                                }
                                setPixCopied(true);
                                setTimeout(() => setPixCopied(false), 4000);
                              } catch (err) {
                                console.error('Erro ao copiar código PIX:', err);
                              }
                            }}
                            className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-heading font-black text-sm rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2 uppercase tracking-wider"
                          >
                            {pixCopied ? (
                              <>
                                <Check className="w-5 h-5 text-white stroke-[2.5]" />
                                <span>Código PIX copiado!</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-5 h-5 text-white" />
                                <span>Copiar Código PIX Completo</span>
                              </>
                            )}
                          </button>

                          {pixCopied && (
                            <div className="p-2.5 bg-emerald-50 border border-emerald-400 rounded-xl text-center text-xs font-bold text-emerald-950 animate-fade-in flex items-center justify-center gap-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>Código PIX copiado! Cole no seu banco para pagar {formatBRL(creditInfo.finalPayable)}.</span>
                            </div>
                          )}
                        </div>

                        {/* Texto verde em tempo real e botão CINZA desabilitado até o Asaas confirmar RECEIVED / CONFIRMED */}
                        {isPaidInApp && (asaasConfirmedStatus === 'RECEIVED' || asaasConfirmedStatus === 'CONFIRMED') ? (
                          <div className="p-3.5 bg-emerald-100 border-2 border-emerald-500 rounded-2xl flex items-center justify-center gap-2 text-xs sm:text-sm font-black text-emerald-950">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                            <span>Asaas confirmou o pagamento ({asaasConfirmedStatus})! Clique abaixo para ver o mapa.</span>
                          </div>
                        ) : (
                          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-emerald-700">
                            <Loader2 className={`w-4 h-4 text-emerald-600 shrink-0 ${isPollingAsaas ? 'animate-spin' : ''}`} />
                            <span>Aguardando confirmação do Asaas em tempo real...</span>
                          </div>
                        )}

                        {isPaidInApp && (asaasConfirmedStatus === 'RECEIVED' || asaasConfirmedStatus === 'CONFIRMED') ? (
                          <button
                            type="button"
                            disabled={isSubmittingRide}
                            onClick={handleConfirmRideAfterPayment}
                            className="w-full font-heading font-black text-base sm:text-lg py-4 px-6 rounded-2xl shadow-xl flex items-center justify-center gap-3 border-2 transition-all uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white border-emerald-400 cursor-pointer disabled:opacity-60"
                          >
                            {isSubmittingRide ? (
                              <Loader2 className="w-6 h-6 text-white animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-6 h-6 text-white stroke-[2.5]" />
                            )}
                            <span>{isSubmittingRide ? 'Registrando corrida...' : 'Pagamento confirmado! Ver mapa'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled
                            className="w-full font-heading font-black text-base sm:text-lg py-4 px-6 rounded-2xl shadow-none flex items-center justify-center gap-3 border-2 uppercase tracking-wider bg-slate-300 text-slate-600 border-slate-400 cursor-not-allowed opacity-85 pointer-events-none select-none"
                          >
                            <Lock className="w-5 h-5 text-slate-500 shrink-0" />
                            <span>Aguardando pagamento...</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* FLUXO CARTÃO NO APP VIA LINK / CHECKOUT ASAAS */}
              {paymentMethod === 'credit_card' && (
                <div className="space-y-4 pt-2">
                  <div className="bg-slate-50 border border-slate-200 rounded-3xl p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <div>
                        <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">Cartão no App</span>
                        <span className="font-heading font-black text-slate-900 text-sm flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4 text-amber-600" /> Pagamento Seguro Asaas
                        </span>
                      </div>
                      <span className="text-xs font-mono font-bold text-amber-800 bg-amber-100 px-2.5 py-1 rounded-full border border-amber-300">
                        {formatBRL(creditInfo.finalPayable)}
                      </span>
                    </div>

                    {/* Botão Link de Pagamento Asaas Oficial */}
                    {asaasPayment?.invoiceUrl && (
                      <a
                        href={asaasPayment.invoiceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full bg-amber-600 hover:bg-amber-700 text-white font-heading font-bold text-xs sm:text-sm py-3 px-4 rounded-xl shadow-sm flex items-center justify-center gap-2 transition-all block text-center"
                      >
                        <span>Abrir Link de Pagamento Asaas em Nova Aba</span>
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}

                    {/* Formulário de Cartão conectado ao Asaas */}
                    <div className="space-y-3 bg-white p-4 rounded-2xl border border-slate-200">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">
                          Número do Cartão de Crédito
                        </label>
                        <input
                          type="text"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          placeholder="0000 0000 0000 0000"
                          maxLength={19}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 font-bold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">
                          Nome Impresso no Cartão
                        </label>
                        <input
                          type="text"
                          value={cardHolder}
                          onChange={(e) => setCardHolder(e.target.value)}
                          placeholder="NOME COMO NO CARTÃO"
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-500 uppercase font-bold"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            Validade
                          </label>
                          <input
                            type="text"
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(e.target.value)}
                            placeholder="MM/AA"
                            maxLength={5}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            CVV
                          </label>
                          <input
                            type="text"
                            value={cardCvv}
                            onChange={(e) => setCardCvv(e.target.value)}
                            placeholder="123"
                            maxLength={4}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 font-bold"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            CPF do Titular
                          </label>
                          <input
                            type="text"
                            value={cardHolderCpf}
                            onChange={(e) => setCardHolderCpf(e.target.value)}
                            placeholder="000.000.000-00"
                            maxLength={14}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">
                            CEP da Fatura
                          </label>
                          <input
                            type="text"
                            value={cardHolderCep}
                            onChange={(e) => setCardHolderCep(e.target.value)}
                            placeholder="13330-000"
                            maxLength={9}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900 focus:outline-none focus:border-amber-500 font-bold"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handlePayCardWithAsaas}
                        disabled={isProcessingPayment || isPaidInApp}
                        className="w-full bg-slate-900 hover:bg-slate-800 text-white font-heading font-black text-xs sm:text-sm py-3 px-4 rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all uppercase tracking-wider disabled:opacity-60"
                      >
                        {isProcessingPayment ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-white" />
                            <span>Validando Cartão no Asaas...</span>
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-4 h-4 text-amber-400" />
                            <span>Autorizar Cartão no Asaas ({formatBRL(creditInfo.finalPayable)})</span>
                          </>
                        )}
                      </button>
                    </div>

                    {isPaidInApp && (asaasConfirmedStatus === 'RECEIVED' || asaasConfirmedStatus === 'CONFIRMED') ? (
                      <div className="p-3.5 bg-emerald-100 border-2 border-emerald-500 rounded-2xl flex items-center justify-center gap-2 text-xs sm:text-sm font-black text-emerald-950">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span>Asaas confirmou o pagamento ({asaasConfirmedStatus})! Clique abaixo para ver o mapa.</span>
                      </div>
                    ) : (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-emerald-700">
                        <Loader2 className={`w-4 h-4 text-emerald-600 shrink-0 ${isPollingAsaas ? 'animate-spin' : ''}`} />
                        <span>Aguardando confirmação do Asaas em tempo real...</span>
                      </div>
                    )}

                    {isPaidInApp && (asaasConfirmedStatus === 'RECEIVED' || asaasConfirmedStatus === 'CONFIRMED') ? (
                      <button
                        type="button"
                        disabled={isSubmittingRide}
                        onClick={handleConfirmRideAfterPayment}
                        className="w-full font-heading font-black text-base sm:text-lg py-4 px-6 rounded-2xl shadow-xl flex items-center justify-center gap-3 border-2 transition-all uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white border-emerald-400 cursor-pointer disabled:opacity-60"
                      >
                        {isSubmittingRide ? (
                          <Loader2 className="w-6 h-6 text-white animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-6 h-6 text-white stroke-[2.5]" />
                        )}
                        <span>{isSubmittingRide ? 'Registrando corrida...' : 'Pagamento confirmado! Ver mapa'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full font-heading font-black text-base sm:text-lg py-4 px-6 rounded-2xl shadow-none flex items-center justify-center gap-3 border-2 uppercase tracking-wider bg-slate-300 text-slate-600 border-slate-400 cursor-not-allowed opacity-85 pointer-events-none select-none"
                      >
                        <Lock className="w-5 h-5 text-slate-500 shrink-0" />
                        <span>Aguardando pagamento...</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* FLUXO DINHEIRO (SEM ASAAS - CRIA NA HORA NO SUPABASE) */}
              {isCashMethod(paymentMethod) && (
                <div className="space-y-4 pt-2">
                  <div className="bg-slate-50 border border-slate-200 rounded-3xl p-5 space-y-4 text-center">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <div className="text-left">
                        <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">Pagamento em Espécie</span>
                        <span className="font-heading font-black text-slate-900 text-sm flex items-center gap-1.5">
                          <Wallet className="w-4 h-4 text-blue-600" />{' '}
                          {selectedCategory === 'moto_entrega'
                            ? 'Dinheiro direto ao motoboy'
                            : 'Dinheiro direto ao motorista'}
                        </span>
                      </div>
                      <span className="text-xs font-mono font-bold text-blue-800 bg-blue-100 px-2.5 py-1 rounded-full border border-blue-300">
                        {formatBRL(creditInfo.finalPayable)}
                      </span>
                    </div>

                    <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 text-xs sm:text-sm text-blue-950 font-bold">
                      {selectedCategory === 'moto_entrega'
                        ? `Você vai pagar em dinheiro para o motoboy - Motoboy vai confirmar recebimento no final (${formatBRL(creditInfo.finalPayable)}).`
                        : `Você vai pagar em dinheiro para o motorista - Motorista vai confirmar recebimento no final (${formatBRL(creditInfo.finalPayable)}).`}
                    </div>

                    {modalityValidation.isValid ? (
                      <button
                        type="button"
                        disabled={isSubmittingRide}
                        onClick={handleConfirmMoneyRide}
                        className="w-full bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.98] text-white font-heading font-black text-base sm:text-lg py-4 px-6 rounded-2xl shadow-xl flex items-center justify-center gap-3 border-2 border-[#ff8533] cursor-pointer transition-all uppercase tracking-wider disabled:opacity-60"
                      >
                        {isSubmittingRide ? (
                          <Loader2 className="w-6 h-6 text-white animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-6 h-6 text-white stroke-[2.5]" />
                        )}
                        <span>
                          {isSubmittingRide
                            ? 'Registrando corrida...'
                            : selectedCategory === 'moto_entrega'
                            ? 'Confirmar e chamar motoboy (Dinheiro)'
                            : 'Confirmar e chamar motorista (Dinheiro)'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full bg-slate-300 border-2 border-slate-400 text-slate-600 font-heading font-black text-xs sm:text-sm py-4 px-4 rounded-2xl flex items-center justify-center gap-2 cursor-not-allowed shadow-none select-none opacity-90"
                      >
                        <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>Falta preencher: {modalityValidation.missingLabel}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
            )}
          </div>
        );
      })()}

      {/* Safety & 100% Policy Guarantee Banner */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-slate-700 shadow-sm font-medium min-w-0 w-full box-border">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
          <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
          <span className="leading-snug">Motoristas verificados com CNH, antecedentes criminais e telemetria 24h</span>
        </div>
        <span className="font-mono text-amber-700 font-extrabold bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200 self-start sm:self-auto shrink-0">
          RACE 24H
        </span>
      </div>

      {/* Modal em Tela Cheia para Visualizar e Editar Endereço Completo sem Corte */}
      {fullscreenAddressField && (
        <div className="fixed inset-0 z-[1300] bg-white flex flex-col p-5 sm:p-7 animate-fade-in overflow-y-auto overscroll-contain">
          <div className="max-w-xl w-full mx-auto flex flex-col gap-4 flex-1">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                {fullscreenAddressField === 'pickup' ? (
                  <MapPin className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : (
                  <Navigation className="w-5 h-5 text-amber-600 shrink-0" />
                )}
                <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg uppercase">
                  {fullscreenAddressField === 'pickup'
                    ? 'Endereço de Saída Completo'
                    : 'Endereço de Chegada Completo'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setFullscreenAddressField(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 cursor-pointer"
                aria-label="Fechar tela cheia"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {fullscreenAddressField === 'pickup' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUseCurrentLocation}
                  disabled={isLocatingUser}
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black rounded-xl cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-75"
                >
                  {isLocatingUser ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>{gpsButtonText || 'Buscando seu GPS...'}</span>
                    </>
                  ) : (
                    <>
                      <Crosshair className="w-4 h-4 text-emerald-100" />
                      <span>Atualizar com Meu GPS</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <textarea
              rows={3}
              autoFocus
              value={fullscreenAddressField === 'pickup' ? pickupInput : destInput}
              onChange={(e) => {
                const cleanVal = e.target.value.replace(/\r?\n/g, ' ');
                if (fullscreenAddressField === 'pickup') {
                  handlePickupChange(cleanVal);
                } else {
                  handleDestChange(cleanVal);
                }
              }}
              placeholder={
                fullscreenAddressField === 'pickup'
                  ? 'Digite Rua, Número, Bairro - Indaiatuba-SP'
                  : 'Digite o destino completo com número - Indaiatuba-SP'
              }
              style={{
                width: '100%',
                whiteSpace: 'normal',
                wordWrap: 'break-word',
                overflowWrap: 'anywhere',
                textAlign: 'left',
                paddingLeft: '16px',
              }}
              className="w-full box-border bg-slate-50 border-2 border-slate-300 focus:border-emerald-600 rounded-2xl p-4 text-base sm:text-lg font-extrabold text-slate-950 leading-snug resize-none whitespace-normal break-words text-left focus:outline-none"
            />

            {!hasAddressNumber(fullscreenAddressField === 'pickup' ? pickupInput : destInput) && (
              <div className="p-3 bg-amber-50 border-2 border-amber-400 rounded-2xl text-xs sm:text-sm font-bold text-amber-950 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Digite o número do endereço antes de confirmar.</span>
              </div>
            )}

            <div className="w-full divide-y divide-slate-200 border-2 border-slate-200 rounded-2xl overflow-hidden max-h-[395px] overflow-y-auto overscroll-contain bg-white">
              {(fullscreenAddressField === 'pickup' ? pickupSuggestions : destSuggestions).map((sug) => {
                const display = getAddressSuggestionDisplay(sug);
                const isPickupModal = fullscreenAddressField === 'pickup';
                return (
                  <button
                    key={sug.id}
                    type="button"
                    onClick={() => {
                      handleSelectSuggestion(fullscreenAddressField, sug);
                      setFullscreenAddressField(null);
                    }}
                    className={`w-full text-left px-4 py-3.5 sm:py-4 min-h-[72px] ${
                      isPickupModal ? 'hover:bg-emerald-50/80 active:bg-emerald-100/80' : 'hover:bg-amber-50/80 active:bg-amber-100/80'
                    } cursor-pointer flex items-center gap-3.5 transition-colors`}
                  >
                    <span
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                        isPickupModal
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-amber-50 border-amber-200'
                      }`}
                    >
                      {isPickupModal ? (
                        <MapPin className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <Navigation className="w-5 h-5 text-amber-600" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <span className="font-black text-slate-950 text-[15px] sm:text-base block whitespace-normal break-words leading-snug">
                        {display.primaryLine}
                      </span>
                      <span className="text-[13px] sm:text-sm font-semibold text-slate-600 block whitespace-normal break-words leading-snug mt-0.5">
                        {display.secondaryLine}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                if (fullscreenAddressField === 'pickup') {
                  persistPickupStreetEdits(pickupInput);
                }
                setFullscreenAddressField(null);
              }}
              className="w-full py-3.5 rounded-2xl bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-base uppercase tracking-wider cursor-pointer shadow-lg mt-auto"
            >
              Confirmar Endereço
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
