import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  ArrowLeft,
  CornerUpRight,
  CornerUpLeft,
  ArrowUp,
  Crosshair,
  Volume2,
  VolumeX,
  Phone,
  CheckCircle2,
  Navigation,
  MapPin,
  Flag,
  ChevronUp,
  ChevronDown,
  Clock,
  Route,
  XCircle,
  AlertTriangle,
  MessageCircle,
  CreditCard,
  QrCode,
  Wallet,
  Play,
  Lock,
  ShieldCheck,
  KeyRound,
  Delete,
  ExternalLink,
  User,
  Bike,
  Loader2,
} from 'lucide-react';
import {
  INDAIATUBA_BOUNDS,
  INDAIATUBA_MIN_ZOOM,
  INDAIATUBA_MAX_ZOOM,
} from '../config/indaiatuba';
import {
  fetchRealStreetRoute,
  calculateBearing,
  StreetRouteResult,
  INDAIATUBA_REAL_STREET_COORDINATES,
  INDAIATUBA_REAL_STEPS,
} from '../services/osrmRoutingService';
import { formatBRL, generateUniqueRideConfirmationCode } from '../services/pricingService';
import { calculateDistanceKm } from '../services/addressSearchService';
import { calculateRideSplitForDriver } from '../services/promoService';
import {
  isAudioEnabled,
  setAudioEnabled,
  speakNavigationInstruction,
} from '../services/audioNotificationService';
import {
  fetchUsuarioPhotoByIdentity,
  hydrateRidesWithUserPhotosSupabase,
  updateCorridaStatusSupabase,
  updateRideDriverPositionSupabase,
  finalizeCorridaSupabase,
  SupabaseErrorDetails,
} from '../supabase';
import { Driver, Ride } from '../types';

type DriverTripPhase = 'to_pickup' | 'arrived_pickup' | 'to_destination' | 'completed';
type CardSizeState = 'minimized' | 'medium' | 'expanded';

interface DriverGpsNavigationModalProps {
  driver: Driver;
  ride?: Ride | null;
  onClose: () => void;
  onCompleteRide?: (completedRide?: Ride | null) => void;
  onCancelRide?: () => void;
  onOpenSupport?: () => void;
}

