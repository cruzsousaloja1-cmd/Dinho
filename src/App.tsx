import React, { useState, useEffect, useRef, useLayoutEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { 
  Driver, 
  LocationPoint, 
  PushNotification, 
  Ride, 
  VehicleCategory 
} from './types';
import { 
  INITIAL_DRIVERS, 
  INITIAL_NOTIFICATIONS, 
  INITIAL_RIDES_HISTORY,
  DEFAULT_NEW_DRIVER
} from './data/mockData';
import { Header } from './components/Header';
import { BottomNav, TabType } from './components/BottomNav';
import { MapRealtime } from './components/MapRealtime';
import { PassengerRideView } from './components/PassengerRideView';
import { DeliveryFlashView } from './components/DeliveryFlashView';
import { DriverPartnerPortal } from './components/DriverPartnerPortal';
import { DriverWorkSelectionView } from './components/DriverWorkSelectionView';
import { AdminDashboard } from './components/AdminDashboard';
import { RideHistoryView } from './components/RideHistoryView';
import { Support24hModal } from './components/Support24hModal';
import { SosModal } from './components/SosModal';
import { PushNotificationToast } from './components/PushNotificationToast';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ShareModal } from './components/ShareModal';
import { AuthModal } from './components/AuthModal';
import { ForgotPasswordModal } from './components/ForgotPasswordModal';
import { DriverLoginScreen } from './components/DriverLoginScreen';
import { SplashScreen } from './components/SplashScreen';
import { FullMapView } from './components/FullMapView';
import { PassengerOptionsView } from './components/PassengerOptionsView';
import { PassengerAccountView } from './components/PassengerAccountView';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { AdminDriverCallSimulator } from './components/AdminDriverCallSimulator';
import { RatingModal } from './components/RatingModal';
import { saveDriverReview, clearReviewsCache } from './services/reviewService';
import { AppUser } from './types';
import { AlertTriangle, CheckCircle2, X, QrCode, Loader2 } from 'lucide-react';
import confetti from 'canvas-confetti';
import { WEEKLY_FEE, WEEKLY_FEE_TEXT, COMMISSION, WEEKLY_FEE_BADGE } from './config/pricing';
import { 
  saveSessionUser,
  getSessionUser,
  mapSupabaseRowToAppUser,
  saveIsolatedRide, 
  saveUserAccount, 
  normalizeEmail,
  ADMIN_EMAIL,
  isAppUserAdmin,
  isAppUserDriver,
  isAppUserMotoboy,
  deleteUserAccount,
  deleteAllUserAccounts,
  activateAllDriverAccounts
} from './services/userService';
import {
  cancelVoiceSpeech,
  notifyRideFinished
} from './services/audioNotificationService';
import {
  fetchPendingConductorBellMessageCloud,
  clearPendingConductorBellMessageLocal,
  isConductorOrDocumentNotification,
  isPassengerBellNotificationAllowed,
} from './services/conductorRegistrationCheckService';
import {
  getDriverBalance,
  addDriverEarnings,
  clearWalletMemoryCache
} from './services/walletService';
import {
  getCorridasSupabase,
  getCorridaByIdSupabase,
  acceptCorridaSupabase,
  updateCorridaStatusSupabase,
  saveCorridaSupabase,
  savePagamentoSupabase,
  getUsuarioSupabase,
  checkEmailExistsSupabase,
  getAllDriversFromSupabase,
  isPrimaryAdmEmail,
  getOnlineDriversFromSupabase,
  updateDriverOnlineStatusSupabase,
  getAllPassengersFromSupabase,
  subscribeToCorridasRealtime,
  purgeLegacyTestLocalStorage,
  normalizeRideCategory,
  getPassengerDebtSupabase,
  clearPassengerDebtSupabase,
  hydrateRidesWithUserPhotosSupabase,
  fetchUsuarioPhotoByIdentity,
  fetchRideCounterpartProfileSupabase,
  signOutSupabase,
  fetchDriverApplicationsSupabase,
  mergeDriverWithApplication,
  checkAndAwardReferralBonusSupabase,
  deductPassengerCreditSupabase,
  syncDriverWalletSaldoSupabase,
  ensureUserReferralCodeSupabase,
  RIDE_SEARCH_EXPIRATION_MS,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  supabase,
  withPhotoCacheBuster
} from './supabase';
import { generateUniqueRideConfirmationCode } from './services/pricingService';
import { calculateRideSplitForDriver, getDriverEarningsStatusText } from './services/promoService';

