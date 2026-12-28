import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Driver, LocationPoint, Ride } from '../types';
import { normalizeRideCategory } from '../supabase';
import { 
  ArrowLeft, 
  Crosshair, 
  CornerUpRight, 
  CornerUpLeft, 
  ArrowUp, 
  Route, 
  CheckCircle2, 
  Car,
  Bike,
  Volume2,
  VolumeX,
  Check,
  Phone,
  Loader2,
  User,
} from 'lucide-react';
import { 
  INDAIATUBA_CENTER_COORDS, 
  INDAIATUBA_BOUNDS, 
  INDAIATUBA_MIN_ZOOM, 
  INDAIATUBA_MAX_ZOOM 
} from '../config/indaiatuba';
import { 
  fetchRealStreetRoute, 
  calculateBearing, 
  StreetRouteResult, 
} from '../services/osrmRoutingService';
import {
  isAudioEnabled,
  toggleAudio,
  notifyDriverArrived,
  notifyDriverAccepted,
  notifyRideFinished,
  playChimeSound,
  cancelVoiceSpeech
} from '../services/audioNotificationService';
import { formatBRL, generateUniqueRideConfirmationCode } from '../services/pricingService';
import { calculateDistanceKm } from '../services/addressSearchService';
import { fetchUsuarioPhotoByIdentity, hydrateRidesWithUserPhotosSupabase } from '../supabase';
import { ShieldCheck } from 'lucide-react';

interface FullMapViewProps {
  onClose: () => void;
  pickup: LocationPoint | null;
  destination: LocationPoint | null;
  activeDriver: Driver | null;
  activeRide: Ride | null;
  onlineDrivers?: Driver[];
  driverPosition?: { lat: number; lng: number };
  onUpdateDriverPosition?: (pos: { lat: number; lng: number }) => void;
  onCompleteRide?: () => void;
  onReturnToHome?: () => void;
  onCancelRide?: () => void;
  currentUserAvatar?: string;
  currentUserName?: string;
}

const isValidRegionalCoord = (lat?: number | null, lng?: number | null): boolean => {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  return lat >= -24.5 && lat <= -21.5 && lng >= -48.5 && lng <= -45.5;
};

const isStaticPlaceholderCoord = (lat: number, lng: number): boolean => {
  return (
    (Math.abs(lat - -23.0842) < 0.00002 && Math.abs(lng - -47.2118) < 0.00002) ||
    (Math.abs(lat - -23.084087) < 0.00002 && Math.abs(lng - -47.212027) < 0.00002)
  );
};

const distancePointToRouteMeters = (
  lat: number,
  lng: number,
  coords: [number, number][]
): number => {
  if (!coords || coords.length === 0) return Infinity;
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * Math.cos((lat * Math.PI) / 180);

  if (coords.length === 1) {
    const dy = (coords[0][0] - lat) * metersPerDegLat;
    const dx = (coords[0][1] - lng) * metersPerDegLng;
    return Math.hypot(dx, dy);
  }

  let minDist = Infinity;
  for (let i = 0; i < coords.length - 1; i++) {
    const [aLat, aLng] = coords[i];
    const [bLat, bLng] = coords[i + 1];

    const ax = (aLng - lng) * metersPerDegLng;
    const ay = (aLat - lat) * metersPerDegLat;
    const bx = (bLng - lng) * metersPerDegLng;
    const by = (bLat - lat) * metersPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let projX = ax;
    let projY = ay;
    if (lenSq > 0) {
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
      projX = ax + t * dx;
      projY = ay + t * dy;
    }
    const dist = Math.hypot(projX, projY);
    if (dist < minDist) {
      minDist = dist;
    }
  }
  return minDist;
};