export const DriverGpsNavigationModal: React.FC<DriverGpsNavigationModalProps> = ({
  driver,
  ride,
  onClose,
  onCompleteRide,
  onCancelRide,
  onOpenSupport,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const carMarkerRef = useRef<L.Marker | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const routePolylineBorderRef = useRef<L.Polyline | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);
  const nextLegPolylineRef = useRef<L.Polyline | null>(null);

  const stepRef = useRef(0);
  const hasInitialFitBoundsRef = useRef(false);
  const touchStartYRef = useRef<number | null>(null);

  const isMotoboy =
    driver.category === 'moto_entrega' ||
    ride?.category === 'moto_entrega';
  const personLabel = isMotoboy ? 'Cliente' : 'Passageiro';
  const pickupLabel = isMotoboy ? 'Coleta' : 'Embarque';
  const destLabel = isMotoboy ? 'Entrega' : 'Destino';

  const [hydratedRide, setHydratedRide] = useState<Ride | null>(ride || null);
  const [hydratedDriverAvatar, setHydratedDriverAvatar] = useState<string>(
    driver.avatar || ride?.driver?.avatar || ''
  );

  useEffect(() => {
    setHydratedRide(ride || null);
    if (driver.avatar || ride?.driver?.avatar) {
      setHydratedDriverAvatar(driver.avatar || ride?.driver?.avatar || '');
    }

    let cancelled = false;
    const syncPhotos = async () => {
      if (ride && (!ride.passengerAvatar || !(driver.avatar || ride.driver?.avatar))) {
        try {
          const [hydrated] = await hydrateRidesWithUserPhotosSupabase([ride]);
          if (!cancelled && hydrated) {
            setHydratedRide(hydrated);
            if (hydrated.driver?.avatar) {
              setHydratedDriverAvatar(hydrated.driver.avatar);
            }
          }
        } catch {}
      }

      if (!(driver.avatar || ride?.driver?.avatar)) {
        try {
          const photo = await fetchUsuarioPhotoByIdentity({
            id: driver.id,
            email: driver.email,
            phone: driver.phone,
            name: driver.name,
          });
          if (!cancelled && photo?.avatar) {
            setHydratedDriverAvatar(photo.avatar);
          }
        } catch {}
      }
    };

    syncPhotos();
    return () => {
      cancelled = true;
    };
  }, [ride, driver.id, driver.email, driver.phone, driver.name, driver.avatar]);

  // Dados reais da corrida aceita
  const baseEffectiveRide: Ride = hydratedRide || ride || {
    id: '',
    passengerName: 'Passageiro',
    passengerPhone: '',
    passengerAvatar: '',
    passengerRating: 0,
    driver,
    category: driver.category || 'economica',
    pickup: {
      address: '',
      lat: -23.0955,
      lng: -47.2250,
    },
    destination: {
      address: '',
      lat: -23.0805,
      lng: -47.2050,
    },
    distanceKm: 0,
    durationMinutes: 0,
    price: 0,
    driverEarnings: 0,
    platformFee: 0,
    paymentMethod: 'pix',
    paymentStatus: 'pending',
    status: 'idle',
    createdAt: '',
  };

  const effectiveDriverAvatar =
    hydratedDriverAvatar || driver.avatar || baseEffectiveRide.driver?.avatar || '';

  const effectiveRide: Ride = {
    ...baseEffectiveRide,
    driver: {
      ...(baseEffectiveRide.driver || driver),
      avatar: effectiveDriverAvatar,
    },
  };

  const startCarLat = driver.lat || -23.084087;
  const startCarLng = driver.lng || -47.212027;
  const pickupLat = effectiveRide.pickup?.lat || -23.0955;
  const pickupLng = effectiveRide.pickup?.lng || -47.2250;
  const destLat = effectiveRide.destination?.lat || -23.0805;
  const destLng = effectiveRide.destination?.lng || -47.2050;

  const initialRideSt = String(effectiveRide.status || '').toLowerCase();
  const initialTripPhase: DriverTripPhase =
    initialRideSt === 'completed' || initialRideSt === 'finalizada'
      ? 'completed'
      : initialRideSt === 'in_progress' || initialRideSt === 'em_andamento'
      ? 'to_destination'
      : initialRideSt === 'driver_arriving' || initialRideSt === 'chegou_coleta'
      ? 'arrived_pickup'
      : 'to_pickup';

  // Fases da corrida do condutor
  const [tripPhase, setTripPhase] = useState<DriverTripPhase>(initialTripPhase);
  const [showCashCollectionModal, setShowCashCollectionModal] = useState(false);
  const [isSavingFinalization, setIsSavingFinalization] = useState(false);
  const [finalizationError, setFinalizationError] = useState<SupabaseErrorDetails | null>(null);

  // Card começa MINIMIZADO no Modo Navegação (altura flexível para nunca cortar endereços de Coleta/Entrega)
  const [cardState, setCardState] = useState<CardSizeState>('minimized');
  const [isFollowingCar, setIsFollowingCar] = useState(true);
  const [showExternalNavMenu, setShowExternalNavMenu] = useState(false);
  const [isCancelRideConfirmOpen, setIsCancelRideConfirmOpen] = useState(false);

  const [pickupRoute, setPickupRoute] = useState<StreetRouteResult>({
    coordinates: INDAIATUBA_REAL_STREET_COORDINATES,
    steps: INDAIATUBA_REAL_STEPS,
    totalDistanceMeters: Math.max(Math.round(calculateDistanceKm(startCarLat, startCarLng, pickupLat, pickupLng) * 1000), 100),
    totalDurationSeconds: Math.max(Math.round((calculateDistanceKm(startCarLat, startCarLng, pickupLat, pickupLng) / 0.5) * 60), 60),
  });

  const [destRoute, setDestRoute] = useState<StreetRouteResult>({
    coordinates: [
      [pickupLat, pickupLng],
      [(pickupLat + destLat) / 2, (pickupLng + destLng) / 2],
      [destLat, destLng],
    ],
    steps: INDAIATUBA_REAL_STEPS,
    totalDistanceMeters: Math.max(Math.round((effectiveRide.distanceKm || calculateDistanceKm(pickupLat, pickupLng, destLat, destLng)) * 1000), 100),
    totalDurationSeconds: Math.max((effectiveRide.durationMinutes || 5) * 60, 60),
  });

  const activeRoute = tripPhase === 'to_destination' ? destRoute : pickupRoute;

  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [carHeading, setCarHeading] = useState(0);
  const [carPos, setCarPos] = useState<[number, number]>([startCarLat, startCarLng]);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [distanceRemainingMeters, setDistanceRemainingMeters] = useState(() =>
    Math.max(Math.round(calculateDistanceKm(startCarLat, startCarLng, initialTripPhase === 'to_destination' ? destLat : pickupLat, initialTripPhase === 'to_destination' ? destLng : pickupLng) * 1000), 0)
  );
  const [secondsRemaining, setSecondsRemaining] = useState(() =>
    Math.max(Math.round((calculateDistanceKm(startCarLat, startCarLng, initialTripPhase === 'to_destination' ? destLat : pickupLat, initialTripPhase === 'to_destination' ? destLng : pickupLng) / 0.5) * 60), 60)
  );
  const [isVoiceMuted, setIsVoiceMuted] = useState<boolean>(() => !isAudioEnabled());
  const [showManeuverPill, setShowManeuverPill] = useState(true);
  const lastSpokenManeuverRef = useRef<string>('');
  const lastGpsSampleRef = useRef<{ lat: number; lng: number; time: number } | null>(null);
  const latestRealGpsRef = useRef<{ lat: number; lng: number; time: number } | null>(null);
  const lastDbSyncRef = useRef<number>(0);
  const tripPhaseRef = useRef<DriverTripPhase>(tripPhase);
  tripPhaseRef.current = tripPhase;
  const lastDriverCarHtmlRef = useRef<string>('');
  const lastDriverPickupHtmlRef = useRef<string>('');
  const lastDriverDestHtmlRef = useRef<string>('');

  const getRideStatusForPhase = (phase: DriverTripPhase): string => {
    if (phase === 'to_destination') return 'in_progress';
    if (phase === 'arrived_pickup') return 'driver_arriving';
    if (phase === 'completed') return 'finalizada';
    return 'aceita';
  };

  // Confirmação por código de 4 números
  const [fallbackRideCode] = useState<string>(() => generateUniqueRideConfirmationCode());
  const expectedConfirmationCode = effectiveRide.confirmationCode || fallbackRideCode;
  const [isCodeConfirmed, setIsCodeConfirmed] = useState(initialTripPhase === 'to_destination' || initialTripPhase === 'completed');
  const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);
  const [codeDigits, setCodeDigits] = useState<[string, string, string, string]>(['', '', '', '']);
  const codeInputRefs = useRef<(HTMLInputElement | null)[]>([null, null, null, null]);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [secondsLeftToUnlock, setSecondsLeftToUnlock] = useState(0);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeSuccessMessage, setCodeSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!lockedUntil) {
      setSecondsLeftToUnlock(0);
      return;
    }
    const updateCountdown = () => {
      const remaining = Math.ceil((lockedUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setLockedUntil(null);
        setSecondsLeftToUnlock(0);
        setWrongAttempts(0);
        setCodeError(null);
      } else {
        setSecondsLeftToUnlock(remaining);
      }
    };
    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [lockedUntil]);

  // Busca as duas rotas reais pelas ruas de Indaiatuba via OSRM (sem mover o pino do condutor do GPS real)
  useEffect(() => {
    let isMounted = true;
    fetchRealStreetRoute(startCarLat, startCarLng, pickupLat, pickupLng).then((res) => {
      if (isMounted && res.coordinates.length > 0) {
        setPickupRoute(res);
        if (tripPhase !== 'to_destination') {
          setDistanceRemainingMeters(res.totalDistanceMeters);
          setSecondsRemaining(res.totalDurationSeconds);
        }
      }
    });

    fetchRealStreetRoute(pickupLat, pickupLng, destLat, destLng).then((res) => {
      if (isMounted && res.coordinates.length > 0) {
        setDestRoute(res);
        if (tripPhase === 'to_destination') {
          setDistanceRemainingMeters(res.totalDistanceMeters);
          setSecondsRemaining(res.totalDurationSeconds);
        }
      }
    });

    return () => {
      isMounted = false;
    };
  }, [startCarLat, startCarLng, pickupLat, pickupLng, destLat, destLng]);

  // 1. Inicializa Leaflet (z-index: 0) em Modo Navegação (zoom 17 centralizado no carro) com movimento livre ao arrastar
  useEffect(() => {
    if (!mapContainerRef.current) return;

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [startCarLat, startCarLng],
        zoom: 17,
        minZoom: INDAIATUBA_MIN_ZOOM,
        maxZoom: INDAIATUBA_MAX_ZOOM,
        maxBounds: INDAIATUBA_BOUNDS,
        maxBoundsViscosity: 0.5,
        dragging: true,
        scrollWheelZoom: true,
        touchZoom: true,
        doubleClickZoom: true,
        zoomControl: false,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      // Se o motorista arrastar o mapa manualmente, pausa auto-follow/rotação para deixar explorar livremente
      map.on('dragstart', () => {
        setIsFollowingCar(false);
      });

      mapInstanceRef.current = map;
      map.invalidateSize();
      t1 = setTimeout(() => map.invalidateSize(), 150);
      t2 = setTimeout(() => map.invalidateSize(), 400);
    }

    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      pickupMarkerRef.current = null;
      destMarkerRef.current = null;
      carMarkerRef.current = null;
      routePolylineBorderRef.current = null;
      routePolylineRef.current = null;
      nextLegPolylineRef.current = null;
    };
  }, []);

  // Mantém o mapa centralizado no carro enquanto dirige (Modo Navegação ativo)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !isFollowingCar) return;
    map.panTo(carPos, { animate: true, duration: 0.75 });
  }, [carPos, isFollowingCar]);

  // 2. Atualiza rota em tempo real + pinos de coleta/destino + fitBounds inicial na área acima do card
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const currentCoords = activeRoute.coordinates;
    const remainingCoords =
      stepRef.current < currentCoords.length - 1
        ? currentCoords.slice(stepRef.current)
        : currentCoords;

    if (routePolylineBorderRef.current) {
      routePolylineBorderRef.current.setLatLngs(remainingCoords);
    } else {
      routePolylineBorderRef.current = L.polyline(remainingCoords, {
        color: '#ffffff',
        weight: 10,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
    }

    const activeLineColor = tripPhase === 'to_destination' ? '#10b981' : '#ff6a00';
    if (routePolylineRef.current) {
      routePolylineRef.current.setLatLngs(remainingCoords);
      routePolylineRef.current.setStyle({ color: activeLineColor });
    } else {
      routePolylineRef.current = L.polyline(remainingCoords, {
        color: activeLineColor,
        weight: 6,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
    }

    if (tripPhase === 'to_pickup' || tripPhase === 'arrived_pickup') {
      if (nextLegPolylineRef.current) {
        nextLegPolylineRef.current.setLatLngs(destRoute.coordinates);
      } else {
        nextLegPolylineRef.current = L.polyline(destRoute.coordinates, {
          color: '#2563eb',
          weight: 5,
          dashArray: '8, 8',
          opacity: 0.75,
          lineCap: 'round',
        }).addTo(map);
      }
    } else if (nextLegPolylineRef.current) {
      nextLegPolylineRef.current.remove();
      nextLegPolylineRef.current = null;
    }

    // Pino da Coleta / Embarque
    const passengerPinHtml = `
      <div style="filter: drop-shadow(0 4px 6px rgba(0,0,0,0.35)); display: flex; flex-direction: column; align-items: center; transform: rotate(var(--nav-counter-rot, 0deg)); transition: transform 0.65s linear;">
        <svg width="30" height="38" viewBox="0 0 32 40" fill="none">
          <path d="M16 0C7.16 0 0 7.16 0 16C0 28 16 40 16 40C16 40 32 28 32 16C32 7.16 24.84 0 16 0Z" fill="#10b981" stroke="#ffffff" stroke-width="2.5"/>
          <path d="M16 8C13.8 8 12 9.8 12 12C12 14.2 13.8 16 16 16C18.2 16 20 14.2 20 12C20 9.8 18.2 8 16 8ZM16 18C13 18 10 19.5 10 22.5V24H22V22.5C22 19.5 19 18 16 18Z" fill="#ffffff" />
        </svg>
        <div style="background: #065f46; color: #ffffff; font-family: sans-serif; font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 9999px; border: 1.5px solid #ffffff; margin-top: -2px; white-space: nowrap;">
          ${isMotoboy ? '📦' : '👤'} ${effectiveRide.passengerName.split(' ')[0]} (${pickupLabel})
        </div>
      </div>
    `;
    const passengerIcon = L.divIcon({
      className: 'driver-pickup-pin',
      html: passengerPinHtml,
      iconSize: [120, 48],
      iconAnchor: [60, 38],
    });
    if (pickupMarkerRef.current) {
      pickupMarkerRef.current.setLatLng([pickupLat, pickupLng]);
      if (lastDriverPickupHtmlRef.current !== passengerPinHtml) {
        lastDriverPickupHtmlRef.current = passengerPinHtml;
        pickupMarkerRef.current.setIcon(passengerIcon);
      }
    } else {
      lastDriverPickupHtmlRef.current = passengerPinHtml;
      pickupMarkerRef.current = L.marker([pickupLat, pickupLng], { icon: passengerIcon }).addTo(map);
    }

    // Pino da Entrega / Destino
    const destPinHtml = `
      <div style="filter: drop-shadow(0 4px 6px rgba(0,0,0,0.35)); display: flex; flex-direction: column; align-items: center; transform: rotate(var(--nav-counter-rot, 0deg)); transition: transform 0.65s linear;">
        <div style="background: #ff6a00; color: #ffffff; font-family: sans-serif; font-size: 10px; font-weight: 900; padding: 3px 8px; border-radius: 9999px; border: 2px solid #ffffff; white-space: nowrap;">
          🏁 ${isMotoboy ? 'Entrega' : 'Destino Final'}
        </div>
      </div>
    `;
    const destIcon = L.divIcon({
      className: 'driver-dest-pin',
      html: destPinHtml,
      iconSize: [96, 28],
      iconAnchor: [48, 14],
    });
    if (destMarkerRef.current) {
      destMarkerRef.current.setLatLng([destLat, destLng]);
      if (lastDriverDestHtmlRef.current !== destPinHtml) {
        lastDriverDestHtmlRef.current = destPinHtml;
        destMarkerRef.current.setIcon(destIcon);
      }
    } else {
      lastDriverDestHtmlRef.current = destPinHtml;
      destMarkerRef.current = L.marker([destLat, destLng], { icon: destIcon }).addTo(map);
    }

    // Centraliza no veículo em zoom de navegação ao abrir pela 1ª vez
    if (!hasInitialFitBoundsRef.current) {
      hasInitialFitBoundsRef.current = true;
      map.setView([startCarLat, startCarLng], 17, { animate: false });
    }
  }, [activeRoute, pickupRoute, destRoute, tripPhase, currentStepIndex, pickupLat, pickupLng, destLat, destLng, startCarLat, startCarLng, effectiveRide.passengerName, isMotoboy, pickupLabel]);

  // 3. Marcador do veículo REAL (sem bolinha) em movimento — compensa rotação do mapa quando em Modo Navegação
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const svgRotation = isFollowingCar ? 0 : carHeading;
    const badgeCounterRotation = isFollowingCar ? carHeading : 0;

    const vehicleHtml = isMotoboy
      ? `
      <div style="display: flex; flex-direction: column; align-items: center;">
        <div style="width: 52px; height: 52px; display: flex; align-items: center; justify-content: center; transform: rotate(${svgRotation}deg); transition: transform 0.45s cubic-bezier(0.4, 0, 0.2, 1); filter: drop-shadow(0 6px 8px rgba(0,0,0,0.45));">
          <svg width="52" height="52" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="22" y="3" width="4" height="9" rx="2" fill="#18181b" stroke="#ffffff" stroke-width="0.8" />
            <line x1="12" y1="12" x2="36" y2="12" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
            <rect x="10" y="10.5" width="4" height="3" rx="1.5" fill="#ff6a00" />
            <rect x="34" y="10.5" width="4" height="3" rx="1.5" fill="#ff6a00" />
            <ellipse cx="24" cy="5" rx="2.5" ry="1.5" fill="#ffffff" />
            <path d="M21 14C21 13 22 12.5 24 12.5C26 12.5 27 13 27 14L28 20C28 21 26.5 22 24 22C21.5 22 20 21 20 20L21 14Z" fill="#ff6a00" stroke="#ffffff" stroke-width="1" />
            <circle cx="24" cy="25" r="5" fill="#18181b" stroke="#ffffff" stroke-width="1.2" />
            <path d="M21.5 22.5C22.5 21.8 25.5 21.8 26.5 22.5" stroke="#ff6a00" stroke-width="2" stroke-linecap="round" />
            <rect x="21" y="29" width="6" height="8" rx="3" fill="#27272a" />
            <rect x="22" y="36" width="4" height="9" rx="2" fill="#18181b" stroke="#ffffff" stroke-width="0.8" />
            <rect x="26.5" y="33" width="2" height="7" rx="1" fill="#71717a" />
            <rect x="22.5" y="44" width="3" height="1.5" rx="0.75" fill="#ef4444" />
          </svg>
        </div>
        <div style="transform: rotate(${badgeCounterRotation}deg); transition: transform 0.6s linear; background: #09090b; color: #ff6a00; font-family: monospace; font-size: 10px; font-weight: 900; padding: 2px 7px; border-radius: 9999px; border: 1.5px solid #ffffff; margin-top: 2px; box-shadow: 0 4px 6px rgba(0,0,0,0.3); white-space: nowrap;">
          ${driver.vehiclePlate || 'RACE-2026'}${speedKmh > 5 ? ` • ${speedKmh} km/h` : ''}
        </div>
      </div>
      `
      : `
      <div style="display: flex; flex-direction: column; align-items: center;">
        <div style="width: 52px; height: 52px; display: flex; align-items: center; justify-content: center; transform: rotate(${svgRotation}deg); transition: transform 0.45s cubic-bezier(0.4, 0, 0.2, 1); filter: drop-shadow(0 6px 8px rgba(0,0,0,0.45));">
          <svg width="52" height="52" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="7" y="10" width="4" height="8" rx="2" fill="#18181b" />
            <rect x="37" y="10" width="4" height="8" rx="2" fill="#18181b" />
            <rect x="7" y="30" width="4" height="8" rx="2" fill="#18181b" />
            <rect x="37" y="30" width="4" height="8" rx="2" fill="#18181b" />
            <rect x="6" y="15" width="4" height="3" rx="1.5" fill="#e05e00" stroke="#ffffff" stroke-width="0.8" />
            <rect x="38" y="15" width="4" height="3" rx="1.5" fill="#e05e00" stroke="#ffffff" stroke-width="0.8" />
            <path d="M14 12C14 7 17 4 24 4C31 4 34 7 34 12V36C34 41 31 44 24 44C17 44 14 41 14 36V12Z" fill="#ff6a00" stroke="#ffffff" stroke-width="1.8" />
            <path d="M17 5.5C19 4.8 22 4.5 24 4.5C26 4.5 29 4.8 31 5.5" stroke="#ffe4d6" stroke-width="1" stroke-linecap="round" />
            <ellipse cx="16.5" cy="6.5" rx="2" ry="1.2" fill="#ffffff" />
            <ellipse cx="31.5" cy="6.5" rx="2" ry="1.2" fill="#ffffff" />
            <path d="M16 14C17 12 20 11 24 11C28 11 31 12 32 14L31 18H17L16 14Z" fill="#09090b" stroke="#3f3f46" stroke-width="0.8" />
            <rect x="17.5" y="19" width="13" height="12" rx="2" fill="#e05e00" />
            <rect x="19" y="21" width="10" height="7" rx="1.5" fill="#18181b" opacity="0.85" />
            <path d="M17 32H31L32 35C31 36.5 28 37 24 37C20 37 17 36.5 16 35L17 32Z" fill="#09090b" stroke="#3f3f46" stroke-width="0.8" />
            <rect x="15.5" y="42" width="4.5" height="1.8" rx="0.9" fill="#ef4444" />
            <rect x="28" y="42" width="4.5" height="1.8" rx="0.9" fill="#ef4444" />
          </svg>
        </div>
        <div style="transform: rotate(${badgeCounterRotation}deg); transition: transform 0.6s linear; background: #09090b; color: #ff6a00; font-family: monospace; font-size: 10px; font-weight: 900; padding: 2px 7px; border-radius: 9999px; border: 1.5px solid #ffffff; margin-top: 2px; box-shadow: 0 4px 6px rgba(0,0,0,0.3); white-space: nowrap;">
          ${driver.vehiclePlate || 'RACE-2026'}${speedKmh > 5 ? ` • ${speedKmh} km/h` : ''}
        </div>
      </div>
      `;

    const carIcon = L.divIcon({
      className: 'gps-driver-car',
      html: vehicleHtml,
      iconSize: [52, 66],
      iconAnchor: [26, 26],
    });

    if (carMarkerRef.current) {
      carMarkerRef.current.setLatLng(carPos);
      if (lastDriverCarHtmlRef.current !== vehicleHtml) {
        lastDriverCarHtmlRef.current = vehicleHtml;
        carMarkerRef.current.setIcon(carIcon);
      }
    } else {
      lastDriverCarHtmlRef.current = vehicleHtml;
      carMarkerRef.current = L.marker(carPos, { icon: carIcon }).addTo(map);
    }
  }, [carPos, carHeading, speedKmh, driver.vehiclePlate, isMotoboy, isFollowingCar]);

  // 4. Rastreamento EXCLUSIVAMENTE por GPS REAL (sem movimento nem velocidade simulados) + envio a cada 5s para o Supabase em todas as etapas até finalizar
  useEffect(() => {
    if (tripPhase === 'completed') return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setSpeedKmh(0);
      return;
    }

    const pushPositionToDb = (lat: number, lng: number) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return;
      lastDbSyncRef.current = Date.now();
      updateRideDriverPositionSupabase({
        rideId: effectiveRide.id,
        driverId: driver.id,
        driverEmail: driver.email,
        lat,
        lng,
        status: getRideStatusForPhase(tripPhaseRef.current),
      }).catch(() => {});
    };

    const syncRealPosition = (pos: GeolocationPosition) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const now = Date.now();

      let realKmh = 0;
      if (typeof pos.coords.speed === 'number' && !Number.isNaN(pos.coords.speed) && pos.coords.speed >= 0) {
        realKmh = pos.coords.speed * 3.6;
      } else if (lastGpsSampleRef.current) {
        const dtHours = (now - lastGpsSampleRef.current.time) / 3600000;
        const deltaKm = calculateDistanceKm(lastGpsSampleRef.current.lat, lastGpsSampleRef.current.lng, lat, lng);
        if (dtHours > 0.0002 && deltaKm >= 0.008) {
          realKmh = deltaKm / dtHours;
        }
      }

      const finalSpeed = realKmh > 5 ? Math.min(Math.round(realKmh), 160) : 0;
      setSpeedKmh(finalSpeed);

      if (lastGpsSampleRef.current) {
        const movedKm = calculateDistanceKm(lastGpsSampleRef.current.lat, lastGpsSampleRef.current.lng, lat, lng);
        if (movedKm >= 0.006) {
          const heading =
            typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading) && pos.coords.heading >= 0
              ? pos.coords.heading
              : calculateBearing(lastGpsSampleRef.current.lat, lastGpsSampleRef.current.lng, lat, lng);
          setCarHeading(heading);
        }
      }
      lastGpsSampleRef.current = { lat, lng, time: now };
      latestRealGpsRef.current = { lat, lng, time: now };
      setCarPos([lat, lng]);

      const phaseNow = tripPhaseRef.current;
      const tLat = phaseNow === 'to_destination' ? destLat : pickupLat;
      const tLng = phaseNow === 'to_destination' ? destLng : pickupLng;
      const distKm = calculateDistanceKm(lat, lng, tLat, tLng);
      setDistanceRemainingMeters(Math.max(Math.round(distKm * 1000), 0));
      setSecondsRemaining(Math.max(Math.round((distKm / 0.5) * 60), 60));

      if (now - lastDbSyncRef.current >= 4500) {
        pushPositionToDb(lat, lng);
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      syncRealPosition,
      () => {
        setSpeedKmh(0);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );

    // Envio garantido a cada 5s mesmo se o condutor estiver parado aguardando coleta/entrega
    const syncTimer = setInterval(() => {
      if (tripPhaseRef.current === 'completed') return;
      const recent = latestRealGpsRef.current;
      if (recent && Date.now() - recent.time <= 6000) {
        if (Date.now() - lastDbSyncRef.current >= 4500) {
          pushPositionToDb(recent.lat, recent.lng);
        }
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          syncRealPosition(pos);
          if (Date.now() - lastDbSyncRef.current >= 4000) {
            pushPositionToDb(pos.coords.latitude, pos.coords.longitude);
          }
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 8000 }
      );
    }, 5000);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(syncTimer);
    };
  }, [tripPhase, effectiveRide.id, driver.id, driver.email, pickupLat, pickupLng, destLat, destLng]);

  // Ações da Corrida do Condutor
  const handleOpenCodeModal = () => {
    setIsCodeModalOpen(true);
    setTimeout(() => {
      codeInputRefs.current[0]?.focus();
    }, 80);
  };

  const handleArrivedAtPickup = () => {
    tripPhaseRef.current = 'arrived_pickup';
    setTripPhase('arrived_pickup');
    if (effectiveRide.id) {
      updateCorridaStatusSupabase(effectiveRide.id, 'driver_arriving').catch(() => {});
    }
    const gpsNow = latestRealGpsRef.current || { lat: carPos[0], lng: carPos[1] };
    updateRideDriverPositionSupabase({
      rideId: effectiveRide.id,
      driverId: driver.id,
      driverEmail: driver.email,
      lat: gpsNow.lat,
      lng: gpsNow.lng,
      status: 'driver_arriving',
    }).catch(() => {});
    if (!isVoiceMuted) {
      speakNavigationInstruction(
        isMotoboy
          ? 'Você chegou na coleta. Peça o código de coleta ao cliente.'
          : 'Você chegou ao local de embarque. Peça o código do passageiro.'
      );
    }
    if (!isCodeConfirmed) {
      handleOpenCodeModal();
    }
  };

  const handleDigitChange = (index: number, rawValue: string) => {
    if (lockedUntil && Date.now() < lockedUntil) return;
    const onlyNums = rawValue.replace(/\D/g, '');
    if (onlyNums.length > 1) {
      // Suporta colar os 4 números de uma vez
      const chars = onlyNums.slice(0, 4).split('');
      const next: [string, string, string, string] = [
        chars[0] || '',
        chars[1] || '',
        chars[2] || '',
        chars[3] || '',
      ];
      setCodeDigits(next);
      setCodeError(null);
      const focusIdx = Math.min(chars.length, 3);
      codeInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next: [string, string, string, string] = [...codeDigits] as [string, string, string, string];
    next[index] = onlyNums;
    setCodeDigits(next);
    setCodeError(null);

    if (onlyNums && index < 3) {
      codeInputRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !codeDigits[index] && index > 0) {
      codeInputRefs.current[index - 1]?.focus();
    }
  };

  const handleKeypadPress = (num: string) => {
    if (lockedUntil && Date.now() < lockedUntil) return;
    const emptyIdx = codeDigits.findIndex((d) => !d);
    if (emptyIdx === -1) return;
    const next: [string, string, string, string] = [...codeDigits] as [string, string, string, string];
    next[emptyIdx] = num;
    setCodeDigits(next);
    setCodeError(null);
    if (emptyIdx < 3) {
      codeInputRefs.current[emptyIdx + 1]?.focus();
    }
  };

  const handleKeypadBackspace = () => {
    if (lockedUntil && Date.now() < lockedUntil) return;
    let lastFilled = -1;
    for (let i = 3; i >= 0; i--) {
      if (codeDigits[i]) {
        lastFilled = i;
        break;
      }
    }
    if (lastFilled === -1) return;
    const next: [string, string, string, string] = [...codeDigits] as [string, string, string, string];
    next[lastFilled] = '';
    setCodeDigits(next);
    codeInputRefs.current[lastFilled]?.focus();
  };

  const handleConfirmCode = () => {
    if (lockedUntil && Date.now() < lockedUntil) {
      setCodeError('Aguarde 1 minuto para tentar novamente');
      return;
    }

    const entered = codeDigits.join('');
    if (entered.length < 4) {
      setCodeError(
        isMotoboy
          ? 'Digite os 4 números do código de coleta do cliente.'
          : 'Digite os 4 números do código do passageiro.'
      );
      return;
    }

    if (entered === expectedConfirmationCode) {
      setIsCodeConfirmed(true);
      setCodeError(null);
      setCodeSuccessMessage(isMotoboy ? 'Coleta confirmada!' : 'Passageiro confirmado!');
      setWrongAttempts(0);
      setIsCodeModalOpen(false);
      tripPhaseRef.current = 'to_destination';
      setTripPhase('to_destination');
      setIsFollowingCar(true);
      setCardState('minimized');
      stepRef.current = 0;
      setCurrentStepIndex(0);
      const gpsNow = latestRealGpsRef.current || { lat: carPos[0], lng: carPos[1] };
      const distDestKm = calculateDistanceKm(gpsNow.lat, gpsNow.lng, destLat, destLng);
      setDistanceRemainingMeters(Math.max(Math.round(distDestKm * 1000), destRoute.totalDistanceMeters || 0));
      setSecondsRemaining(Math.max(Math.round((distDestKm / 0.5) * 60), destRoute.totalDurationSeconds || 60));

      if (effectiveRide.id) {
        updateCorridaStatusSupabase(effectiveRide.id, 'in_progress').catch(() => {});
      }
      updateRideDriverPositionSupabase({
        rideId: effectiveRide.id,
        driverId: driver.id,
        driverEmail: driver.email,
        lat: gpsNow.lat,
        lng: gpsNow.lng,
        status: 'in_progress',
      }).catch(() => {});

      if (calculateDistanceKm(gpsNow.lat, gpsNow.lng, pickupLat, pickupLng) > 0.1) {
        fetchRealStreetRoute(gpsNow.lat, gpsNow.lng, destLat, destLng).then((res) => {
          if (res.coordinates.length > 0) setDestRoute(res);
        });
      }

      if (!isVoiceMuted) {
        speakNavigationInstruction(
          isMotoboy
            ? 'Coleta confirmada. Siga para o endereço de entrega.'
            : 'Código confirmado. Siga para o destino.'
        );
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.setView(carPos, 17, { animate: true });
      }
      return;
    }

    const nextWrong = wrongAttempts + 1;
    setCodeDigits(['', '', '', '']);
    setTimeout(() => {
      codeInputRefs.current[0]?.focus();
    }, 50);

    if (nextWrong >= 3) {
      setWrongAttempts(nextWrong);
      setLockedUntil(Date.now() + 60000);
      setCodeError('Aguarde 1 minuto para tentar novamente');
    } else {
      setWrongAttempts(nextWrong);
      setCodeError(
        isMotoboy
          ? 'Código incorreto, peça novamente para o cliente'
          : 'Código incorreto, peça novamente para o passageiro'
      );
    }
  };

  const handleStartTripToDestination = () => {
    if (!isCodeConfirmed) {
      handleOpenCodeModal();
      return;
    }
    tripPhaseRef.current = 'to_destination';
    setTripPhase('to_destination');
    setIsFollowingCar(true);
    setCardState('minimized');
    stepRef.current = 0;
    setCurrentStepIndex(0);
    const gpsNow = latestRealGpsRef.current || { lat: carPos[0], lng: carPos[1] };
    const distDestKm = calculateDistanceKm(gpsNow.lat, gpsNow.lng, destLat, destLng);
    setDistanceRemainingMeters(Math.max(Math.round(distDestKm * 1000), destRoute.totalDistanceMeters || 0));
    setSecondsRemaining(Math.max(Math.round((distDestKm / 0.5) * 60), destRoute.totalDurationSeconds || 60));

    if (effectiveRide.id) {
      updateCorridaStatusSupabase(effectiveRide.id, 'in_progress').catch(() => {});
    }
    updateRideDriverPositionSupabase({
      rideId: effectiveRide.id,
      driverId: driver.id,
      driverEmail: driver.email,
      lat: gpsNow.lat,
      lng: gpsNow.lng,
      status: 'in_progress',
    }).catch(() => {});

    if (!isVoiceMuted) {
      speakNavigationInstruction(
        isMotoboy ? 'Coleta confirmada. Siga para a entrega.' : 'Corrida iniciada. Siga para o destino.'
      );
    }

    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView(carPos, 17, { animate: true });
    }
  };

  const handleFinishRide = async () => {
    const isCash = effectiveRide.paymentMethod === 'money' || effectiveRide.paymentMethod === 'dinheiro';
    if (isCash) {
      setShowCashCollectionModal(true);
      if (!isVoiceMuted) {
        speakNavigationInstruction(
          `Corrida finalizada. Você recebe ${formatBRL(driverNetValue)}.`
        );
      }
      return;
    }

    setIsSavingFinalization(true);
    setFinalizationError(null);

    const res = await finalizeCorridaSupabase({
      rideId: effectiveRide.id,
      totalValue: effectiveRide.price,
      driverEarnings: driverNetValue,
      platformFee: rideSplit.platformFee,
      formaPagamento: effectiveRide.paymentMethod || 'pix',
    });

    setIsSavingFinalization(false);

    if (!res.success) {
      setFinalizationError(
        res.error || {
          code: 'FINALIZATION_FAILED',
          message: 'Não foi possível salvar a finalização no Supabase',
        }
      );
      return;
    }

    setTripPhase('completed');
    if (onCompleteRide) {
      onCompleteRide({
        ...effectiveRide,
        status: 'finalizada',
        driverEarnings: driverNetValue,
        platformFee: rideSplit.platformFee,
        completedAt: new Date().toISOString(),
      });
    }
    onClose();
  };

  const handleConfirmCashFinish = async (didPay: boolean = true) => {
    setIsSavingFinalization(true);
    setFinalizationError(null);

    const res = await finalizeCorridaSupabase({
      rideId: effectiveRide.id,
      totalValue: effectiveRide.price,
      driverEarnings: driverNetValue,
      platformFee: rideSplit.platformFee,
      formaPagamento: 'dinheiro',
      cashPaid: didPay,
      nonPaymentReported: !didPay,
    });

    setIsSavingFinalization(false);

    if (!res.success) {
      setFinalizationError(
        res.error || {
          code: 'CASH_FINALIZATION_FAILED',
          message: 'Erro ao registrar finalização em dinheiro no Supabase',
        }
      );
      return;
    }

    setShowCashCollectionModal(false);
    setTripPhase('completed');
    if (onCompleteRide) {
      onCompleteRide({
        ...effectiveRide,
        paymentMethod: 'dinheiro',
        paymentStatus: didPay ? 'paid' : 'pending',
        cashPaidByPassenger: didPay,
        nonPaymentReported: !didPay,
        status: 'finalizada',
        driverEarnings: driverNetValue,
        platformFee: rideSplit.platformFee,
        completedAt: new Date().toISOString(),
      });
    }
    onClose();
  };

  const handleCenterRoute = () => {
    if (!mapInstanceRef.current) return;
    setIsFollowingCar(false);
    const bounds = L.latLngBounds([carPos, [pickupLat, pickupLng], [destLat, destLng]]);
    mapInstanceRef.current.fitBounds(bounds, {
      paddingTopLeft: [40, 180],
      paddingBottomRight: [40, 220],
      animate: true,
    });
  };

  const handleFollowCar = () => {
    setIsFollowingCar(true);
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView(carPos, 17, { animate: true });
    }
  };

  const handleToggleVoice = () => {
    const nextMuted = !isVoiceMuted;
    setIsVoiceMuted(nextMuted);
    setAudioEnabled(!nextMuted);
    if (nextMuted) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
    } else {
      speakNavigationInstruction('Navegação por voz ativada');
    }
  };

  // Gesto de arraste na barra superior do card entre os 3 estados (minimized -> medium -> expanded)
  const handleCardTouchStart = (e: React.TouchEvent) => {
    touchStartYRef.current = e.touches[0].clientY;
  };
  const handleCardTouchEnd = (e: React.TouchEvent) => {
    if (touchStartYRef.current === null) return;
    const deltaY = e.changedTouches[0].clientY - touchStartYRef.current;
    if (deltaY < -30) {
      setCardState((prev) => (prev === 'minimized' ? 'medium' : 'expanded'));
    } else if (deltaY > 30) {
      setCardState((prev) => (prev === 'expanded' ? 'medium' : 'minimized'));
    }
    touchStartYRef.current = null;
  };

  const steps = activeRoute.steps;
  const currentManeuver = (() => {
    if (tripPhase === 'arrived_pickup') {
      return {
        headline: isMotoboy ? 'CHEGOU NA COLETA' : 'CHEGOU AO EMBARQUE',
        street: effectiveRide.pickup.address,
        spoken: isMotoboy
          ? 'Você chegou na coleta. Peça o código de coleta ao cliente.'
          : 'Você chegou ao local de embarque. Peça o código do passageiro.',
        modifier: 'arrive',
      };
    }
    if (tripPhase === 'completed') {
      return {
        headline: isMotoboy ? 'ENTREGA FINALIZADA' : 'DESTINO ALCANÇADO',
        street: effectiveRide.destination.address,
        spoken: isMotoboy ? 'Você chegou ao endereço de entrega.' : 'Você chegou ao destino final.',
        modifier: 'arrive',
      };
    }

    const totalCoords = Math.max(activeRoute.coordinates.length, 1);
    const stepIdx = Math.min(Math.floor((currentStepIndex / totalCoords) * steps.length), steps.length - 1);
    const active = steps[stepIdx] || steps[0];
    const nextStep = steps[Math.min(stepIdx + 1, steps.length - 1)] || active;
    const progressInStep = ((currentStepIndex / totalCoords) * steps.length) % 1;
    const rawMeters = Math.max(50, Math.round((active.distanceMeters || 300) * (1 - progressInStep) / 50) * 50);
    const distLabel = rawMeters >= 1000 ? `${(rawMeters / 1000).toFixed(1).replace('.', ',')} km` : `${rawMeters}m`;
    const distSpoken = rawMeters >= 1000 ? `${(rawMeters / 1000).toFixed(1).replace('.', ',')} quilômetros` : `${rawMeters} metros`;

    let actionVerb = 'SIGA EM FRENTE';
    let spokenVerb = 'Siga em frente';
    if (nextStep.modifier === 'right' || nextStep.modifier === 'sharp right') {
      actionVerb = 'VIRE À DIREITA';
      spokenVerb = 'Vire à direita';
    } else if (nextStep.modifier === 'left' || nextStep.modifier === 'sharp left') {
      actionVerb = 'VIRE À ESQUERDA';
      spokenVerb = 'Vire à esquerda';
    } else if (nextStep.modifier === 'slight right') {
      actionVerb = 'ENTRE À DIREITA';
      spokenVerb = 'Entre suavemente à direita';
    } else if (nextStep.modifier === 'slight left') {
      actionVerb = 'ENTRE À ESQUERDA';
      spokenVerb = 'Entre suavemente à esquerda';
    }

    const targetStreet = nextStep.streetName || active.streetName || 'Via local';
    const shortAction =
      actionVerb === 'VIRE À DIREITA'
        ? 'Vire à direita'
        : actionVerb === 'VIRE À ESQUERDA'
        ? 'Vire à esquerda'
        : actionVerb === 'ENTRE À DIREITA'
        ? 'Entre à direita'
        : actionVerb === 'ENTRE À ESQUERDA'
        ? 'Entre à esquerda'
        : 'Siga em frente';

    return {
      headline: `${distLabel} - ${shortAction}`,
      street: targetStreet,
      spoken: `${spokenVerb} em ${distSpoken} na ${targetStreet}`,
      modifier: nextStep.modifier || active.modifier || 'straight',
    };
  })();

  // Mostra a pílula branca de manobra por 3 segundos quando houver manobra e esconde depois para deixar o mapa limpo
  useEffect(() => {
    setShowManeuverPill(true);
    const hideTimer = setTimeout(() => {
      setShowManeuverPill(false);
    }, 3000);
    return () => clearTimeout(hideTimer);
  }, [tripPhase, currentManeuver.street, currentManeuver.modifier]);

  // Fala automaticamente cada nova manobra em voz alta enquanto dirige
  useEffect(() => {
    if (isVoiceMuted) return;
    const key = `${tripPhase}:${currentManeuver.street}:${currentManeuver.modifier}`;
    if (lastSpokenManeuverRef.current === key) return;
    lastSpokenManeuverRef.current = key;
    speakNavigationInstruction(currentManeuver.spoken);
  }, [tripPhase, currentManeuver.street, currentManeuver.modifier, currentManeuver.spoken, isVoiceMuted]);

  const minutesLeft = Math.max(Math.ceil(secondsRemaining / 60), 1);
  const kmLeftFormatted = (distanceRemainingMeters / 1000).toFixed(1).replace('.', ',');
  const totalValue = effectiveRide.price || 0;
  const grossFareForSplit = effectiveRide.originalPrice ?? totalValue;
  const rideSplit = calculateRideSplitForDriver(grossFareForSplit, driver, effectiveRide.createdAt);
  const driverNetValue = rideSplit.driverEarnings;
  const cleanPhone = (effectiveRide.passengerPhone || '').replace(/\D/g, '');
  const activeTargetAddress =
    tripPhase === 'to_destination' ? effectiveRide.destination.address : effectiveRide.pickup.address;

  const isCashPayment =
    effectiveRide.paymentMethod === 'money' || effectiveRide.paymentMethod === 'dinheiro';

  const paymentLabel =
    effectiveRide.paymentMethod === 'credit_card'
      ? 'Cartão no App'
      : isCashPayment
      ? 'PAGAMENTO: DINHEIRO'
      : 'PIX no App';

  const activeTargetLat = tripPhase === 'to_destination' ? destLat : pickupLat;
  const activeTargetLng = tripPhase === 'to_destination' ? destLng : pickupLng;
  const externalNavUrl = `https://www.google.com/maps/dir/?api=1&destination=${activeTargetLat},${activeTargetLng}&travelmode=driving`;
  const wazeNavUrl = `https://waze.com/ul?ll=${activeTargetLat},${activeTargetLng}&navigate=yes`;

  const statusText =
    tripPhase === 'completed'
      ? isMotoboy
        ? 'ENTREGA FINALIZADA'
        : 'CORRIDA FINALIZADA'
      : isCodeConfirmed
      ? tripPhase === 'to_destination'
        ? isMotoboy
          ? 'COLETA CONFIRMADA • EM ROTA DE ENTREGA'
          : 'CORRIDA INICIADA • EM ROTA'
        : isMotoboy
        ? 'COLETA CONFIRMADA'
        : 'CÓDIGO OK • PODE INICIAR'
      : tripPhase === 'arrived_pickup'
      ? isMotoboy
        ? 'NA COLETA • DIGITE O CÓDIGO'
        : 'NO LOCAL • DIGITE O CÓDIGO'
      : isMotoboy
      ? 'INDO PARA A COLETA'
      : 'MODO NAVEGAÇÃO • A CAMINHO';

  const statusBadgeColor =
    tripPhase === 'to_destination' || isCodeConfirmed
      ? 'bg-emerald-600 text-white border-emerald-400'
      : tripPhase === 'arrived_pickup'
      ? 'bg-blue-600 text-white border-blue-400'
      : 'bg-[#ff6a00] text-white border-[#ff8533]';

  // Altura flexível quando minimizado (mostra Coleta/Entrega completas sem cortar) e 55% / 88% nos expandidos
  const cardHeightStyle: React.CSSProperties =
    cardState === 'minimized'
      ? {}
      : cardState === 'medium'
      ? { height: '55%' }
      : { height: '88%' };

  return (
    /* Container termina 20px acima da barra inferior (BottomNav z-40) para nunca ficar atrás dela */
    <div className="fixed top-0 left-0 right-0 bottom-[calc(104px+env(safe-area-inset-bottom,0px))] sm:bottom-[calc(120px+env(safe-area-inset-bottom,0px))] z-50 bg-white text-slate-950 select-none overscroll-none">
      {/* 1. MAPA 100% LIVRE DO TOPO ATÉ EMBAIXO COM z-index: 0 E ROTAÇÃO AUTOMÁTICA SEGUINDO O CARRO */}
      <div
        className="absolute inset-0 z-0 overflow-hidden bg-slate-100 touch-none"
        style={{ touchAction: 'none' }}
      >
        <div
          ref={mapContainerRef}
          style={
            {
              transform: `rotate(${isFollowingCar ? -carHeading : 0}deg) scale(${isFollowingCar ? 1.42 : 1})`,
              transition: 'transform 0.65s linear',
              '--nav-counter-rot': `${isFollowingCar ? carHeading : 0}deg`,
              touchAction: 'none',
            } as React.CSSProperties
          }
          className="w-full h-full bg-white touch-none"
        />
      </div>

      {/* 2. SOMENTE PÍLULA BRANCA PEQUENA E TRANSPARENTE EM CIMA (some sozinha após 3s se não tiver nova manobra) */}
      {showManeuverPill && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-[90%] transition-opacity duration-300">
          <div className="bg-white/88 backdrop-blur-md text-slate-950 rounded-full px-4 py-2 shadow-lg border border-slate-200/90 flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
              {currentManeuver.modifier === 'right' ||
              currentManeuver.modifier === 'sharp right' ||
              currentManeuver.modifier === 'slight right' ? (
                <CornerUpRight className="w-3.5 h-3.5 stroke-[3]" />
              ) : currentManeuver.modifier === 'left' ||
                currentManeuver.modifier === 'sharp left' ||
                currentManeuver.modifier === 'slight left' ? (
                <CornerUpLeft className="w-3.5 h-3.5 stroke-[3]" />
              ) : (
                <ArrowUp className="w-3.5 h-3.5 stroke-[3]" />
              )}
            </div>
            <span className="font-heading font-black text-xs sm:text-sm whitespace-nowrap truncate">
              {currentManeuver.headline}
            </span>
          </div>
        </div>
      )}

      {/* 3. CARD DO MOTORISTA EMBAIXO (90px enquanto dirige, arrasta para cima para ver tudo) */}
      <div
        style={cardHeightStyle}
        className="absolute bottom-0 left-0 right-0 z-50 bg-white text-slate-950 rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.18)] border-t border-slate-200 flex flex-col transition-[height] duration-200 ease-out"
      >
        {cardState === 'minimized' ? (
          /* CARTÃO LIMPO MINIMIZADO: Cliente + VOCÊ RECEBE (líquido) + Coleta completa sem cortar + Entrega completa + Waze + Cancelar discreto + CHEGUEI verde */
          <div
            onTouchStart={handleCardTouchStart}
            onTouchEnd={handleCardTouchEnd}
            className="px-3.5 pt-2 pb-2.5 flex flex-col gap-2 bg-white rounded-t-3xl"
          >
            {/* Topo: Alça + Cancelar pequeno discreto no canto */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {isMotoboy ? (
                  <Bike className="w-3.5 h-3.5 text-[#ff6a00] shrink-0" />
                ) : (
                  <Navigation className="w-3.5 h-3.5 text-[#ff6a00] shrink-0" />
                )}
                <span className="text-[10px] font-mono font-black uppercase text-slate-600 truncate">
                  {statusText}
                </span>
              </div>

              <div
                onClick={() => setCardState('medium')}
                className="w-10 h-1 rounded-full bg-slate-300 cursor-pointer shrink-0"
                title="Arraste para cima para ver detalhes"
              />

              {tripPhase !== 'to_destination' && tripPhase !== 'completed' && onCancelRide ? (
                <button
                  type="button"
                  onClick={() => setIsCancelRideConfirmOpen(true)}
                  className="text-[11px] font-heading font-bold text-rose-600 hover:bg-rose-50 px-2 py-0.5 rounded-lg cursor-pointer shrink-0"
                >
                  Cancelar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setCardState('medium')}
                  className="text-[11px] font-heading font-bold text-slate-500 hover:text-slate-900 px-1.5 py-0.5 rounded-lg cursor-pointer shrink-0"
                >
                  Detalhes
                </button>
              )}
            </div>

            {/* Linha 1: Cliente + VOCÊ RECEBE (líquido 85%) */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setCardState('medium')}
                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
              >
                {effectiveRide.passengerAvatar ? (
                  <img
                    src={effectiveRide.passengerAvatar}
                    alt={effectiveRide.passengerName}
                    className="w-10 h-10 rounded-full object-cover border-2 border-emerald-500 shrink-0 shadow-xs"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-800 border-2 border-emerald-500 shrink-0 flex items-center justify-center font-heading font-black text-sm shadow-xs">
                    {(effectiveRide.passengerName || 'C').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block leading-none">
                    {personLabel}
                  </span>
                  <span className="font-heading font-black text-sm text-slate-950 block truncate">
                    {effectiveRide.passengerName}
                  </span>
                </div>
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {isCashPayment && (
                  <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 text-[10px] font-heading font-black px-2 py-0.5 rounded-md uppercase">
                    DINHEIRO
                  </span>
                )}
                <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-2.5 py-1 text-right">
                  <span className="text-[9px] font-mono font-black text-emerald-800 uppercase block leading-none">
                    VOCÊ RECEBE
                  </span>
                  <span className="font-heading font-black text-sm text-emerald-700 leading-tight">
                    {formatBRL(driverNetValue)}
                  </span>
                </div>
              </div>
            </div>

            {/* Endereços completos SEM CORTAR */}
            <div
              onClick={() => setCardState('medium')}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 space-y-1 cursor-pointer"
            >
              <p className="text-xs font-bold text-slate-900 whitespace-normal break-words leading-snug">
                <span className="text-emerald-700 uppercase font-mono text-[10px] font-black">{pickupLabel}: </span>
                {effectiveRide.pickup.address}
              </p>
              <p className="text-xs font-semibold text-slate-700 whitespace-normal break-words leading-snug border-t border-slate-200 pt-1">
                <span className="text-[#ff6a00] uppercase font-mono text-[10px] font-black">{destLabel}: </span>
                {effectiveRide.destination.address}
              </p>
            </div>

            {/* Ação principal verde (CHEGUEI / DIGITAR CÓDIGO / FINALIZAR) + ABRIR NO WAZE */}
            <div className="flex items-center gap-2">
              <a
                href={wazeNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-[46px] px-3 bg-sky-500 hover:bg-sky-400 active:scale-95 text-slate-950 rounded-xl font-heading font-black text-xs uppercase shadow-xs flex items-center justify-center gap-1.5 shrink-0"
              >
                <Navigation className="w-3.5 h-3.5 shrink-0" />
                <span>WAZE</span>
              </a>

              {tripPhase === 'to_pickup' ? (
                <button
                  type="button"
                  onClick={handleArrivedAtPickup}
                  className="flex-1 h-[46px] px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-xl font-heading font-black text-sm uppercase shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>CHEGUEI</span>
                </button>
              ) : tripPhase === 'arrived_pickup' ? (
                !isCodeConfirmed ? (
                  <button
                    type="button"
                    onClick={handleOpenCodeModal}
                    className="flex-1 h-[46px] px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-xl font-heading font-black text-xs sm:text-sm uppercase cursor-pointer flex items-center justify-center gap-1.5 shadow-md"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    <span>{isMotoboy ? 'DIGITAR CÓDIGO DE COLETA' : 'DIGITAR CÓDIGO'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartTripToDestination}
                    className="flex-1 h-[46px] px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-xl font-heading font-black text-sm uppercase shadow-md cursor-pointer flex items-center justify-center"
                  >
                    {isMotoboy ? 'IR PARA ENTREGA' : 'INICIAR'}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={handleFinishRide}
                  disabled={isSavingFinalization}
                  className="flex-1 h-[46px] px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white rounded-xl font-heading font-black text-sm uppercase shadow-md cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-75"
                >
                  {isSavingFinalization ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>SALVANDO...</span>
                    </>
                  ) : (
                    <span>FINALIZAR</span>
                  )}
                </button>
              )}
            </div>
          </div>
        ) : (
          /* ESTADOS EXPANDIDOS (55% ou 88% — só aparecem quando o motorista arrasta para cima) */
          <>
            {/* Alça + Cabeçalho Interno do Card Expandido */}
            <div
              onTouchStart={handleCardTouchStart}
              onTouchEnd={handleCardTouchEnd}
              className="px-3.5 pt-2 pb-2 flex flex-col items-center gap-1.5 border-b border-slate-200 bg-white rounded-t-3xl shrink-0"
            >
              <div
                onClick={() =>
                  setCardState((prev) => (prev === 'expanded' ? 'medium' : 'minimized'))
                }
                className="w-14 h-1.5 rounded-full bg-slate-300 cursor-pointer"
                title="Arraste para baixo para voltar a dirigir"
              />

              <div className="w-full flex items-center justify-between gap-2">
                <div
                  className={`px-2.5 py-1 rounded-xl border font-heading font-black text-[11px] sm:text-xs tracking-wider uppercase flex items-center gap-1.5 shadow-xs ${statusBadgeColor}`}
                >
                  <span className="w-2 h-2 rounded-full bg-white animate-ping shrink-0" />
                  <span className="truncate">{statusText}</span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={() => setCardState('minimized')}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-heading font-bold text-[11px] flex items-center gap-1 cursor-pointer border border-slate-300"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Minimizar</span>
                  </button>
                  {cardState !== 'expanded' && (
                    <button
                      type="button"
                      onClick={() => setCardState('expanded')}
                      className="px-2.5 py-1 rounded-lg bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-[11px] flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>EXPANDIR</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 sm:px-5 pt-3 space-y-3"
              style={{ paddingBottom: '180px' }}
            >
              {/* Controles rápidos de Navegação & Som dentro do Card Expandido */}
              <div className="flex items-center justify-between gap-2 bg-slate-100 border border-slate-200 rounded-2xl p-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  className={`px-3 py-1.5 rounded-xl font-heading font-black text-xs flex items-center gap-1.5 cursor-pointer border ${
                    isVoiceMuted
                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                      : 'bg-emerald-50 border-emerald-400 text-emerald-800'
                  }`}
                >
                  {isVoiceMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  <span>{isVoiceMuted ? 'Voz Desligada' : 'Voz Ligada'}</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleFollowCar}
                    className="px-2.5 py-1.5 rounded-xl bg-blue-600 text-white font-heading font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Seguir Carro</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCenterRoute}
                    className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-800 font-heading font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Route className="w-3.5 h-3.5" />
                    <span>Rota</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white font-heading font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Sair</span>
                  </button>
                </div>
              </div>
            <div className="flex items-center justify-between gap-2.5 bg-slate-50 border border-slate-200 rounded-2xl p-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  {effectiveRide.passengerAvatar ? (
                    <img
                      src={effectiveRide.passengerAvatar}
                      alt={effectiveRide.passengerName}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-[#ff6a00] shadow-md"
                    />
                  ) : (
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-amber-100 text-amber-900 border-2 border-[#ff6a00] shadow-md flex flex-col items-center justify-center font-heading font-black text-xl">
                      <span>{(effectiveRide.passengerName || 'P').charAt(0).toUpperCase()}</span>
                      <User className="w-4 h-4 opacity-70" />
                    </div>
                  )}
                  <span className="absolute -bottom-1 -right-1 bg-amber-400 text-slate-950 font-black text-[10px] px-1.5 rounded-full border border-slate-900">
                    ★ {(effectiveRide.passengerRating || 0).toFixed(1)}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">
                    {personLabel}
                  </span>
                  <h3 className="font-heading font-black text-sm sm:text-base text-slate-950 truncate">
                    {effectiveRide.passengerName}
                  </h3>
                  <p className="text-xs font-mono text-slate-600 truncate">
                    {effectiveRide.passengerPhone}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={`tel:+55${cleanPhone}`}
                  className="px-2.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-heading font-bold text-xs flex items-center gap-1 shadow-xs active:scale-95"
                  title={`Ligar para ${personLabel.toLowerCase()}`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Ligar</span>
                </a>
                <a
                  href={`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(
                    `Olá ${effectiveRide.passengerName}! Sou ${driver.name}, seu ${isMotoboy ? 'motoboy' : 'motorista'} RACE. Estou a caminho!`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-heading font-bold text-xs flex items-center gap-1 shadow-xs active:scale-95"
                  title="Conversar no WhatsApp"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>

            {/* Condutor / Veículo na chamada */}
            <div className="flex items-center gap-3 bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3">
              {effectiveDriverAvatar ? (
                <img
                  src={effectiveDriverAvatar}
                  alt={driver.name}
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-emerald-600 shadow-sm shrink-0"
                />
              ) : (
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-emerald-100 text-emerald-900 border-2 border-emerald-600 shadow-sm shrink-0 flex flex-col items-center justify-center font-heading font-black text-lg">
                  <span>{(driver.name || 'M').charAt(0).toUpperCase()}</span>
                  {isMotoboy ? <Bike className="w-4 h-4 opacity-70" /> : <User className="w-3.5 h-3.5 opacity-70" />}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-mono font-black text-emerald-700 uppercase block">
                  {isMotoboy ? 'Motoboy em Atendimento' : 'Motorista em Atendimento'}
                </span>
                <p className="font-heading font-black text-sm text-slate-950 truncate">
                  {driver.name}
                </p>
                <p className="text-xs font-mono font-bold text-slate-700 truncate">
                  {driver.vehicleModel || (isMotoboy ? 'Moto' : 'Veículo')} {driver.vehiclePlate ? `• Placa ${driver.vehiclePlate}` : ''}
                </p>
              </div>
            </div>

            {/* 2. Endereço completo de coleta/embarque e entrega/destino (sem cortar) */}
            <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 shadow-2xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono font-black text-emerald-700 uppercase block">
                      {isMotoboy ? 'Endereço de Coleta (completo)' : 'Embarque (completo)'}
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-slate-950 leading-snug whitespace-normal break-words">
                      {effectiveRide.pickup.address}
                    </p>
                  </div>
                </div>

                <a
                  href={wazeNavUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-heading font-black text-xs rounded-xl flex items-center gap-1 shrink-0 shadow-xs active:scale-95"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>ABRIR NO WAZE</span>
                </a>
              </div>

              <div className="border-t border-dashed border-slate-200" />

              <div className="flex items-start gap-2 min-w-0">
                <Flag className="w-4 h-4 text-[#ff6a00] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="text-[10px] font-mono font-black text-[#ff6a00] uppercase block">
                    {isMotoboy ? 'Endereço de Entrega (completo)' : 'Destino Final (completo)'}
                  </span>
                  <p className="text-xs sm:text-sm font-bold text-slate-950 leading-snug whitespace-normal break-words">
                    {effectiveRide.destination.address}
                  </p>
                </div>
              </div>
            </div>

            {/* Banner Grande de Dinheiro no Card Expandido */}
            {isCashPayment && (
              <div className="bg-emerald-600 text-white border-2 border-emerald-400 rounded-2xl p-3.5 text-center shadow-md space-y-0.5">
                <div className="font-heading font-black text-base sm:text-lg uppercase tracking-wider">
                  PAGAMENTO EM DINHEIRO • VOCÊ RECEBE: {formatBRL(driverNetValue)}
                </div>
                <div className="text-xs sm:text-sm font-bold text-emerald-50">
                  Confirme o recebimento em dinheiro no final da corrida
                </div>
              </div>
            )}

            {/* 4. VOCÊ RECEBE (líquido 85%), 5. Forma de pagamento, 6. Distância + tempo */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2 bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-black text-emerald-800 uppercase block">
                  VOCÊ RECEBE:
                </span>
                <span className="font-heading font-black text-lg text-emerald-700">
                  {formatBRL(driverNetValue)}
                </span>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">
                  Forma de Pagamento
                </span>
                <span className="font-heading font-black text-xs sm:text-sm text-slate-950 flex items-center gap-1.5 mt-0.5">
                  {effectiveRide.paymentMethod === 'credit_card' ? (
                    <CreditCard className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : isCashPayment ? (
                    <Wallet className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <QrCode className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span>{paymentLabel}</span>
                </span>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                <span className="text-[10px] font-mono font-bold text-slate-500 uppercase block">
                  Distância + Tempo
                </span>
                <span className="font-heading font-black text-xs sm:text-sm text-[#ff6a00] flex items-center gap-1.5 mt-0.5">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    {(distanceRemainingMeters / 1000).toFixed(1)} km • ~{minutesLeft} min
                  </span>
                </span>
              </div>
            </div>

            {/* BANNER DE CÓDIGO CONFIRMADO OU AVISO DE CÓDIGO NECESSÁRIO */}
            {isCodeConfirmed ? (
              <div className="bg-emerald-50 border-2 border-emerald-500 rounded-2xl p-3 flex items-center gap-2.5 shadow-xs">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <span className="font-heading font-black text-sm text-emerald-900 block">
                    {codeSuccessMessage || (isMotoboy ? 'Coleta confirmada!' : 'Passageiro confirmado!')}
                  </span>
                  <span className="text-xs font-bold text-emerald-700">
                    {isMotoboy
                      ? 'Código de coleta verificado. Siga para o endereço de entrega.'
                      : 'Código verificado. Você já pode seguir para o destino.'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-300 rounded-2xl p-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <KeyRound className="w-4 h-4 text-[#ff6a00] shrink-0" />
                  <span className="text-xs font-bold text-amber-950 leading-snug">
                    {isMotoboy
                      ? 'Peça o CÓDIGO DE COLETA (4 números) ao cliente ao chegar.'
                      : 'Confirme o código de 4 números do passageiro para iniciar.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCodeModal}
                  className="px-2.5 py-1.5 bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-[11px] rounded-xl shrink-0 cursor-pointer"
                >
                  Digitar Código
                </button>
              </div>
            )}

            {/* BOTÕES DE NAVEGAÇÃO NO WAZE E CONTATO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={wazeNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[52px] px-4 py-3 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-2xl font-heading font-black text-sm uppercase flex items-center justify-center gap-2 cursor-pointer shadow-md"
              >
                <Navigation className="w-5 h-5 shrink-0" />
                <span>ABRIR NO WAZE</span>
              </a>

              <a
                href={`tel:+55${cleanPhone}`}
                className="w-full min-h-[52px] px-4 py-3 bg-blue-700 hover:bg-blue-600 text-white rounded-2xl font-heading font-black text-sm uppercase flex items-center justify-center gap-2 shadow-md border border-blue-500"
              >
                <Phone className="w-5 h-5 shrink-0" />
                <span>{isMotoboy ? 'LIGAR PARA O CLIENTE' : 'LIGAR PARA O PASSAGEIRO'}</span>
              </a>
            </div>

            {/* AÇÕES PRINCIPAIS: VERDE (CHEGUEI / FINALIZAR) + CANCELAR PEQUENO DISCRETO */}
            <div
              className="relative z-[60] flex flex-col gap-3 w-full pt-1"
              style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 30px)' }}
            >
              {!isCodeConfirmed ? (
                <button
                  type="button"
                  onClick={() => {
                    if (tripPhase === 'to_pickup') {
                      handleArrivedAtPickup();
                    } else {
                      handleOpenCodeModal();
                    }
                  }}
                  style={{ width: '100%', minHeight: '56px' }}
                  className="w-full min-h-[56px] py-3.5 px-4 rounded-2xl font-heading font-black text-sm sm:text-base uppercase flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer active:scale-[0.99] border bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500"
                >
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    {tripPhase === 'to_pickup'
                      ? 'CHEGUEI'
                      : isMotoboy
                      ? 'DIGITAR CÓDIGO DE COLETA'
                      : 'DIGITAR CÓDIGO DO PASSAGEIRO'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinishRide}
                  disabled={isSavingFinalization}
                  style={{ width: '100%', minHeight: '56px' }}
                  className="w-full min-h-[56px] py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-heading font-black text-sm sm:text-base uppercase flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer active:scale-[0.99] border border-emerald-500 disabled:opacity-75"
                >
                  {isSavingFinalization ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                      <span>SALVANDO NO SUPABASE...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>{isMotoboy ? 'FINALIZAR ENTREGA' : 'FINALIZAR CORRIDA'}</span>
                    </>
                  )}
                </button>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                {onOpenSupport && (
                  <button
                    type="button"
                    onClick={onOpenSupport}
                    className="text-xs font-bold text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    Suporte 24h
                  </button>
                )}
                {tripPhase !== 'to_destination' && tripPhase !== 'completed' && onCancelRide && (
                  <button
                    type="button"
                    onClick={() => setIsCancelRideConfirmOpen(true)}
                    className="text-xs font-bold text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg cursor-pointer ml-auto"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </div>
          </div>
          </>
        )}
      </div>

      {/* ESCOLHA RÁPIDA DE NAVEGADOR EXTERNO: GOOGLE MAPS / WAZE */}
      {showExternalNavMenu && (
        <div className="fixed inset-0 z-[1050] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white text-slate-950 rounded-3xl border-2 border-[#ff6a00] p-5 shadow-2xl space-y-4">
            <div className="text-center space-y-1">
              <h3 className="font-heading font-black text-lg text-slate-950 uppercase">
                Abrir Navegação Externa
              </h3>
              <p className="text-xs text-slate-600 font-semibold line-clamp-2">
                {activeTargetAddress}
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <a
                href={externalNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowExternalNavMenu(false)}
                className="w-full min-h-[56px] py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl font-heading font-black text-base uppercase flex items-center justify-center gap-2 shadow-lg"
              >
                <ExternalLink className="w-5 h-5 shrink-0" />
                <span>ABRIR NO GOOGLE MAPS</span>
              </a>

              <a
                href={wazeNavUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setShowExternalNavMenu(false)}
                className="w-full min-h-[56px] py-3.5 px-4 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-2xl font-heading font-black text-base uppercase flex items-center justify-center gap-2 shadow-lg"
              >
                <Navigation className="w-5 h-5 shrink-0" />
                <span>ABRIR NO WAZE</span>
              </a>

              <button
                type="button"
                onClick={() => setShowExternalNavMenu(false)}
                className="w-full min-h-[48px] py-2.5 px-4 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-2xl font-heading font-bold text-sm uppercase cursor-pointer"
              >
                Voltar para o mapa do Race
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TELA DE CONFIRMAÇÃO DO CÓDIGO DE 4 NÚMEROS (SEM CANCELAR DUPLICADO) */}
      {isCodeModalOpen && (
        <div className="fixed inset-0 z-[1100] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-md bg-white text-slate-950 rounded-3xl border-2 border-[#ff6a00] p-5 sm:p-6 shadow-2xl space-y-4 my-auto relative">
            {onCancelRide && (
              <button
                type="button"
                onClick={() => setIsCancelRideConfirmOpen(true)}
                className="absolute top-3.5 right-3.5 text-xs font-bold text-rose-600 hover:bg-rose-50 px-2.5 py-1 rounded-lg cursor-pointer"
              >
                Cancelar
              </button>
            )}

            <div className="text-center space-y-1 pt-1">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center mx-auto">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <h3 className="font-heading font-black text-lg sm:text-xl text-slate-950 uppercase tracking-wide">
                {isMotoboy ? 'CÓDIGO DE COLETA' : 'DIGITE O CÓDIGO DO PASSAGEIRO'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                Peça o código de 4 números exibido na caixa amarela do celular de{' '}
                <strong>{effectiveRide.passengerName}</strong>
              </p>
            </div>

            {/* 4 CAIXINHAS NUMÉRICAS GRANDES */}
            <div className="flex items-center justify-center gap-3 py-1">
              {[0, 1, 2, 3].map((idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    codeInputRefs.current[idx] = el;
                  }}
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  autoComplete="one-time-code"
                  disabled={Boolean(lockedUntil && secondsLeftToUnlock > 0)}
                  value={codeDigits[idx]}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                  className={`w-16 h-20 text-center font-mono font-black text-4xl rounded-2xl border-2 focus:outline-none transition-all ${
                    lockedUntil && secondsLeftToUnlock > 0
                      ? 'bg-slate-200 border-slate-300 text-slate-400 cursor-not-allowed'
                      : codeError
                      ? 'bg-rose-50 border-red-500 text-red-700 focus:border-red-600'
                      : 'bg-slate-50 border-slate-300 text-slate-950 focus:border-blue-600 focus:bg-white'
                  }`}
                  aria-label={`Dígito ${idx + 1} do código`}
                />
              ))}
            </div>

            {/* TECLADO NUMÉRICO INTEGRADO */}
            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={Boolean(lockedUntil && secondsLeftToUnlock > 0)}
                  onClick={() => handleKeypadPress(digit)}
                  className="h-12 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 font-mono font-black text-xl text-slate-950 border border-slate-300 cursor-pointer disabled:opacity-40"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsCodeModalOpen(false)}
                className="h-12 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 font-heading font-bold text-xs text-slate-700 border border-slate-300 cursor-pointer"
              >
                Minimizar
              </button>
              <button
                type="button"
                disabled={Boolean(lockedUntil && secondsLeftToUnlock > 0)}
                onClick={() => handleKeypadPress('0')}
                className="h-12 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 font-mono font-black text-xl text-slate-950 border border-slate-300 cursor-pointer disabled:opacity-40"
              >
                0
              </button>
              <button
                type="button"
                disabled={Boolean(lockedUntil && secondsLeftToUnlock > 0)}
                onClick={handleKeypadBackspace}
                className="h-12 rounded-xl bg-slate-200 hover:bg-slate-300 active:scale-95 flex items-center justify-center text-slate-800 border border-slate-300 cursor-pointer disabled:opacity-40"
                title="Apagar dígito"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            {codeError && (
              <div className="bg-rose-50 border-2 border-red-400 rounded-2xl p-3 text-center space-y-1">
                <p className="text-xs sm:text-sm font-heading font-black text-red-700">
                  {codeError}
                </p>
                {lockedUntil && secondsLeftToUnlock > 0 && (
                  <p className="text-xs font-mono font-bold text-red-900">
                    Desbloqueia em {secondsLeftToUnlock}s
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={Boolean(lockedUntil && secondsLeftToUnlock > 0)}
              onClick={handleConfirmCode}
              style={{ width: '100%', minHeight: '56px' }}
              className={`w-full min-h-[56px] py-3.5 px-4 rounded-2xl font-heading font-black text-sm sm:text-base uppercase flex items-center justify-center gap-2 shadow-md transition-all ${
                lockedUntil && secondsLeftToUnlock > 0
                  ? 'bg-slate-300 text-slate-500 cursor-not-allowed border border-slate-300'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 cursor-pointer active:scale-[0.99]'
              }`}
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{isMotoboy ? 'CONFIRMAR COLETA' : 'CONFIRMAR CÓDIGO'}</span>
            </button>

            {cleanPhone && (
              <div className="text-center">
                <a
                  href={`tel:+55${cleanPhone}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:underline"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Ligar para {personLabel.toLowerCase()}</span>
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CONFIRMAÇÃO ANTES DE CANCELAR */}
      {isCancelRideConfirmOpen && (
        <div className="fixed inset-0 z-[1200] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white text-slate-950 rounded-3xl border border-slate-200 p-5 shadow-2xl space-y-4">
            <h4 className="font-heading font-black text-base text-slate-950">
              {isMotoboy ? 'Cancelar entrega?' : 'Cancelar corrida?'}
            </h4>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Tem certeza que deseja cancelar este atendimento agora?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsCancelRideConfirmOpen(false)}
                className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-heading font-bold text-xs cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsCancelRideConfirmOpen(false);
                  setIsCodeModalOpen(false);
                  if (onCancelRide) onCancelRide();
                  onClose();
                }}
                className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-heading font-black text-xs cursor-pointer"
              >
                Sim, cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* TELA FINAL DE RECEBIMENTO EM DINHEIRO PARA O MOTORISTA */}
      {showCashCollectionModal && (
        <div className="fixed inset-0 z-[1150] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white text-slate-950 rounded-3xl border-4 border-emerald-500 p-6 shadow-2xl space-y-5 text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 border-2 border-emerald-400 flex items-center justify-center mx-auto">
              <Wallet className="w-9 h-9" />
            </div>

            <div className="space-y-1.5">
              <span className="inline-block bg-emerald-600 text-white font-heading font-black text-xs px-3 py-1 rounded-full uppercase tracking-wider">
                PAGAMENTO EM DINHEIRO
              </span>
              <h3 className="font-heading font-black text-2xl sm:text-3xl text-slate-950">
                VOCÊ RECEBE: {formatBRL(driverNetValue)}
              </h3>
              <p className="text-sm text-slate-600 font-semibold">
                Confirme o recebimento em dinheiro ao concluir a corrida.
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex items-center justify-between text-sm">
              <span className="text-slate-600 font-bold">VOCÊ RECEBE:</span>
              <span className="font-heading font-black text-emerald-700 text-lg">
                {formatBRL(driverNetValue)}
              </span>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleConfirmCashFinish(true)}
                disabled={isSavingFinalization}
                style={{ width: '100%', minHeight: '56px' }}
                className="w-full min-h-[56px] py-3.5 px-5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white rounded-2xl font-heading font-black text-base sm:text-lg uppercase flex items-center justify-center gap-2 shadow-lg cursor-pointer border border-emerald-500 disabled:opacity-75"
              >
                {isSavingFinalization ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                    <span>SALVANDO NO SUPABASE...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-6 h-6 shrink-0" />
                    <span>Passageiro pagou</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleConfirmCashFinish(false)}
                disabled={isSavingFinalization}
                style={{ width: '100%', minHeight: '52px' }}
                className="w-full min-h-[52px] py-3 px-5 bg-rose-600 hover:bg-rose-500 active:scale-[0.99] text-white rounded-2xl font-heading font-black text-sm sm:text-base uppercase flex items-center justify-center gap-2 shadow-md cursor-pointer border border-rose-500 disabled:opacity-75"
              >
                {isSavingFinalization ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                    <span>SALVANDO NO SUPABASE...</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span>Passageiro NÃO pagou</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-600 font-semibold leading-snug pt-1">
                Se o passageiro NÃO pagar, a Race bloqueia novas corridas para ele até quitar via PIX Asaas e garante seu repasse (VOCÊ RECEBE: {formatBRL(driverNetValue)}) na sexta-feira mesmo assim!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE ERRO REAL DO SUPABASE NA FINALIZAÇÃO (SEM MENSAGEM GENÉRICA) */}
      {finalizationError && (
        <div className="fixed inset-0 z-[1200] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-950 text-white rounded-3xl border-2 border-red-500 p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-500 border border-red-500/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div className="text-left">
                <h3 className="font-heading font-black text-base sm:text-lg text-white">
                  ERRO AO SALVAR NO SUPABASE
                </h3>
                <p className="text-xs text-red-400 font-semibold">
                  A corrida NÃO foi finalizada porque o banco retornou erro
                </p>
              </div>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3.5 space-y-2 text-left font-mono text-xs">
              {finalizationError.code && (
                <div>
                  <span className="text-zinc-500 font-bold block text-[10px] uppercase">Código (code):</span>
                  <span className="text-amber-400 font-black">{finalizationError.code}</span>
                </div>
              )}
              {finalizationError.message && (
                <div>
                  <span className="text-zinc-500 font-bold block text-[10px] uppercase">Mensagem (message):</span>
                  <span className="text-red-300 font-semibold break-words">{finalizationError.message}</span>
                </div>
              )}
              {finalizationError.details && (
                <div>
                  <span className="text-zinc-500 font-bold block text-[10px] uppercase">Detalhes (details):</span>
                  <span className="text-zinc-300 break-words">{finalizationError.details}</span>
                </div>
              )}
              {finalizationError.hint && (
                <div>
                  <span className="text-zinc-500 font-bold block text-[10px] uppercase">Dica (hint):</span>
                  <span className="text-zinc-400">{finalizationError.hint}</span>
                </div>
              )}
              <div>
                <span className="text-zinc-500 font-bold block text-[10px] uppercase">Erro completo do Supabase (JSON):</span>
                <pre className="text-[10px] text-zinc-300 bg-black/80 p-2 rounded-lg overflow-x-auto max-h-36 whitespace-pre-wrap select-all border border-zinc-800">
                  {JSON.stringify(finalizationError.raw || finalizationError, null, 2)}
                </pre>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setFinalizationError(null);
                  handleFinishRide();
                }}
                disabled={isSavingFinalization}
                className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-heading font-black text-xs sm:text-sm rounded-xl cursor-pointer flex items-center justify-center gap-1.5 shadow"
              >
                {isSavingFinalization ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Tentar Novamente</span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setFinalizationError(null)}
                className="py-3 px-4 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold text-xs sm:text-sm rounded-xl cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