export default function App() {
  const initialSessionRef = React.useRef<AppUser | null | undefined>(undefined);
  if (initialSessionRef.current === undefined) {
    initialSessionRef.current = getSessionUser();
  }
  const initialUser = initialSessionRef.current;

  const resolveInitialTab = (u: AppUser | null): TabType => {
    if (!u) return 'driver_portal';
    if (isAppUserAdmin(u)) return 'admin';
    return isAppUserDriver(u) ? 'driver_portal' : 'rides';
  };

  // Global States
  const [activeTab, setActiveTab] = useState<TabType>(() => resolveInitialTab(initialUser));
  const [admRidesSubView, setAdmRidesSubView] = useState<'passenger' | 'all_rides'>('passenger');
  const isAdminActiveTab = (tab: TabType) =>
    tab === 'admin' || tab === 'admin_rides' || tab === 'admin_drivers';
  const tabScrollTopsRef = useRef<Partial<Record<TabType, number>>>({});
  const tabPanelRefs = useRef<Partial<Record<TabType, HTMLDivElement | null>>>({});

  useLayoutEffect(() => {
    const panelKey: TabType =
      activeTab === 'admin_rides'
        ? admRidesSubView === 'passenger'
          ? 'rides'
          : 'admin'
        : activeTab === 'admin_drivers'
        ? 'driver_portal'
        : activeTab;
    const el = tabPanelRefs.current[panelKey];
    if (el) {
      el.scrollTop = isAdminActiveTab(activeTab) ? 0 : (tabScrollTopsRef.current[panelKey] ?? 0);
    }
    if (
      (activeTab === 'admin_rides' && admRidesSubView === 'passenger') ||
      activeTab === 'admin_drivers'
    ) {
      requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
      });
    }
  }, [activeTab, admRidesSubView]);

  const [isFullMapOpen, setIsFullMapOpen] = useState(false);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const driversRef = useRef<Driver[]>(drivers);
  driversRef.current = drivers;
  const [currentDriver, setCurrentDriver] = useState<Driver>(
    () => initialUser?.driverData || DEFAULT_NEW_DRIVER
  );
  const [ridesHistory, setRidesHistory] = useState<Ride[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [activeRide, setActiveRide] = useState<Ride | null>(null);
  const [isCancelConfirmOpen, setIsCancelConfirmOpen] = useState(false);
  const [isCancellingRide, setIsCancellingRide] = useState(false);
  const [completedRideForRating, setCompletedRideForRating] = useState<Ride | null>(null);
  const [isRatingModalOpen, setIsRatingModalOpen] = useState(false);

  const activeRideStatusLower = String(activeRide?.status || '').toLowerCase();
  const isRideActivePhase =
    Boolean(activeRide) &&
    activeRideStatusLower !== 'completed' &&
    activeRideStatusLower !== 'finalizada' &&
    activeRideStatusLower !== 'cancelled' &&
    activeRideStatusLower !== 'cancelada' &&
    activeRideStatusLower !== 'expirada';

  const getTabPanelProps = (tab: TabType) => {
    let isActive = activeTab === tab;
    if (currentUser && isAppUserAdmin(currentUser)) {
      if (activeTab === 'admin_rides') {
        isActive = admRidesSubView === 'passenger' ? tab === 'rides' : tab === 'admin';
      } else if (activeTab === 'admin_drivers') {
        isActive = tab === 'driver_portal';
      }
    } else if (currentUser && isAppUserDriver(currentUser)) {
      if (tab === 'driver_portal') {
        isActive = activeTab === 'driver_portal' || activeTab === 'passenger_options';
      } else if (tab === 'passenger_options') {
        isActive = false;
      }
    }
    const bottomPad = isRideActivePhase && tab !== 'driver_portal' ? 'pb-40' : 'pb-28';
    return {
      ref: (el: HTMLDivElement | null) => {
        tabPanelRefs.current[tab] = el;
      },
      onScroll: (e: React.UIEvent<HTMLDivElement>) => {
        if (isActive) {
          tabScrollTopsRef.current[tab] = e.currentTarget.scrollTop;
        }
      },
      className: isActive
        ? `h-full w-full overflow-y-auto overscroll-contain px-4 py-4 sm:p-5 ${bottomPad} box-border`
        : 'hidden',
    };
  };
  const [selectedCategory, setSelectedCategory] = useState<VehicleCategory>('economica');
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState<'pix' | 'credit_card' | 'dinheiro'>('pix');
  const [optionsLaunchNonce, setOptionsLaunchNonce] = useState(0);

  // Registered Passengers State (100% Supabase)
  const [passengers, setPassengers] = useState<AppUser[]>([]);

  // 1. Authentication & Session (salvo em race_usuario_logado + sincronizado no Supabase)
  const [currentUser, setCurrentUser] = useState<AppUser | null>(() => initialUser);
  const ADMIN_DRIVER_BLOCK_MESSAGE =
    'Esta conta é de ADM. Para ser motorista, crie uma conta de motorista.';

  // Garante isolamento de abas para ADM: apenas abas ADM (Corridas, Motoristas, ADM) e CONTA
  const [adminOverviewResetSeq, setAdminOverviewResetSeq] = useState(0);

  useEffect(() => {
    if (currentUser && isAppUserAdmin(currentUser)) {
      if (!isAdminActiveTab(activeTab) && activeTab !== 'passenger_account') {
        setActiveTab('admin');
      }
    }
  }, [currentUser, activeTab]);
  const [passengerDebt, setPassengerDebt] = useState<{
    debtAmount: number;
    isBlocked: boolean;
    unpaidRideIds: string[];
  }>({ debtAmount: 0, isBlocked: false, unpaidRideIds: [] });
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [loginSuccessBanner, setLoginSuccessBanner] = useState<string | null>(null);
  const [showStartupSplash, setShowStartupSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const isAndroidStandalonePwa =
        window.matchMedia?.('(display-mode: standalone)')?.matches &&
        /Android/i.test(navigator.userAgent || '');
      if (isAndroidStandalonePwa) return false;

      const lastShownRaw = window.sessionStorage?.getItem('race_splash_shown_at');
      const lastShown = lastShownRaw ? Number(lastShownRaw) : 0;
      if (lastShown && Date.now() - lastShown < 30000) {
        return false;
      }
      window.sessionStorage?.setItem('race_splash_shown_at', String(Date.now()));
    } catch {}
    return true;
  });

  // Map and Route States
  const [pickup, setPickup] = useState<LocationPoint | null>(null);
  const [destination, setDestination] = useState<LocationPoint | null>(null);
  const [hasSearchedRoute, setHasSearchedRoute] = useState(false);
  const [mapSelectionMode, setMapSelectionMode] = useState<'pickup' | 'destination' | null>(null);

  // Driver live position during active ride
  const [driverPosition, setDriverPosition] = useState<{ lat: number; lng: number } | undefined>(undefined);

  // Modals & Push Notifications
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isSosOpen, setIsSosOpen] = useState(false);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isNotifCenterOpen, setIsNotifCenterOpen] = useState(false);
  const [notifications, setNotifications] = useState<PushNotification[]>(INITIAL_NOTIFICATIONS);
  const [currentToast, setCurrentToast] = useState<PushNotification | null>(null);
  const [passwordRecoveryEmail, setPasswordRecoveryEmail] = useState<string | null>(null);
  const currentUserRef = useRef<AppUser | null>(currentUser);
  currentUserRef.current = currentUser;
  const currentDriverRef = useRef<Driver>(currentDriver);
  currentDriverRef.current = currentDriver;

  const isPrivacyPath = () => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.toLowerCase();
    const h = window.location.hash.toLowerCase();
    return p.endsWith('/privacidade') || p.endsWith('/privacidade/') || h.includes('/privacidade');
  };
  const [isPrivacyPageOpen, setIsPrivacyPageOpen] = useState<boolean>(() => isPrivacyPath());

  useEffect(() => {
    const syncPrivacyRoute = () => setIsPrivacyPageOpen(isPrivacyPath());
    window.addEventListener('popstate', syncPrivacyRoute);
    window.addEventListener('hashchange', syncPrivacyRoute);
    return () => {
      window.removeEventListener('popstate', syncPrivacyRoute);
      window.removeEventListener('hashchange', syncPrivacyRoute);
    };
  }, []);

  // Detecta retorno do link de redefinição de senha do Supabase Auth (/Dinho/#...type=recovery)
  useEffect(() => {
    const checkInitialRecovery = async () => {
      try {
        const hash = typeof window !== 'undefined' ? window.location.hash.toLowerCase() : '';
        if (hash.includes('type=recovery')) {
          const { data } = await supabase.auth.getSession();
          const email = data?.session?.user?.email || '';
          if (email) {
            setPasswordRecoveryEmail(email.toLowerCase());
          }
        }
      } catch {}
    };
    checkInitialRecovery();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        const email = session?.user?.email || '';
        setPasswordRecoveryEmail(email ? email.toLowerCase() : '');
      }
    });
    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const openPrivacyPage = () => {
    try {
      const targetUrl = `${import.meta.env.BASE_URL}privacidade`;
      if (!window.location.pathname.endsWith('/privacidade')) {
        window.history.pushState({ privacy: true }, '', targetUrl);
      }
    } catch {}
    setIsPrivacyPageOpen(true);
  };

  const closePrivacyPage = () => {
    try {
      if (window.location.pathname.toLowerCase().includes('/privacidade')) {
        window.history.pushState({}, '', import.meta.env.BASE_URL);
      }
    } catch {}
    setIsPrivacyPageOpen(false);
  };

  // 2. Startup: limpar resquícios antigos de localStorage e validar sessão ativa diretamente no Supabase (com isolamento por login)
  useEffect(() => {
    purgeLegacyTestLocalStorage(true);

    let active = true;
    const initFromSupabase = async () => {
      const session = getSessionUser();
      const sessionIdentifier = session?.email || session?.login || '';
      if (!session || !sessionIdentifier) {
        if (active) {
          setDrivers([]);
          setPassengers([]);
          setRidesHistory([]);
        }
        return;
      }

      try {
        const cloudRow = await getUsuarioSupabase(sessionIdentifier);
        if (!active) return;

        if (cloudRow && cloudRow.status === 'bloqueado') {
          saveSessionUser(null);
          setCurrentUser(null);
          setCurrentDriver(DEFAULT_NEW_DRIVER);
          setDrivers([]);
          setPassengers([]);
          setRidesHistory([]);
          return;
        }

        if (!cloudRow) {
          if (!isAppUserAdmin(session)) {
            try {
              const stillExists = await checkEmailExistsSupabase(sessionIdentifier);
              if (stillExists === false) {
                saveSessionUser(null);
                setCurrentUser(null);
                setCurrentDriver(DEFAULT_NEW_DRIVER);
                await supabase.auth.signOut().catch(() => {});
              }
            } catch {}
          }
          // Mesmo com sessão local, carrega apenas marcadores públicos online se passageiro/motorista
          const publicOnline = await getOnlineDriversFromSupabase().catch(() => []);
          if (active) {
            setDrivers(publicOnline.filter((d) => d.status === 'online' && d.approvalStatus === 'aprovado'));
            setPassengers([]);
          }
          return;
        }

        const { user: hydratedUser, driver: hydratedDriver } = mapSupabaseRowToAppUser(cloudRow);
        let directPhoto = hydratedUser.avatar || '';
        if (!directPhoto && sessionIdentifier.includes('@')) {
          try {
            const { data: photoRow } = await supabase
              .from('usuarios')
              .select('foto, avatar')
              .eq('email', sessionIdentifier.trim().toLowerCase())
              .single();
            directPhoto = String(photoRow?.avatar || photoRow?.foto || '').trim();
          } catch {}
        }
        if (!directPhoto) {
          try {
            const { data: authUserRes } = await supabase.auth.getUser();
            directPhoto = String(
              authUserRes?.user?.user_metadata?.avatar_url ||
                authUserRes?.user?.user_metadata?.foto ||
                ''
            ).trim();
          } catch {}
        }
        const resolvedAvatar = withPhotoCacheBuster(directPhoto || session.avatar || '');
        if (resolvedAvatar) {
          console.log('fotoUrl carregada:', resolvedAvatar);
        }
        const ensuredCodigoIndicacao = await ensureUserReferralCodeSupabase({
          id: hydratedUser.id,
          email: hydratedUser.email,
          name: hydratedUser.name,
          currentCode: hydratedUser.codigoIndicacao || session.codigoIndicacao,
        });
        if (!active) return;

        const isAdminSession = isAppUserAdmin(hydratedUser) || isAppUserAdmin(session);
        const mergedUser: AppUser = isAdminSession
          ? {
              ...hydratedUser,
              role: 'admin',
              tipo: (hydratedUser.tipo || session.tipo || 'admin') as AppUser['tipo'],
              isAdmin: true,
              avatar: resolvedAvatar,
              codigoIndicacao: ensuredCodigoIndicacao,
              driverData: undefined,
            }
          : {
              ...hydratedUser,
              avatar: resolvedAvatar,
              codigoIndicacao: ensuredCodigoIndicacao,
              driverData: hydratedDriver
                ? {
                    ...hydratedDriver,
                    avatar: resolvedAvatar || hydratedDriver.avatar,
                    codigoIndicacao: ensuredCodigoIndicacao,
                  }
                : hydratedUser.driverData,
            };
        setCurrentUser(mergedUser);
        saveSessionUser(mergedUser);

        if (isAdminSession) {
          setActiveTab((prev) =>
            isAdminActiveTab(prev) || prev === 'passenger_account' ? prev : 'admin'
          );
          try {
            const [cloudDrivers, onlineRpcDrivers, cloudPassengers, fetchedApps] = await Promise.all([
              getAllDriversFromSupabase(),
              getOnlineDriversFromSupabase(),
              getAllPassengersFromSupabase(),
              fetchDriverApplicationsSupabase().catch(() => ({} as Record<string, any>)),
            ]);
            if (!active) return;
            const appsMap: Record<string, any> = fetchedApps || {};
            const mergedDriversMap = new Map<string, Driver>();
            [...cloudDrivers, ...onlineRpcDrivers].forEach((drv) => {
              const emailKey = (drv.email || '').trim().toLowerCase();
              const hydratedWithApp = mergeDriverWithApplication(drv, emailKey ? appsMap[emailKey] : undefined);
              const key = hydratedWithApp.id || hydratedWithApp.email || `${hydratedWithApp.name}-${hydratedWithApp.vehiclePlate}`;
              if (!key) return;
              const prev = mergedDriversMap.get(key);
              if (!prev) {
                mergedDriversMap.set(key, hydratedWithApp);
              } else {
                const combined = {
                  ...prev,
                  ...hydratedWithApp,
                  avatar: hydratedWithApp.avatar || prev.avatar,
                };
                mergedDriversMap.set(key, {
                  ...combined,
                  status:
                    combined.approvalStatus === 'aprovado' &&
                    (prev.status === 'online' || hydratedWithApp.status === 'online')
                      ? 'online'
                      : combined.approvalStatus === 'aprovado'
                      ? 'offline'
                      : combined.approvalStatus === 'reprovado'
                      ? 'offline'
                      : 'pending_approval',
                });
              }
            });
            setDrivers(Array.from(mergedDriversMap.values()));
            setPassengers(cloudPassengers);
          } catch {}
          return;
        }

        const isDriverOrMotoboy = isAppUserDriver(mergedUser);
        const onlineRpcDrivers = await getOnlineDriversFromSupabase().catch(() => []);
        if (!active) return;

        setPassengers([]);

        if (isDriverOrMotoboy && hydratedDriver) {
          const emailKey = (hydratedDriver.email || mergedUser.email || '').trim().toLowerCase();
          const appsMap = emailKey
            ? await fetchDriverApplicationsSupabase(emailKey).catch(() => ({}))
            : {};
          if (!active) return;
          const appMergedDriver = mergeDriverWithApplication(
            hydratedDriver,
            emailKey ? (appsMap as Record<string, any>)[emailKey] : undefined
          );
          const isApproved = appMergedDriver.approvalStatus === 'aprovado';
          const hasVehicleInfo = Boolean(
            appMergedDriver.vehiclePlate?.trim() && appMergedDriver.vehicleModel?.trim()
          );
          const isConfigured =
            appMergedDriver.categoryConfigured !== false &&
            hasVehicleInfo &&
            ((appMergedDriver.requirementsConfirmed === true &&
              appMergedDriver.documentosAceitos !== false) ||
              (isApproved && appMergedDriver.documentosAceitos !== false));
          const currentBalance = getDriverBalance(appMergedDriver.id, appMergedDriver.walletBalance || 0);
          const updatedMatched: Driver = {
            ...appMergedDriver,
            categoryConfigured:
              appMergedDriver.categoryConfigured !== false && hasVehicleInfo,
            requirementsConfirmed:
              appMergedDriver.requirementsConfirmed === true ||
              (isApproved && hasVehicleInfo && appMergedDriver.documentosAceitos !== false),
            documentosAceitos:
              isApproved && appMergedDriver.documentosAceitos !== false
                ? true
                : appMergedDriver.documentosAceitos,
            walletBalance: currentBalance,
            weeklyPlanActive: true,
            status:
              isConfigured && isApproved && appMergedDriver.status === 'online'
                ? 'online'
                : isApproved
                ? 'offline'
                : appMergedDriver.approvalStatus === 'reprovado'
                ? 'offline'
                : 'pending_approval',
          };
          const syncedDriverUser: AppUser = {
            ...mergedUser,
            avatar: updatedMatched.avatar || mergedUser.avatar,
            driverData: updatedMatched,
          };
          setCurrentUser(syncedDriverUser);
          saveSessionUser(syncedDriverUser);
          setCurrentDriver(updatedMatched);
          setDrivers(
            onlineRpcDrivers.filter((d) => d.status === 'online' && d.approvalStatus === 'aprovado')
          );
          setActiveTab('driver_portal');
          if (isConfigured && isApproved && updatedMatched.status === 'online') {
            captureAndSyncDriverGps(updatedMatched, 'online');
          }
        } else {
          setDrivers(
            onlineRpcDrivers.filter((d) => d.status === 'online' && d.approvalStatus === 'aprovado')
          );
          setActiveTab('rides');
        }
      } catch {
        // Se offline momentaneamente, mantém sessão mínima sem dados mockados
      }
    };

    initFromSupabase();
    return () => {
      active = false;
    };
  }, []);

  // Helper para capturar GPS real do condutor e gravar status ONLINE/OFFLINE no Supabase
  const captureAndSyncDriverGps = (driverTarget: Driver, status: 'online' | 'offline') => {
    if (!driverTarget?.email && !driverTarget?.id) return;
    if (
      status === 'offline' ||
      driverTarget.approvalStatus !== 'aprovado' ||
      driverTarget.documentosAceitos === false
    ) {
      updateDriverOnlineStatusSupabase({
        id: driverTarget.id,
        email: driverTarget.email,
        status: 'offline',
      }).catch(() => {});
      return;
    }

    updateDriverOnlineStatusSupabase({
      id: driverTarget.id,
      email: driverTarget.email,
      status: 'online',
      lat: driverTarget.lat,
      lng: driverTarget.lng,
    }).catch(() => {});

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setCurrentDriver((prev) =>
            prev && (prev.id === driverTarget.id || prev.email === driverTarget.email)
              ? { ...prev, status: 'online', lat, lng }
              : prev
          );
          setDrivers((prev) =>
            prev.map((d) =>
              d.id === driverTarget.id || d.email === driverTarget.email
                ? { ...d, status: 'online', lat, lng }
                : d
            )
          );
          updateDriverOnlineStatusSupabase({
            id: driverTarget.id,
            email: driverTarget.email,
            status: 'online',
            lat,
            lng,
          }).catch(() => {});
        },
        () => {},
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  };

  const refreshRidesHistory = async (userTarget: AppUser | null = currentUser) => {
    if (!userTarget) {
      setRidesHistory([]);
      return;
    }
    setIsLoadingHistory(true);
    try {
      const cloudRides = await getCorridasSupabase(userTarget);
      const list = cloudRides || [];
      setRidesHistory(list);
      // Nunca reabrir ou manter como ativa uma corrida já finalizada ou cancelada ao recarregar/voltar
      setActiveRide((curr) => {
        if (!curr) return null;
        const currSt = String(curr.status || '').toLowerCase();
        if (currSt === 'cancelled' || currSt === 'cancelada' || currSt === 'expirada') return null;
        const match = list.find(
          (r) =>
            (curr.id && r.id && String(r.id) === String(curr.id)) ||
            (curr.confirmationCode && r.confirmationCode === curr.confirmationCode)
        );
        if (match) {
          const matchSt = String(match.status || '').toLowerCase();
          if (matchSt === 'cancelled' || matchSt === 'cancelada' || matchSt === 'expirada') {
            return null;
          }
          if (
            (matchSt === 'finalizada' || matchSt === 'completed') &&
            currSt !== 'finalizada' &&
            currSt !== 'completed' &&
            currSt !== 'in_progress' &&
            currSt !== 'em_andamento' &&
            currSt !== 'driver_arriving' &&
            currSt !== 'chegou_coleta' &&
            currSt !== 'accepted' &&
            currSt !== 'aceita'
          ) {
            return null;
          }
        }
        return curr;
      });
    } catch (err) {
      console.warn('Aviso ao sincronizar corridas do Supabase:', err);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Sincronizar corridas isoladas da nuvem Supabase para o usuário logado
  useEffect(() => {
    if (!currentUser) {
      setRidesHistory([]);
      setPassengerDebt({ debtAmount: 0, isBlocked: false, unpaidRideIds: [] });
      return;
    }
    refreshRidesHistory(currentUser);

    getPassengerDebtSupabase(currentUser)
      .then((debt) => {
        setPassengerDebt(debt);
      })
      .catch(() => {});

    if (!isAppUserDriver(currentUser) && !isAppUserAdmin(currentUser) && currentUser.email) {
      getUsuarioSupabase(currentUser.email)
        .then((cloudRow) => {
          if (cloudRow && typeof cloudRow.saldo === 'number') {
            const nextSaldo = Math.max(0, Number(cloudRow.saldo) || 0);
            setCurrentUser((prev) => {
              if (!prev) return prev;
              const prevSaldo = Number(prev.creditBalance || 0);
              if (Math.abs(nextSaldo - prevSaldo) < 0.01) return prev;
              const updated = { ...prev, creditBalance: nextSaldo };
              saveSessionUser(updated);
              return updated;
            });
          }
        })
        .catch(() => {});
    }
  }, [currentUser, activeTab]);

  const handleClearPassengerDebt = async (
    asaasPaymentId: string,
    asaasStatus: 'RECEIVED' | 'CONFIRMED'
  ) => {
    if (!currentUser) return;
    const ok = await clearPassengerDebtSupabase({
      user: currentUser,
      debtAmount: passengerDebt.debtAmount,
      asaasPaymentId,
      asaasStatus,
      unpaidRideIds: passengerDebt.unpaidRideIds,
    });
    if (ok) {
      const updatedUser: AppUser = {
        ...currentUser,
        debtAmount: 0,
        isBlockedDebt: false,
        debtRideId: undefined,
      };
      setCurrentUser(updatedUser);
      saveSessionUser(updatedUser);
      setPassengerDebt({ debtAmount: 0, isBlocked: false, unpaidRideIds: [] });
      triggerPush(
        'Dívida quitada via PIX Asaas!',
        'Seu acesso para novas corridas na RACE foi liberado.',
        'financial'
      );
    }
  };

  // Polling em tempo real dos motoristas/motoboys ONLINE no Supabase (para o mapa do passageiro)
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    const isAdmin = isAppUserAdmin(currentUser);
    const isDriver = !isAdmin && isAppUserDriver(currentUser);
    const ownDriverEmail = (currentDriver?.email || currentUser?.email || '').trim().toLowerCase();

    const syncOnlineDrivers = async () => {
      try {
        if (isAdmin) {
          const [cloudDrivers, onlineListRaw, appsMap] = await Promise.all([
            getAllDriversFromSupabase(),
            getOnlineDriversFromSupabase(),
            fetchDriverApplicationsSupabase().catch(() => ({})),
          ]);
          if (!active) return;

          const mergedMap = new Map<string, Driver>();
          [...cloudDrivers, ...onlineListRaw].forEach((drv) => {
            const emailKey = (drv.email || '').trim().toLowerCase();
            const hydrated = mergeDriverWithApplication(drv, emailKey ? (appsMap as Record<string, any>)[emailKey] : undefined);
            const k = hydrated.id || hydrated.email || `${hydrated.name}-${hydrated.vehiclePlate}`;
            if (!k) return;
            const prev = mergedMap.get(k);
            if (!prev) {
              mergedMap.set(k, hydrated);
            } else {
              mergedMap.set(k, {
                ...prev,
                ...hydrated,
                avatar: hydrated.avatar || prev.avatar,
                status:
                  hydrated.approvalStatus === 'aprovado' && (prev.status === 'online' || hydrated.status === 'online')
                    ? 'online'
                    : hydrated.approvalStatus === 'aprovado'
                    ? 'offline'
                    : hydrated.approvalStatus === 'reprovado'
                    ? 'offline'
                    : 'pending_approval',
              });
            }
          });
          setDrivers(Array.from(mergedMap.values()));
          return;
        }

        const [onlineListRaw, ownAppsMap] = await Promise.all([
          getOnlineDriversFromSupabase(),
          isDriver && ownDriverEmail
            ? fetchDriverApplicationsSupabase(ownDriverEmail).catch(() => ({}))
            : Promise.resolve({}),
        ]);
        if (!active) return;

        const onlineList = onlineListRaw.filter(
          (d) => d.status === 'online' && d.approvalStatus === 'aprovado'
        );

        if (isDriver && ownDriverEmail) {
          const myApp = (ownAppsMap as Record<string, any>)[ownDriverEmail];
          const statusChanged = Boolean(
            myApp &&
              myApp.approvalStatus &&
              (myApp.approvalStatus !== currentDriver.approvalStatus ||
                (myApp.approvalStatus === 'reprovado' &&
                  myApp.rejectionReason &&
                  myApp.rejectionReason !== currentDriver.rejectionReason))
          );
          const hasMissingHydratedData = Boolean(
            myApp &&
              ((!currentDriver.cpf && myApp.cpf) ||
                (!currentDriver.pixKey && myApp.pixKey) ||
                (!currentDriver.cnh && myApp.cnh) ||
                (!currentDriver.vehicleColor && myApp.vehicleColor) ||
                (!currentDriver.vehiclePhoto && myApp.vehiclePhoto) ||
                (!currentDriver.cnhFrontPhoto && myApp.cnhFrontPhoto) ||
                (!currentDriver.cnhBackPhoto && myApp.cnhBackPhoto) ||
                (!currentDriver.crlvPhoto && myApp.crlvPhoto) ||
                (!currentDriver.avatar && myApp.avatar))
          );
          if (myApp && (statusChanged || hasMissingHydratedData)) {
            const merged = mergeDriverWithApplication(currentDriver, myApp);
            setCurrentDriver(merged);
            setCurrentUser((prev) => {
              if (!prev) return prev;
              const nextUser = {
                ...prev,
                avatar: merged.avatar || prev.avatar,
                driverData: merged,
              };
              saveSessionUser(nextUser);
              return nextUser;
            });
            if (statusChanged && myApp.approvalStatus === 'aprovado') {
              triggerPush(
                '✅ Cadastro Aprovado!',
                'Seu cadastro foi aprovado pelo ADM! Agora você já pode ficar ONLINE.',
                'safety'
              );
            } else if (statusChanged && myApp.approvalStatus === 'reprovado') {
              triggerPush(
                '❌ Documento Reprovado',
                myApp.rejectionReason || 'Seu documento [CNH Frente] foi reprovado. Envie novamente.',
                'safety'
              );
            }
          }
        }

        // Passageiros e motoristas comuns só enxergam condutores online aprovados no mapa
        setDrivers(onlineList);
      } catch {}
    };

    syncOnlineDrivers();
    const timer = setInterval(syncOnlineDrivers, 3500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [currentUser, isFullMapOpen, activeTab, currentDriver?.email, currentDriver?.approvalStatus]);

  // 3. Rota Secreta /admin: abre o AdminDashboard se o usuário for admin, senão volta para tela preta de login
  useEffect(() => {
    const checkSecretAdminRoute = () => {
      const hash = window.location.hash.toLowerCase();
      const path = window.location.pathname.toLowerCase();
      const isTryingAdmin = hash === '#/admin' || hash === '#admin' || path.endsWith('/admin');

      if (isTryingAdmin) {
        const savedUser: AppUser | null = currentUser || getSessionUser();

        const isUserAdmin = isAppUserAdmin(savedUser);

        if (isUserAdmin && savedUser) {
          setCurrentUser(savedUser);
          setActiveTab('admin');
        } else {
          saveSessionUser(null);
          setCurrentUser(null);
          if (window.location.hash) {
            try {
              window.history.replaceState(null, '', window.location.pathname);
            } catch {}
          }
        }
      }
    };

    checkSecretAdminRoute();
    window.addEventListener('hashchange', checkSecretAdminRoute);
    return () => window.removeEventListener('hashchange', checkSecretAdminRoute);
  }, [currentUser]);

  // Motoristas trabalham livres sem bloqueio de taxa semanal (modelo 15% Race / 85% motorista)

  // Realtime Supabase ('corridas') + Polling em tempo real enquanto houver corrida ativa (para tudo ao finalizar/cancelar/expirar)
  useEffect(() => {
    const curSt = String(activeRide?.status || '').toLowerCase();
    const isTerminal =
      curSt === 'completed' ||
      curSt === 'finalizada' ||
      curSt === 'cancelled' ||
      curSt === 'cancelada' ||
      curSt === 'expirada';
    if (!activeRide || isTerminal) return;

    const isSearching =
      curSt === 'pendente' ||
      curSt === 'aguardando' ||
      curSt === 'searching' ||
      curSt === 'procurando' ||
      curSt === 'procurando_motorista';

    let isMounted = true;
    let handledAccept = !isSearching;
    let trackedStage = curSt;
    const parsedCreatedMs = Date.parse(activeRide.createdAt || '');
    const searchCreatedMs = Number.isFinite(parsedCreatedMs) ? parsedCreatedMs : Date.now();

    const normalizeStage = (rawStatus: string): string => {
      const s = String(rawStatus || '').toLowerCase();
      if (s === 'chegou_coleta' || s === 'driver_arriving') return 'driver_arriving';
      if (s === 'em_andamento' || s === 'in_progress') return 'in_progress';
      if (s === 'finalizada' || s === 'completed') return 'completed';
      if (s === 'accepted' || s === 'aceita' || s === 'driver_assigned') return 'aceita';
      return s;
    };

    const getStageRank = (stage: string): number => {
      if (stage === 'completed') return 4;
      if (stage === 'in_progress') return 3;
      if (stage === 'driver_arriving') return 2;
      if (stage === 'aceita') return 1;
      return 0;
    };

    const isGenericDName = (n?: string) => {
      const s = String(n || '').trim().toLowerCase();
      return (
        !s ||
        s === 'motorista' ||
        s === 'motorista race' ||
        s === 'condutor' ||
        s === 'condutor race' ||
        s === 'motoboy' ||
        s === 'motoboy entregas' ||
        s === 'driver'
      );
    };

    const expireSearchingRideLocally = () => {
      if (!isMounted || handledAccept) return;
      handledAccept = true;
      cancelVoiceSpeech();
      const targetId = activeRide.id ? String(activeRide.id) : '';
      if (targetId && /^\d+$/.test(targetId)) {
        updateCorridaStatusSupabase(targetId, 'expirada').catch(() => false);
      }
      setRidesHistory((prev) =>
        prev.map((r) =>
          (targetId && String(r.id) === targetId) ||
          (activeRide.confirmationCode && r.confirmationCode === activeRide.confirmationCode)
            ? { ...r, status: 'expirada' }
            : r
        )
      );
      setActiveRide(null);
      setIsFullMapOpen(false);
      setIsCancelConfirmOpen(false);
      setDriverPosition(undefined);
      triggerPush(
        '⏱️ Chamada Expirada',
        'Nenhum condutor aceitou em 2 minutos. Você pode chamar novamente agora.',
        'ride'
      );
    };

    const applyLatestRideUpdate = async (latestRide: Ride) => {
      if (!isMounted || !latestRide) return;
      const matchesOwnEmail =
        !latestRide.passengerEmail ||
        !currentUser?.email ||
        normalizeEmail(latestRide.passengerEmail) === normalizeEmail(currentUser.email) ||
        Boolean(
          currentUser?.id &&
            latestRide.passengerId &&
            String(latestRide.passengerId) === String(currentUser.id)
        );
      if (!matchesOwnEmail) return;

      const rawSt = String(latestRide.status || '').toLowerCase();

      if (rawSt === 'cancelled' || rawSt === 'cancelada' || rawSt === 'expirada') {
        cancelVoiceSpeech();
        if (rawSt === 'expirada') {
          setRidesHistory((prev) =>
            prev.map((r) =>
              (latestRide.id && String(r.id) === String(latestRide.id)) ||
              (activeRide.confirmationCode && r.confirmationCode === activeRide.confirmationCode)
                ? { ...r, status: 'expirada' }
                : r
            )
          );
          triggerPush(
            '⏱️ Chamada Expirada',
            'Nenhum condutor aceitou em 2 minutos. Você pode chamar novamente agora.',
            'ride'
          );
        }
        setActiveRide(null);
        setIsFullMapOpen(false);
        setIsCancelConfirmOpen(false);
        setDriverPosition(undefined);
        return;
      }

      const incomingStage = rawSt ? normalizeStage(rawSt) : normalizeStage(trackedStage);
      const currentNormalized = normalizeStage(trackedStage);
      const nextStage =
        getStageRank(incomingStage) >= getStageRank(currentNormalized)
          ? incomingStage
          : currentNormalized;

      const isPostAcceptStage =
        nextStage === 'aceita' ||
        nextStage === 'driver_arriving' ||
        nextStage === 'in_progress' ||
        nextStage === 'completed';

      if (!isPostAcceptStage) return;

      // 1. Atualização imediata e síncrona de status/dados do condutor (sem bloquear em chamadas de rede antes de atualizar a tela)
      let fullDriver = latestRide.driver;
      if (fullDriver) {
        const matched = driversRef.current.find(
          (d) =>
            (fullDriver?.id && d.id === fullDriver.id) ||
            (fullDriver?.email && d.email && d.email.toLowerCase() === fullDriver.email.toLowerCase())
        );
        if (matched) {
          fullDriver = {
            ...matched,
            ...fullDriver,
            name:
              (!isGenericDName(fullDriver.name) ? fullDriver.name : '') ||
              (!isGenericDName(matched.name) ? matched.name : '') ||
              fullDriver.name ||
              matched.name ||
              '',
            avatar: fullDriver.avatar || matched.avatar || '',
            vehicleModel: fullDriver.vehicleModel || matched.vehicleModel || '',
            vehiclePlate: fullDriver.vehiclePlate || matched.vehiclePlate || '',
            vehicleColor: fullDriver.vehicleColor || matched.vehicleColor || '',
            vehicleYear: fullDriver.vehicleYear || matched.vehicleYear || 2023,
            phone: fullDriver.phone || matched.phone || '',
            rating: fullDriver.rating || matched.rating || 0,
            lat:
              typeof fullDriver.lat === 'number' && fullDriver.lat !== 0
                ? fullDriver.lat
                : matched.lat,
            lng:
              typeof fullDriver.lng === 'number' && fullDriver.lng !== 0
                ? fullDriver.lng
                : matched.lng,
          };
        }
      }

      const isMotoDelivery =
        String(latestRide.category || activeRide.category || '').toLowerCase() === 'moto_entrega' ||
        String(fullDriver?.category || '').toLowerCase() === 'moto_entrega';
      const acceptedDriverName =
        (!isGenericDName(fullDriver?.name) ? fullDriver?.name : '')?.trim() ||
        (fullDriver?.name || '').trim() ||
        (isMotoDelivery ? 'Motoboy' : 'Motorista');

      const prevTracked = normalizeStage(trackedStage);
      const isFirstAccept = !handledAccept;
      handledAccept = true;
      trackedStage = nextStage;

      const resolvedStatus = (nextStage === 'completed' ? 'finalizada' : nextStage) as Ride['status'];
      const resolvedCompletedAt =
        nextStage === 'completed' ? latestRide.completedAt || activeRide.completedAt || new Date().toISOString() : activeRide.completedAt;

      setActiveRide((curr) => {
        if (!curr) return curr;
        const mergedDriver = fullDriver
          ? {
              ...(curr.driver || fullDriver),
              ...fullDriver,
              name:
                (!isGenericDName(fullDriver.name) ? fullDriver.name : '') ||
                (!isGenericDName(curr.driver?.name) ? curr.driver?.name : '') ||
                fullDriver.name ||
                curr.driver?.name ||
                acceptedDriverName,
              avatar: fullDriver.avatar || curr.driver?.avatar || '',
              vehiclePlate: fullDriver.vehiclePlate || curr.driver?.vehiclePlate || '',
              vehicleModel: fullDriver.vehicleModel || curr.driver?.vehicleModel || '',
              vehicleColor: fullDriver.vehicleColor || curr.driver?.vehicleColor || '',
              phone: fullDriver.phone || curr.driver?.phone || '',
              lat:
                typeof fullDriver.lat === 'number' && fullDriver.lat !== 0
                  ? fullDriver.lat
                  : curr.driver?.lat ?? 0,
              lng:
                typeof fullDriver.lng === 'number' && fullDriver.lng !== 0
                  ? fullDriver.lng
                  : curr.driver?.lng ?? 0,
            }
          : curr.driver;

        return {
          ...curr,
          id: latestRide.id || curr.id,
          price: latestRide.price || curr.price,
          driverEarnings: latestRide.driverEarnings ?? curr.driverEarnings,
          platformFee: latestRide.platformFee ?? curr.platformFee,
          destination: latestRide.destination?.address ? latestRide.destination : curr.destination,
          passengerAvatar: latestRide.passengerAvatar || curr.passengerAvatar || currentUser?.avatar || '',
          status: resolvedStatus,
          completedAt: nextStage === 'completed' ? curr.completedAt || resolvedCompletedAt : curr.completedAt,
          driver: mergedDriver,
        };
      });

      if (nextStage === 'completed') {
        const targetIdForHistory = latestRide.id || activeRide.id;
        setRidesHistory((prevHist) => {
          const baseItem: Ride = {
            ...activeRide,
            ...latestRide,
            id: targetIdForHistory,
            status: 'finalizada',
            completedAt: resolvedCompletedAt,
            driver: fullDriver || activeRide.driver,
          };
          return [
            baseItem,
            ...prevHist.filter((r) => (targetIdForHistory ? String(r.id) !== String(targetIdForHistory) : true)),
          ];
        });
      }

      if (
        fullDriver &&
        typeof fullDriver.lat === 'number' &&
        typeof fullDriver.lng === 'number' &&
        fullDriver.lat !== 0 &&
        fullDriver.lng !== 0
      ) {
        const nextLat = fullDriver.lat;
        const nextLng = fullDriver.lng;
        setDriverPosition((prev) =>
          prev && prev.lat === nextLat && prev.lng === nextLng
            ? prev
            : { lat: nextLat, lng: nextLng }
        );
      }

      if (isFirstAccept) {
        triggerPush(
          isMotoDelivery ? '🛵 Motoboy Entregas Aceitou!' : '🚗 Corrida Aceita!',
          isMotoDelivery
            ? `${acceptedDriverName} aceitou sua entrega e está indo para a coleta`
            : `${acceptedDriverName} aceitou sua corrida`,
          'ride'
        );
      } else if (prevTracked !== nextStage) {
        if (nextStage === 'driver_arriving') {
          triggerPush(
            isMotoDelivery ? '📍 Motoboy chegou na coleta!' : '📍 Motorista chegou!',
            isMotoDelivery
              ? `Passe o código de coleta de 4 números para ${acceptedDriverName}`
              : `${acceptedDriverName} chegou ao local de embarque`,
            'ride'
          );
        } else if (nextStage === 'in_progress') {
          triggerPush(
            isMotoDelivery ? '📦 Coleta Confirmada!' : '🚗 Viagem Iniciada!',
            isMotoDelivery
              ? `${acceptedDriverName} está a caminho do endereço de entrega`
              : 'Em rota para o destino',
            'ride'
          );
        } else if (nextStage === 'completed') {
          triggerPush(
            isMotoDelivery ? '🏁 Entrega Finalizada!' : '🏁 Corrida Finalizada!',
            isMotoDelivery
              ? `Entrega concluída • Valor total ${activeRide.price ? `R$ ${activeRide.price.toFixed(2).replace('.', ',')}` : ''}`
              : 'Viagem concluída com sucesso!',
            'ride'
          );
        }
      }

      // 2. Enriquecimento complementar em segundo plano (foto, placa, nome real) sem travar mudança de tela
      const needsProfileEnrichment =
        !fullDriver ||
        !fullDriver.avatar ||
        !fullDriver.phone ||
        !fullDriver.vehiclePlate ||
        isGenericDName(fullDriver.name);

      if (needsProfileEnrichment) {
        const targetCorridaId = latestRide.id || activeRide.id;
        try {
          const [hydratedArr, cp] = await Promise.all([
            hydrateRidesWithUserPhotosSupabase([latestRide]).catch(() => [latestRide]),
            targetCorridaId && /^\d+$/.test(String(targetCorridaId))
              ? fetchRideCounterpartProfileSupabase(targetCorridaId).catch(() => null)
              : Promise.resolve(null),
          ]);
          if (!isMounted) return;
          const hydratedDriver = hydratedArr?.[0]?.driver;
          if (hydratedDriver || cp) {
            setActiveRide((curr) => {
              if (!curr) return curr;
              if (targetCorridaId && curr.id && String(curr.id) !== String(targetCorridaId)) return curr;
              const baseDriver = curr.driver || hydratedDriver;
              if (!baseDriver && !cp) return curr;
              const nextName =
                (!isGenericDName(hydratedDriver?.name) ? hydratedDriver?.name : '') ||
                (!isGenericDName(cp?.name) ? cp?.name : '') ||
                (!isGenericDName(baseDriver?.name) ? baseDriver?.name : '') ||
                cp?.name ||
                hydratedDriver?.name ||
                baseDriver?.name ||
                acceptedDriverName;
              return {
                ...curr,
                driver: baseDriver
                  ? {
                      ...baseDriver,
                      name: nextName,
                      avatar: baseDriver.avatar || hydratedDriver?.avatar || cp?.avatar || '',
                      vehiclePlate: baseDriver.vehiclePlate || hydratedDriver?.vehiclePlate || cp?.vehiclePlate || '',
                      vehicleModel: baseDriver.vehicleModel || hydratedDriver?.vehicleModel || cp?.vehicleModel || '',
                      vehicleColor: baseDriver.vehicleColor || hydratedDriver?.vehicleColor || cp?.vehicleColor || '',
                      vehicleYear: baseDriver.vehicleYear || hydratedDriver?.vehicleYear || cp?.vehicleYear || 2023,
                      phone: baseDriver.phone || hydratedDriver?.phone || cp?.phone || '',
                      rating: baseDriver.rating || hydratedDriver?.rating || cp?.rating || 0,
                      lat:
                        typeof baseDriver.lat === 'number' && baseDriver.lat !== 0
                          ? baseDriver.lat
                          : typeof cp?.lat === 'number' && cp.lat !== 0
                          ? cp.lat
                          : hydratedDriver?.lat ?? 0,
                      lng:
                        typeof baseDriver.lng === 'number' && baseDriver.lng !== 0
                          ? baseDriver.lng
                          : typeof cp?.lng === 'number' && cp.lng !== 0
                          ? cp.lng
                          : hydratedDriver?.lng ?? 0,
                    }
                  : curr.driver,
              };
            });
          }
        } catch {}
      }
    };

    const unsubscribeRealtime = subscribeToCorridasRealtime({
      onUpdate: (updRide) => {
        if (!isMounted) return;
        const matchesId =
          Boolean(activeRide.id && updRide.id) &&
          String(updRide.id) === String(activeRide.id);
        const matchesCode =
          Boolean(activeRide.confirmationCode && updRide.confirmationCode) &&
          updRide.confirmationCode === activeRide.confirmationCode;
        const matchesPassenger =
          !updRide.passengerEmail ||
          !currentUser?.email ||
          normalizeEmail(updRide.passengerEmail) === normalizeEmail(currentUser.email);
        if ((matchesId || matchesCode) && matchesPassenger) {
          applyLatestRideUpdate(updRide);
        }
      },
    });

    const checkAccepted = async () => {
      try {
        let latestRide: Ride | null = null;
        if (activeRide.id && /^\d+$/.test(String(activeRide.id))) {
          latestRide = await getCorridaByIdSupabase(activeRide.id);
        } else if (currentUser) {
          const allUserRides = await getCorridasSupabase(currentUser);
          latestRide =
            (activeRide.confirmationCode
              ? allUserRides.find((r) => r.confirmationCode === activeRide.confirmationCode)
              : null) ||
            allUserRides[0] ||
            null;
        }
        if (latestRide) {
          const latestNorm = normalizeStage(String(latestRide.status || ''));
          const isStillSearchingInDb =
            latestNorm === 'pendente' ||
            latestNorm === 'aguardando' ||
            latestNorm === 'searching' ||
            latestNorm === 'procurando' ||
            latestNorm === 'procurando_motorista';
          if (isSearching && isStillSearchingInDb && Date.now() - searchCreatedMs >= RIDE_SEARCH_EXPIRATION_MS) {
            expireSearchingRideLocally();
            return;
          }
          await applyLatestRideUpdate(latestRide);
          return;
        }
        if (isSearching && !handledAccept && Date.now() - searchCreatedMs >= RIDE_SEARCH_EXPIRATION_MS) {
          expireSearchingRideLocally();
        }
      } catch {}
    };

    checkAccepted();
    const interval = setInterval(checkAccepted, isSearching ? 2500 : 3000);
    let expirationTimeout: ReturnType<typeof setTimeout> | null = null;
    if (isSearching) {
      const remainingMs = Math.max(0, searchCreatedMs + RIDE_SEARCH_EXPIRATION_MS - Date.now());
      expirationTimeout = setTimeout(() => {
        checkAccepted();
      }, remainingMs + 250);
    }

    let sessionAccessToken = SUPABASE_ANON_KEY;
    if (isSearching) {
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (data?.session?.access_token) {
            sessionAccessToken = data.session.access_token;
          }
        })
        .catch(() => {});
    }

    const handleCloseSearchingTab = () => {
      if (!isSearching || handledAccept) return;
      const rid = activeRide.id ? String(activeRide.id) : '';
      if (rid && /^\d+$/.test(rid)) {
        try {
          fetch(`${SUPABASE_URL}/rest/v1/corridas?id=eq.${encodeURIComponent(rid)}`, {
            method: 'PATCH',
            keepalive: true,
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${sessionAccessToken}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify({ status: 'cancelada' }),
          }).catch(() => {});
        } catch {}
      }
    };
    if (isSearching && typeof window !== 'undefined') {
      window.addEventListener('beforeunload', handleCloseSearchingTab);
      window.addEventListener('pagehide', handleCloseSearchingTab);
    }

    return () => {
      isMounted = false;
      unsubscribeRealtime();
      clearInterval(interval);
      if (expirationTimeout) clearTimeout(expirationTimeout);
      if (isSearching && typeof window !== 'undefined') {
        window.removeEventListener('beforeunload', handleCloseSearchingTab);
        window.removeEventListener('pagehide', handleCloseSearchingTab);
      }
    };
  }, [activeRide?.id, activeRide?.status, activeRide?.confirmationCode, activeRide?.createdAt, currentUser?.id, currentUser?.email]);

  // Hidrata automaticamente fotos do motorista e passageiro direto do Supabase sempre que abrir a chamada/corrida
  useEffect(() => {
    if (!activeRide) return;
    const needsPassengerPhoto = !activeRide.passengerAvatar;
    const needsDriverPhoto = Boolean(
      activeRide.driver && (!activeRide.driver.avatar || !activeRide.driver.vehiclePlate)
    );
    if (!needsPassengerPhoto && !needsDriverPhoto) return;

    let mounted = true;
    hydrateRidesWithUserPhotosSupabase([activeRide])
      .then(([hydrated]) => {
        if (!mounted || !hydrated) return;
        const nextPassengerAvatar = hydrated.passengerAvatar || activeRide.passengerAvatar || currentUser?.avatar || '';
        const nextDriver = hydrated.driver || activeRide.driver;
        if (
          nextPassengerAvatar !== (activeRide.passengerAvatar || '') ||
          nextDriver?.avatar !== activeRide.driver?.avatar ||
          nextDriver?.vehiclePlate !== activeRide.driver?.vehiclePlate
        ) {
          setActiveRide((curr) =>
            curr
              ? {
                  ...curr,
                  passengerAvatar: nextPassengerAvatar || curr.passengerAvatar,
                  driver: nextDriver
                    ? {
                        ...nextDriver,
                        avatar: nextDriver.avatar || curr.driver?.avatar || '',
                      }
                    : curr.driver,
                }
              : curr
          );
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [
    activeRide?.id,
    activeRide?.status,
    activeRide?.passengerAvatar,
    activeRide?.driver?.id,
    activeRide?.driver?.email,
    activeRide?.driver?.avatar,
    activeRide?.driver?.vehiclePlate,
    currentUser?.avatar,
  ]);

  // Sincroniza o pino do condutor EXCLUSIVAMENTE com a localização real salva no banco (sem movimento simulado)
  useEffect(() => {
    const st = String(activeRide?.status || '').toLowerCase();
    const isRideAccepted =
      st === 'accepted' ||
      st === 'aceita' ||
      st === 'driver_assigned' ||
      st === 'driver_arriving' ||
      st === 'chegou_coleta' ||
      st === 'in_progress' ||
      st === 'em_andamento';

    if (!activeRide || !activeRide.driver || !isRideAccepted) {
      setDriverPosition(undefined);
      return;
    }

    if (
      typeof activeRide.driver.lat === 'number' &&
      typeof activeRide.driver.lng === 'number' &&
      activeRide.driver.lat !== 0 &&
      activeRide.driver.lng !== 0
    ) {
      setDriverPosition({
        lat: activeRide.driver.lat,
        lng: activeRide.driver.lng,
      });
    }
  }, [activeRide?.id, activeRide?.status, activeRide?.driver?.lat, activeRide?.driver?.lng]);

  const isPassengerAccount = (user?: AppUser | null): boolean =>
    Boolean(user && !isAppUserAdmin(user) && !isAppUserDriver(user));

  const clearAllNotifications = (preserveEmailPendingBell?: string | null) => {
    deliveredPendingBellKeyRef.current = '';
    setNotifications([]);
    setCurrentToast(null);
    setIsNotifCenterOpen(false);
    if (preserveEmailPendingBell === undefined) {
      clearPendingConductorBellMessageLocal();
    } else if (preserveEmailPendingBell) {
      clearPendingConductorBellMessageLocal(preserveEmailPendingBell);
    }
  };

  // Dispatch a push notification
  const triggerPush = (title: string, message: string, type: 'ride' | 'financial' | 'safety' | 'system' = 'ride') => {
    const activeUser = currentUserRef.current;
    if (!activeUser) return;

    const candidateNotif: PushNotification = {
      id: `push-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      message,
      time: 'Agora',
      type,
      read: false,
    };

    if (isPassengerAccount(activeUser)) {
      if (!isPassengerBellNotificationAllowed(candidateNotif)) {
        return;
      }
    } else if (isConductorOrDocumentNotification(title, message)) {
      if (isAppUserAdmin(activeUser) || !isAppUserDriver(activeUser)) {
        return;
      }
      const approvalSt =
        currentDriverRef.current?.approvalStatus || activeUser.driverData?.approvalStatus;
      if (approvalSt === 'aprovado' && title.toUpperCase().includes('FALTANDO')) {
        return;
      }
    }

    setNotifications((prev) => [candidateNotif, ...prev]);
    setCurrentToast(candidateNotif);

    // Auto dismiss toast after 6 seconds
    setTimeout(() => {
      setCurrentToast((curr) => (curr?.id === candidateNotif.id ? null : curr));
    }, 6000);
  };

  const deliveredPendingBellKeyRef = useRef<string>('');
  const lastAccountIdentityRef = useRef<string>(
    initialUser
      ? `${initialUser.id || ''}:${normalizeEmail(initialUser.email)}:${String(initialUser.role || '').toLowerCase()}:${String(initialUser.tipo || '').toLowerCase()}`
      : ''
  );

  // Limpa notificações ao trocar/deslogar conta e remove avisos de condutor se conta logada for passageiro
  useEffect(() => {
    if (!currentUser) {
      lastAccountIdentityRef.current = '';
      deliveredPendingBellKeyRef.current = '';
      setNotifications([]);
      setCurrentToast(null);
      setIsNotifCenterOpen(false);
      return;
    }

    const nextIdentity = `${currentUser.id || ''}:${normalizeEmail(currentUser.email)}:${String(currentUser.role || '').toLowerCase()}:${String(currentUser.tipo || '').toLowerCase()}`;
    if (lastAccountIdentityRef.current && lastAccountIdentityRef.current !== nextIdentity) {
      deliveredPendingBellKeyRef.current = '';
      setNotifications([]);
      setCurrentToast(null);
      setIsNotifCenterOpen(false);
    }
    lastAccountIdentityRef.current = nextIdentity;

    if (isPassengerAccount(currentUser)) {
      clearPendingConductorBellMessageLocal(currentUser.email);
      setNotifications((prev) => {
        const filtered = prev.filter((n) => isPassengerBellNotificationAllowed(n));
        return filtered.length === prev.length ? prev : filtered;
      });
      setCurrentToast((curr) =>
        curr && !isPassengerBellNotificationAllowed(curr) ? null : curr
      );
    }
  }, [currentUser?.id, currentUser?.email, currentUser?.role, currentUser?.tipo]);

  useEffect(() => {
    if (!currentUser) return;
    if (isPassengerAccount(currentUser)) {
      clearPendingConductorBellMessageLocal(currentUser.email);
      return;
    }
    if (isAppUserAdmin(currentUser) || !isAppUserDriver(currentUser)) return;
    if (currentDriver.approvalStatus === 'aprovado') return;
    const email = normalizeEmail(currentUser.email);
    if (!email) return;

    let cancelled = false;
    fetchPendingConductorBellMessageCloud(email)
      .then((record) => {
        if (cancelled || !record || !record.message) return;
        const latestUser = currentUserRef.current;
        if (!latestUser || isAppUserAdmin(latestUser) || !isAppUserDriver(latestUser)) return;
        const deliveryKey = `${email}:${record.sentAt}`;
        if (deliveredPendingBellKeyRef.current === deliveryKey) return;
        deliveredPendingBellKeyRef.current = deliveryKey;
        triggerPush(
          record.title || 'RACE • Aguardando Completar Cadastro',
          record.message,
          record.missingItems.length > 0 ? 'system' : 'safety'
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.email, currentUser?.role, currentUser?.tipo, currentDriver.approvalStatus]);

  // Passenger confirma corrida -> só cria e abre "Procurando..." DEPOIS que o INSERT no Supabase der sucesso
  const handleStartRide = async (
    ride: Ride
  ): Promise<{ success: boolean; error?: string; ride?: Ride }> => {
    if (passengerDebt.isBlocked && passengerDebt.debtAmount > 0) {
      const debtMsg = `Quite o valor de R$ ${passengerDebt.debtAmount.toFixed(2).replace('.', ',')} via PIX Asaas antes de solicitar nova corrida.`;
      return { success: false, error: debtMsg };
    }
    const isCash = ride.paymentMethod === 'money' || ride.paymentMethod === 'dinheiro';
    const isCreditCovered =
      ride.paymentMethod === 'race_pay' &&
      Number(ride.creditUsed || 0) > 0 &&
      Number(ride.price || 0) <= 0 &&
      ride.paymentStatus === 'paid';
    const isAsaasConfirmed =
      ride.asaasStatus === 'RECEIVED' || ride.asaasStatus === 'CONFIRMED';

    if (!isCash && !isCreditCovered && (!isAsaasConfirmed || ride.paymentStatus !== 'paid')) {
      const payMsg = 'Aguarde a confirmação real do pagamento no Asaas (PIX ou Cartão) ou escolha Dinheiro.';
      return { success: false, error: payMsg };
    }

    const confirmationCode = ride.confirmationCode || generateUniqueRideConfirmationCode();
    const resolvedPassengerAvatar = ride.passengerAvatar || currentUser?.avatar || '';
    const startedRide: Ride = {
      ...ride,
      passengerId: ride.passengerId || currentUser?.id,
      passengerEmail: ride.passengerEmail || currentUser?.email,
      passengerAvatar: resolvedPassengerAvatar,
      paymentMethod: isCreditCovered ? 'race_pay' : isCash ? 'dinheiro' : ride.paymentMethod,
      paymentStatus: isCash ? 'pending' : 'paid',
      status: 'pendente',
      confirmationCode,
    };

    const saveRes = await saveCorridaSupabase(startedRide, currentUser);
    if (!saveRes.success) {
      if (saveRes.error && saveRes.error !== 'Não conseguimos chamar agora. Tente de novo.') {
        console.warn('Erro ao registrar corrida:', saveRes.error);
      }
      return { success: false, error: 'Não conseguimos chamar agora. Tente de novo.' };
    }

    const syncedRide: Ride = {
      ...startedRide,
      id: saveRes.id || startedRide.id,
    };

    setActiveRide(syncedRide);
    if (!resolvedPassengerAvatar && (currentUser?.email || currentUser?.id)) {
      fetchUsuarioPhotoByIdentity({ id: currentUser?.id, email: currentUser?.email })
        .then((prof) => {
          if (prof?.avatar) {
            setActiveRide((curr) =>
              curr && curr.confirmationCode === confirmationCode
                ? { ...curr, passengerAvatar: prof.avatar }
                : curr
            );
          }
        })
        .catch(() => {});
    }
    setRidesHistory((prev) => [
      syncedRide,
      ...prev.filter((r) => (syncedRide.id ? r.id !== syncedRide.id : r !== syncedRide)),
    ]);

    // Deduz crédito RACE utilizado pelo passageiro (parcial ou total)
    const creditUsedAmount = Number(ride.creditUsed || 0);
    if (creditUsedAmount > 0 && (currentUser?.id || currentUser?.email)) {
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const optimisticSaldo = Math.max(
          0,
          Number((Number(prev.creditBalance || 0) - creditUsedAmount).toFixed(2))
        );
        const nextUser = { ...prev, creditBalance: optimisticSaldo };
        saveSessionUser(nextUser);
        return nextUser;
      });
      deductPassengerCreditSupabase({
        userId: currentUser?.id,
        email: currentUser?.email,
        amountUsed: creditUsedAmount,
      })
        .then((res) => {
          if (res.success && typeof res.newBalance === 'number') {
            setCurrentUser((prev) => {
              if (!prev) return prev;
              const nextUser = { ...prev, creditBalance: res.newBalance };
              saveSessionUser(nextUser);
              return nextUser;
            });
          }
        })
        .catch(() => {});
    }

    // Dinheiro e 100% Crédito NÃO passam pelo Asaas — só grava pagamento Asaas quando há valor pago via PIX / Cartão
    if (!isCash && !isCreditCovered && syncedRide.price > 0) {
      savePagamentoSupabase({
        id_motorista: syncedRide.driver?.id || '',
        nome_motorista: syncedRide.driver?.name || '',
        email_motorista: syncedRide.driver?.email || '',
        valor: syncedRide.price,
        tipo: 'corrida',
        status: 'pago',
        chave_pix: '',
      }).catch(() => {});
    }
    setIsFullMapOpen(true);

    // Notificação silenciosa para o radar (apenas quando conta logada for condutor/ADM)
    if (!isPassengerAccount(currentUserRef.current)) {
      const driverAlert: PushNotification = {
        id: `driver-call-${Date.now()}`,
        title: isCash
          ? `💵 Pagamento em DINHEIRO - Receba ${`R$ ${ride.price.toFixed(2).replace('.', ',')}`} do passageiro`
          : isCreditCovered
          ? '🎟️ Nova corrida (Crédito RACE) - Aceitar'
          : '🔔 Nova corrida - Aceitar',
        message: `${ride.passengerName || 'Passageiro'} • ${ride.pickup.address} → ${ride.destination.address} (R$ ${(ride.originalPrice ?? ride.price).toFixed(2).replace('.', ',')})`,
        time: 'Agora',
        type: 'ride',
        read: false,
      };
      setNotifications((prev) => [driverAlert, ...prev]);
    }

    return { success: true, ride: syncedRide };
  };

  // Complete active ride - fecha mapa e abre modal de Avaliação
  const handleCompleteRide = () => {
    if (!activeRide) return;
    const isCash = activeRide.paymentMethod === 'money' || activeRide.paymentMethod === 'dinheiro';
    const finalStatus = 'finalizada';
    const targetDriver = activeRide.driver || currentDriver;
    const fareForSplit = activeRide.originalPrice ?? activeRide.price;
    const split = calculateRideSplitForDriver(
      fareForSplit,
      targetDriver,
      activeRide.createdAt
    );

    const updatedRide: Ride = {
      ...activeRide,
      driverEarnings: split.driverEarnings,
      platformFee: split.platformFee,
      paymentMethod: isCash ? 'dinheiro' : activeRide.paymentMethod,
      status: finalStatus,
      completedAt: new Date().toISOString(),
    };
    setActiveRide(updatedRide);
    setCompletedRideForRating(updatedRide);
    setIsRatingModalOpen(true);
    setIsFullMapOpen(false); // Retorna do mapa para tela de avaliação
    notifyRideFinished();

    if (activeRide.id && /^\d+$/.test(String(activeRide.id))) {
      updateCorridaStatusSupabase(
        activeRide.id,
        finalStatus,
        isCash ? 'dinheiro' : undefined,
        {
          valor_motorista: split.driverEarnings,
          valor_race: split.platformFee,
        }
      ).catch(() => {});
    }

    // Verifica bônus de indicação do passageiro (1ª corrida finalizada -> R$ 10,00 de crédito para quem indicou)
    if (activeRide.passengerId || activeRide.passengerEmail || currentUser?.id || currentUser?.email) {
      checkAndAwardReferralBonusSupabase({
        userId: activeRide.passengerId || currentUser?.id,
        userEmail: activeRide.passengerEmail || currentUser?.email,
      }).catch(() => {});
    }

    // Credita o valor líquido da corrida (85%) na carteira do motorista
    if (activeRide.driver?.id) {
      const updatedBalance = !isCash
        ? addDriverEarnings(activeRide.driver.id, split.driverEarnings)
        : getDriverBalance(activeRide.driver.id, activeRide.driver.walletBalance || 0);

      if (!isCash) {
        syncDriverWalletSaldoSupabase({
          driverId: activeRide.driver.id,
          driverEmail: activeRide.driver.email,
          saldo: updatedBalance,
        }).catch(() => {});
      }

      checkAndAwardReferralBonusSupabase({
        driverId: activeRide.driver.id,
        driverEmail: activeRide.driver.email,
      }).catch(() => {});

      setCurrentDriver((prev) => {
        if (!prev) return prev;
        if (prev.id === activeRide.driver?.id) {
          return {
            ...prev,
            walletBalance: updatedBalance,
            earningsToday: (prev.earningsToday || 0) + split.driverEarnings,
            earningsWeek: (prev.earningsWeek || 0) + split.driverEarnings,
          };
        }
        return prev;
      });
      setDrivers((prev) =>
        prev.map((d) =>
          d.id === activeRide.driver?.id
            ? {
                ...d,
                walletBalance: updatedBalance,
                earningsToday: d.earningsToday + split.driverEarnings,
                earningsWeek: d.earningsWeek + split.driverEarnings,
              }
            : d
        )
      );
    }

    triggerPush(
      '🏁 Viagem Finalizada!',
      isCash
        ? `Corrida em dinheiro (R$ ${activeRide.price.toFixed(2).replace('.', ',')}) finalizada! Avalie seu condutor.`
        : `Corrida finalizada! Avalie seu condutor.`,
      'ride'
    );
  };

  // Limpar corrida finalizada do celular do cliente e voltar para a tela inicial pronto para chamar outra
  const handleReturnToHomeAfterRide = () => {
    if (activeRide) {
      const finishedEntry: Ride = {
        ...activeRide,
        status: 'finalizada',
        completedAt: activeRide.completedAt || new Date().toISOString(),
      };
      setRidesHistory((prev) => [
        finishedEntry,
        ...prev.filter((r) => (finishedEntry.id ? String(r.id) !== String(finishedEntry.id) : r !== activeRide)),
      ]);
    }
    cancelVoiceSpeech();
    setActiveRide(null);
    setIsFullMapOpen(false);
    setDriverPosition(undefined);
    setCompletedRideForRating(null);
    setIsRatingModalOpen(false);
    setDestination(null);
    setHasSearchedRoute(false);
    setActiveTab('rides');
    refreshRidesHistory(currentUser);
  };

  // Submit rating
  const handleSubmitRating = (rating: number, comment: string, issueComment?: string) => {
    const targetRide = completedRideForRating || activeRide;
    if (!targetRide) return;

    const finalizedRide: Ride = {
      ...targetRide,
      passengerId: currentUser?.id,
      passengerEmail: currentUser?.email,
      passengerName: currentUser?.name || targetRide.passengerName || 'Passageiro',
      ratingGivenToDriver: rating,
      ratingComment: comment,
      issueComment: issueComment,
    };
    setRidesHistory((prev) => [
      finalizedRide,
      ...prev.filter((r) => (finalizedRide.id ? r.id !== finalizedRide.id : r !== targetRide)),
    ]);
    saveIsolatedRide(finalizedRide, currentUser);

    // Salva avaliação real na memória da sessão e no Supabase
    saveDriverReview({
      rideId: finalizedRide.id,
      driverId: targetRide.driver?.id || '',
      driverName: targetRide.driver?.name || '',
      driverVehicle: targetRide.driver?.vehicleModel
        ? `${targetRide.driver.vehicleModel} - ${targetRide.driver.vehiclePlate}`
        : '',
      passengerName: currentUser?.name || targetRide.passengerName || 'Passageiro',
      passengerEmail: currentUser?.email,
      rating,
      comment,
      issueComment,
    });

    // Atualiza a média de avaliação do condutor
    if (targetRide.driver?.id) {
      const driverId = targetRide.driver.id;
      setDrivers((prev) =>
        prev.map((d) => {
          if (d.id === driverId) {
            const currentTotal = d.totalRides || 0;
            const newAverage = Number(((d.rating * currentTotal + rating) / (currentTotal + 1)).toFixed(2));
            return {
              ...d,
              rating: newAverage,
              totalRides: currentTotal + 1,
            };
          }
          return d;
        })
      );

      setCurrentDriver((prev) => {
        if (!prev) return prev;
        const currentTotal = prev.totalRides || 0;
        const newAverage = Number(((prev.rating * currentTotal + rating) / (currentTotal + 1)).toFixed(2));
        return {
          ...prev,
          rating: newAverage,
          totalRides: currentTotal + 1,
        };
      });
    }

    setActiveRide(null);
    setCompletedRideForRating(null);
    setIsRatingModalOpen(false);

    triggerPush(
      '⭐ Obrigado pela Avaliação!',
      `Sua nota de ${rating} estrelas foi registrada com sucesso!`,
      'safety'
    );
  };

  // Confirm & Cancel active ride (para tudo, atualiza status 'cancelada' no Supabase e volta para o mapa limpo)
  const handleConfirmCancelRide = async () => {
    if (isCancellingRide) return;
    setIsCancellingRide(true);
    try {
      cancelVoiceSpeech();
      let targetRideId = activeRide?.id ? String(activeRide.id) : '';
      if ((!targetRideId || !/^\d+$/.test(targetRideId)) && currentUser) {
        try {
          const userRides = await getCorridasSupabase(currentUser);
          const match =
            (activeRide?.confirmationCode
              ? userRides.find((r) => r.confirmationCode === activeRide.confirmationCode)
              : null) || userRides[0];
          if (match?.id && /^\d+$/.test(String(match.id))) {
            targetRideId = String(match.id);
          }
        } catch {}
      }

      if (targetRideId && /^\d+$/.test(targetRideId)) {
        await updateCorridaStatusSupabase(targetRideId, 'cancelada').catch(() => false);
      }

      setRidesHistory((prev) =>
        prev.map((r) =>
          (targetRideId && String(r.id) === targetRideId) ||
          (activeRide?.confirmationCode && r.confirmationCode === activeRide.confirmationCode)
            ? { ...r, status: 'cancelada' }
            : r
        )
      );
      setActiveRide(null);
      setIsFullMapOpen(false);
      setDriverPosition(undefined);
      setCompletedRideForRating(null);
      setIsRatingModalOpen(false);
      setIsCancelConfirmOpen(false);
      setActiveTab('rides');
      triggerPush(
        '❌ Corrida Cancelada',
        'A corrida foi cancelada. Nenhum valor adicional foi cobrado.',
        'system'
      );
    } finally {
      setIsCancellingRide(false);
    }
  };

  const handleRequestCancelRide = () => {
    setIsCancelConfirmOpen(true);
  };

  // Delivery Flash order -> direciona para pagamento obrigatório antes de chamar motoboy
  const handleStartDelivery = (ride: Ride) => {
    const isCash = ride.paymentMethod === 'money' || ride.paymentMethod === 'dinheiro';
    const isAsaasConfirmed =
      ride.asaasStatus === 'RECEIVED' || ride.asaasStatus === 'CONFIRMED';
    if (!isCash && (!isAsaasConfirmed || ride.paymentStatus !== 'paid')) {
      setPickup(ride.pickup);
      setDestination(ride.destination);
      setSelectedCategory('moto_entrega');
      setActiveTab('rides');
      triggerPush(
        'Pague primeiro para chamar o motorista',
        'Conclua o pagamento no Asaas (PIX/Cartão) ou escolha Dinheiro na aba CORRIDA antes de chamar o motoboy.',
        'ride'
      );
      return;
    }
    void handleStartRide(ride).then((res) => {
      if (!res.success && res.error) {
        triggerPush('Não foi possível chamar', res.error, 'ride');
      }
    });
  };

  // Map interaction
  const handleMapClick = (coords: { lat: number; lng: number; address: string }) => {
    if (mapSelectionMode === 'pickup') {
      setPickup(coords);
      setMapSelectionMode(null);
      triggerPush('📍 Ponto de Embarque Marcado', coords.address, 'system');
    } else if (mapSelectionMode === 'destination') {
      setDestination(coords);
      setMapSelectionMode(null);
      triggerPush('🏁 Destino Marcado', coords.address, 'system');
    }
  };

  // Driver register / updates (100% Supabase)
  const handleRegisterDriver = (newDriver: Driver) => {
    // TRAVA ABSOLUTA DE ADM: ADM nunca pode virar motorista nem sobrescrever tipo=ADM no Supabase
    if (
      isAppUserAdmin(currentUser) ||
      isPrimaryAdmEmail(newDriver.email) ||
      String(newDriver.vehiclePlate || '').trim().toUpperCase() === 'ADM-2026'
    ) {
      setActiveTab('admin');
      return;
    }
    const isConfigured =
      newDriver.categoryConfigured !== false &&
      Boolean(newDriver.vehiclePlate?.trim() && newDriver.vehicleModel?.trim());
    const effectiveApproval = newDriver.approvalStatus || 'pendente';
    const isApproved = effectiveApproval === 'aprovado';
    const normalizedDriver: Driver = {
      ...newDriver,
      approvalStatus: effectiveApproval,
      categoryConfigured: isConfigured,
      status: !isConfigured
        ? 'offline'
        : isApproved
        ? newDriver.status === 'online'
          ? 'online'
          : 'offline'
        : effectiveApproval === 'reprovado'
        ? 'offline'
        : 'pending_approval',
    };
    setDrivers((prev) => [
      normalizedDriver,
      ...prev.filter(
        (d) =>
          d.id !== normalizedDriver.id &&
          normalizeEmail(d.email) !== normalizeEmail(normalizedDriver.email)
      ),
    ]);
    setCurrentDriver(normalizedDriver);

    const isMoto = normalizedDriver.category === 'moto_entrega';
    const userTipo = isMoto ? 'motoboy' : 'driver';

    // Sincroniza a conta isolada no Supabase
    saveUserAccount({
      id: normalizedDriver.id,
      name: normalizedDriver.name,
      email: normalizedDriver.email,
      phone: normalizedDriver.phone,
      password: normalizedDriver.password,
      role: isMoto ? 'motoboy' : 'driver',
      tipo: userTipo,
      placa: normalizedDriver.vehiclePlate,
      avatar: normalizedDriver.avatar,
      rating: normalizedDriver.rating,
      driverData: normalizedDriver,
      createdAt: new Date().toISOString(),
    });

    triggerPush(
      !isConfigured
        ? 'Escolha sua categoria no app'
        : isApproved
        ? '🎉 Bem-vindo à RACE!'
        : '⏳ Cadastro em análise pelo ADM',
      !isConfigured
        ? `Olá ${normalizedDriver.name}! Escolha sua categoria e informe os dados do veículo e documentos.`
        : isApproved
        ? `Cadastro de ${normalizedDriver.name} aprovado! ${getDriverEarningsStatusText(false)}.`
        : `Recebemos sua CNH (frente e verso), CRLV e dados do veículo. Assim que o ADM aprovar, você poderá ficar ONLINE.`,
      isApproved ? 'financial' : 'system'
    );
  };

  const handleUpdateDriver = (updated: Driver) => {
    // Trava de segurança: ADM em pré-visualização NUNCA sobrescreve seu registro tipo=ADM no Supabase
    if (
      isAppUserAdmin(currentUser) ||
      isPrimaryAdmEmail(updated.email) ||
      String(updated.vehiclePlate || '').trim().toUpperCase() === 'ADM-2026'
    ) {
      setCurrentDriver(updated);
      return;
    }
    const isConfigured =
      updated.categoryConfigured !== false &&
      Boolean(updated.vehiclePlate?.trim() && updated.vehicleModel?.trim());
    const effectiveApproval = updated.approvalStatus || 'pendente';
    const isApproved = effectiveApproval === 'aprovado';
    const safeUpdated: Driver = {
      ...updated,
      approvalStatus: effectiveApproval,
      categoryConfigured: isConfigured,
      status: !isConfigured
        ? 'offline'
        : isApproved
        ? updated.status
        : effectiveApproval === 'reprovado'
        ? 'offline'
        : 'pending_approval',
    };
    setCurrentDriver(safeUpdated);
    setDrivers((prev) => [
      safeUpdated,
      ...prev.filter(
        (d) =>
          d.id !== safeUpdated.id &&
          normalizeEmail(d.email) !== normalizeEmail(safeUpdated.email)
      ),
    ]);

    if (safeUpdated.email) {
      const isMoto = safeUpdated.category === 'moto_entrega';
      const userTipo = isMoto ? 'motoboy' : 'driver';

      saveUserAccount({
        id: safeUpdated.id,
        name: safeUpdated.name,
        email: safeUpdated.email,
        phone: safeUpdated.phone,
        password: safeUpdated.password,
        role: isMoto ? 'motoboy' : 'driver',
        tipo: userTipo,
        placa: safeUpdated.vehiclePlate,
        avatar: safeUpdated.avatar,
        rating: safeUpdated.rating,
        driverData: safeUpdated,
        createdAt: safeUpdated.registrationDate || new Date().toISOString(),
      }, false);
    }
  };

  const handleToggleDriverStatus = (driverId: string) => {
    setDrivers((prev) =>
      prev.map((d) => {
        if (d.id !== driverId) return d;
        if (d.approvalStatus !== 'aprovado') {
          return {
            ...d,
            status: d.approvalStatus === 'reprovado' ? 'offline' : 'pending_approval',
          };
        }
        const nextStatus: 'online' | 'offline' = d.status === 'online' ? 'offline' : 'online';
        updateDriverOnlineStatusSupabase({
          id: d.id,
          email: d.email,
          status: nextStatus,
          lat: d.lat,
          lng: d.lng,
        }).catch(() => {});
        return { ...d, status: nextStatus };
      })
    );
  };

  const handleRenewWeeklyPlan = (driverTarget?: Driver | null) => {
    const target = driverTarget || currentDriver;
    if (!target) return;
    const now = new Date();
    const updated: Driver = {
      ...target,
      approvalStatus: 'aprovado',
      rejectionReason: '',
      approvedAt: target.approvedAt || now.toISOString(),
      cnhVerified: true,
      vehicleVerified: true,
      weeklyFeePaidAt: now.toISOString(),
      weeklyFeeExpiresAt: null,
      weeklyPlanExpiresAt: null,
      weeklyPlanActive: true,
      weeklyPlanPrice: WEEKLY_FEE,
      status: 'online',
    };
    handleUpdateDriver(updated);
    if (currentUser?.driverData?.id === updated.id) {
      setCurrentUser((prev) => (prev ? { ...prev, driverData: updated } : null));
    }
    triggerPush(
      '🎉 Status Online Ativado!',
      `${getDriverEarningsStatusText(false)}. Sem taxa semanal ou mensalidade!`,
      'financial'
    );
    try {
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
    } catch {}
  };

  const handleApproveDriver = (driverId: string) => {
    setDrivers((prev) =>
      prev.map((d) =>
        d.id === driverId
          ? {
              ...d,
              approvalStatus: 'aprovado',
              rejectionReason: '',
              approvedAt: new Date().toISOString(),
              cnhVerified: true,
              vehicleVerified: true,
              weeklyFeeExpiresAt: null,
              weeklyPlanExpiresAt: null,
              weeklyPlanActive: true,
              status: d.status === 'pending_approval' ? 'offline' : d.status,
            }
          : d
      )
    );
    triggerPush('🛡️ Auditoria Aprovada', 'Motorista aprovado com sucesso! Já pode ficar ONLINE.', 'safety');
  };

  const handleApproveDriverApplication = (email: string, updatedDriver?: Driver) => {
    const cleanEmail = normalizeEmail(email);
    setDrivers((prev) => {
      const exists = prev.some((d) => normalizeEmail(d.email) === cleanEmail);
      if (!exists && updatedDriver) {
        return [updatedDriver, ...prev];
      }
      return prev.map((d) =>
        normalizeEmail(d.email) === cleanEmail
          ? {
              ...d,
              ...(updatedDriver || {}),
              approvalStatus: 'aprovado',
              rejectionReason: '',
              approvedAt: updatedDriver?.approvedAt || new Date().toISOString(),
              cnhVerified: true,
              vehicleVerified: true,
              status: d.status === 'online' ? 'online' : 'offline',
            }
          : d
      );
    });
    if (normalizeEmail(currentDriver.email) === cleanEmail) {
      setCurrentDriver((prev) => ({
        ...prev,
        ...(updatedDriver || {}),
        approvalStatus: 'aprovado',
        rejectionReason: '',
        cnhVerified: true,
        vehicleVerified: true,
        status: prev.status === 'online' ? 'online' : 'offline',
      }));
    }
    triggerPush('🛡️ Motorista Aprovado', `Cadastro de ${email} aprovado! Condutor liberado para ficar ONLINE.`, 'safety');
  };

  const handleRejectDriverApplication = (email: string, reason: string) => {
    const cleanEmail = normalizeEmail(email);
    setDrivers((prev) =>
      prev.map((d) =>
        normalizeEmail(d.email) === cleanEmail
          ? {
              ...d,
              approvalStatus: 'reprovado',
              rejectionReason: reason,
              cnhVerified: false,
              vehicleVerified: false,
              status: 'offline',
            }
          : d
      )
    );
    if (normalizeEmail(currentDriver.email) === cleanEmail) {
      setCurrentDriver((prev) => ({
        ...prev,
        approvalStatus: 'reprovado',
        rejectionReason: reason,
        cnhVerified: false,
        vehicleVerified: false,
        status: 'offline',
      }));
    }
    triggerPush(
      'Documento Reprovado',
      reason || 'Seu documento [CNH Frente] foi reprovado. Envie novamente.',
      'safety'
    );
  };

  const handleApproveWeeklyPayment = (driver: Driver) => {
    const now = new Date();
    const updated: Driver = {
      ...driver,
      approvalStatus: 'aprovado',
      rejectionReason: '',
      approvedAt: driver.approvedAt || now.toISOString(),
      cnhVerified: true,
      vehicleVerified: true,
      weeklyFeePaidAt: now.toISOString(),
      weeklyFeeExpiresAt: null,
      weeklyPlanExpiresAt: null,
      weeklyPlanActive: true,
      weeklyPlanPrice: WEEKLY_FEE,
      status: 'online',
      pendingPayment: driver.pendingPayment
        ? {
            ...driver.pendingPayment,
            status: 'approved',
          }
        : null,
    };
    handleUpdateDriver(updated);
    if (currentUser?.driverData?.id === updated.id) {
      setCurrentUser((prev) => (prev ? { ...prev, driverData: updated } : null));
    }

    // Salvar na tabela public.pagamentos no Supabase (id gerado automaticamente)
    savePagamentoSupabase({
      id_motorista: driver.id,
      nome_motorista: driver.name,
      email_motorista: driver.email,
      valor: driver.walletBalance || 0,
      status: 'approved',
      chave_pix: driver.pixKey || '',
    });

    triggerPush(
      'Cadastro Ativo!',
      `${driver.name} está ONLINE! ${getDriverEarningsStatusText(false)}.`,
      'financial'
    );
    try {
      confetti({ particleCount: 75, spread: 80, origin: { y: 0.6 } });
    } catch {}
  };

  const handleRejectWeeklyPayment = (driver: Driver) => {
    const updated: Driver = {
      ...driver,
      pendingPayment: driver.pendingPayment
        ? {
            ...driver.pendingPayment,
            status: 'rejected',
          }
        : null,
    };
    handleUpdateDriver(updated);
    if (currentUser?.driverData?.id === updated.id) {
      setCurrentUser((prev) => (prev ? { ...prev, driverData: updated } : null));
    }

    // Salvar na tabela public.pagamentos no Supabase (id gerado automaticamente)
    savePagamentoSupabase({
      id_motorista: driver.id,
      nome_motorista: driver.name,
      email_motorista: driver.email,
      valor: 0,
      status: 'rejected',
      chave_pix: driver.pixKey || '',
    });

    triggerPush(
      'Solicitação Atualizada',
      `O registro de ${driver.name} foi atualizado pelo administrador.`,
      'financial'
    );
  };

  // Admin Management: Remover Motorista Individual
  const handleRemoveDriver = (driverId: string, email: string) => {
    const cleanEmail = normalizeEmail(email);
    setDrivers((prev) => prev.filter((d) => String(d.id) !== String(driverId) && (!cleanEmail || normalizeEmail(d.email) !== cleanEmail)));
    setRidesHistory((prev) =>
      prev.filter(
        (r) =>
          String(r.driver?.id || '') !== String(driverId) &&
          (!cleanEmail || normalizeEmail(r.driver?.email || '') !== cleanEmail)
      )
    );
    triggerPush('🗑️ Cadastro Removido', `O cadastro do motorista ${email} foi excluído com sucesso.`, 'system');
  };

  // Admin Management: Remover Passageiro Individual
  const handleRemovePassenger = (passengerId: string, email: string) => {
    const cleanEmail = normalizeEmail(email);
    setPassengers((prev) => prev.filter((p) => String(p.id) !== String(passengerId) && (!cleanEmail || normalizeEmail(p.email) !== cleanEmail)));
    setRidesHistory((prev) =>
      prev.filter(
        (r) =>
          String(r.passengerId || '') !== String(passengerId) &&
          (!cleanEmail || normalizeEmail(r.passengerEmail || '') !== cleanEmail)
      )
    );
    triggerPush('🗑️ Passageiro Removido', `O cadastro do passageiro ${email} foi excluído com sucesso.`, 'system');
  };

  // Admin Management: Ativar TODOS os motoristas/motoboys
  const handleActivateAllDrivers = () => {
    const updated = activateAllDriverAccounts(drivers);
    setDrivers(updated);
    triggerPush(
      '✅ Todos os Cadastros Ativados',
      `Todos os ${updated.length} condutores foram ativados permanentemente e liberados para ficar ONLINE!`,
      'financial'
    );
    try {
      confetti({ particleCount: 80, spread: 90, origin: { y: 0.6 } });
    } catch {}
  };

  // Admin Management: Remover e Zerar TODOS os cadastros e dados de teste
  const handleRemoveAllAccounts = async () => {
    await deleteAllUserAccounts();
    setDrivers([]);
    setPassengers([]);
    setRidesHistory([]);
    setActiveRide(null);
    clearWalletMemoryCache();
    clearReviewsCache();
    triggerPush(
      '🗑️ Dados Zerados no Supabase',
      'Todos os cadastros não-ADM, corridas e pagamentos foram zerados com sucesso.',
      'system'
    );
  };

  const loadRoleScopedDataAfterLogin = async (user: AppUser) => {
    try {
      if (isAppUserAdmin(user)) {
        const [allDrivers, onlineRpcDrivers, allPassengers, appsMap] = await Promise.all([
          getAllDriversFromSupabase().catch(() => []),
          getOnlineDriversFromSupabase().catch(() => []),
          getAllPassengersFromSupabase().catch(() => []),
          fetchDriverApplicationsSupabase().catch(() => ({})),
        ]);
        const mergedMap = new Map<string, Driver>();
        [...allDrivers, ...onlineRpcDrivers].forEach((drv) => {
          const emailKey = (drv.email || '').trim().toLowerCase();
          const hydrated = mergeDriverWithApplication(drv, emailKey ? (appsMap as Record<string, any>)[emailKey] : undefined);
          const k = hydrated.id || hydrated.email || `${hydrated.name}-${hydrated.vehiclePlate}`;
          if (k) mergedMap.set(k, hydrated);
        });
        setDrivers(Array.from(mergedMap.values()));
        setPassengers(allPassengers);
      } else {
        setPassengers([]);
        const onlineDrivers = await getOnlineDriversFromSupabase().catch(() => []);
        setDrivers(
          onlineDrivers.filter((d) => d.status === 'online' && d.approvalStatus === 'aprovado')
        );
      }
    } catch {}
  };

  // Auth success handler: direciona cada perfil direto para sua tela oficial com isolamento por login
  const handleAuthSuccess = (user: AppUser, driver?: Driver) => {
    clearWalletMemoryCache();
    clearReviewsCache();
    clearAllNotifications(isAppUserDriver(user) ? '' : undefined);
    setRidesHistory([]);
    setActiveRide(null);
    setIsCancelConfirmOpen(false);
    setIsCancellingRide(false);
    setCompletedRideForRating(null);
    setIsRatingModalOpen(false);
    setIsFullMapOpen(false);
    setDriverPosition(undefined);
    setPickup(null);
    setDestination(null);
    setPassengers([]);
    setDrivers([]);
    setPassengerDebt({ debtAmount: 0, isBlocked: false, unpaidRideIds: [] });

    const isAdminUser = isAppUserAdmin(user);
    const sanitizedUser: AppUser = isAdminUser
      ? { ...user, role: 'admin', tipo: 'ADM', isAdmin: true, placa: '', driverData: undefined }
      : user;

    currentUserRef.current = sanitizedUser;
    setCurrentUser(sanitizedUser);
    saveSessionUser(sanitizedUser);
    setHasSearchedRoute(false);
    if (!isAdminUser && driver) {
      const isConfigured =
        driver.categoryConfigured !== false &&
        Boolean(driver.vehiclePlate?.trim() && driver.vehicleModel?.trim()) &&
        driver.requirementsConfirmed === true &&
        driver.documentosAceitos !== false;
      const isApproved = driver.approvalStatus === 'aprovado';
      const nextDrv: Driver = {
        ...driver,
        approvalStatus: driver.approvalStatus || 'pendente',
        categoryConfigured: isConfigured,
        status:
          isConfigured && isApproved && driver.status === 'online'
            ? 'online'
            : isApproved
            ? 'offline'
            : driver.approvalStatus === 'reprovado'
            ? 'offline'
            : 'pending_approval',
      };
      setCurrentDriver(nextDrv);
      if (isConfigured && isApproved && nextDrv.status === 'online') {
        captureAndSyncDriverGps(nextDrv, 'online');
      }
    } else {
      setCurrentDriver(DEFAULT_NEW_DRIVER);
    }
    const isDriverUser =
      !isAdminUser &&
      (isAppUserDriver(sanitizedUser) || Boolean(driver) || Boolean(sanitizedUser.driverData));
    setActiveTab(isAdminUser ? 'admin' : isDriverUser ? 'driver_portal' : 'rides');
    loadRoleScopedDataAfterLogin(sanitizedUser);
    setLoginSuccessBanner(null);
  };

  const handleLogout = () => {
    if (currentDriver?.email) {
      updateDriverOnlineStatusSupabase({
        id: currentDriver.id,
        email: currentDriver.email,
        status: 'offline',
      }).catch(() => {});
    }
    signOutSupabase().catch(() => {});
    saveSessionUser(null);
    purgeLegacyTestLocalStorage(false);
    clearAllNotifications();
    clearWalletMemoryCache();
    clearReviewsCache();
    currentUserRef.current = null;
    setCurrentUser(null);
    setHasSearchedRoute(false);
    setPickup(null);
    setDestination(null);
    setCurrentDriver(DEFAULT_NEW_DRIVER);
    setDrivers([]);
    setPassengers([]);
    setRidesHistory([]);
    setActiveRide(null);
    setIsCancelConfirmOpen(false);
    setIsCancellingRide(false);
    setCompletedRideForRating(null);
    setIsRatingModalOpen(false);
    setIsFullMapOpen(false);
    setDriverPosition(undefined);
    setPassengerDebt({ debtAmount: 0, isBlocked: false, unpaidRideIds: [] });
    setActiveTab('rides');
  };

  const visibleNotifications = isPassengerAccount(currentUser)
    ? notifications.filter((n) => isPassengerBellNotificationAllowed(n))
    : notifications;
  const unreadNotifsCount = visibleNotifications.filter((n) => !n.read).length;

  const handleMapDriverPositionUpdate = useCallback((pos: { lat: number; lng: number }) => {
    setDriverPosition((prev) => {
      if (prev && prev.lat === pos.lat && prev.lng === pos.lng) return prev;
      return pos;
    });
  }, []);

  // Reusable real-time GPS map component instance (SOMENTE motoristas APROVADOS e ONLINE com categoria configurada)
  const mapElement = (
    <MapRealtime
      drivers={drivers.filter(
        (d) =>
          d.status === 'online' &&
          d.approvalStatus === 'aprovado' &&
          d.categoryConfigured !== false &&
          d.documentosAceitos !== false
      )}
      pickup={pickup}
      destination={destination}
      activeDriver={activeRide?.driver || null}
      rideStatus={activeRide?.status || 'idle'}
      driverPosition={driverPosition}
      onMapClick={handleMapClick}
      selectionMode={mapSelectionMode}
    />
  );

  if (isPrivacyPageOpen) {
    return <PrivacyPolicyPage onBack={closePrivacyPage} />;
  }

  // Tela preta Splash única com logo RACE vermelho grande por 3 segundos ao abrir o app
  if (showStartupSplash) {
    return (
      <SplashScreen
        durationMs={3000}
        onComplete={() => {
          setShowStartupSplash(false);
        }}
      />
    );
  }

  if (passwordRecoveryEmail !== null) {
    return (
      <div className="h-dvh bg-[#000000] text-white flex items-center justify-center p-4 overflow-y-auto overscroll-contain">
        <ForgotPasswordModal
          isOpen={true}
          recoveryEmail={passwordRecoveryEmail}
          initialIdentifier={passwordRecoveryEmail}
          onClose={() => {
            setPasswordRecoveryEmail(null);
            try {
              if (window.location.hash.includes('type=recovery') || window.location.hash.includes('access_token=')) {
                window.history.replaceState({}, '', `${import.meta.env.BASE_URL}`);
              }
            } catch {}
          }}
          onPasswordResetSuccess={(_id, _msg) => {
            setPasswordRecoveryEmail(null);
            try {
              window.history.replaceState({}, '', `${import.meta.env.BASE_URL}`);
            } catch {}
          }}
        />
      </div>
    );
  }

  // 1. Quando o app abre deslogado, NÃO mostrar PassengerRideView, Header ou BottomNav.
  // Mostrar tela de login de motorista full-screen com design preto e laranja igual ao print.
  if (!currentUser) {
    return (
      <DriverLoginScreen
        drivers={[]}
        passengers={[]}
        onOpenPrivacyPage={openPrivacyPage}
        onLoginSuccess={(user, driver) => {
          clearWalletMemoryCache();
          clearReviewsCache();
          clearAllNotifications(isAppUserDriver(user) ? '' : undefined);
          setRidesHistory([]);
          setActiveRide(null);
          setCompletedRideForRating(null);
          setIsRatingModalOpen(false);
          setIsFullMapOpen(false);
          setDriverPosition(undefined);
          setPickup(null);
          setDestination(null);
          setPassengers([]);
          setDrivers([]);
          setPassengerDebt({ debtAmount: 0, isBlocked: false, unpaidRideIds: [] });

          // 1. Verifica PRIMEIRO se tipo = ADM — abre direto o Painel do ADM sem verificar categoria ou documentos
          if (isAppUserAdmin(user)) {
            const cleanAdminUser: AppUser = {
              ...user,
              role: 'admin',
              tipo: 'ADM',
              isAdmin: true,
              placa: '',
              driverData: undefined,
            };
            currentUserRef.current = cleanAdminUser;
            setCurrentUser(cleanAdminUser);
            saveSessionUser(cleanAdminUser);
            setHasSearchedRoute(false);
            setCurrentDriver(DEFAULT_NEW_DRIVER);
            setActiveTab('admin');
            loadRoleScopedDataAfterLogin(cleanAdminUser);
            setLoginSuccessBanner(null);
            return;
          }

          currentUserRef.current = user;
          setCurrentUser(user);
          saveSessionUser(user);
          setHasSearchedRoute(false);
          loadRoleScopedDataAfterLogin(user);

          const loginTipoLower = String(user.tipo || '').toLowerCase().trim();
          const isDriverOrMotoboy = isAppUserDriver(user);

          if (isDriverOrMotoboy) {
            const targetDriver: Driver = driver || user.driverData || {
              ...DEFAULT_NEW_DRIVER,
              id: user.id,
              name: user.name,
              email: user.email,
              phone: user.phone,
              avatar: user.avatar || '',
              category: user.role === 'motoboy' || loginTipoLower.includes('moto') ? 'moto_entrega' : 'economica',
              categoryConfigured: false,
              status: 'offline',
            };
            const hasVehicleFields =
              targetDriver.categoryConfigured !== false &&
              Boolean(targetDriver.vehiclePlate?.trim() && targetDriver.vehicleModel?.trim());
            const isApproved = targetDriver.approvalStatus === 'aprovado';
            const isConfigured =
              hasVehicleFields &&
              ((targetDriver.requirementsConfirmed === true &&
                targetDriver.documentosAceitos !== false) ||
                (isApproved && targetDriver.documentosAceitos !== false));
            const currentBal = getDriverBalance(targetDriver.id, targetDriver.walletBalance || 0);
            const driverWithBal: Driver = {
              ...targetDriver,
              approvalStatus: targetDriver.approvalStatus || 'pendente',
              categoryConfigured: hasVehicleFields,
              requirementsConfirmed:
                targetDriver.requirementsConfirmed === true ||
                (isApproved && hasVehicleFields && targetDriver.documentosAceitos !== false),
              documentosAceitos:
                isApproved && targetDriver.documentosAceitos !== false
                  ? true
                  : targetDriver.documentosAceitos,
              walletBalance: currentBal,
              weeklyPlanActive: isConfigured,
              codigoIndicacao: targetDriver.codigoIndicacao || user.codigoIndicacao || undefined,
              status:
                isConfigured && isApproved && targetDriver.status === 'online'
                  ? 'online'
                  : isApproved
                  ? 'offline'
                  : targetDriver.approvalStatus === 'reprovado'
                  ? 'offline'
                  : 'pending_approval',
            };
            setCurrentDriver(driverWithBal);
            saveSessionUser({ ...user, driverData: driverWithBal });
            if (isConfigured && isApproved && driverWithBal.status === 'online') {
              captureAndSyncDriverGps(driverWithBal, 'online');
            }
            setActiveTab('driver_portal');
            setLoginSuccessBanner(null);
          } else {
            // Passageiro: vai direto para tela de pedir corrida com mapa
            setCurrentDriver(DEFAULT_NEW_DRIVER);
            setActiveTab('rides');
            setLoginSuccessBanner(null);
          }
        }}
        onRegisterDriverSuccess={(_user, newDriver) => {
          handleRegisterDriver(newDriver);
        }}
        onRegisterMotoboySuccess={(_user, newMotoboy) => {
          handleRegisterDriver(newMotoboy);
        }}
        onRegisterPassengerSuccess={(newUser) => {
          setPassengers((prev) => [newUser, ...prev.filter((p) => p.id !== newUser.id)]);
        }}
      />
    );
  }

  // Verifica PRIMEIRO se é ADM (tipo = ADM). ADM NUNCA entra na tela Passo 1 de 6.
  const isCurrentUserAdmin = isAppUserAdmin(currentUser);
  const isUserDriver = Boolean(
    !isCurrentUserAdmin && currentUser && isAppUserDriver(currentUser)
  );

  const isDriverCategoryConfigured = Boolean(
    currentDriver.categoryConfigured !== false &&
    currentDriver.vehiclePlate?.trim() &&
    currentDriver.vehicleModel?.trim() &&
    ((currentDriver.requirementsConfirmed === true &&
      currentDriver.documentosAceitos !== false) ||
      (currentDriver.approvalStatus === 'aprovado' && currentDriver.documentosAceitos !== false))
  );

  // TELA FULLSCREEN OBRIGATÓRIA DE ESCOLHA DE MODALIDADE E CONFIRMAÇÃO DE EXIGÊNCIAS
  // Só aparece para tipo = motorista, motoboy ou driver (NUNCA para ADM).
  if (!isCurrentUserAdmin && isUserDriver && !isDriverCategoryConfigured) {
    return (
      <div className="h-dvh bg-[#0a0a0a] text-white px-4 py-6 sm:py-10 overflow-y-auto overscroll-contain">
        <DriverWorkSelectionView
          currentUser={currentUser}
          isMandatorySetup={true}
          onLogout={handleLogout}
          onOpenPrivacyPage={openPrivacyPage}
          onNotifyRaceMessage={triggerPush}
          unreadNotifsCount={unreadNotifsCount}
          onOpenNotifications={() => setIsNotifCenterOpen(true)}
          onCompleteDriverRegister={(newDriver) => {
            const isApproved = newDriver.approvalStatus === 'aprovado';
            const acceptedAt = newDriver.dataAceite || new Date().toISOString();
            const configuredDriver: Driver = {
              ...newDriver,
              approvalStatus: newDriver.approvalStatus || 'pendente',
              categoryConfigured: true,
              requirementsConfirmed: true,
              documentosAceitos: true,
              dataAceite: acceptedAt,
              status: isApproved ? 'offline' : 'pending_approval',
              weeklyPlanActive: true,
            };
            const isMoto = configuredDriver.category === 'moto_entrega';
            const nextTipo = isMoto ? 'motoboy' : 'driver';
            const updatedUser: AppUser = {
              ...currentUser,
              avatar: configuredDriver.avatar || currentUser.avatar,
              role: isMoto ? 'motoboy' : 'driver',
              tipo: nextTipo,
              placa: configuredDriver.vehiclePlate,
              driverData: configuredDriver,
            };
            setCurrentUser(updatedUser);
            saveSessionUser(updatedUser);
            handleRegisterDriver(configuredDriver);
            setActiveTab('driver_portal');
            setLoginSuccessBanner(null);
          }}
        />
        <PushNotificationToast
          notification={currentToast}
          onDismiss={() => setCurrentToast(null)}
          isOpenCenter={isNotifCenterOpen}
          onCloseCenter={() => setIsNotifCenterOpen(false)}
          notificationsList={visibleNotifications}
          onMarkAllAsRead={() =>
            setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
          }
        />
      </div>
    );
  }

  return (
    <div className="h-dvh bg-white text-slate-900 flex flex-col font-sans selection:bg-slate-900 selection:text-white w-full max-w-[100vw] overflow-hidden overscroll-none box-border">
      {/* Prominent RACE Brand Header */}
      <Header
        unreadNotifsCount={unreadNotifsCount}
        onOpenNotifications={() => setIsNotifCenterOpen(true)}
        onOpenSupport={() => setIsSupportOpen(true)}
        onOpenSos={() => setIsSosOpen(true)}
        onOpenShare={() => setIsShareOpen(true)}
        activeRole={
          isAdminActiveTab(activeTab)
            ? 'admin'
            : isAppUserAdmin(currentUser)
            ? 'admin'
            : currentUser?.role === 'motoboy' || currentUser?.tipo === 'motoboy'
            ? 'driver'
            : activeTab === 'driver_portal'
            ? 'driver'
            : 'passenger'
        }
        onChangeRole={(role) => {
          if (isAppUserAdmin(currentUser)) {
            if (role === 'driver') {
              triggerPush('Acesso restrito', ADMIN_DRIVER_BLOCK_MESSAGE, 'ride');
            }
            setActiveTab('admin');
            return;
          }
          if (role === 'passenger') setActiveTab('rides');
          if (role === 'driver') setActiveTab('driver_portal');
          if (role === 'admin') {
            if (isAppUserAdmin(currentUser)) {
              setActiveTab('admin');
            }
          }
        }}
        currentUser={currentUser}
        currentDriver={currentDriver}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* Main Layout Container - Scroll isolado por aba para não acionar pull-to-refresh nem perder posição */}
      <main className="flex-1 min-h-0 max-w-4xl w-full max-w-[100vw] mx-auto overflow-hidden box-border relative flex flex-col">
        {/* Barra de alternância ADM nas abas Corridas e Motoristas (Ver funcionando + Gestão completa) */}
        {isAppUserAdmin(currentUser) && activeTab === 'admin_rides' && (
          <div className="shrink-0 bg-slate-950 border-b border-zinc-800 px-3 py-2 z-20">
            <div className="grid grid-cols-2 gap-2 max-w-xl mx-auto">
              <button
                type="button"
                onClick={() => {
                  setAdmRidesSubView('passenger');
                  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
                }}
                className={`py-2 px-3 rounded-xl font-heading font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  admRidesSubView === 'passenger'
                    ? 'bg-[#ff6a00] text-white shadow'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-700'
                }`}
              >
                <span>🏁 Ver como Passageiro</span>
              </button>
              <button
                type="button"
                onClick={() => setAdmRidesSubView('all_rides')}
                className={`py-2 px-3 rounded-xl font-heading font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  admRidesSubView === 'all_rides'
                    ? 'bg-[#ff6a00] text-white shadow'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-700'
                }`}
              >
                <span>📋 Todas as Corridas ({ridesHistory.length})</span>
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 min-h-0 relative overflow-hidden">
        {/* 1. Corridas (Passageiro / Condutor) */}
        <div {...getTabPanelProps('rides')}>
          <PassengerRideView
            onStartRide={handleStartRide}
            activeRide={activeRide}
            onCancelRide={handleRequestCancelRide}
            onCompleteRide={handleCompleteRide}
            onReturnToHome={handleReturnToHomeAfterRide}
            onSubmitRating={handleSubmitRating}
            pickup={pickup}
            destination={destination}
            setPickup={setPickup}
            setDestination={setDestination}
            onSelectOnMap={(type) => setMapSelectionMode(type)}
            availableDrivers={drivers.filter((d) => {
              const em = normalizeEmail(d.email);
              const plate = String(d.vehiclePlate || '').trim().toUpperCase();
              const model = String(d.vehicleModel || '').trim().toUpperCase();
              return (
                !isPrimaryAdmEmail(em) &&
                em !== normalizeEmail(ADMIN_EMAIL) &&
                plate !== 'ADM-2026' &&
                model !== 'VEÍCULO ADM RACE' &&
                model !== 'VEICULO ADM RACE'
              );
            })}
            mapElement={mapElement}
            currentUser={currentUser}
            currentDriver={currentDriver}
            loginSuccessBanner={loginSuccessBanner}
            onClearLoginBanner={() => setLoginSuccessBanner(null)}
            passengerDebt={passengerDebt}
            onClearPassengerDebt={handleClearPassengerDebt}
            selectedCategoryProp={selectedCategory}
            onCategoryChange={setSelectedCategory}
            paymentMethodProp={selectedPaymentMethod}
            onPaymentMethodChange={setSelectedPaymentMethod}
            optionsLaunchNonce={optionsLaunchNonce}
            hasSearchedRoute={hasSearchedRoute}
            onRouteSearched={setHasSearchedRoute}
            onOpenFullMap={() => {
              const isRideAuthorized = Boolean(
                activeRide &&
                (activeRide.paymentStatus === 'paid' ||
                  activeRide.paymentMethod === 'money' ||
                  activeRide.paymentMethod === 'dinheiro')
              );
              if (!isRideAuthorized) {
                triggerPush(
                  'Pague o PIX primeiro, estamos aguardando confirmação do Asaas',
                  'Preencha seu endereço de início e chegada com número, escolha a categoria e aguarde o Asaas confirmar o pagamento (ou escolha Dinheiro) para liberar o mapa.',
                  'ride'
                );
                return;
              }
              setIsFullMapOpen(true);
            }}
          />
        </div>

        {/* 2. Entregas Flash (Motoboy para entrega) */}
        <div {...getTabPanelProps('delivery')}>
          <DeliveryFlashView
            onStartDelivery={handleStartDelivery}
            availableMotoboys={drivers.filter((d) => {
              const em = normalizeEmail(d.email);
              const plate = String(d.vehiclePlate || '').trim().toUpperCase();
              return (
                d.category === 'moto_entrega' &&
                !isPrimaryAdmEmail(em) &&
                em !== normalizeEmail(ADMIN_EMAIL) &&
                plate !== 'ADM-2026'
              );
            })}
            pickup={pickup}
            destination={destination}
            setPickup={setPickup}
            setDestination={setDestination}
          />
        </div>

        {/* 3. Condutor & Cadastro (no botão Condutores do ADM mostra SÓ a tela de espera e aceite de chamada) */}
        <div {...getTabPanelProps('driver_portal')}>
          {isCurrentUserAdmin ? (
            activeTab === 'admin_drivers' ? (
              <AdminDriverCallSimulator
                onOpenPrivacyPage={openPrivacyPage}
                onOpenAdminPanel={() => setActiveTab('admin')}
                onNotifyRaceMessage={triggerPush}
                onNewDriverRegistered={(newDriver) => {
                  const em = normalizeEmail(newDriver.email);
                  if (
                    isPrimaryAdmEmail(em) ||
                    em === normalizeEmail(ADMIN_EMAIL) ||
                    String(newDriver.vehiclePlate || '').trim().toUpperCase() === 'ADM-2026'
                  ) {
                    return;
                  }
                  const pendingDriver: Driver = {
                    ...newDriver,
                    approvalStatus: 'pendente',
                    status: 'pending_approval',
                    categoryConfigured: true,
                    requirementsConfirmed: true,
                    documentosAceitos: true,
                  };
                  setDrivers((prev) => [
                    pendingDriver,
                    ...prev.filter(
                      (d) =>
                        d.id !== pendingDriver.id &&
                        normalizeEmail(d.email) !== normalizeEmail(pendingDriver.email)
                    ),
                  ]);
                }}
              />
            ) : null
          ) : isUserDriver ? (
            <DriverPartnerPortal
              currentDriver={currentDriver}
              currentUser={currentUser}
              rides={ridesHistory}
              activeRide={activeRide}
              onAcceptIncomingRide={(ride) => {
                const resolvedDriver: Driver = {
                  ...currentDriver,
                  avatar: currentDriver.avatar || currentUser?.avatar || '',
                };
                const acceptedObj: Ride = { ...ride, driver: resolvedDriver, status: 'accepted' };
                setActiveRide(acceptedObj);
                if (ride.id && /^\d+$/.test(String(ride.id))) {
                  acceptCorridaSupabase(ride.id, resolvedDriver).catch(() => {});
                }
              }}
              onRideFinalized={(finalizedRide) => {
                setRidesHistory((prev) => [
                  finalizedRide,
                  ...prev.filter((r) =>
                    finalizedRide.id ? String(r.id) !== String(finalizedRide.id) : true
                  ),
                ]);
                setActiveRide(null);
                refreshRidesHistory(currentUser);
              }}
              onUpdateDriver={handleUpdateDriver}
              onUpdateUserProfile={(updatedUser) => {
                setCurrentUser(updatedUser);
                saveSessionUser(updatedUser);
              }}
              onOpenAdminPanel={() => {
                setActiveTab('admin');
              }}
              onRegisterDriver={(newDriver) => {
                handleRegisterDriver(newDriver);
              }}
              onLoginDriverSuccess={(user, driver) => {
                clearAllNotifications(isAppUserDriver(user) ? '' : undefined);
                if (isAppUserAdmin(user)) {
                  const cleanAdminUser: AppUser = {
                    ...user,
                    role: 'admin',
                    tipo: 'ADM',
                    isAdmin: true,
                    placa: '',
                    driverData: undefined,
                  };
                  currentUserRef.current = cleanAdminUser;
                  setCurrentUser(cleanAdminUser);
                  setCurrentDriver(DEFAULT_NEW_DRIVER);
                  saveSessionUser(cleanAdminUser);
                  setActiveTab('admin');
                  return;
                }
                currentUserRef.current = user;
                setCurrentUser(user);
                if (driver) {
                  const isApproved = driver.approvalStatus === 'aprovado';
                  const hasVehicle = Boolean(driver.vehiclePlate?.trim() && driver.vehicleModel?.trim());
                  const isConfigured =
                    driver.categoryConfigured !== false &&
                    hasVehicle &&
                    ((driver.requirementsConfirmed === true && driver.documentosAceitos !== false) ||
                      (isApproved && driver.documentosAceitos !== false));
                  const nextDrv: Driver = {
                    ...driver,
                    approvalStatus: driver.approvalStatus || 'pendente',
                    categoryConfigured: driver.categoryConfigured !== false && hasVehicle,
                    requirementsConfirmed:
                      driver.requirementsConfirmed === true ||
                      (isApproved && hasVehicle && driver.documentosAceitos !== false),
                    documentosAceitos:
                      isApproved && driver.documentosAceitos !== false ? true : driver.documentosAceitos,
                    status:
                      isConfigured && isApproved && driver.status === 'online'
                        ? 'online'
                        : isApproved
                        ? 'offline'
                        : driver.approvalStatus === 'reprovado'
                        ? 'offline'
                        : 'pending_approval',
                  };
                  setCurrentDriver(nextDrv);
                  saveSessionUser({ ...user, driverData: nextDrv });
                  if (isConfigured && isApproved && nextDrv.status === 'online') {
                    captureAndSyncDriverGps(nextDrv, 'online');
                  }
                } else {
                  saveSessionUser(user);
                }
                setLoginSuccessBanner(null);
              }}
              onNavigateToRides={() => {
                setActiveTab('rides');
                setLoginSuccessBanner(null);
              }}
              onOpenSupport={() => setIsSupportOpen(true)}
              onOpenShare={() => setIsShareOpen(true)}
              onOpenPrivacyPage={openPrivacyPage}
              onRenewWeeklyPlan={handleRenewWeeklyPlan}
              onTriggerToast={(title, msg, type) => triggerPush(title, msg, type || 'financial')}
              portalMode={activeTab === 'passenger_options' ? 'options' : 'calls'}
            />
          ) : activeTab === 'driver_portal' ? (
            <DriverWorkSelectionView
              currentUser={currentUser!}
              onOpenPrivacyPage={openPrivacyPage}
              onOpenAdminPanel={() => setActiveTab('admin')}
              onNotifyRaceMessage={triggerPush}
              onCompleteDriverRegister={(newDriver) => {
                if (isAppUserAdmin(currentUser)) {
                  setActiveTab('admin');
                  return;
                }
                const isApproved = newDriver.approvalStatus === 'aprovado';
                const acceptedAt = newDriver.dataAceite || new Date().toISOString();
                const pendingDriver: Driver = {
                  ...newDriver,
                  approvalStatus: newDriver.approvalStatus || 'pendente',
                  documentosAceitos: true,
                  dataAceite: acceptedAt,
                  status: isApproved ? newDriver.status : 'pending_approval',
                };
                handleRegisterDriver(pendingDriver);
                const isMoto = pendingDriver.category === 'moto_entrega';
                const updatedUser: AppUser = {
                  ...currentUser!,
                  avatar: pendingDriver.avatar || currentUser?.avatar,
                  role: isMoto ? 'motoboy' : 'driver',
                  tipo: isMoto ? 'motoboy' : 'driver',
                  placa: pendingDriver.vehiclePlate,
                  driverData: pendingDriver,
                };
                setCurrentUser(updatedUser);
                setCurrentDriver(pendingDriver);
                saveSessionUser(updatedUser);
                setLoginSuccessBanner(null);
              }}
              onBackToRides={() => setActiveTab('rides')}
              onRenewWeeklyPlan={handleRenewWeeklyPlan}
            />
          ) : null}
        </div>

        {/* 4. Histórico Completo & Recibos - APENAS dados do próprio usuário no Supabase */}
        <div {...getTabPanelProps('history')}>
          <RideHistoryView
            rides={ridesHistory}
            activeRide={activeRide}
            currentUser={currentUser}
            currentDriver={currentDriver}
            isLoading={isLoadingHistory}
            onRefresh={() => refreshRidesHistory(currentUser)}
          />
        </div>

        {/* 5. Opções de Categoria para Passageiro (4 Categorias + Forma de Pagamento) */}
        <div {...getTabPanelProps('passenger_options')}>
          <PassengerOptionsView
            selectedCategory={selectedCategory}
            onSelectCategory={(cat) => setSelectedCategory(cat)}
            selectedPaymentMethod={selectedPaymentMethod}
            onSelectPaymentMethod={(method) => setSelectedPaymentMethod(method)}
            pickup={pickup}
            destination={destination}
            hasSearchedRoute={hasSearchedRoute}
            availableDrivers={drivers.filter((d) => {
              const em = normalizeEmail(d.email);
              const plate = String(d.vehiclePlate || '').trim().toUpperCase();
              return (
                !isPrimaryAdmEmail(em) &&
                em !== normalizeEmail(ADMIN_EMAIL) &&
                plate !== 'ADM-2026'
              );
            })}
            onNavigateToRides={(chosenCategory) => {
              if (chosenCategory) {
                setSelectedCategory(chosenCategory);
              }
              setOptionsLaunchNonce((n) => n + 1);
              setActiveTab('rides');
            }}
          />
        </div>

        {/* 6. Conta & Perfil do Passageiro (Nome, E-mail, WhatsApp, Login, Endereço com Meu GPS, Sair) */}
        <div {...getTabPanelProps('passenger_account')}>
          <PassengerAccountView
            currentUser={currentUser}
            currentDriver={currentDriver}
            currentAddress={pickup?.address}
            pickup={pickup}
            onUpdateAddress={(addr, lat, lng) => setPickup({ address: addr, lat, lng })}
            onLogout={handleLogout}
            onNavigateToHistory={() => setActiveTab('history')}
            onOpenSupport={() => setIsSupportOpen(true)}
            onOpenShare={() => setIsShareOpen(true)}
            onUpdateAvatar={(avatarUrlOrBase64) => {
              setCurrentUser((prev) => {
                if (!prev) return null;
                const next: AppUser = {
                  ...prev,
                  avatar: avatarUrlOrBase64,
                  driverData: prev.driverData
                    ? { ...prev.driverData, avatar: avatarUrlOrBase64 }
                    : prev.driverData,
                };
                saveSessionUser(next);
                return next;
              });
              setCurrentDriver((prev) =>
                prev && currentUser && normalizeEmail(prev.email) === normalizeEmail(currentUser.email)
                  ? { ...prev, avatar: avatarUrlOrBase64 }
                  : prev
              );
              setDrivers((prev) =>
                prev.map((d) =>
                  currentUser &&
                  (d.id === currentUser.id || normalizeEmail(d.email) === normalizeEmail(currentUser.email))
                    ? { ...d, avatar: avatarUrlOrBase64 }
                    : d
                )
              );
            }}
            onUpdateProfile={(updatedUser) => {
              setCurrentUser(updatedUser);
              saveSessionUser(updatedUser);
              if (updatedUser.avatar) {
                setCurrentDriver((prev) =>
                  prev && normalizeEmail(prev.email) === normalizeEmail(updatedUser.email)
                    ? {
                        ...prev,
                        name: updatedUser.name,
                        phone: updatedUser.phone || prev.phone,
                        avatar: updatedUser.avatar || prev.avatar,
                      }
                    : prev
                );
                setDrivers((prev) =>
                  prev.map((d) =>
                    d.id === updatedUser.id || normalizeEmail(d.email) === normalizeEmail(updatedUser.email)
                      ? { ...d, name: updatedUser.name, avatar: updatedUser.avatar || d.avatar }
                      : d
                  )
                );
              }
            }}
            onOpenPrivacyPage={openPrivacyPage}
            onWantToBeDriver={() => {
              if (isAppUserAdmin(currentUser)) {
                triggerPush('Acesso restrito', ADMIN_DRIVER_BLOCK_MESSAGE, 'ride');
                setActiveTab('admin');
                return;
              }
              setActiveTab('driver_portal');
            }}
          />
        </div>

        {/* 7. Painel Administrativo Master - ADM */}
        <div {...getTabPanelProps('admin')}>
          {isAppUserAdmin(currentUser) ? (
            <AdminDashboard
              currentUser={currentUser}
              drivers={drivers.filter((d) => {
                const em = normalizeEmail(d.email);
                const plate = String(d.vehiclePlate || '').trim().toUpperCase();
                const model = String(d.vehicleModel || '').trim().toUpperCase();
                return (
                  !isPrimaryAdmEmail(em) &&
                  em !== normalizeEmail(ADMIN_EMAIL) &&
                  plate !== 'ADM-2026' &&
                  model !== 'VEÍCULO ADM RACE' &&
                  model !== 'VEICULO ADM RACE'
                );
              })}
              rides={ridesHistory}
              passengers={passengers}
              onApproveDriver={handleApproveDriver}
              onToggleDriverStatus={handleToggleDriverStatus}
              onOpenShare={() => setIsShareOpen(true)}
              onApproveWeeklyPayment={handleApproveWeeklyPayment}
              onRejectWeeklyPayment={handleRejectWeeklyPayment}
              onRemoveDriver={handleRemoveDriver}
              onRemovePassenger={handleRemovePassenger}
              onActivateAllDrivers={handleActivateAllDrivers}
              onRemoveAllAccounts={handleRemoveAllAccounts}
              onApproveDriverApplication={handleApproveDriverApplication}
              onRejectDriverApplication={handleRejectDriverApplication}
              activeFooterTab={
                activeTab === 'admin_rides'
                  ? 'admin_rides'
                  : activeTab === 'admin_drivers'
                  ? 'admin_drivers'
                  : 'admin'
              }
              overviewResetSeq={adminOverviewResetSeq}
              onSelectFooterTab={(nextFooterTab) => {
                setActiveTab(nextFooterTab);
              }}
            />
          ) : (
            <div className="text-center py-12 p-6 bg-zinc-950 border-2 border-[#ff6a00] rounded-3xl text-white space-y-3 shadow-xl">
              <AlertTriangle className="w-12 h-12 text-[#ff6a00] mx-auto animate-pulse" />
              <h3 className="text-xl font-heading font-black text-white">Acesso Exclusivo da Administração</h3>
              <p className="text-sm text-zinc-300 max-w-md mx-auto">
                Apenas o login oficial <strong>{ADMIN_EMAIL}</strong> tem permissão para auditar a frota geral, conferir comprovantes PIX e gerenciar todos os motoristas de Indaiatuba.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('rides')}
                className="mt-4 px-6 py-2.5 bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-sm rounded-xl cursor-pointer"
              >
                Voltar para Corridas
              </button>
            </div>
          )}
        </div>
        </div>
      </main>

      {/* Offline Indicator (PWA) */}
      <OfflineIndicator />

      {/* Floating Push Notification Toast */}
      <PushNotificationToast
        notification={currentToast}
        onDismiss={() => setCurrentToast(null)}
        isOpenCenter={isNotifCenterOpen}
        onCloseCenter={() => setIsNotifCenterOpen(false)}
        notificationsList={visibleNotifications}
        onMarkAllAsRead={() =>
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
        }
      />

      {/* 24h Technical Support Modal */}
      <Support24hModal
        isOpen={isSupportOpen}
        onClose={() => setIsSupportOpen(false)}
        userType={
          isAdminActiveTab(activeTab)
            ? 'admin'
            : activeTab === 'driver_portal'
            ? 'driver'
            : 'passenger'
        }
      />

      {/* Emergency SOS & Security Modal */}
      <SosModal
        isOpen={isSosOpen}
        onClose={() => setIsSosOpen(false)}
      />

      {/* Share Platform Modal */}
      <ShareModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        referralCode={
          currentUser?.codigoIndicacao ||
          currentDriver?.codigoIndicacao ||
          currentUser?.driverData?.codigoIndicacao
        }
      />

      {/* Universal Login & Cadastro Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
        onOpenPrivacyPage={openPrivacyPage}
        initialRole={activeTab === 'driver_portal' ? 'driver' : 'passenger'}
      />


      {/* Ergonomic Bottom Navigation Bar */}
      <BottomNav
        activeTab={activeTab}
        onChangeTab={(tab) => {
          if (isAppUserAdmin(currentUser)) {
            if (tab === 'driver_portal') {
              triggerPush('Acesso restrito', ADMIN_DRIVER_BLOCK_MESSAGE, 'ride');
              setActiveTab('admin');
              return;
            }
            if (!isAdminActiveTab(tab) && tab !== 'passenger_account') {
              setActiveTab('admin');
              return;
            }
            if (tab === 'admin') {
              setAdminOverviewResetSeq((n) => n + 1);
            }
            if (isAdminActiveTab(tab)) {
              tabScrollTopsRef.current['admin'] = 0;
              requestAnimationFrame(() => {
                tabPanelRefs.current['admin']?.scrollTo({ top: 0, behavior: 'auto' });
              });
            }
            setActiveTab(tab);
            return;
          }
          if (isAdminActiveTab(tab)) {
            return;
          }

          setActiveTab(tab);
        }}
        isDriverOnline={currentDriver.status === 'online'}
        currentUser={currentUser}
        currentDriver={currentDriver}
      />

      {/* 1. Página de Mapa Fullscreen Toda Tela Sem Nenhuma Informação por Cima (Somente com corrida paga ou em dinheiro) */}
      {isFullMapOpen &&
        activeRide &&
        (activeRide.paymentStatus === 'paid' ||
          activeRide.paymentMethod === 'money' ||
          activeRide.paymentMethod === 'dinheiro') && (() => {
          const targetRideCat = normalizeRideCategory(activeRide.category);
          const matchingOnlineDrivers = drivers.filter((d) => {
            if (
              d.status !== 'online' ||
              d.approvalStatus !== 'aprovado' ||
              d.categoryConfigured === false ||
              d.documentosAceitos === false
            )
              return false;
            return normalizeRideCategory(d.category) === targetRideCat;
          });
          return (
            <FullMapView
              onClose={() => setIsFullMapOpen(false)}
              pickup={pickup}
              destination={destination}
              activeDriver={activeRide.driver ?? null}
              activeRide={activeRide}
              currentUserAvatar={currentUser?.avatar}
              currentUserName={currentUser?.name}
              onlineDrivers={matchingOnlineDrivers}
              driverPosition={driverPosition}
              onCompleteRide={handleCompleteRide}
              onReturnToHome={handleReturnToHomeAfterRide}
              onCancelRide={handleRequestCancelRide}
              onUpdateDriverPosition={handleMapDriverPositionUpdate}
            />
          );
        })()}

      {/* Modal de Confirmação de Cancelamento (Sim / Não) */}
      {typeof document !== 'undefined' &&
        isCancelConfirmOpen &&
        createPortal(
          <div
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
            style={{ zIndex: 1100 }}
          >
            <div className="w-full max-w-sm bg-white border-2 border-red-500 rounded-3xl p-6 shadow-2xl space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-full bg-red-100 text-red-600 flex items-center justify-center">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-heading font-black text-lg text-slate-950">
                  Tem certeza que deseja cancelar?
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-medium">
                  Ao confirmar, a corrida será cancelada e você voltará para o mapa limpo.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isCancellingRide}
                  onClick={() => setIsCancelConfirmOpen(false)}
                  className="py-3.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-heading font-black text-sm uppercase cursor-pointer disabled:opacity-60"
                >
                  Não
                </button>
                <button
                  type="button"
                  disabled={isCancellingRide}
                  onClick={handleConfirmCancelRide}
                  className="py-3.5 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-heading font-black text-sm uppercase cursor-pointer shadow-md flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {isCancellingRide ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>Sim</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Modal de Avaliação do Motorista / Motoboy ao Concluir Corrida */}
      <RatingModal
        isOpen={isRatingModalOpen}
        ride={completedRideForRating || activeRide}
        onSubmitRating={handleSubmitRating}
        onClose={() => {
          setIsRatingModalOpen(false);
          setActiveRide(null);
        }}
      />
    </div>
  );
}