export const FullMapView: React.FC<FullMapViewProps> = ({
  onClose,
  pickup,
  destination,
  activeDriver,
  activeRide,
  onlineDrivers = [],
  driverPosition,
  onUpdateDriverPosition,
  onCompleteRide,
  onReturnToHome,
  onCancelRide,
  currentUserAvatar,
  currentUserName,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const driverMarkerRef = useRef<L.Marker | null>(null);
  const onlineMarkersRef = useRef<{ [key: string]: L.Marker }>({});
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);
  const fullPolylineRef = useRef<L.Polyline | null>(null);

  const rideStatus = activeRide?.status || 'pendente';
  const statusNorm = String(rideStatus || '').toLowerCase();
  const targetCatNorm = normalizeRideCategory(activeRide?.category);
  const searchingCategoryText =
    targetCatNorm === 'moto_entrega'
      ? 'Procurando motoboy entregas...'
      : targetCatNorm === 'confort'
      ? 'Procurando motorista confort...'
      : 'Procurando motorista econômico...';
  const matchingOnlineCount = onlineDrivers.filter(
    (d) => d.status === 'online' && normalizeRideCategory(d.category) === targetCatNorm
  ).length;
  const isDriverArrived = statusNorm === 'driver_arriving' || statusNorm === 'chegou_coleta';
  const isRideInProgress = statusNorm === 'in_progress' || statusNorm === 'em_andamento';
  const isRideFinished = statusNorm === 'completed' || statusNorm === 'finalizada';
  const hasDriverArrived = isDriverArrived;
  const isAccepted =
    statusNorm === 'accepted' ||
    statusNorm === 'aceita' ||
    statusNorm === 'driver_assigned' ||
    isDriverArrived ||
    isRideInProgress ||
    isRideFinished;
  const isSearching = !isAccepted;

  const lastFittedStageRef = useRef<'none' | 'searching' | 'to_pickup' | 'to_destination'>('none');
  const prevRealDriverPosRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);
  const lockedStageRoutesRef = useRef<{
    to_pickup?: { route: StreetRouteResult; targetKey: string; isPlaceholderOrigin: boolean };
    to_destination?: { route: StreetRouteResult; targetKey: string; isPlaceholderOrigin: boolean };
  }>({});
  const isFetchingRouteRef = useRef<{ [stage: string]: boolean }>({});
  const lastRouteFetchAtRef = useRef<number>(0);
  const hasRealGpsRef = useRef<boolean>(false);
  const currentMarkerLatLngRef = useRef<[number, number] | null>(null);
  const markerAnimRafRef = useRef<number | null>(null);
  const speedIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUpdateDriverPositionRef = useRef(onUpdateDriverPosition);
  onUpdateDriverPositionRef.current = onUpdateDriverPosition;

  const onlineDriversRef = useRef<Driver[]>(onlineDrivers);
  onlineDriversRef.current = onlineDrivers;
  const lastPickupHtmlRef = useRef<string>('');
  const lastDestHtmlRef = useRef<string>('');
  const lastDriverHtmlRef = useRef<string>('');
  const onlineMarkersHtmlRef = useRef<{ [key: string]: string }>({});
  const [fallbackConfirmationCode] = useState<string>(() => generateUniqueRideConfirmationCode());
  const displayConfirmationCode = activeRide?.confirmationCode || fallbackConfirmationCode;
  const [copiedRideCode, setCopiedRideCode] = useState(false);

  const handleCopyConfirmationCode = () => {
    navigator.clipboard?.writeText(displayConfirmationCode);
    setCopiedRideCode(true);
    setTimeout(() => setCopiedRideCode(false), 2500);
  };

  // Coordenadas padrão em Indaiatuba - SP
  const pLat = pickup?.lat ?? activeRide?.pickup?.lat ?? -23.0955;
  const pLng = pickup?.lng ?? activeRide?.pickup?.lng ?? -47.2250;
  const startCarLat = activeRide?.driver?.lat || activeDriver?.lat || -23.084087;
  const startCarLng = activeRide?.driver?.lng || activeDriver?.lng || -47.212027;

  // Driver details
  const effectiveDriver: Driver = activeRide?.driver || activeDriver || {
    id: '',
    name: 'Condutor RACE',
    avatar: '',
    phone: '',
    email: '',
    cpf: '',
    cnh: '',
    category: 'economica',
    vehicleModel: '',
    vehiclePlate: '',
    vehicleColor: '',
    vehicleYear: 2023,
    rating: 0,
    totalRides: 0,
    status: 'online',
    lat: startCarLat,
    lng: startCarLng,
    weeklyPlanActive: true,
    earningsToday: 0,
    earningsWeek: 0,
    cnhVerified: true,
    vehicleVerified: true,
    criminalRecordClear: true,
    registrationDate: '',
  };

  const [hydratedDriverAvatar, setHydratedDriverAvatar] = useState<string>(
    effectiveDriver.avatar || ''
  );
  const [hydratedDriverProfile, setHydratedDriverProfile] = useState<{
    name?: string;
    avatar?: string;
    vehicleModel?: string;
    vehiclePlate?: string;
    vehicleColor?: string;
    phone?: string;
  } | null>(null);
  const [driverImgError, setDriverImgError] = useState(false);

  useEffect(() => {
    setDriverImgError(false);
  }, [activeRide?.id, effectiveDriver.avatar, hydratedDriverAvatar]);

  useEffect(() => {
    const knownDriverPhoto = effectiveDriver.avatar || activeDriver?.avatar || '';
    if (knownDriverPhoto) setHydratedDriverAvatar(knownDriverPhoto);

    const dNameLower = String(effectiveDriver.name || '').trim().toLowerCase();
    const isGenericName =
      !dNameLower ||
      dNameLower === 'motorista' ||
      dNameLower === 'motorista race' ||
      dNameLower === 'condutor' ||
      dNameLower === 'condutor race' ||
      dNameLower === 'motoboy' ||
      dNameLower === 'motoboy entregas';
    const needsHydration =
      !knownDriverPhoto ||
      isGenericName ||
      !effectiveDriver.vehiclePlate ||
      !effectiveDriver.vehicleModel;

    if (!needsHydration) return;

    let cancelled = false;
    const loadMissingDriverPhoto = async () => {
      if (activeRide) {
        try {
          const [hydrated] = await hydrateRidesWithUserPhotosSupabase([activeRide]);
          if (!cancelled && hydrated?.driver) {
            if (hydrated.driver.avatar) setHydratedDriverAvatar(hydrated.driver.avatar);
            setHydratedDriverProfile({
              name: hydrated.driver.name,
              avatar: hydrated.driver.avatar,
              vehicleModel: hydrated.driver.vehicleModel,
              vehiclePlate: hydrated.driver.vehiclePlate,
              vehicleColor: hydrated.driver.vehicleColor,
              phone: hydrated.driver.phone,
            });
          }
        } catch {}
      }

      if (
        effectiveDriver.id ||
        effectiveDriver.email ||
        effectiveDriver.phone ||
        (!isGenericName && effectiveDriver.name)
      ) {
        try {
          const photo = await fetchUsuarioPhotoByIdentity({
            id: effectiveDriver.id,
            email: effectiveDriver.email,
            phone: effectiveDriver.phone,
            name: !isGenericName ? effectiveDriver.name : undefined,
          });
          if (!cancelled && photo) {
            if (photo.avatar) setHydratedDriverAvatar(photo.avatar);
            setHydratedDriverProfile((prev) => ({
              name: prev?.name || photo.name,
              avatar: prev?.avatar || photo.avatar,
              vehicleModel: prev?.vehicleModel || photo.vehicleModel,
              vehiclePlate: prev?.vehiclePlate || photo.vehiclePlate,
              vehicleColor: prev?.vehicleColor || photo.vehicleColor,
              phone: prev?.phone || photo.phone,
            }));
          }
        } catch {}
      }
    };

    loadMissingDriverPhoto();
    return () => {
      cancelled = true;
    };
  }, [
    activeRide?.id,
    effectiveDriver.id,
    effectiveDriver.email,
    effectiveDriver.phone,
    effectiveDriver.name,
    effectiveDriver.avatar,
    effectiveDriver.vehiclePlate,
    effectiveDriver.vehicleModel,
    activeDriver?.avatar,
  ]);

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
  const displayDriverName =
    (!isGenericDriverLabel(effectiveDriver.name) ? effectiveDriver.name : '') ||
    (!isGenericDriverLabel(hydratedDriverProfile?.name) ? hydratedDriverProfile?.name : '') ||
    effectiveDriver.name ||
    hydratedDriverProfile?.name ||
    'Condutor';
  const displayDriverModel = effectiveDriver.vehicleModel || hydratedDriverProfile?.vehicleModel || '';
  const displayDriverColor = effectiveDriver.vehicleColor || hydratedDriverProfile?.vehicleColor || '';
  const displayDriverPlate = effectiveDriver.vehiclePlate || hydratedDriverProfile?.vehiclePlate || '';
  const displayDriverPhone = effectiveDriver.phone || hydratedDriverProfile?.phone || '';
  const displayDriverAvatar = effectiveDriver.avatar || hydratedDriverAvatar || hydratedDriverProfile?.avatar || '';
  const displayDriverInitial = (displayDriverName.trim().charAt(0) || 'M').toUpperCase();

  // Rota travada por etapa (calculada uma vez ao aceitar e uma vez ao confirmar código; só recalcula se desviar > 150m)
  const [routeState, setRouteState] = useState<{
    stage: 'none' | 'to_pickup' | 'to_destination';
    route: StreetRouteResult;
  }>({
    stage: 'none',
    route: {
      coordinates: [],
      steps: [],
      totalDistanceMeters: 0,
      totalDurationSeconds: 0,
    },
  });

  const carPosRef = useRef<[number, number]>(
    isValidRegionalCoord(driverPosition?.lat, driverPosition?.lng)
      ? [driverPosition!.lat, driverPosition!.lng]
      : [startCarLat, startCarLng]
  );
  const carHeadingRef = useRef<number>(209);
  const speedKmhRef = useRef<number>(0);

  // Estados de distância e tempo reais para o cartão (atualizam sem redesenhar mapa nem rota)
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [distanceRemainingMeters, setDistanceRemainingMeters] = useState(0);

  // Estados de Áudio e Voz (Web Speech API + Chime Ding)
  const [audioEnabled, setAudioEnabledState] = useState(() => isAudioEnabled());
  const [audioToast, setAudioToast] = useState<string | null>(null);

  // Verifica se é Motoboy ou Motorista de Carro
  const isMotoboy =
    effectiveDriver.category === 'moto_entrega' ||
    activeRide?.category === 'moto_entrega';

  // Refs de controle para evitar repetições desnecessárias da voz
  const hasAnnouncedAcceptedRef = useRef(false);
  const hasAnnouncedArrivedRef = useRef(false);
  const hasAnnouncedFinishedRef = useRef(false);

  // Sincroniza estado do áudio com eventos globais
  useEffect(() => {
    const handleSync = (e: any) => {
      if (e?.detail?.enabled !== undefined) {
        setAudioEnabledState(e.detail.enabled);
      } else {
        setAudioEnabledState(isAudioEnabled());
      }
    };
    window.addEventListener('race_audio_toggle', handleSync);
    return () => window.removeEventListener('race_audio_toggle', handleSync);
  }, []);

  // Alterna o áudio (Ligar / Silenciar)
  const handleToggleAudio = () => {
    const next = toggleAudio();
    setAudioEnabledState(next);
    const msg = next ? '🔊 Áudio e Voz Ligados' : '🔇 Áudio Silenciado';
    setAudioToast(msg);
    setTimeout(() => setAudioToast(null), 2500);
    if (next) {
      playChimeSound();
    }
  };

  // Botão para testar o áudio manualmente
  const handleTestAudioArrival = () => {
    notifyDriverArrived(isMotoboy);
    setAudioToast(isMotoboy ? '🔊 "Seu motoboy chegou"' : '🔊 "Seu motorista chegou"');
    setTimeout(() => setAudioToast(null), 3000);
  };

  // 1. Áudio: SOMENTE depois que motorista/motoboy aceitar de verdade (status = aceita/accepted/em_andamento)
  useEffect(() => {
    if (isAccepted && !hasAnnouncedAcceptedRef.current) {
      hasAnnouncedAcceptedRef.current = true;
      notifyDriverAccepted(isMotoboy, effectiveDriver.name);
    }
  }, [isAccepted, isMotoboy, effectiveDriver.name]);

  // 2. Áudio Automático: Quando chegar no ponto de embarque (somente se já aceito)
  useEffect(() => {
    if (isAccepted && ((distanceRemainingMeters > 0 && distanceRemainingMeters <= 100) || hasDriverArrived) && !hasAnnouncedArrivedRef.current) {
      hasAnnouncedArrivedRef.current = true;
      notifyDriverArrived(isMotoboy);
    }
  }, [isAccepted, distanceRemainingMeters, hasDriverArrived, isMotoboy]);

  // 3. Áudio: Quando a corrida terminar
  useEffect(() => {
    if (isAccepted && isRideFinished && !hasAnnouncedFinishedRef.current) {
      hasAnnouncedFinishedRef.current = true;
      notifyRideFinished();
    }
  }, [isAccepted, isRideFinished]);

  // Helper imperativo para atualizar rotação e velocidade no DOM do marcador sem recriar ícone (zero blink)
  const syncDriverMarkerDom = (plateLabel: string) => {
    const el = driverMarkerRef.current?.getElement();
    if (!el) return;
    const rotEl = el.querySelector('[data-role="vehicle-rot"]') as HTMLElement | null;
    if (rotEl) {
      rotEl.style.transform = `rotate(${carHeadingRef.current}deg)`;
    }
    const badgeEl = el.querySelector('[data-role="speed-badge"]') as HTMLElement | null;
    if (badgeEl) {
      const spd = speedKmhRef.current;
      badgeEl.textContent = `${plateLabel}${spd > 5 ? ` • ${spd} km/h` : ''}`;
    }
  };

  // 1. ROTA TRAVADA POR ETAPA: calcula 1x ao aceitar (até coleta) e 1x ao confirmar código (até entrega);
  // só recalcula se o condutor sair mais de 150m da rota travada.
  useEffect(() => {
    if (!isAccepted || isRideFinished) {
      if (!isAccepted) {
        lockedStageRoutesRef.current = {};
      }
      return;
    }

    let active = true;
    const stage: 'to_pickup' | 'to_destination' = isRideInProgress ? 'to_destination' : 'to_pickup';
    const targetLat = isRideInProgress && destination?.lat ? destination.lat : pLat;
    const targetLng = isRideInProgress && destination?.lng ? destination.lng : pLng;
    const targetKey = `${Number(targetLat).toFixed(5)},${Number(targetLng).toFixed(5)}`;

    const candLat = isValidRegionalCoord(driverPosition?.lat, driverPosition?.lng)
      ? driverPosition!.lat
      : isValidRegionalCoord(activeRide?.driver?.lat, activeRide?.driver?.lng)
      ? activeRide!.driver!.lat
      : isRideInProgress
      ? pLat
      : startCarLat;
    const candLng = isValidRegionalCoord(driverPosition?.lat, driverPosition?.lng)
      ? driverPosition!.lng
      : isValidRegionalCoord(activeRide?.driver?.lat, activeRide?.driver?.lng)
      ? activeRide!.driver!.lng
      : isRideInProgress
      ? pLng
      : startCarLng;

    const originIsPlaceholder = isStaticPlaceholderCoord(candLat, candLng);
    const locked = lockedStageRoutesRef.current[stage];

    if (locked && locked.targetKey === targetKey) {
      // Garante que routeState reflita a rota travada ao trocar de etapa sem precisar refetch
      setRouteState((prev) =>
        prev.stage === stage && prev.route === locked.route
          ? prev
          : { stage, route: locked.route }
      );

      // Se a rota inicial usou coordenada placeholder e agora temos GPS real, ou se desviou > 150m da rota travada
      const realOriginArrived = locked.isPlaceholderOrigin && !originIsPlaceholder;
      const deviationMeters =
        !originIsPlaceholder && hasRealGpsRef.current
          ? distancePointToRouteMeters(candLat, candLng, locked.route.coordinates)
          : 0;
      const cooldownElapsed = Date.now() - lastRouteFetchAtRef.current > 10000;

      if (!realOriginArrived && !(deviationMeters > 150 && cooldownElapsed)) {
        return;
      }
    }

    if (isFetchingRouteRef.current[stage]) return;
    isFetchingRouteRef.current[stage] = true;
    lastRouteFetchAtRef.current = Date.now();

    fetchRealStreetRoute(candLat, candLng, targetLat, targetLng)
      .then((res) => {
        if (!active || res.coordinates.length === 0) return;
        lockedStageRoutesRef.current[stage] = {
          route: res,
          targetKey,
          isPlaceholderOrigin: originIsPlaceholder,
        };
        setRouteState({ stage, route: res });
      })
      .finally(() => {
        isFetchingRouteRef.current[stage] = false;
      });

    return () => {
      active = false;
    };
  }, [
    isAccepted,
    isRideInProgress,
    isRideFinished,
    driverPosition?.lat,
    driverPosition?.lng,
    activeRide?.driver?.lat,
    activeRide?.driver?.lng,
    startCarLat,
    startCarLng,
    pLat,
    pLng,
    destination?.lat,
    destination?.lng,
  ]);

  // 2. Inicializa Leaflet uma única vez sem recriar o mapa a cada atualização
  useEffect(() => {
    if (!mapContainerRef.current) return;

    let t1: ReturnType<typeof setTimeout> | null = null;
    let t2: ReturnType<typeof setTimeout> | null = null;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [-23.0903, -47.2180],
        zoom: 15,
        minZoom: INDAIATUBA_MIN_ZOOM,
        maxZoom: INDAIATUBA_MAX_ZOOM,
        maxBounds: INDAIATUBA_BOUNDS,
        maxBoundsViscosity: 0.5,
        dragging: true,
        scrollWheelZoom: true,
        touchZoom: true,
        doubleClickZoom: true,
        boxZoom: true,
        zoomControl: true,
      });

      // OpenStreetMap Oficial Claro - Ruas de Indaiatuba com nomes bem nítidos
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      map.zoomControl?.setPosition('topright');

      mapInstanceRef.current = map;

      // Invalida o tamanho imediatamente e em intervalos para garantir renderização perfeita
      map.invalidateSize();
      t1 = setTimeout(() => map.invalidateSize(), 150);
      t2 = setTimeout(() => map.invalidateSize(), 400);
    }

    return () => {
      if (t1) clearTimeout(t1);
      if (t2) clearTimeout(t2);
      if (markerAnimRafRef.current !== null) {
        cancelAnimationFrame(markerAnimRafRef.current);
        markerAnimRafRef.current = null;
      }
      if (speedIdleTimerRef.current) {
        clearTimeout(speedIdleTimerRef.current);
        speedIdleTimerRef.current = null;
      }
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      driverMarkerRef.current = null;
      pickupMarkerRef.current = null;
      destMarkerRef.current = null;
      routePolylineRef.current = null;
      fullPolylineRef.current = null;
      onlineMarkersRef.current = {};
      onlineMarkersHtmlRef.current = {};
      currentMarkerLatLngRef.current = null;
      lastFittedStageRef.current = 'none';
    };
  }, []);

  // 3. Rota Laranja #ff6a00: mantém rota travada na tela e só enquadra (fitBounds) 1x por etapa
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!isAccepted) {
      if (routePolylineRef.current) {
        routePolylineRef.current.remove();
        routePolylineRef.current = null;
      }
      if (fullPolylineRef.current) {
        fullPolylineRef.current.remove();
        fullPolylineRef.current = null;
      }
      if (lastFittedStageRef.current !== 'searching') {
        lastFittedStageRef.current = 'searching';
        const activeOnline = onlineDriversRef.current.filter((d) => d.status === 'online');
        if (activeOnline.length > 0) {
          const searchPoints: [number, number][] = [[pLat, pLng]];
          activeOnline.forEach((d) => {
            if (isValidRegionalCoord(d.lat, d.lng)) {
              searchPoints.push([d.lat, d.lng]);
            }
          });
          if (searchPoints.length > 1) {
            const bounds = L.latLngBounds(searchPoints);
            map.fitBounds(bounds, {
              paddingTopLeft: [45, 90],
              paddingBottomRight: [45, 220],
              maxZoom: 15,
              animate: true,
            });
          } else {
            map.setView([pLat, pLng], 15, { animate: true });
          }
        } else {
          map.setView([pLat, pLng], 15, { animate: true });
        }
      }
      return;
    }

    const expectedStage: 'to_pickup' | 'to_destination' = isRideInProgress ? 'to_destination' : 'to_pickup';
    if (routeState.stage !== expectedStage || routeState.route.coordinates.length === 0) {
      return;
    }

    if (routePolylineRef.current) {
      routePolylineRef.current.setLatLngs(routeState.route.coordinates);
    } else {
      routePolylineRef.current = L.polyline(routeState.route.coordinates, {
        color: '#ff6a00',
        weight: 7,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
    }

    if (fullPolylineRef.current) {
      fullPolylineRef.current.remove();
      fullPolylineRef.current = null;
    }

    // Enquadra o mapa SOMENTE na 1ª vez que a rota desta etapa aparece; depois mantém centro e zoom do usuário
    if (lastFittedStageRef.current !== expectedStage) {
      lastFittedStageRef.current = expectedStage;
      const boundsPoints: [number, number][] = [...routeState.route.coordinates];
      if (expectedStage === 'to_destination' && destination?.lat && destination?.lng) {
        boundsPoints.push([destination.lat, destination.lng]);
      } else {
        boundsPoints.push([pLat, pLng]);
      }
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, {
        paddingTopLeft: [45, 90],
        paddingBottomRight: [45, 210],
        animate: true,
      });
    }
  }, [isAccepted, isRideInProgress, routeState, pLat, pLng, destination?.lat, destination?.lng]);

  // 4. Marcador de Embarque (Pino de Localização estilo GPS, sem bolinhas)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const passengerHtml = `
      <div style="filter: drop-shadow(0 4px 6px rgba(0,0,0,0.35)); display: flex; flex-direction: column; align-items: center;">
        <svg width="32" height="40" viewBox="0 0 32 40" fill="none">
          <path d="M16 0C7.16 0 0 7.16 0 16C0 28 16 40 16 40C16 40 32 28 32 16C32 7.16 24.84 0 16 0Z" fill="#2563eb" stroke="#ffffff" stroke-width="2.5"/>
          <path d="M16 8C13.8 8 12 9.8 12 12C12 14.2 13.8 16 16 16C18.2 16 20 14.2 20 12C20 9.8 18.2 8 16 8ZM16 18C13 18 10 19.5 10 22.5V24H22V22.5C22 19.5 19 18 16 18Z" fill="#ffffff" />
        </svg>
        <div style="background: #0f172a; color: #ffffff; font-family: sans-serif; font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 9999px; border: 1.5px solid #ffffff; margin-top: -3px; box-shadow: 0 4px 6px rgba(0,0,0,0.3); white-space: nowrap;">
          ${isMotoboy ? 'Cliente (Coleta)' : 'Passageiro (Embarque)'}
        </div>
      </div>
    `;

    if (pickupMarkerRef.current) {
      const curr = pickupMarkerRef.current.getLatLng();
      if (Math.abs(curr.lat - pLat) > 1e-6 || Math.abs(curr.lng - pLng) > 1e-6) {
        pickupMarkerRef.current.setLatLng([pLat, pLng]);
      }
      if (lastPickupHtmlRef.current !== passengerHtml) {
        lastPickupHtmlRef.current = passengerHtml;
        pickupMarkerRef.current.setIcon(
          L.divIcon({
            className: 'passenger-pin-marker',
            html: passengerHtml,
            iconSize: [36, 44],
            iconAnchor: [18, 38],
          })
        );
      }
    } else {
      lastPickupHtmlRef.current = passengerHtml;
      pickupMarkerRef.current = L.marker([pLat, pLng], {
        icon: L.divIcon({
          className: 'passenger-pin-marker',
          html: passengerHtml,
          iconSize: [36, 44],
          iconAnchor: [18, 38],
        }),
      }).addTo(map);
    }

    // Marcador de Destino / Entrega (se informado)
    if (destination?.lat && destination?.lng) {
      const destHtml = `
        <div style="filter: drop-shadow(0 4px 6px rgba(0,0,0,0.35)); display: flex; flex-direction: column; align-items: center;">
          <div style="background: #ff6a00; color: #ffffff; font-family: sans-serif; font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 9999px; border: 2px solid #ffffff; box-shadow: 0 4px 6px rgba(0,0,0,0.3); white-space: nowrap;">
            ${isMotoboy ? '🏁 Entrega' : '🏁 Destino'}
          </div>
        </div>
      `;
      if (destMarkerRef.current) {
        const currDest = destMarkerRef.current.getLatLng();
        if (
          Math.abs(currDest.lat - destination.lat) > 1e-6 ||
          Math.abs(currDest.lng - destination.lng) > 1e-6
        ) {
          destMarkerRef.current.setLatLng([destination.lat, destination.lng]);
        }
        if (lastDestHtmlRef.current !== destHtml) {
          lastDestHtmlRef.current = destHtml;
          destMarkerRef.current.setIcon(
            L.divIcon({
              className: 'dest-pin-marker',
              html: destHtml,
              iconSize: [70, 26],
              iconAnchor: [35, 13],
            })
          );
        }
      } else {
        lastDestHtmlRef.current = destHtml;
        destMarkerRef.current = L.marker([destination.lat, destination.lng], {
          icon: L.divIcon({
            className: 'dest-pin-marker',
            html: destHtml,
            iconSize: [70, 26],
            iconAnchor: [35, 13],
          }),
        }).addTo(map);
      }
    }
  }, [pLat, pLng, destination?.lat, destination?.lng, isMotoboy]);

  // 5A. MODO PROCURANDO: Mostrar TODOS os motoristas online PARADOS, sem movimento e sem carro andando sozinho
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!isSearching) {
      // Ao aceitar, esconder todos os outros motoristas do mapa
      Object.keys(onlineMarkersRef.current).forEach((key) => {
        onlineMarkersRef.current[key].remove();
        delete onlineMarkersRef.current[key];
        delete onlineMarkersHtmlRef.current[key];
      });
      return;
    }

    const activeOnline = onlineDrivers.filter((d) => d.status === 'online');
    const keepKeys = new Set<string>();
    const placedPositions: [number, number][] = [];

    activeOnline.forEach((drv, idx) => {
      const key = drv.id || drv.email || `online-${idx}`;
      keepKeys.add(key);

      const isMoto = drv.category.includes('moto');
      let lat = typeof drv.lat === 'number' && drv.lat !== 0 ? drv.lat : -23.0842;
      let lng = typeof drv.lng === 'number' && drv.lng !== 0 ? drv.lng : -47.2118;

      // Só aplica micro-separação visual se outro motorista online estiver exatamente na mesma coordenada GPS
      const collisionCount = placedPositions.filter(
        ([pLat0, pLng0]) => Math.abs(pLat0 - lat) < 0.00005 && Math.abs(pLng0 - lng) < 0.00005
      ).length;
      if (collisionCount > 0) {
        lat += ((collisionCount % 3) - 1) * 0.00045;
        lng += (Math.floor(collisionCount / 3) + 1) * 0.00045;
      }
      placedPositions.push([lat, lng]);
      const pos: [number, number] = [lat, lng];

      const staticHtml = isMoto
        ? `
        <div style="display: flex; flex-direction: column; align-items: center;">
          <div style="width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; filter: drop-shadow(0 4px 6px rgba(0,0,0,0.4));">
            <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
              <rect x="22" y="3" width="4" height="9" rx="2" fill="#18181b" stroke="#ffffff" stroke-width="0.8" />
              <line x1="12" y1="12" x2="36" y2="12" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
              <path d="M21 14C21 13 22 12.5 24 12.5C26 12.5 27 13 27 14L28 20C28 21 26.5 22 24 22C21.5 22 20 21 20 20L21 14Z" fill="#ff6a00" stroke="#ffffff" stroke-width="1" />
              <circle cx="24" cy="25" r="5" fill="#18181b" stroke="#ffffff" stroke-width="1.2" />
              <rect x="21" y="29" width="6" height="8" rx="3" fill="#27272a" />
            </svg>
          </div>
          <div style="background: #09090b; color: #ff6a00; font-family: monospace; font-size: 9px; font-weight: 900; padding: 1px 6px; border-radius: 9999px; border: 1.5px solid #ffffff; white-space: nowrap;">
            ${drv.vehiclePlate || 'ONLINE'}
          </div>
        </div>`
        : `
        <div style="display: flex; flex-direction: column; align-items: center;">
          <div style="width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; filter: drop-shadow(0 4px 6px rgba(0,0,0,0.4));">
            <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
              <rect x="7" y="10" width="4" height="8" rx="2" fill="#18181b" />
              <rect x="37" y="10" width="4" height="8" rx="2" fill="#18181b" />
              <rect x="7" y="30" width="4" height="8" rx="2" fill="#18181b" />
              <rect x="37" y="30" width="4" height="8" rx="2" fill="#18181b" />
              <path d="M14 12C14 7 17 4 24 4C31 4 34 7 34 12V36C34 41 31 44 24 44C17 44 14 41 14 36V12Z" fill="#ff6a00" stroke="#ffffff" stroke-width="1.8" />
              <path d="M16 14C17 12 20 11 24 11C28 11 31 12 32 14L31 18H17L16 14Z" fill="#09090b" />
              <path d="M17 32H31L32 35C31 36.5 28 37 24 37C20 37 17 36.5 16 35L17 32Z" fill="#09090b" />
            </svg>
          </div>
          <div style="background: #09090b; color: #ff6a00; font-family: monospace; font-size: 9px; font-weight: 900; padding: 1px 6px; border-radius: 9999px; border: 1.5px solid #ffffff; white-space: nowrap;">
            ${drv.vehiclePlate || 'ONLINE'}
          </div>
        </div>`;

      if (onlineMarkersRef.current[key]) {
        onlineMarkersRef.current[key].setLatLng(pos);
        if (onlineMarkersHtmlRef.current[key] !== staticHtml) {
          onlineMarkersHtmlRef.current[key] = staticHtml;
          onlineMarkersRef.current[key].setIcon(
            L.divIcon({
              className: 'online-stationary-driver',
              html: staticHtml,
              iconSize: [44, 56],
              iconAnchor: [22, 22],
            })
          );
        }
      } else {
        onlineMarkersHtmlRef.current[key] = staticHtml;
        onlineMarkersRef.current[key] = L.marker(pos, {
          icon: L.divIcon({
            className: 'online-stationary-driver',
            html: staticHtml,
            iconSize: [44, 56],
            iconAnchor: [22, 22],
          }),
        }).addTo(map);
      }
    });

    Object.keys(onlineMarkersRef.current).forEach((key) => {
      if (!keepKeys.has(key)) {
        onlineMarkersRef.current[key].remove();
        delete onlineMarkersRef.current[key];
        delete onlineMarkersHtmlRef.current[key];
      }
    });
  }, [isSearching, onlineDrivers]);

  // 5B. MODO A CAMINHO: cria o pino do condutor UMA vez e NUNCA chama setIcon em movimento/polling (rotação e velocidade via DOM)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!isAccepted) {
      if (driverMarkerRef.current) {
        driverMarkerRef.current.remove();
        driverMarkerRef.current = null;
        lastDriverHtmlRef.current = '';
        currentMarkerLatLngRef.current = null;
      }
      return;
    }

    const plateLabel = effectiveDriver.vehiclePlate || (isMotoboy ? 'MOTO' : 'CARRO');
    const initialRot = carHeadingRef.current;
    const initialSpd = speedKmhRef.current;

    const vehicleHtml = isMotoboy
      ? `
      <div style="display: flex; flex-direction: column; align-items: center;">
        <div data-role="vehicle-rot" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; transform: rotate(${initialRot}deg); transition: transform 0.45s cubic-bezier(0.4, 0, 0.2, 1); filter: drop-shadow(0 6px 8px rgba(0,0,0,0.45));">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="22" y="3" width="4" height="9" rx="2" fill="#18181b" stroke="#ffffff" stroke-width="0.8" />
            <line x1="12" y1="12" x2="36" y2="12" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" />
            <rect x="10" y="10.5" width="4" height="3" rx="1.5" fill="#ff6a00" />
            <rect x="34" y="10.5" width="4" height="3" rx="1.5" fill="#ff6a00" />
            <circle cx="11" cy="8" r="1.5" fill="#ffffff" />
            <circle cx="37" cy="8" r="1.5" fill="#ffffff" />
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
        <div data-role="speed-badge" style="background: #09090b; color: #ff6a00; font-family: monospace; font-size: 10px; font-weight: 900; padding: 2px 7px; border-radius: 9999px; border: 1.5px solid #ffffff; margin-top: 2px; box-shadow: 0 4px 6px rgba(0,0,0,0.3); white-space: nowrap;">
          ${plateLabel}${initialSpd > 5 ? ` • ${initialSpd} km/h` : ''}
        </div>
      </div>
      `
      : `
      <div style="display: flex; flex-direction: column; align-items: center;">
        <div data-role="vehicle-rot" style="width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; transform: rotate(${initialRot}deg); transition: transform 0.45s cubic-bezier(0.4, 0, 0.2, 1); filter: drop-shadow(0 6px 8px rgba(0,0,0,0.45));">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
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
        <div data-role="speed-badge" style="background: #09090b; color: #ff6a00; font-family: monospace; font-size: 10px; font-weight: 900; padding: 2px 7px; border-radius: 9999px; border: 1.5px solid #ffffff; margin-top: 2px; box-shadow: 0 4px 6px rgba(0,0,0,0.3); white-space: nowrap;">
          ${plateLabel}${initialSpd > 5 ? ` • ${initialSpd} km/h` : ''}
        </div>
      </div>
      `;

    const iconKey = `${isMotoboy ? 'moto' : 'car'}:${plateLabel}`;
    if (!driverMarkerRef.current) {
      lastDriverHtmlRef.current = iconKey;
      const startPos = currentMarkerLatLngRef.current || carPosRef.current;
      currentMarkerLatLngRef.current = startPos;
      driverMarkerRef.current = L.marker(startPos, {
        icon: L.divIcon({
          className: 'driver-real-car-icon',
          html: vehicleHtml,
          iconSize: [48, 62],
          iconAnchor: [24, 24],
        }),
      }).addTo(map);
      syncDriverMarkerDom(plateLabel);
    } else if (lastDriverHtmlRef.current !== iconKey) {
      lastDriverHtmlRef.current = iconKey;
      driverMarkerRef.current.setIcon(
        L.divIcon({
          className: 'driver-real-car-icon',
          html: vehicleHtml,
          iconSize: [48, 62],
          iconAnchor: [24, 24],
        })
      );
      syncDriverMarkerDom(plateLabel);
    }
  }, [isAccepted, isMotoboy, effectiveDriver.vehiclePlate]);

  // 6. Sincronização GPS real com filtro de ruído/saltos impossíveis + movimento suave do pino (sem redesenhar mapa/rota)
  useEffect(() => {
    const plateLabel = effectiveDriver.vehiclePlate || (isMotoboy ? 'MOTO' : 'CARRO');

    if (!isAccepted) {
      hasRealGpsRef.current = false;
      speedKmhRef.current = 0;
      prevRealDriverPosRef.current = null;
      currentMarkerLatLngRef.current = null;
      if (markerAnimRafRef.current !== null) {
        cancelAnimationFrame(markerAnimRafRef.current);
        markerAnimRafRef.current = null;
      }
      if (speedIdleTimerRef.current) {
        clearTimeout(speedIdleTimerRef.current);
        speedIdleTimerRef.current = null;
      }
      return;
    }

    const posAcc = (driverPosition as { accuracy?: number } | undefined)?.accuracy;
    const hasValidDriverPos =
      isValidRegionalCoord(driverPosition?.lat, driverPosition?.lng) &&
      (typeof posAcc !== 'number' || posAcc <= 120);
    const hasValidRideDriver = isValidRegionalCoord(
      activeRide?.driver?.lat,
      activeRide?.driver?.lng
    );

    const rawLat = hasValidDriverPos
      ? driverPosition!.lat
      : hasValidRideDriver
      ? activeRide!.driver!.lat
      : startCarLat;
    const rawLng = hasValidDriverPos
      ? driverPosition!.lng
      : hasValidRideDriver
      ? activeRide!.driver!.lng
      : startCarLng;

    if (!isValidRegionalCoord(rawLat, rawLng)) {
      return;
    }

    const isPlaceholder = isStaticPlaceholderCoord(rawLat, rawLng);
    if (isPlaceholder && hasRealGpsRef.current) {
      return;
    }

    const now = Date.now();
    const prev = prevRealDriverPosRef.current;

    if (prev && !isPlaceholder) {
      const movedKm = calculateDistanceKm(prev.lat, prev.lng, rawLat, rawLng);
      const dtMs = Math.max(now - prev.ts, 0);
      const dtSec = dtMs / 1000;

      // Ignora salto impossível de GPS (ex.: > 600m em menos de 12s ou velocidade > 180 km/h)
      if (movedKm > 0.0001) {
        const impliedKmh = dtSec >= 1 ? movedKm / (dtSec / 3600) : Infinity;
        if ((dtSec < 12 && movedKm > 0.6) || (dtSec >= 1 && impliedKmh > 180)) {
          return;
        }
      }

      if (movedKm > 0.005) {
        carHeadingRef.current = calculateBearing(prev.lat, prev.lng, rawLat, rawLng);
        const dtHours = dtMs / 3600000;
        if (dtHours > 0 && dtHours < 0.05) {
          const calcSpeed = Math.round(movedKm / dtHours);
          speedKmhRef.current = !isRideFinished && !isDriverArrived && calcSpeed > 5 && calcSpeed <= 160 ? calcSpeed : 0;
        } else {
          speedKmhRef.current = 0;
        }
        prevRealDriverPosRef.current = { lat: rawLat, lng: rawLng, ts: now };

        if (speedIdleTimerRef.current) clearTimeout(speedIdleTimerRef.current);
        if (speedKmhRef.current > 5) {
          speedIdleTimerRef.current = setTimeout(() => {
            speedKmhRef.current = 0;
            syncDriverMarkerDom(plateLabel);
          }, 8000);
        }
      }
    } else if (!prev) {
      prevRealDriverPosRef.current = { lat: rawLat, lng: rawLng, ts: now };
      speedKmhRef.current = 0;
    }

    if (!isPlaceholder) {
      hasRealGpsRef.current = true;
    }

    carPosRef.current = [rawLat, rawLng];

    if (
      !isPlaceholder &&
      onUpdateDriverPositionRef.current &&
      (driverPosition?.lat !== rawLat || driverPosition?.lng !== rawLng)
    ) {
      onUpdateDriverPositionRef.current({ lat: rawLat, lng: rawLng });
    }

    // Movimento suave do pino no mapa (requestAnimationFrame) sem apagar pino nem rota
    if (driverMarkerRef.current) {
      const marker = driverMarkerRef.current;
      const fromPos: [number, number] = currentMarkerLatLngRef.current || [
        marker.getLatLng().lat,
        marker.getLatLng().lng,
      ];
      const latDiff = rawLat - fromPos[0];
      const lngDiff = rawLng - fromPos[1];
      const approxMeters = calculateDistanceKm(fromPos[0], fromPos[1], rawLat, rawLng) * 1000;

      if (approxMeters >= 2) {
        if (markerAnimRafRef.current !== null) {
          cancelAnimationFrame(markerAnimRafRef.current);
          markerAnimRafRef.current = null;
        }
        const durationMs = 700;
        const animStart = performance.now();
        const step = (frameNow: number) => {
          const progress = Math.min(1, (frameNow - animStart) / durationMs);
          const eased = 1 - Math.pow(1 - progress, 3);
          const interpLat = fromPos[0] + latDiff * eased;
          const interpLng = fromPos[1] + lngDiff * eased;
          currentMarkerLatLngRef.current = [interpLat, interpLng];
          driverMarkerRef.current?.setLatLng([interpLat, interpLng]);
          if (progress < 1) {
            markerAnimRafRef.current = requestAnimationFrame(step);
          } else {
            markerAnimRafRef.current = null;
            currentMarkerLatLngRef.current = [rawLat, rawLng];
          }
        };
        markerAnimRafRef.current = requestAnimationFrame(step);
      } else {
        currentMarkerLatLngRef.current = [rawLat, rawLng];
      }
      syncDriverMarkerDom(plateLabel);
    } else {
      currentMarkerLatLngRef.current = [rawLat, rawLng];
    }

    if (isRideFinished || isDriverArrived) {
      speedKmhRef.current = 0;
      syncDriverMarkerDom(plateLabel);
      setDistanceRemainingMeters((prevDist) => (prevDist === 0 ? prevDist : 0));
      setSecondsRemaining((prevSec) => (prevSec === 0 ? prevSec : 0));
      return;
    }

    const targetLat = isRideInProgress && destination?.lat ? destination.lat : pLat;
    const targetLng = isRideInProgress && destination?.lng ? destination.lng : pLng;
    const distKm = calculateDistanceKm(rawLat, rawLng, targetLat, targetLng);
    const nextMeters = Math.round(distKm * 1000);
    const nextSeconds = Math.max(60, Math.round((distKm / 28) * 3600));
    setDistanceRemainingMeters((prevDist) => (prevDist === nextMeters ? prevDist : nextMeters));
    setSecondsRemaining((prevSec) => (prevSec === nextSeconds ? prevSec : nextSeconds));
  }, [
    isAccepted,
    isDriverArrived,
    isRideInProgress,
    isRideFinished,
    isMotoboy,
    effectiveDriver.vehiclePlate,
    driverPosition?.lat,
    driverPosition?.lng,
    activeRide?.driver?.lat,
    activeRide?.driver?.lng,
    startCarLat,
    startCarLng,
    pLat,
    pLng,
    destination?.lat,
    destination?.lng,
  ]);

  // Cálculo da instrução superior real conforme fase da entrega/corrida
  const currentStep = (() => {
    if (isRideFinished) {
      return {
        instruction: isMotoboy ? 'Entrega finalizada!' : 'Corrida finalizada!',
        street: `Valor total: ${formatBRL(activeRide?.price || 0)}`,
        modifier: 'arrive',
      };
    }
    if (isRideInProgress) {
      return {
        instruction: isMotoboy
          ? 'Coleta confirmada • A caminho da entrega'
          : 'Em viagem para o destino',
        street: destination?.address || (isMotoboy ? 'Endereço de entrega' : 'Endereço de destino'),
        modifier: 'straight',
      };
    }
    if (hasDriverArrived) {
      return {
        instruction: isMotoboy ? 'Motoboy chegou na coleta!' : 'Motorista chegou ao embarque!',
        street: pickup?.address || (isMotoboy ? 'Passe o código de coleta' : 'Aguardando no local'),
        modifier: 'arrive',
      };
    }
    return {
      instruction: isMotoboy ? 'Motoboy Entregas aceitou!' : 'Motorista aceitou!',
      street: `${displayDriverName}${displayDriverPlate ? ` • ${displayDriverPlate}` : ''}`,
      modifier: 'straight',
    };
  })();

  const minutesLeft = Math.max(Math.ceil(secondsRemaining / 60), 0);
  const distanceKmFormatted = (distanceRemainingMeters / 1000).toFixed(1);

  // Ver corrida completa (origem + destino, somente ao clicar no botão)
  const handleViewFullRoute = () => {
    if (!mapInstanceRef.current) return;
    const coords = routeState.route.coordinates;
    const points: [number, number][] = [...coords, [pLat, pLng]];
    if (destination?.lat && destination?.lng) {
      points.push([destination.lat, destination.lng]);
    }
    const bounds = L.latLngBounds(points);
    mapInstanceRef.current.fitBounds(bounds, {
      paddingTopLeft: [45, 90],
      paddingBottomRight: [45, 190],
      animate: true,
    });

    if (coords.length > 0) {
      if (fullPolylineRef.current) {
        fullPolylineRef.current.setLatLngs(coords);
      } else {
        fullPolylineRef.current = L.polyline(coords, {
          color: '#ff6a00',
          weight: 6,
          dashArray: '8, 8',
          opacity: 0.85,
        }).addTo(mapInstanceRef.current);
      }
    }
  };

  // Centralizar no motorista (somente ao clicar no botão)
  const handleCenterOnCar = () => {
    if (!mapInstanceRef.current) return;
    const target = currentMarkerLatLngRef.current || carPosRef.current;
    mapInstanceRef.current.setView(target, 16, { animate: true });
  };

  return (
    <div
      className="fixed inset-0 z-[200] bg-white text-slate-900 flex flex-col w-screen h-screen overflow-hidden select-none touch-none overscroll-none"
      style={{ touchAction: 'none' }}
    >
      {/* 1. HUD SUPERIOR: JANELINHA FINA LARGURA TOTAL ENQUANTO PROCURA vs MANOBRA GPS QUANDO ACEITO */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-[900] pointer-events-none">
        {isSearching ? (
          <div className="pointer-events-auto w-full bg-white/95 backdrop-blur-md border-2 border-[#ff6a00] text-slate-900 rounded-2xl px-2.5 py-1.5 shadow-lg flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                cancelVoiceSpeech();
                onClose();
              }}
              className="bg-[#ff6a00] hover:bg-[#e05e00] active:scale-95 text-white font-heading font-black text-[11px] sm:text-xs py-1.5 px-2.5 rounded-xl shadow flex items-center gap-1 transition-all cursor-pointer shrink-0 border border-[#ff8533]"
            >
              <ArrowLeft className="w-3.5 h-3.5 stroke-[3]" />
              <span>VOLTAR</span>
            </button>

            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <Loader2 className="w-4 h-4 text-[#ff6a00] animate-spin stroke-[2.75] shrink-0" />
              <span className="font-heading font-black text-[11px] sm:text-sm text-slate-950 leading-tight truncate">
                🔍 {searchingCategoryText} {matchingOnlineCount} online
              </span>
            </div>

            {onCancelRide && (
              <button
                type="button"
                onClick={onCancelRide}
                className="text-[11px] font-bold text-slate-500 hover:text-red-600 px-2 py-1 rounded-lg border border-slate-300 hover:border-red-300 transition-colors cursor-pointer shrink-0"
              >
                Cancelar
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 w-full">
            <button
              type="button"
              onClick={() => {
                onClose();
              }}
              className="pointer-events-auto bg-[#ff6a00] hover:bg-[#e05e00] active:scale-95 text-white font-heading font-black text-xs py-2 px-3 rounded-xl shadow-lg flex items-center gap-1 transition-all cursor-pointer shrink-0 border border-[#ff8533]"
            >
              <ArrowLeft className="w-4 h-4 stroke-[3]" />
              <span>VOLTAR</span>
            </button>

            <div className="pointer-events-none flex-1 bg-white/95 backdrop-blur-md border border-slate-200 text-slate-900 rounded-xl px-3 py-1.5 shadow-md flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#ff6a00] text-white flex items-center justify-center shrink-0">
                {currentStep.modifier === 'right' ? (
                  <CornerUpRight className="w-4 h-4 stroke-[3]" />
                ) : currentStep.modifier === 'left' ? (
                  <CornerUpLeft className="w-4 h-4 stroke-[3]" />
                ) : (
                  <ArrowUp className="w-4 h-4 stroke-[3]" />
                )}
              </div>
              <div className="overflow-hidden min-w-0 flex-1">
                <h3 className="font-heading font-black text-xs text-slate-900 truncate">
                  {currentStep.instruction}
                </h3>
                <p className="text-[10px] text-slate-500 font-medium truncate">
                  {currentStep.street}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* TOAST DE FEEDBACK DE ÁUDIO */}
      {audioToast && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-[910] bg-slate-950/90 backdrop-blur-md text-white font-heading font-black text-xs sm:text-sm px-4 py-2 rounded-full shadow-2xl border border-[#ff6a00] flex items-center gap-2 animate-bounce">
          <span>{audioToast}</span>
        </div>
      )}

      {/* BOTÕES RÁPIDOS LATERAIS (abaixo do zoomControl top-14) */}
      <div className="absolute top-36 right-2.5 z-[900] flex flex-col gap-2 pointer-events-none">
        <button
          type="button"
          onClick={handleToggleAudio}
          className={`pointer-events-auto w-9 h-9 border active:scale-95 rounded-xl shadow-lg flex items-center justify-center transition-all cursor-pointer ${
            audioEnabled
              ? 'bg-[#ff6a00] text-white border-[#ff8533] hover:bg-[#e05e00]'
              : 'bg-white text-slate-400 border-slate-300 hover:text-slate-600 hover:bg-slate-50'
          }`}
          title={audioEnabled ? 'Áudio ATIVADO (clique para mutar)' : 'Áudio MUTADO (clique para ativar som)'}
        >
          {audioEnabled ? <Volume2 className="w-4 h-4 stroke-[2.5]" /> : <VolumeX className="w-4 h-4 stroke-[2.5]" />}
        </button>

        {isAccepted && (
          <>
            <button
              type="button"
              onClick={handleCenterOnCar}
              className="pointer-events-auto w-9 h-9 bg-white hover:bg-slate-50 border border-slate-300 active:scale-95 text-[#ff6a00] rounded-xl shadow-lg flex items-center justify-center transition-all cursor-pointer"
              title="Centralizar no motorista"
            >
              <Crosshair className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleViewFullRoute}
              className="pointer-events-auto w-9 h-9 bg-white hover:bg-slate-50 border border-slate-300 active:scale-95 text-slate-800 hover:text-[#ff6a00] rounded-xl shadow-lg flex items-center justify-center transition-all cursor-pointer"
              title="Ver percurso inteiro no mapa"
            >
              <Route className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* MAPA FULLSCREEN LEAFLET LIMPO */}
      <div
        ref={mapContainerRef}
        className="w-full h-full flex-1 z-0 bg-white touch-none [&_.leaflet-top]:!top-14"
        style={{ width: '100vw', height: '100vh', background: '#ffffff', touchAction: 'none' }}
      />

      {/* 3. CARD EMBAIXO SOMENTE DEPOIS QUE O MOTORISTA / MOTOBOY ACEITAR */}
      {!isSearching && (
        <div className="fixed bottom-4 left-3 right-3 max-w-md mx-auto z-[900] pointer-events-none">
          {isRideFinished ? (
            <div className="pointer-events-auto bg-zinc-950 border-2 border-emerald-500 text-white rounded-3xl p-4 shadow-[0_12px_40px_rgba(0,0,0,0.45)] space-y-3.5">
              <div className="flex items-center gap-3 border-b border-zinc-800 pb-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-heading font-black text-base text-emerald-400 uppercase tracking-wide">
                    {isMotoboy ? 'ENTREGA FINALIZADA' : 'CORRIDA FINALIZADA'}
                  </h3>
                  <p className="text-[11px] text-zinc-400 font-semibold">
                    {isMotoboy
                      ? 'Sua entrega foi concluída com sucesso!'
                      : 'Sua viagem foi concluída com sucesso!'}
                  </p>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-3 space-y-2 text-xs">
                <div>
                  <span className="text-[10px] font-mono font-bold text-zinc-400 uppercase block">
                    {isMotoboy ? 'Endereço de entrega' : 'Destino final'}
                  </span>
                  <p className="text-white font-semibold break-words mt-0.5">
                    {activeRide?.destination?.address || destination?.address || 'Endereço informado'}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
                  <span className="text-xs font-bold text-zinc-400 uppercase">Valor pago</span>
                  <span className="font-heading font-black text-lg text-emerald-400">
                    {formatBRL(activeRide?.price || 0)}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2.5 bg-zinc-900/70 border border-zinc-800 rounded-2xl p-2.5">
                {displayDriverAvatar && !driverImgError ? (
                  <img
                    src={displayDriverAvatar}
                    alt={displayDriverName}
                    onError={() => setDriverImgError(true)}
                    className="w-11 h-11 rounded-full object-cover border-2 border-emerald-500 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-[#ff6a00] text-white border-2 border-white/25 shrink-0 flex items-center justify-center font-heading font-black text-base">
                    {displayDriverInitial}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <h4 className="font-heading font-black text-sm text-white truncate">
                    {displayDriverName}
                  </h4>
                  <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-zinc-300">
                    <span className="font-semibold">
                      {isMotoboy ? 'Moto' : 'Carro'}
                      {displayDriverModel ? ` • ${displayDriverModel}` : ''}
                      {displayDriverColor ? ` • ${displayDriverColor}` : ''}
                    </span>
                    {displayDriverPlate && (
                      <span className="font-mono font-black text-[11px] bg-white text-slate-950 px-2 py-0.5 rounded border border-slate-300 whitespace-nowrap select-text">
                        {displayDriverPlate}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (onReturnToHome) {
                      onReturnToHome();
                    } else if (onCompleteRide) {
                      onCompleteRide();
                    }
                    onClose();
                  }}
                  className="pointer-events-auto w-full py-3 px-4 bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.99] text-white font-heading font-black text-xs sm:text-sm rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5 uppercase tracking-wide"
                >
                  <span>VOLTAR PARA O INÍCIO</span>
                </button>
                {onCompleteRide && (
                  <button
                    type="button"
                    onClick={() => {
                      onCompleteRide();
                      onClose();
                    }}
                    className="pointer-events-auto w-full py-1.5 px-3 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 font-bold text-[11px] rounded-lg cursor-pointer transition-colors"
                  >
                    Avaliar {isMotoboy ? 'motoboy' : 'motorista'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="pointer-events-auto bg-white/95 backdrop-blur-xl border-2 border-[#ff6a00] text-slate-900 rounded-2xl p-3 shadow-[0_8px_30px_rgba(0,0,0,0.22)] space-y-2.5">
              {/* Cabeçalho de status + Cancelar pequeno e discreto no canto */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isMotoboy ? (
                    <Bike className="w-4 h-4 text-[#ff6a00] shrink-0" />
                  ) : (
                    <Car className="w-4 h-4 text-[#ff6a00] shrink-0" />
                  )}
                  <span className={`text-[11px] font-heading font-black uppercase truncate ${isDriverArrived ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {isRideInProgress
                      ? isMotoboy
                        ? 'COLETA CONFIRMADA • EM ENTREGA'
                        : 'EM VIAGEM PARA DESTINO'
                      : isDriverArrived
                      ? isMotoboy
                        ? 'MOTOBOY CHEGOU NA COLETA'
                        : 'MOTORISTA CHEGOU NO EMBARQUE'
                      : isMotoboy
                      ? 'MOTOBOY ENTREGAS ACEITOU'
                      : 'MOTORISTA ACEITOU'}
                  </span>
                </div>

                {onCancelRide && !isRideInProgress && (
                  <button
                    type="button"
                    onClick={onCancelRide}
                    className="pointer-events-auto text-[11px] font-bold text-slate-500 hover:text-red-600 px-2 py-0.5 rounded-lg border border-slate-300 hover:border-red-300 transition-colors cursor-pointer shrink-0"
                  >
                    Cancelar
                  </button>
                )}
              </div>

            {/* Código de 4 dígitos (destacado quando chegou na coleta; oculto após confirmar coleta/finalizar) */}
            {!isRideInProgress && !isRideFinished && (
              <div className={`bg-amber-300 rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 shadow-xs ${isDriverArrived ? 'border-2 border-slate-950 ring-2 ring-amber-400 animate-pulse' : 'border border-amber-500'}`}>
                <div className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-slate-950 shrink-0" />
                  <div className="leading-tight">
                    <span className="text-[10px] font-heading font-black text-slate-900 uppercase block">
                      {isMotoboy ? 'CÓDIGO DE COLETA' : 'Código para iniciar corrida'}
                    </span>
                    <span className="font-mono font-black text-xl text-slate-950 tracking-[0.2em] select-text">
                      {displayConfirmationCode}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyConfirmationCode}
                  className="pointer-events-auto px-2.5 py-1 bg-slate-950 hover:bg-slate-800 active:scale-95 text-white font-heading font-black text-[11px] rounded-lg cursor-pointer shrink-0 flex items-center gap-1"
                >
                  {copiedRideCode ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <span>Copiar</span>
                  )}
                </button>
              </div>
            )}

            {/* Foto + Nome do Motorista/Motoboy + Veículo + Distância/Tempo reais */}
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="relative shrink-0">
                  {displayDriverAvatar && !driverImgError ? (
                    <img
                      src={displayDriverAvatar}
                      alt={displayDriverName}
                      onError={() => setDriverImgError(true)}
                      className="w-14 h-14 rounded-full object-cover border-2 border-[#ff6a00] shadow-sm"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-[#ff6a00] text-white border-2 border-white flex items-center justify-center font-heading font-black text-xl shadow-sm">
                      <span>{displayDriverInitial}</span>
                    </div>
                  )}
                  {effectiveDriver.rating > 0 && (
                    <span className="absolute -bottom-1 -right-1 bg-amber-400 text-slate-950 font-black text-[9px] px-1 rounded-full border border-black shadow">
                      ★ {effectiveDriver.rating.toFixed(1)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="font-heading font-black text-sm text-slate-950 truncate">
                      {displayDriverName}
                    </h4>
                    <span className="text-[10px] font-mono font-black bg-emerald-100 text-emerald-900 px-1.5 py-0.5 rounded border border-emerald-300 shrink-0">
                      {hasDriverArrived
                        ? isMotoboy
                          ? 'Na coleta'
                          : 'No embarque'
                        : minutesLeft > 0
                        ? `~${minutesLeft} min`
                        : 'A caminho'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-700 font-bold">
                    <span>
                      {isMotoboy ? 'Moto' : 'Carro'} • {displayDriverModel || (isMotoboy ? 'Motocicleta' : 'Automóvel')}
                      {displayDriverColor ? ` • ${displayDriverColor}` : ''}
                    </span>
                    {displayDriverPlate && (
                      <span className="font-mono font-black text-[11px] bg-slate-950 text-white px-2 py-0.5 rounded whitespace-nowrap select-text">
                        {displayDriverPlate}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-xs font-heading font-black text-[#ff6a00]">
                  {hasDriverArrived ? '0.0 km' : `${distanceKmFormatted} km`}
                </div>
              </div>
            </div>

            {/* Aviso quando motoboy chegar na coleta */}
            {hasDriverArrived && !isRideInProgress && !isRideFinished && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-heading font-black text-amber-950 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {isMotoboy
                      ? 'Motoboy chegou na coleta! Informe o código amarelo.'
                      : 'Motorista chegou! Informe o código.'}
                  </span>
                </span>
              </div>
            )}

              <div className="pt-1 border-t border-slate-200">
                {displayDriverPhone ? (
                  <a
                    href={`tel:${displayDriverPhone.replace(/\D/g, '')}`}
                    className="pointer-events-auto w-full py-2 px-3 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-heading font-black text-xs rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isMotoboy ? 'Ligar para motoboy' : 'Ligar para motorista'}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAudioToast(isMotoboy ? 'Telefone do motoboy indisponível' : 'Telefone do motorista indisponível');
                      setTimeout(() => setAudioToast(null), 2500);
                    }}
                    className="pointer-events-auto w-full py-2 px-3 bg-emerald-600/80 hover:bg-emerald-600 active:scale-95 text-white font-heading font-black text-xs rounded-xl shadow-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isMotoboy ? 'Ligar para motoboy' : 'Ligar para motorista'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
