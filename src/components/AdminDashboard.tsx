import React, { useState, useEffect } from 'react';
import { AppUser, Driver, Ride } from '../types';
import { formatBRL, WEEKLY_SUBSCRIPTION_PRICE } from '../services/pricingService';
import {
  WEEKLY_FEE,
  WEEKLY_FEE_TEXT,
  WEEKLY_FEE_BADGE,
  RACE_PIX_BANK,
  getSupportPhoneDisplay,
  saveSupportPhoneDisplay,
} from '../config/pricing';
import { 
  ShieldCheck, 
  Users, 
  DollarSign, 
  TrendingUp, 
  Search, 
  Filter, 
  Download, 
  MapPin, 
  BarChart3, 
  Activity, 
  FileSpreadsheet,
  Share2,
  Wallet,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  FileText,
  AlertTriangle,
  Phone,
  Calendar,
  Check,
  Trash2,
  CheckCheck,
  UserCheck,
  UserX,
  X,
  ArrowDownCircle,
  Copy,
  Star,
  MessageSquare,
  Cloud,
  Database,
  RefreshCw,
  Car,
  KeyRound,
  Camera,
  Pencil,
  Loader2,
  Gift,
  Lock,
  MessageCircle,
  Eye,
  Navigation,
  CreditCard,
  ChevronRight,
  Bike,
  Banknote
} from 'lucide-react';
import { getWithdrawals, markWithdrawalAsPaid, setWithdrawalsFromSupabase } from '../services/walletService';
import { WithdrawalRequest } from '../types';
import { getStoredReviews, DriverReview, setReviewsFromSupabase } from '../services/reviewService';
import { 
  supabase,
  SUPABASE_URL, 
  SUPABASE_ANON_KEY, 
  SUPABASE_SETUP_SQL, 
  testSupabaseConnection, 
  saveUsuarioSupabase,
  selectSafeUsuariosRows,
  updateDriverOnlineStatusSupabase,
  getAllCorridasForAdminSupabase,
  getAllPagamentosSupabase,
  fetchDriverApplicationsSupabase,
  saveDriverApplicationSupabase,
  approveOrRejectDriverSupabase,
  uploadProfilePhotoSupabase,
  extractPhotoFromRow,
  withPhotoCacheBuster,
  normalizeRideCategory,
  getCategoryDisplayLabel,
  getAllReferralsAdminSupabase,
  getDriverReferralsAndBonusesSupabase,
  ensureUserReferralCodeSupabase,
  fixUserReferralAdminSupabase,
  markReferralBonusPaidByAdminSupabase,
  markCashCommissionReceivedSupabase,
  deleteUserCompleteAdminSupabase,
  SELF_ADMIN_DELETE_ERROR,
  FIXED_ADM_REFERRAL_CODE,
  isPrimaryAdmEmail,
  ReferralCandidateItem,
  AdminReferralItem,
  DriverApplicationRecord,
  SupabasePagamentoRow
} from '../supabase';
import {
  formatPaymentMethodLabel,
  isCashPaymentMethod as isCashPaymentShared,
  isDigitalPixOrCardPaymentMethod as isDigitalPaymentShared,
  isFinalizedRideStatus,
  getRideCashSplit,
  getNextFridaySettlementInfo,
  extractPaidCashCommissionRideIds,
  buildWhatsAppDebtChargeUrl,
} from '../services/settlementService';
import { 
  getAsaasFinancialSummary, 
  AsaasBalanceInfo
} from '../services/asaasService';
import { maskLast4Digits } from '../utils/security';
import {
  validateCPF,
  validateCNH,
  validatePlate,
  validateEmailCom,
  validateWhatsAppBR,
} from '../utils/documentValidation';
import { validateAndCompressPhotoFile, validatePhotoMax2MB } from '../utils/imageCompression';
import { isAppUserAdmin, isAdminTipoValue, saveSessionUser } from '../services/userService';
import {
  MISSING_PLACES_SETUP_SQL,
  approveMissingPlaceAsAdmin,
  fetchPendingMissingPlacesForAdmin,
  ignoreMissingPlaceFor30Days,
  type MissingPlaceRecord,
} from '../services/missingPlacesLearningService';
import {
  evaluateConductorMissingFields,
  buildPendingConductorWhatsAppMessage,
  buildPendingConductorWhatsAppUrl,
  savePendingConductorBellMessageCloud,
} from '../services/conductorRegistrationCheckService';
import { MyReferralsControlSection } from './MyReferralsControlSection';
import { PersonalReferralShareBox } from './PersonalReferralShareBox';
import { MapRealtime } from './MapRealtime';
import {
  calculateRideSplitForDriver,
  parseReferralBonusMeta,
  formatReferralBonusMessage,
  formatPassengerReferralBonusMessage,
  getReferralBonusAmountForTarget,
  getReferralRoleDisplayLabel,
  isPassengerReferralRole,
  normalizeReferralDigits,
  buildReferralWhatsappShareText,
  getRaceLogoPublicUrl,
  shareReferralWithLogo,
  downloadRaceLogoPng,
  RACE_BENEFITS_TITLE,
  RACE_BENEFITS_LINES,
  REFERRAL_BONUS_AMOUNT,
  REFERRAL_REQUIRED_RIDES,
  PASSENGER_REFERRAL_BONUS_AMOUNT,
  PASSENGER_REFERRAL_REQUIRED_RIDES,
} from '../services/promoService';

interface AdminDashboardProps {
  currentUser?: AppUser | null;
  drivers: Driver[];
  rides: Ride[];
  onApproveDriver: (driverId: string) => void;
  onToggleDriverStatus: (driverId: string) => void;
  onOpenShare?: () => void;
  onApproveWeeklyPayment?: (driver: Driver) => void;
  onRejectWeeklyPayment?: (driver: Driver) => void;
  passengers?: AppUser[];
  onRemoveDriver?: (driverId: string, email: string) => void;
  onRemovePassenger?: (passengerId: string, email: string) => void;
  onActivateAllDrivers?: () => void;
  onRemoveAllAccounts?: () => void;
  onApproveDriverApplication?: (email: string, updatedDriver?: Driver) => void;
  onRejectDriverApplication?: (email: string, reason: string) => void;
  activeFooterTab?: 'admin' | 'admin_rides' | 'admin_drivers';
  overviewResetSeq?: number;
  onSelectFooterTab?: (tab: 'admin' | 'admin_rides' | 'admin_drivers') => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  drivers,
  rides,
  onApproveDriver,
  onToggleDriverStatus,
  onOpenShare,
  onApproveWeeklyPayment,
  onRejectWeeklyPayment,
  passengers = [],
  onRemoveDriver,
  onRemovePassenger,
  onActivateAllDrivers,
  onRemoveAllAccounts,
  onApproveDriverApplication,
  onRejectDriverApplication,
  activeFooterTab = 'admin',
  overviewResetSeq = 0,
  onSelectFooterTab,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'pending_drivers' | 'withdrawals' | 'payments' | 'drivers' | 'rides' | 'referrals' | 'missing_places' | 'beneficiaries' | 'reports' | 'reviews' | 'supabase'>('overview');
  const [motoristasSubTab, setMotoristasSubTab] = useState<'pendente' | 'ativados'>('pendente');
  const [missingPlaces, setMissingPlaces] = useState<MissingPlaceRecord[]>([]);
  const [isLoadingMissingPlaces, setIsLoadingMissingPlaces] = useState(false);
  const [missingPlacesTableMissing, setMissingPlacesTableMissing] = useState(false);
  const [missingPlacesError, setMissingPlacesError] = useState<string | null>(null);
  const [ignoringMissingPlaceId, setIgnoringMissingPlaceId] = useState<string | number | null>(null);
  const [approvingMissingPlace, setApprovingMissingPlace] = useState<MissingPlaceRecord | null>(null);
  const [approveFormName, setApproveFormName] = useState('');
  const [approveFormStreet, setApproveFormStreet] = useState('');
  const [approveFormNumber, setApproveFormNumber] = useState('');
  const [approveFormNeighborhood, setApproveFormNeighborhood] = useState('');
  const [approveFormError, setApproveFormError] = useState<string | null>(null);
  const [isSavingApprovePlace, setIsSavingApprovePlace] = useState(false);

  const loadMissingPlacesForAdmin = React.useCallback(async () => {
    setIsLoadingMissingPlaces(true);
    const res = await fetchPendingMissingPlacesForAdmin();
    setMissingPlaces(res.items);
    setMissingPlacesTableMissing(res.tableMissing);
    setMissingPlacesError(res.errorMessage);
    setIsLoadingMissingPlaces(false);
  }, []);

  useEffect(() => {
    void loadMissingPlacesForAdmin();
  }, [loadMissingPlacesForAdmin]);

  useEffect(() => {
    if (activeTab === 'missing_places') {
      void loadMissingPlacesForAdmin();
    }
  }, [activeTab, loadMissingPlacesForAdmin]);

  const openApproveMissingPlaceModal = (item: MissingPlaceRecord) => {
    setApprovingMissingPlace(item);
    setApproveFormName(item.nome_buscado || '');
    setApproveFormError(null);
    let parsedStreet = '';
    let parsedNumber = '';
    let parsedNeighborhood = '';
    const typed = String(item.endereco_digitado_depois || '').trim();
    if (typed) {
      const withoutCity = typed.replace(/,?\s*Indaiatuba(?:\s*-?\s*SP)?(?:\s*\(.*\))?$/i, '').trim();
      const dashIdx = withoutCity.lastIndexOf(' - ');
      const left = dashIdx >= 0 ? withoutCity.slice(0, dashIdx).trim() : withoutCity;
      parsedNeighborhood = dashIdx >= 0 ? withoutCity.slice(dashIdx + 3).trim() : '';
      const numMatch = left.match(/,\s*([^,]+)$/);
      if (numMatch) {
        parsedStreet = left.slice(0, numMatch.index).trim();
        parsedNumber = numMatch[1].trim();
      } else {
        parsedStreet = left;
      }
    }
    setApproveFormStreet(parsedStreet);
    setApproveFormNumber(parsedNumber);
    setApproveFormNeighborhood(parsedNeighborhood);
  };

  const handleConfirmApproveMissingPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingMissingPlace) return;
    setApproveFormError(null);
    setIsSavingApprovePlace(true);
    const res = await approveMissingPlaceAsAdmin({
      id: approvingMissingPlace.id,
      nomeAprovado: approveFormName,
      rua: approveFormStreet,
      numero: approveFormNumber,
      bairro: approveFormNeighborhood,
    });
    setIsSavingApprovePlace(false);
    if (!res.ok) {
      setApproveFormError(res.error || 'Não foi possível aprovar o lugar.');
      return;
    }
    setApprovingMissingPlace(null);
    setMissingPlaces((prev) => prev.filter((p) => String(p.id) !== String(approvingMissingPlace.id)));
    setActionToast('Lugar aprovado e liberado na busca por voz e ao digitar!');
    setTimeout(() => setActionToast(null), 4000);
  };

  const handleIgnoreMissingPlace = async (item: MissingPlaceRecord) => {
    setIgnoringMissingPlaceId(item.id);
    const res = await ignoreMissingPlaceFor30Days(item.id);
    setIgnoringMissingPlaceId(null);
    if (!res.ok) {
      setActionToast(`Erro ao ignorar lugar: ${res.error || 'tente novamente'}`);
      setTimeout(() => setActionToast(null), 4000);
      return;
    }
    setMissingPlaces((prev) => prev.filter((p) => String(p.id) !== String(item.id)));
    setActionToast('Lugar ignorado por 30 dias.');
    setTimeout(() => setActionToast(null), 3500);
  };

  const adminRootRef = React.useRef<HTMLDivElement>(null);

  const effectiveTab =
    activeFooterTab === 'admin_rides'
      ? 'rides'
      : activeFooterTab === 'admin_drivers'
      ? 'pending_drivers'
      : activeTab;

  const isMotoristasTab =
    effectiveTab === 'pending_drivers' || effectiveTab === 'drivers';

  useEffect(() => {
    setSelectedAdminUserDetail(null);
    setSelectedAdminRideDetail(null);
    setShowRideDetailMap(false);
    if (activeFooterTab === 'admin_drivers') {
      setMotoristasSubTab('pendente');
    }
    requestAnimationFrame(() => {
      const scroller = adminRootRef.current?.parentElement;
      if (scroller) scroller.scrollTop = 0;
    });
  }, [activeFooterTab, overviewResetSeq]);

  useEffect(() => {
    if (overviewResetSeq > 0) {
      setActiveTab('overview');
    }
  }, [overviewResetSeq]);
  const [cadastrosSubTab, setCadastrosSubTab] = useState<'all' | 'drivers' | 'passengers'>('all');
  const [driverFilterCategory, setDriverFilterCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewProofImage, setPreviewProofImage] = useState<string | null>(null);
  const [previewDocTitle, setPreviewDocTitle] = useState<string>('Comprovante PIX Anexado pelo Condutor');

  // Filtros & estado do Controle Geral dos Beneficiados + Indicar e Ganhar do ADM
  const [beneficiaryFilterName, setBeneficiaryFilterName] = useState('');
  const [beneficiaryFilterCode, setBeneficiaryFilterCode] = useState('');
  const [beneficiaryFilterStatus, setBeneficiaryFilterStatus] = useState<'all' | 'waiting' | 'liberado' | 'pago' | 'used'>('all');
  const [beneficiaryFilterDate, setBeneficiaryFilterDate] = useState('');
  const [markingBonusPaidId, setMarkingBonusPaidId] = useState<string | null>(null);
  const [admReferralCode, setAdmReferralCode] = useState<string>(() => {
    const rawCode = String(currentUser?.codigoIndicacao || '').trim().toUpperCase();
    if (isPrimaryAdmEmail(currentUser?.email)) {
      return rawCode && rawCode !== 'JOSE367' && rawCode !== 'JOSE804'
        ? rawCode
        : FIXED_ADM_REFERRAL_CODE;
    }
    return rawCode && rawCode !== 'JOSE367' ? rawCode : FIXED_ADM_REFERRAL_CODE;
  });
  const [admOwnReferrals, setAdmOwnReferrals] = useState<ReferralCandidateItem[]>([]);
  const [copiedAdmCode, setCopiedAdmCode] = useState(false);
  const [showAdmLogoFallback, setShowAdmLogoFallback] = useState(false);
  const [adminSupportPhone, setAdminSupportPhone] = useState<string>(() => getSupportPhoneDisplay());

  // Leitura direta das tabelas do Supabase (usuarios, corridas, pagamentos, motoristas)
  const [supabaseUsers, setSupabaseUsers] = useState<any[]>([]);
  const [storageAvatarMap, setStorageAvatarMap] = useState<Record<string, string>>({});
  const [supabaseCorridas, setSupabaseCorridas] = useState<Ride[]>(rides);
  const [supabasePagamentos, setSupabasePagamentos] = useState<SupabasePagamentoRow[]>([]);
  const [adminReferrals, setAdminReferrals] = useState<AdminReferralItem[]>([]);
  const [driverApplicationsMap, setDriverApplicationsMap] = useState<Record<string, DriverApplicationRecord>>({});
  const [processingApprovalEmail, setProcessingApprovalEmail] = useState<string | null>(null);
  const [sentPendingMsgEmails, setSentPendingMsgEmails] = useState<Record<string, boolean>>({});
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [supabaseUsersError, setSupabaseUsersError] = useState<string | null>(null);
  const [userStatusMap, setUserStatusMap] = useState<Record<string, { status: 'liberado' | 'bloqueado' | 'pendente'; expiresAt?: string }>>({});
  const [selectedUserReviewModal, setSelectedUserReviewModal] = useState<any | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    const rawCurrentCode = String(currentUser.codigoIndicacao || '').trim().toUpperCase();
    const sanitizedLocalCode =
      rawCurrentCode &&
      rawCurrentCode !== 'JOSE367' &&
      (!isPrimaryAdmEmail(currentUser.email) || rawCurrentCode !== 'JOSE804')
        ? rawCurrentCode
        : undefined;
    ensureUserReferralCodeSupabase({
      id: currentUser.id,
      email: currentUser.email,
      name: currentUser.name,
      currentCode: sanitizedLocalCode,
    })
      .then((code) => {
        if (!active) return;
        const resolvedRaw = String(code || sanitizedLocalCode || FIXED_ADM_REFERRAL_CODE)
          .trim()
          .toUpperCase();
        const effectiveCode =
          isPrimaryAdmEmail(currentUser.email) && (resolvedRaw === 'JOSE804' || resolvedRaw === 'JOSE367')
            ? FIXED_ADM_REFERRAL_CODE
            : resolvedRaw;
        if (effectiveCode) {
          setAdmReferralCode(effectiveCode);
          if (effectiveCode !== String(currentUser.codigoIndicacao || '').trim().toUpperCase()) {
            saveSessionUser({ ...currentUser, codigoIndicacao: effectiveCode });
          }
        }
        return getDriverReferralsAndBonusesSupabase({
          ...currentUser,
          codigoIndicacao: effectiveCode,
        });
      })
      .then((refs) => {
        if (active && Array.isArray(refs)) setAdmOwnReferrals(refs);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [currentUser?.id, currentUser?.email, currentUser?.codigoIndicacao]);

  useEffect(() => {
    setSupabaseCorridas(rides);
  }, [rides]);

  // Busca de usuarios, corridas, pagamentos e cadastros de motoristas diretamente do Supabase (somente ADM)
  const fetchSupabaseUsuarios = async (triggerOrShowToast?: unknown) => {
    const isManualClick =
      triggerOrShowToast === true ||
      Boolean(
        triggerOrShowToast &&
          typeof triggerOrShowToast === 'object' &&
          ('nativeEvent' in (triggerOrShowToast as any) || 'preventDefault' in (triggerOrShowToast as any))
      );

    if (!isAppUserAdmin(currentUser)) {
      setSupabaseUsers([]);
      setSupabaseCorridas([]);
      setSupabasePagamentos([]);
      setAdminReferrals([]);
      setDriverApplicationsMap({});
      setIsLoadingUsers(false);
      return;
    }
    setIsLoadingUsers(true);
    setSupabaseUsersError(null);
    try {
      const rawEffective = String(
        admReferralCode || currentUser?.codigoIndicacao || FIXED_ADM_REFERRAL_CODE
      )
        .trim()
        .toUpperCase();
      const effectiveAdmCode =
        isPrimaryAdmEmail(currentUser?.email) && (rawEffective === 'JOSE804' || rawEffective === 'JOSE367')
          ? FIXED_ADM_REFERRAL_CODE
          : rawEffective;
      const [usersRes, corridasData, pagamentosData, appsMap, referralsData, ownRefsData] = await Promise.all([
        selectSafeUsuariosRows((q) => q.order('created_at', { ascending: false })),
        getAllCorridasForAdminSupabase(),
        getAllPagamentosSupabase(),
        fetchDriverApplicationsSupabase().catch(() => ({} as Record<string, DriverApplicationRecord>)),
        getAllReferralsAdminSupabase().catch(() => [] as AdminReferralItem[]),
        currentUser
          ? getDriverReferralsAndBonusesSupabase({
              ...currentUser,
              codigoIndicacao: effectiveAdmCode,
            }).catch(() => [] as ReferralCandidateItem[])
          : Promise.resolve([] as ReferralCandidateItem[]),
      ]);

      setAdmOwnReferrals(ownRefsData);

      if (usersRes.error) {
        console.error('Erro ao buscar usuarios no Supabase:', usersRes.error.message);
        setSupabaseUsersError(usersRes.error.message);
      } else if (usersRes.data) {
        setSupabaseUsers(usersRes.data);

        // Fallback no Supabase Storage (bucket avatars) para usuários sem foto salva nos campos da tabela
        const usersWithoutPhoto = usersRes.data.filter((u: any) => !extractPhotoFromRow(u));
        if (usersWithoutPhoto.length > 0) {
          (async () => {
            try {
              const [rootListRes, perfisListRes] = await Promise.all([
                supabase.storage.from('avatars').list('', { limit: 500 }),
                supabase.storage.from('avatars').list('perfis', { limit: 500 }),
              ]);
              const rootFiles = (rootListRes.data || []).filter((f: any) => f?.name && f.id !== null);
              const perfisFiles = (perfisListRes.data || []).filter((f: any) => f?.name && f.id !== null);
              const rootFolderNames = new Set(
                (rootListRes.data || [])
                  .filter((f: any) => f?.name && f.id === null)
                  .map((f: any) => String(f.name))
              );

              const fileTime = (f: any): number => {
                const tsMatch = String(f?.name || '').match(/_(\d{10,15})\./);
                if (tsMatch) return Number(tsMatch[1]);
                const d = Date.parse(f?.updated_at || f?.created_at || '');
                return Number.isFinite(d) ? d : 0;
              };

              const resolvedMap: Record<string, string> = {};
              for (const u of usersWithoutPhoto) {
                const uid = String(u?.id ?? '').trim();
                const rawEmail = String(u?.email || u?.['e-mail'] || u?.login || '').trim().toLowerCase();
                const safeSlug = rawEmail
                  .replace(/[^a-z0-9]/g, '_')
                  .replace(/_+/g, '_')
                  .slice(0, 40);

                const matchesId = (name: string) => {
                  if (!uid) return false;
                  const lower = name.toLowerCase();
                  return (
                    lower === uid ||
                    lower.startsWith(`${uid}.`) ||
                    lower.startsWith(`${uid}_`) ||
                    lower.startsWith(`${uid}-`)
                  );
                };
                const matchesEmailSlug = (name: string) => {
                  if (!safeSlug) return false;
                  const lower = name.toLowerCase();
                  return lower.startsWith(`${safeSlug}_`) || lower.startsWith(`${safeSlug}.`);
                };

                const candidates: Array<{ path: string; time: number }> = [];

                // 1) Busca pelo ID no bucket avatars (raiz, pasta <id>/ ou perfis/)
                for (const f of rootFiles) {
                  if (matchesId(f.name) || matchesEmailSlug(f.name)) {
                    candidates.push({ path: f.name, time: fileTime(f) });
                  }
                }
                if (uid && rootFolderNames.has(uid)) {
                  const { data: idFolderFiles } = await supabase.storage
                    .from('avatars')
                    .list(uid, { limit: 20 });
                  for (const f of idFolderFiles || []) {
                    if (f?.name && f.id !== null) {
                      candidates.push({ path: `${uid}/${f.name}`, time: fileTime(f) });
                    }
                  }
                }
                for (const f of perfisFiles) {
                  if (matchesId(f.name) || matchesEmailSlug(f.name)) {
                    candidates.push({ path: `perfis/${f.name}`, time: fileTime(f) });
                  }
                }

                if (candidates.length > 0) {
                  candidates.sort((a, b) => b.time - a.time);
                  const { data: pub } = supabase.storage
                    .from('avatars')
                    .getPublicUrl(candidates[0].path);
                  if (pub?.publicUrl && uid) {
                    resolvedMap[uid] = withPhotoCacheBuster(pub.publicUrl);
                  }
                }
              }

              if (Object.keys(resolvedMap).length > 0) {
                setStorageAvatarMap((prev) => ({ ...prev, ...resolvedMap }));
              }
            } catch {
              // Mantém fallback seguro sem quebrar a listagem
            }
          })();
        }
      }

      setSupabaseCorridas(corridasData);
      setSupabasePagamentos(pagamentosData);
      setAdminReferrals(referralsData);
      setDriverApplicationsMap(appsMap);

      // Hidrata saques reais da tabela pagamentos
      const mappedWithdrawals: WithdrawalRequest[] = pagamentosData
        .filter((p) => p.tipo === 'saque')
        .map((p) => ({
          id: p.id !== undefined && p.id !== null ? String(p.id) : '',
          driverId: p.id_motorista !== undefined && p.id_motorista !== null ? String(p.id_motorista) : '',
          driverName: p.nome_motorista || 'Condutor',
          driverPhone: '',
          pixKey: p.chave_pix || '',
          grossAmount: Number(((Number(p.valor || 0)) / 0.85).toFixed(2)),
          platformFee15: Number((((Number(p.valor || 0)) / 0.85) * 0.15).toFixed(2)),
          weeklyFeeDeducted: 0,
          netAmount: Number(p.valor || 0),
          status: (p.status === 'paid' || p.status === 'pago' || p.status === 'approved') ? 'paid' : 'pending',
          requestedAt: p.data || new Date().toISOString(),
          paidAt: (p.status === 'paid' || p.status === 'pago' || p.status === 'approved') ? p.data : undefined,
        }));
      setWithdrawalsFromSupabase(mappedWithdrawals);
      setWithdrawalsList(mappedWithdrawals);

      // Hidrata avaliações reais das corridas do Supabase
      const mappedReviews: DriverReview[] = corridasData
        .filter((r) => typeof r.ratingGivenToDriver === 'number' && r.ratingGivenToDriver > 0)
        .map((r) => ({
          id: `rev-${r.id}`,
          rideId: r.id,
          driverId: r.driver?.id || '',
          driverName: r.driver?.name || '',
          driverVehicle: r.driver?.vehicleModel ? `${r.driver.vehicleModel} - ${r.driver.vehiclePlate}` : '',
          passengerName: r.passengerName || 'Passageiro',
          passengerEmail: r.passengerEmail,
          rating: Number(r.ratingGivenToDriver || 0),
          comment: r.ratingComment || '',
          issueComment: r.issueComment,
          tags: [],
          createdAt: r.createdAt || new Date().toISOString(),
        }));
      setReviewsFromSupabase(mappedReviews);
      setReviewsList(mappedReviews);
      if (isManualClick) {
        showToast('✅ Dados atualizados com sucesso!');
      }
    } catch (err: any) {
      console.error('Falha ao conectar no Supabase:', err);
      setSupabaseUsersError(err?.message || 'Falha ao buscar dados do Supabase');
      if (isManualClick) {
        showToast('Erro ao atualizar dados do Supabase.');
      }
    } finally {
      setIsLoadingUsers(false);
    }
  };

  useEffect(() => {
    fetchSupabaseUsuarios();
  }, []);

  // Status da Nuvem Supabase
  const [supabaseHealth, setSupabaseHealth] = useState<{
    connected: boolean;
    tables: { usuarios: boolean; corridas: boolean; pagamentos: boolean };
    details: string;
  } | null>(null);
  const [isTestingSupabase, setIsTestingSupabase] = useState(false);
  const [isSyncingSupabase, setIsSyncingSupabase] = useState(false);
  const [copiedSQL, setCopiedSQL] = useState(false);

  // Avaliações & Reclamações reais dos Passageiros
  const [reviewsList, setReviewsList] = useState<DriverReview[]>(() => getStoredReviews());
  const [reviewFilterStars, setReviewFilterStars] = useState<'all' | 'issues' | '5' | '4' | '3'>('all');

  useEffect(() => {
    const handleReviewUpdate = () => {
      setReviewsList(getStoredReviews());
    };
    window.addEventListener('race_review_added', handleReviewUpdate);
    return () => window.removeEventListener('race_review_added', handleReviewUpdate);
  }, []);

  const criticalIssues = reviewsList.filter((r) => r.rating <= 2);

  // Saques reais dos motoristas (tabela pagamentos)
  const [withdrawalsList, setWithdrawalsList] = useState<WithdrawalRequest[]>(() => getWithdrawals());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const pendingWithdrawals = withdrawalsList.filter((w) => w.status === 'pending');

  // Acerto de Sexta - Comissão em Dinheiro a Receber (por condutor)
  const [cashSettlementFilter, setCashSettlementFilter] = useState<'pendente' | 'pago'>('pendente');
  const [expandedCashDriverKey, setExpandedCashDriverKey] = useState<string | null>(null);
  const [confirmCashReceiptTarget, setConfirmCashReceiptTarget] = useState<{
    key: string;
    driverId?: string;
    driverEmail?: string;
    driverName: string;
    ridesCount: number;
    rideIds: string[];
    amount: number;
    dueDateLabel: string;
  } | null>(null);
  const [isSavingCashReceipt, setIsSavingCashReceipt] = useState(false);

  const handlePayWithdrawal = (withdrawalId: string, driverName: string, netAmount: number) => {
    markWithdrawalAsPaid(withdrawalId);
    setWithdrawalsList(getWithdrawals());
    setSupabasePagamentos((prev) =>
      prev.map((p) => (p.id === withdrawalId ? { ...p, status: 'paid' } : p))
    );
    showToast(`Pagamento de R$ ${netAmount.toFixed(2)} registrado como Pago via PIX para ${driverName}!`);
  };

  // Modais de confirmação de remoção
  const [isConfirmRemoveAllModalOpen, setIsConfirmRemoveAllModalOpen] = useState(false);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{
    type: 'driver' | 'passenger';
    id: string;
    name: string;
    email: string;
    login?: string;
    authUid?: string;
    raw?: any;
  } | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [deleteUserError, setDeleteUserError] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  // Modal do ADM para corrigir/vincular indicação manualmente (ex: Antônio Carlos ID 37 -> JOSE492)
  const [fixReferralTarget, setFixReferralTarget] = useState<{
    id: string;
    name: string;
    email: string;
    currentCode: string;
  } | null>(null);
  const [fixReferralCodeInput, setFixReferralCodeInput] = useState('');
  const [isFixingReferral, setIsFixingReferral] = useState(false);
  const [fixReferralError, setFixReferralError] = useState<string | null>(null);

  // Modal de edição de usuário pelo ADM (com botão SALVAR ALTERAÇÕES no final)
  const [editingAdminUser, setEditingAdminUser] = useState<any | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmail, setEditUserEmail] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserAvatar, setEditUserAvatar] = useState('');
  const [editUserCategory, setEditUserCategory] = useState('economica');
  const [editUserModel, setEditUserModel] = useState('');
  const [editUserColor, setEditUserColor] = useState('');
  const [editUserPlate, setEditUserPlate] = useState('');
  const [editUserYear, setEditUserYear] = useState('');
  const [editUserCpf, setEditUserCpf] = useState('');
  const [editUserCnh, setEditUserCnh] = useState('');
  const [editUserPixKey, setEditUserPixKey] = useState('');
  const [editUserPhotoFile, setEditUserPhotoFile] = useState<File | null>(null);
  const [hasPendingEditAvatar, setHasPendingEditAvatar] = useState(false);
  const [isSavingAdminUser, setIsSavingAdminUser] = useState(false);
  const [editUserError, setEditUserError] = useState<string | null>(null);
  const adminEditPhotoRef = React.useRef<HTMLInputElement>(null);

  // Sistema Completo de Motoristas (Ficha Completa ADM) e Corridas (Detalhe Completo ADM + Mapa)
  const [selectedAdminUserDetail, setSelectedAdminUserDetail] = useState<any | null>(null);
  const [detailUserMeta, setDetailUserMeta] = useState<{
    linkedCode: string;
    ownCode: string;
    vehicleColor: string;
    vehicleYear: string;
    pixKey: string;
    cnh: string;
    cpf: string;
    cnhFrontPhoto: string;
    cnhBackPhoto: string;
    crlvPhoto: string;
    vehiclePhoto: string;
    approvalStatus: string;
  }>({
    linkedCode: '',
    ownCode: '',
    vehicleColor: '',
    vehicleYear: '',
    pixKey: '',
    cnh: '',
    cpf: '',
    cnhFrontPhoto: '',
    cnhBackPhoto: '',
    crlvPhoto: '',
    vehiclePhoto: '',
    approvalStatus: '',
  });
  const [selectedAdminRideDetail, setSelectedAdminRideDetail] = useState<Ride | null>(null);
  const [showRideDetailMap, setShowRideDetailMap] = useState(false);
  const [rideSearchQuery, setRideSearchQuery] = useState('');

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 3500);
  };

  const handleOpenAdminUserDetail = (u: any, linkedCode: string = '') => {
    const cleanEm = u.email === 'Sem e-mail' ? '' : String(u.email || '').trim();
    const emKey = cleanEm.toLowerCase();
    const appRec =
      (emKey ? driverApplicationsMap[emKey] : undefined) ||
      mergedDriverApplications.find(
        (a) =>
          (emKey && a.email.toLowerCase() === emKey) ||
          (u.id && a.id && String(a.id) === String(u.id))
      );
    const matchedDriver = drivers.find(
      (d) =>
        (emKey && (d.email || '').toLowerCase().trim() === emKey) ||
        (u.id && String(d.id) === String(u.id))
    );

    const ownCodeRaw = String(
      u.raw?.codigo_indicacao ||
        matchedDriver?.codigoIndicacao ||
        (u.isAdminRow ? admReferralCode || FIXED_ADM_REFERRAL_CODE : '')
    )
      .trim()
      .toUpperCase();

    const initialProfile =
      appRec?.avatar ||
      matchedDriver?.avatar ||
      u.avatar ||
      u.raw?.foto_perfil ||
      u.raw?.foto ||
      u.raw?.avatar ||
      '';
    const initialCnhFront =
      appRec?.cnhFrontPhoto ||
      matchedDriver?.cnhFrontPhoto ||
      matchedDriver?.cnhPhoto ||
      u.raw?.cnh_frente ||
      u.raw?.foto_cnh_frente ||
      u.raw?.foto_cnh ||
      u.raw?.cnhFrontPhoto ||
      '';
    const initialCnhBack =
      appRec?.cnhBackPhoto ||
      matchedDriver?.cnhBackPhoto ||
      u.raw?.cnh_verso ||
      u.raw?.foto_cnh_verso ||
      u.raw?.cnhBackPhoto ||
      '';
    const initialCrlv =
      appRec?.crlvPhoto ||
      matchedDriver?.crlvPhoto ||
      u.raw?.crlv ||
      u.raw?.foto_crlv ||
      u.raw?.crlvPhoto ||
      '';
    const initialVehicle =
      appRec?.vehiclePhoto ||
      matchedDriver?.vehiclePhoto ||
      u.raw?.foto_moto ||
      u.raw?.foto_carro ||
      u.raw?.foto_veiculo ||
      u.raw?.vehiclePhoto ||
      '';

    setSelectedAdminUserDetail(u);
    setDetailUserMeta({
      linkedCode: linkedCode || '',
      ownCode: ownCodeRaw,
      vehicleColor: appRec?.vehicleColor || matchedDriver?.vehicleColor || u.raw?.cor || u.raw?.cor_veiculo || '',
      vehicleYear: String(appRec?.vehicleYear || matchedDriver?.vehicleYear || u.year || ''),
      pixKey: appRec?.pixKey || matchedDriver?.pixKey || u.raw?.chave_pix || u.raw?.pix || '',
      cnh: appRec?.cnh || matchedDriver?.cnh || u.unmaskedCnh || u.cnh || '',
      cpf: appRec?.cpf || matchedDriver?.cpf || u.unmaskedCpf || u.cpf || '',
      cnhFrontPhoto: initialCnhFront,
      cnhBackPhoto: initialCnhBack,
      crlvPhoto: initialCrlv,
      vehiclePhoto: initialVehicle,
      approvalStatus: appRec?.approvalStatus || matchedDriver?.approvalStatus || '',
    });

    if (!u.isPassenger && !u.isAdminRow && emKey && (!initialProfile || !initialCnhFront || !initialCnhBack || !initialCrlv || !initialVehicle || !appRec?.cpf || !appRec?.pixKey)) {
      fetchDriverApplicationsSupabase(emKey)
        .then((freshMap) => {
          const fresh = freshMap?.[emKey];
          if (!fresh) return;
          setDriverApplicationsMap((prev) => ({ ...prev, [emKey]: { ...(prev[emKey] || {}), ...fresh } }));
          setDetailUserMeta((prev) => ({
            ...prev,
            vehicleColor: prev.vehicleColor || fresh.vehicleColor || '',
            vehicleYear: prev.vehicleYear || (fresh.vehicleYear ? String(fresh.vehicleYear) : ''),
            pixKey: prev.pixKey || fresh.pixKey || '',
            cnh: prev.cnh && !prev.cnh.includes('*') ? prev.cnh : fresh.cnh || prev.cnh,
            cpf: prev.cpf && !prev.cpf.includes('*') ? prev.cpf : fresh.cpf || prev.cpf,
            cnhFrontPhoto: prev.cnhFrontPhoto || fresh.cnhFrontPhoto || '',
            cnhBackPhoto: prev.cnhBackPhoto || fresh.cnhBackPhoto || '',
            crlvPhoto: prev.crlvPhoto || fresh.crlvPhoto || '',
            vehiclePhoto: prev.vehiclePhoto || fresh.vehiclePhoto || '',
            approvalStatus: prev.approvalStatus || fresh.approvalStatus || '',
          }));
        })
        .catch(() => {});
    }
  };

  const formatRidePaymentLabel = (method?: string) => {
    return formatPaymentMethodLabel(method);
  };

  const formatRideStatusInfo = (status?: string) => {
    const s = String(status || '').toLowerCase().trim();
    if (s === 'completed' || s === 'finalizada') {
      return { label: 'Finalizada', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' };
    }
    if (s === 'in_progress' || s === 'em_andamento') {
      return { label: 'Em andamento', cls: 'bg-blue-100 text-blue-800 border-blue-300' };
    }
    if (s === 'accepted' || s === 'aceita' || s === 'driver_assigned' || s === 'driver_arriving') {
      return { label: 'Motorista a caminho', cls: 'bg-amber-100 text-amber-900 border-amber-300' };
    }
    if (s === 'cancelled' || s === 'cancelada' || s === 'expirada') {
      return {
        label: s === 'expirada' ? 'Expirada' : 'Cancelada',
        cls: 'bg-rose-100 text-rose-800 border-rose-300',
      };
    }
    if (s === 'pendente' || s === 'searching' || s === 'procurando' || s === 'procurando_motorista') {
      return { label: 'Procurando motorista', cls: 'bg-purple-100 text-purple-800 border-purple-300' };
    }
    return { label: status || 'Registrada', cls: 'bg-slate-100 text-slate-800 border-slate-300' };
  };

  const handleOpenAdminEditUser = (u: any) => {
    setEditingAdminUser(u);
    setEditUserName(u.name || '');
    const cleanEm = u.email === 'Sem e-mail' ? '' : String(u.email || '').trim();
    const emKey = cleanEm.toLowerCase();
    setEditUserEmail(cleanEm);
    setEditUserPhone(u.phone === 'Não informado' ? '' : (u.phone || ''));
    setEditUserAvatar(u.avatar || extractPhotoFromRow(u.raw) || '');

    const appRec =
      (emKey ? driverApplicationsMap[emKey] : undefined) ||
      mergedDriverApplications.find(
        (a) =>
          (emKey && a.email.toLowerCase() === emKey) ||
          (u.id && a.id && String(a.id) === String(u.id))
      );
    const matchedDriver = drivers.find(
      (d) =>
        (emKey && (d.email || '').toLowerCase().trim() === emKey) ||
        (u.id && String(d.id) === String(u.id))
    );

    const rawCat =
      appRec?.category ||
      matchedDriver?.category ||
      u.raw?.categoria ||
      (u.isMotoboy ? 'moto_entrega' : 'economica');
    const resolvedCategory = normalizeRideCategory(String(rawCat));
    const resolvedModel = appRec?.vehicleModel || matchedDriver?.vehicleModel || u.model || '';
    const resolvedColor = appRec?.vehicleColor || matchedDriver?.vehicleColor || u.raw?.cor || u.raw?.cor_veiculo || '';
    const resolvedPlate = appRec?.vehiclePlate || matchedDriver?.vehiclePlate || u.plate || '';
    const resolvedYear = String(appRec?.vehicleYear || matchedDriver?.vehicleYear || u.year || '');
    const resolvedCpf = appRec?.cpf || matchedDriver?.cpf || u.unmaskedCpf || u.cpf || '';
    const resolvedCnh = appRec?.cnh || matchedDriver?.cnh || u.unmaskedCnh || u.cnh || '';
    const resolvedPix = appRec?.pixKey || matchedDriver?.pixKey || u.raw?.chave_pix || u.raw?.pix || '';

    setEditUserCategory(resolvedCategory);
    setEditUserModel(resolvedModel);
    setEditUserColor(resolvedColor);
    setEditUserPlate(resolvedPlate);
    setEditUserYear(resolvedYear === '0' ? '' : resolvedYear);
    setEditUserCpf(resolvedCpf);
    setEditUserCnh(resolvedCnh);
    setEditUserPixKey(resolvedPix);

    if (!u.isPassenger && !u.isAdminRow && emKey && (!resolvedColor || !resolvedPix || !resolvedCpf || !resolvedCnh)) {
      fetchDriverApplicationsSupabase(emKey)
        .then((freshMap) => {
          const fresh = freshMap?.[emKey];
          if (!fresh) return;
          setDriverApplicationsMap((prev) => ({ ...prev, [emKey]: { ...(prev[emKey] || {}), ...fresh } }));
          if (fresh.vehicleColor) setEditUserColor((prev) => prev || fresh.vehicleColor || '');
          if (fresh.vehicleYear) setEditUserYear((prev) => prev || String(fresh.vehicleYear));
          if (fresh.cpf) setEditUserCpf((prev) => (prev && !prev.includes('*') ? prev : fresh.cpf || prev));
          if (fresh.cnh) setEditUserCnh((prev) => (prev && !prev.includes('*') ? prev : fresh.cnh || prev));
          if (fresh.pixKey) setEditUserPixKey((prev) => prev || fresh.pixKey || '');
        })
        .catch(() => {});
    }

    setEditUserPhotoFile(null);
    setHasPendingEditAvatar(false);
    setEditUserError(null);
  };

  const handleAdminEditAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeErr = validatePhotoMax2MB(file);
    if (sizeErr) {
      setEditUserError(sizeErr);
      if (e.target) e.target.value = '';
      return;
    }
    try {
      const { dataUrl } = await validateAndCompressPhotoFile(file);
      if (dataUrl) {
        setEditUserAvatar(dataUrl);
        setEditUserPhotoFile(file);
        setHasPendingEditAvatar(true);
        setEditUserError(null);
      }
    } catch (err: any) {
      setEditUserError(err?.message || 'Não foi possível processar a imagem escolhida.');
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  const handleSaveAdminUserChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAdminUser) return;
    const cleanName = editUserName.trim();
    const cleanEmail = editUserEmail.trim().toLowerCase();
    const cleanPhone = editUserPhone.trim();
    const isConductor = !editingAdminUser.isPassenger && !editingAdminUser.isAdminRow;

    if (!cleanName) {
      setEditUserError('Informe o nome completo do usuário.');
      return;
    }
    const emailCheck = validateEmailCom(cleanEmail);
    if (!emailCheck.valid) {
      setEditUserError(emailCheck.error || 'E-mail inválido. Digite um e-mail com @ e .com.');
      return;
    }
    if (cleanPhone) {
      const phoneCheck = validateWhatsAppBR(cleanPhone);
      if (!phoneCheck.valid) {
        setEditUserError(phoneCheck.error || 'WhatsApp inválido! Digite exatamente 11 dígitos com DDD + 9.');
        return;
      }
    }

    let validatedPlate = editUserPlate.trim().toUpperCase();
    let validatedCpf = editUserCpf.trim();
    let validatedCnh = editUserCnh.trim();
    const cleanColor = editUserColor.trim();
    const cleanModel = editUserModel.trim();
    const cleanPix = editUserPixKey.trim();
    const parsedYear = parseInt(editUserYear.trim(), 10);

    if (isConductor) {
      if (validatedPlate) {
        const plateCheck = validatePlate(validatedPlate);
        if (!plateCheck.valid) {
          setEditUserError(plateCheck.error || 'Placa inválida. Digite ABC-1234 ou ABC1D23.');
          return;
        }
        validatedPlate = plateCheck.normalized || validatedPlate;
      }
      if (validatedCpf && !validatedCpf.includes('*')) {
        const cpfCheck = validateCPF(validatedCpf);
        if (!cpfCheck.valid) {
          setEditUserError(cpfCheck.error || 'CPF inválido. Digite o CPF correto.');
          return;
        }
        validatedCpf = cpfCheck.normalized || validatedCpf;
      }
      if (validatedCnh && !validatedCnh.includes('*')) {
        const cnhCheck = validateCNH(validatedCnh);
        if (!cnhCheck.valid) {
          setEditUserError(cnhCheck.error || 'CNH inválida.');
          return;
        }
        validatedCnh = cnhCheck.normalized || validatedCnh;
      }
    }

    const normalizedPhone = cleanPhone ? cleanPhone.replace(/\D/g, '') : '';

    setIsSavingAdminUser(true);
    setEditUserError(null);

    try {
      const isChangingPhoto = Boolean(hasPendingEditAvatar || editUserPhotoFile);
      let photoToSave = editUserAvatar || '';
      let storageErrorDetail = '';

      if (photoToSave && (editUserPhotoFile || photoToSave.startsWith('data:image'))) {
        const uploadRes = await uploadProfilePhotoSupabase({
          photo: editUserPhotoFile || photoToSave,
          identifier: cleanEmail || String(editingAdminUser.id || 'usuario'),
        });
        if (!uploadRes.url && uploadRes.error) {
          setEditUserError(uploadRes.error);
          return;
        }
        if (!uploadRes.storageUploaded && uploadRes.error) {
          storageErrorDetail = uploadRes.error;
        }
        photoToSave = uploadRes.url || uploadRes.compressedDataUrl || photoToSave;
      }

      const isTargetAdminAccount =
        editingAdminUser.userType === 'ADM' ||
        isAdminTipoValue(editingAdminUser.raw?.tipo) ||
        isPrimaryAdmEmail(cleanEmail) ||
        isPrimaryAdmEmail(editingAdminUser.email);

      const normalizedCat = normalizeRideCategory(editUserCategory || 'economica');
      const editIsMoto = normalizedCat === 'moto_entrega';
      const resolvedConductorTipo = editIsMoto ? 'motoboy' : 'driver';

      const res = await saveUsuarioSupabase({
        id: editingAdminUser.isPendingAppOnly ? undefined : editingAdminUser.id,
        previousEmail: editingAdminUser.email,
        nome: cleanName,
        email: cleanEmail,
        celular: normalizedPhone,
        whatsapp: normalizedPhone,
        login: editingAdminUser.login,
        tipo: isTargetAdminAccount
          ? 'ADM'
          : isConductor
          ? resolvedConductorTipo
          : editingAdminUser.raw?.tipo,
        categoria: isTargetAdminAccount
          ? ''
          : isConductor
          ? normalizedCat
          : editingAdminUser.raw?.categoria,
        modelo: isTargetAdminAccount ? '' : isConductor && cleanModel ? cleanModel : undefined,
        cor: isTargetAdminAccount ? undefined : isConductor && cleanColor ? cleanColor : undefined,
        placa: isTargetAdminAccount ? '' : isConductor && validatedPlate ? validatedPlate : undefined,
        ano: isTargetAdminAccount
          ? undefined
          : isConductor && !Number.isNaN(parsedYear) && parsedYear > 1990
          ? parsedYear
          : undefined,
        cpf: isTargetAdminAccount
          ? undefined
          : isConductor && validatedCpf && !validatedCpf.includes('*')
          ? validatedCpf
          : undefined,
        cnh: isTargetAdminAccount
          ? undefined
          : isConductor && validatedCnh && !validatedCnh.includes('*')
          ? validatedCnh
          : undefined,
        chave_pix: isTargetAdminAccount
          ? undefined
          : isConductor && cleanPix
          ? cleanPix
          : undefined,
        foto: photoToSave || undefined,
        foto_perfil: photoToSave || undefined,
        avatar: photoToSave || undefined,
      });

      if (!res.success && !editingAdminUser.isPendingAppOnly) {
        setEditUserError(
          storageErrorDetail
            ? `Storage: ${storageErrorDetail} | Banco: ${res.error || 'Erro ao salvar no Supabase.'}`
            : res.error || 'Erro ao salvar alterações no Supabase.'
        );
        return;
      }

      const returnedPhoto = extractPhotoFromRow(res.data) || photoToSave || '';

      // Mantém intactas todas as fotos de documentos já salvas no Supabase ao editar dados cadastrais (nunca para ADM)
      if (isConductor && !isTargetAdminAccount) {
        const existingApp = driverApplicationsMap[cleanEmail];
        const savedAppRes = await saveDriverApplicationSupabase({
          id: editingAdminUser.id,
          email: cleanEmail,
          name: cleanName,
          phone: normalizedPhone,
          whatsapp: normalizedPhone,
          category: normalizedCat,
          vehicleModel: cleanModel || existingApp?.vehicleModel || editingAdminUser.model || '',
          vehicleColor: cleanColor || existingApp?.vehicleColor || '',
          vehiclePlate: validatedPlate || existingApp?.vehiclePlate || editingAdminUser.plate || '',
          vehicleYear: (!Number.isNaN(parsedYear) && parsedYear > 1990 ? parsedYear : undefined) || existingApp?.vehicleYear || Number(editingAdminUser.year) || 0,
          cnh: (validatedCnh && !validatedCnh.includes('*') ? validatedCnh : undefined) || existingApp?.cnh || '',
          cpf: (validatedCpf && !validatedCpf.includes('*') ? validatedCpf : undefined) || existingApp?.cpf || '',
          pixKey: cleanPix || existingApp?.pixKey || '',
          avatar: returnedPhoto || existingApp?.avatar || '',
          cnhFrontPhoto: existingApp?.cnhFrontPhoto || undefined,
          cnhBackPhoto: existingApp?.cnhBackPhoto || undefined,
          crlvPhoto: existingApp?.crlvPhoto || undefined,
          vehiclePhoto: existingApp?.vehiclePhoto || undefined,
          preserveExistingApproval: true,
        }).catch(() => null);
        if (savedAppRes?.record) {
          setDriverApplicationsMap((prev) => ({
            ...prev,
            [cleanEmail]: savedAppRes.record,
          }));
        } else {
          setDriverApplicationsMap((prev) => {
            const cur = prev[cleanEmail];
            return {
              ...prev,
              [cleanEmail]: {
                ...(cur || {}),
                email: cleanEmail,
                name: cleanName,
                phone: normalizedPhone,
                whatsapp: normalizedPhone,
                category: normalizedCat,
                vehicleModel: cleanModel || cur?.vehicleModel || editingAdminUser.model || '',
                vehicleColor: cleanColor || cur?.vehicleColor || '',
                vehiclePlate: validatedPlate || cur?.vehiclePlate || editingAdminUser.plate || '',
                vehicleYear: (!Number.isNaN(parsedYear) && parsedYear > 1990 ? parsedYear : undefined) || cur?.vehicleYear || Number(editingAdminUser.year) || 0,
                cnh: (validatedCnh && !validatedCnh.includes('*') ? validatedCnh : undefined) || cur?.cnh || '',
                cpf: (validatedCpf && !validatedCpf.includes('*') ? validatedCpf : undefined) || cur?.cpf || '',
                pixKey: cleanPix || cur?.pixKey || '',
                avatar: returnedPhoto || cur?.avatar || '',
                approvalStatus: cur?.approvalStatus || 'pendente',
              },
            };
          });
        }
      }

      setSupabaseUsers((prev) =>
        prev.map((row) =>
          String(row.id) === String(editingAdminUser.id) ||
          (cleanEmail &&
            String(row.email || row['e-mail'] || '')
              .trim()
              .toLowerCase() === cleanEmail)
            ? {
                ...row,
                nome: cleanName,
                email: cleanEmail,
                'e-mail': cleanEmail,
                celular: normalizedPhone,
                whatsapp: normalizedPhone,
                tipo: isTargetAdminAccount ? 'ADM' : isConductor ? resolvedConductorTipo : row.tipo,
                categoria: isConductor ? normalizedCat : row.categoria,
                modelo: isConductor && cleanModel ? cleanModel : row.modelo,
                cor: isConductor && cleanColor ? cleanColor : row.cor,
                placa: isConductor && validatedPlate ? validatedPlate : row.placa,
                ano: isConductor && !Number.isNaN(parsedYear) && parsedYear > 1990 ? parsedYear : row.ano,
                cpf: isConductor && validatedCpf && !validatedCpf.includes('*') ? validatedCpf : row.cpf,
                cnh: isConductor && validatedCnh && !validatedCnh.includes('*') ? validatedCnh : row.cnh,
                chave_pix: isConductor && cleanPix ? cleanPix : row.chave_pix,
                foto: returnedPhoto || row.foto,
                foto_perfil: returnedPhoto || row.foto_perfil,
                avatar: returnedPhoto || row.avatar,
              }
            : row
        )
      );

      if (selectedAdminUserDetail && String(selectedAdminUserDetail.id) === String(editingAdminUser.id)) {
        setSelectedAdminUserDetail((prev: any) =>
          prev
            ? {
                ...prev,
                name: cleanName,
                email: cleanEmail,
                phone: normalizedPhone || 'Não informado',
                model: isConductor && cleanModel ? cleanModel : prev.model,
                plate: isConductor && validatedPlate ? validatedPlate : prev.plate,
                year: isConductor && !Number.isNaN(parsedYear) && parsedYear > 1990 ? parsedYear : prev.year,
                avatar: returnedPhoto || prev.avatar,
              }
            : null
        );
        setDetailUserMeta((prev) => ({
          ...prev,
          vehicleColor: cleanColor || prev.vehicleColor,
          vehicleYear: !Number.isNaN(parsedYear) && parsedYear > 1990 ? String(parsedYear) : prev.vehicleYear,
          pixKey: cleanPix || prev.pixKey,
          cpf: validatedCpf || prev.cpf,
          cnh: validatedCnh || prev.cnh,
        }));
      }

      setEditingAdminUser(null);
      setEditUserPhotoFile(null);
      setHasPendingEditAvatar(false);
      showToast(isChangingPhoto ? 'Foto e alterações salvas!' : 'Perfil atualizado com sucesso!');
      fetchSupabaseUsuarios().catch(() => {});
    } catch (err: any) {
      setEditUserError(err?.message || 'Falha ao salvar alterações no Supabase.');
    } finally {
      setIsSavingAdminUser(false);
    }
  };

  const handleLiberar7Dias = async (u: any) => {
    const userId = String(u.id);
    const userEmail = (u['e-mail'] || u.email || '').toLowerCase().trim();

    setUserStatusMap((prev) => ({
      ...prev,
      [userId]: {
        status: 'liberado',
      },
    }));

    const match = drivers.find(
      (d) => (userEmail && d.email.toLowerCase().trim() === userEmail) || String(d.id) === userId
    );
    const existingApp =
      (userEmail ? driverApplicationsMap[userEmail] : undefined) ||
      mergedDriverApplications.find(
        (a) =>
          (userEmail && a.email.toLowerCase() === userEmail) ||
          (userId && a.id && String(a.id) === userId)
      );

    if (userEmail) {
      setDriverApplicationsMap((prev) => ({
        ...prev,
        [userEmail]: {
          ...(existingApp || prev[userEmail] || { email: userEmail, name: u.nome || 'Condutor' }),
          email: userEmail,
          name: existingApp?.name || u.nome || match?.name || 'Condutor',
          approvalStatus: 'aprovado',
          rejectionReason: '',
          approvedAt: new Date().toISOString(),
        },
      }));
    }

    if (selectedAdminUserDetail && String(selectedAdminUserDetail.id) === userId) {
      setDetailUserMeta((prev) => ({
        ...prev,
        approvalStatus: 'aprovado',
      }));
    }

    if (match) {
      onApproveDriver(match.id);
      if (onApproveWeeklyPayment) {
        onApproveWeeklyPayment(match);
      }
    }

    try {
      if (userEmail) {
        await approveOrRejectDriverSupabase({
          email: userEmail,
          decision: 'aprovado',
          driverSnapshot: {
            ...(match || {}),
            id: userId || match?.id || '',
            name: u.nome || existingApp?.name || match?.name || 'Condutor',
            email: userEmail,
            phone: u.celular || u.whatsapp || existingApp?.phone || match?.phone || '',
            category: (existingApp?.category as any) || match?.category || u.categoria || 'economica',
            vehicleModel: existingApp?.vehicleModel || match?.vehicleModel || u.modelo || '',
            vehicleColor: existingApp?.vehicleColor || match?.vehicleColor || u.cor || '',
            vehiclePlate: existingApp?.vehiclePlate || match?.vehiclePlate || u.placa || '',
            vehicleYear: existingApp?.vehicleYear || match?.vehicleYear || Number(u.ano) || 2023,
            cnh: existingApp?.cnh || match?.cnh || u.cnh || '',
            cpf: existingApp?.cpf || match?.cpf || u.cpf || '',
            pixKey: existingApp?.pixKey || match?.pixKey || u.chave_pix || u.pix || '',
            avatar: existingApp?.avatar || match?.avatar || u.foto_perfil || extractPhotoFromRow(u) || '',
            cnhFrontPhoto: existingApp?.cnhFrontPhoto || match?.cnhFrontPhoto || u.cnh_frente || u.foto_cnh_frente || u.foto_cnh || '',
            cnhBackPhoto: existingApp?.cnhBackPhoto || match?.cnhBackPhoto || u.cnh_verso || u.foto_cnh_verso || '',
            crlvPhoto: existingApp?.crlvPhoto || match?.crlvPhoto || u.crlv || u.foto_crlv || '',
            vehiclePhoto: existingApp?.vehiclePhoto || match?.vehiclePhoto || u.foto_moto || u.foto_carro || u.foto_veiculo || '',
          },
        });
      }
      await updateDriverOnlineStatusSupabase({
        id: String(u.id),
        email: userEmail,
        status: 'online',
      });
    } catch {}

    if (onApproveDriverApplication && userEmail) {
      onApproveDriverApplication(userEmail, match ? { ...match, approvalStatus: 'aprovado', weeklyPlanActive: true } : undefined);
    }

    showToast(`✅ Acesso ativado e aprovado com sucesso para ${u.nome}!`);
  };

  const handleBloquear = async (u: any) => {
    const userId = String(u.id);
    const userEmail = (u['e-mail'] || u.email || '').toLowerCase().trim();

    setUserStatusMap((prev) => ({
      ...prev,
      [userId]: { status: 'bloqueado' },
    }));

    if (selectedAdminUserDetail && String(selectedAdminUserDetail.id) === userId) {
      setDetailUserMeta((prev) => ({
        ...prev,
        approvalStatus: 'bloqueado',
      }));
    }

    if (onRejectWeeklyPayment) {
      const match = drivers.find((d) => d.email.toLowerCase().trim() === userEmail || d.id === userId);
      if (match) onRejectWeeklyPayment(match);
    } else if (onToggleDriverStatus) {
      const match = drivers.find((d) => d.email.toLowerCase().trim() === userEmail || d.id === userId);
      if (match) onToggleDriverStatus(match.id);
    }

    try {
      await updateDriverOnlineStatusSupabase({
        id: String(u.id),
        email: userEmail,
        status: 'offline',
      });
    } catch {}

    showToast(`⛔ Usuário ${u.nome} bloqueado pela administração.`);
  };

  const isSelfOrProtectedAdminTarget = (u: any): boolean => {
    const raw = u?.raw || u || {};
    const targetId = String(u?.id ?? raw?.id ?? '').trim();
    const rawEmail = String(u?.email || raw?.['e-mail'] || raw?.email || '').trim().toLowerCase();
    const targetEmail = rawEmail === 'sem e-mail' ? '' : rawEmail;
    const targetLogin = String(u?.login || raw?.login || '').trim().toLowerCase();
    const targetIsAdmin = u?.userType === 'ADM' || isAdminTipoValue(raw?.tipo);

    const currentId = currentUser?.id !== undefined && currentUser?.id !== null ? String(currentUser.id).trim() : '';
    const currentEmail = String(currentUser?.email || '').trim().toLowerCase();
    const currentLogin = String(currentUser?.login || '').trim().toLowerCase();

    if (currentId && targetId && currentId === targetId) return true;
    if (currentEmail && targetEmail && currentEmail === targetEmail) return true;
    if (currentLogin && targetLogin && currentLogin === targetLogin) return true;
    if (targetId === '33' && targetIsAdmin) return true;
    if (targetEmail === 'admin@race.com.br' || isPrimaryAdmEmail(targetEmail)) return true;
    return false;
  };

  const handleRequestExcluirUsuario = (u: any) => {
    if (isSelfOrProtectedAdminTarget(u)) {
      showToast(SELF_ADMIN_DELETE_ERROR);
      return;
    }

    const raw = u?.raw || u || {};
    const cleanEmail = String(raw?.['e-mail'] || raw?.email || u?.email || '').trim().toLowerCase();
    const resolvedEmail = cleanEmail === 'sem e-mail' ? '' : cleanEmail;

    setDeleteUserError(null);
    setDeleteConfirmTarget({
      type: u?.isPassenger ? 'passenger' : 'driver',
      id: String(u?.id ?? raw?.id ?? ''),
      name: String(u?.name || raw?.nome || resolvedEmail || 'Usuário').trim(),
      email: resolvedEmail,
      login: String(u?.login || raw?.login || '').trim().toLowerCase(),
      authUid: String(raw?.auth_uid || '').trim(),
      raw,
    });
  };

  const handleRequestExcluirCondutorApp = (app: DriverApplicationRecord) => {
    const appEmail = String(app?.email || '').trim().toLowerCase();
    const appId = String(app?.id ?? '').trim();
    const matchedRow = supabaseUsers.find((row) => {
      const rowId = String(row?.id ?? '').trim();
      const rowEmail = String(row?.['e-mail'] || row?.email || '').trim().toLowerCase();
      if (appId && rowId && rowId === appId) return true;
      if (appEmail && rowEmail && rowEmail === appEmail) return true;
      return false;
    });
    handleRequestExcluirUsuario({
      id: matchedRow?.id ?? app.id ?? '',
      name: app.name || matchedRow?.nome || appEmail || 'Condutor',
      email: appEmail || String(matchedRow?.['e-mail'] || matchedRow?.email || '').trim().toLowerCase(),
      login: String(matchedRow?.login || '').trim().toLowerCase(),
      isPassenger: false,
      raw: matchedRow || {
        id: app.id,
        nome: app.name,
        email: appEmail,
        tipo: app.category?.includes('moto') ? 'motoboy' : 'motorista',
      },
    });
  };

  const handleConfirmDeleteSingleUser = async () => {
    if (!deleteConfirmTarget || isDeletingUser) return;
    if (isSelfOrProtectedAdminTarget(deleteConfirmTarget)) {
      setDeleteConfirmTarget(null);
      showToast(SELF_ADMIN_DELETE_ERROR);
      return;
    }

    const target = deleteConfirmTarget;
    const targetId = String(target.id || '').trim();
    const targetEmail = String(target.email || '').trim().toLowerCase();

    setDeleteUserError(null);
    setIsDeletingUser(true);
    try {
      const res = await deleteUserCompleteAdminSupabase({
        id: targetId,
        email: targetEmail,
        login: target.login,
        authUid: target.authUid,
        currentAdmin: {
          id: currentUser?.id,
          email: currentUser?.email,
          login: currentUser?.login,
        },
      });

      if (!res.success || !res.usuariosDeleted || !res.authDeleted) {
        if (res.selfDelete) {
          setDeleteUserError(null);
          setDeleteConfirmTarget(null);
          showToast(res.error || SELF_ADMIN_DELETE_ERROR);
          return;
        }
        const errMsg = res.error || 'Não foi possível excluir. Tente de novo.';
        setDeleteUserError(errMsg);
        showToast(errMsg);
        return;
      }

      // Atualiza todas as listas e estados na hora, sem precisar recarregar a página
      setSupabaseUsers((prev) =>
        prev.filter((item) => {
          const itemId = String(item?.id ?? '').trim();
          const itemEmail = String(item?.['e-mail'] || item?.email || '').trim().toLowerCase();
          if (targetId && itemId && itemId === targetId) return false;
          if (targetEmail && itemEmail && itemEmail === targetEmail) return false;
          return true;
        })
      );

      setDriverApplicationsMap((prev) => {
        const next: Record<string, DriverApplicationRecord> = {};
        for (const [key, rec] of Object.entries(prev)) {
          const normKey = key.trim().toLowerCase();
          const recEmail = String(rec?.email || '').trim().toLowerCase();
          const recId = String(rec?.id ?? '').trim();
          if (targetEmail && (normKey === targetEmail || recEmail === targetEmail)) continue;
          if (targetId && recId && recId === targetId) continue;
          next[key] = rec;
        }
        return next;
      });

      setSupabaseCorridas((prev) =>
        prev.filter((ride) => {
          const pId = String(ride.passengerId || '').trim();
          const dId = String(ride.driver?.id || '').trim();
          const pEmail = String(ride.passengerEmail || '').trim().toLowerCase();
          const dEmail = String(ride.driver?.email || '').trim().toLowerCase();
          if (targetId && (pId === targetId || dId === targetId)) return false;
          if (targetEmail && (pEmail === targetEmail || dEmail === targetEmail)) return false;
          return true;
        })
      );

      setSupabasePagamentos((prev) =>
        prev.filter((p) => {
          const payMotoristaId = p.id_motorista !== undefined && p.id_motorista !== null ? String(p.id_motorista).trim() : '';
          const payEmail = String(p.email_motorista || '').trim().toLowerCase();
          const chave = String(p.chave_pix || '').trim();
          const comp = String(p.comprovante_url || '').toLowerCase();
          if (targetId && (payMotoristaId === targetId || chave === `INDICADO:${targetId}` || comp.includes(`"indicatedid":"${targetId}"`))) {
            return false;
          }
          if (targetEmail && (payEmail === targetEmail || chave === `INDICADO_EMAIL:${targetEmail}` || comp.includes(targetEmail))) {
            return false;
          }
          return true;
        })
      );

      setAdminReferrals((prev) =>
        prev.filter((r) => {
          const rId = String(r.id || '').trim();
          const rEmail = String(r.email || '').trim().toLowerCase();
          if (targetId && rId === targetId) return false;
          if (targetEmail && rEmail === targetEmail) return false;
          return true;
        })
      );

      setAdmOwnReferrals((prev) =>
        prev.filter((r) => {
          const rId = String(r.id || '').trim();
          const rEmail = String(r.email || '').trim().toLowerCase();
          if (targetId && rId === targetId) return false;
          if (targetEmail && rEmail === targetEmail) return false;
          return true;
        })
      );

      setReviewsList((prev) =>
        prev.filter((r) => {
          const rDriverId = String(r.driverId || '').trim();
          const rPassEmail = String(r.passengerEmail || '').trim().toLowerCase();
          if (targetId && rDriverId === targetId) return false;
          if (targetEmail && rPassEmail === targetEmail) return false;
          return true;
        })
      );

      setWithdrawalsList((prev) =>
        prev.filter((w) => {
          const wDriverId = String(w.driverId || '').trim();
          return !(targetId && wDriverId === targetId);
        })
      );

      if (target.type === 'passenger' && onRemovePassenger) {
        onRemovePassenger(targetId, targetEmail);
      } else if (target.type === 'driver' && onRemoveDriver) {
        onRemoveDriver(targetId, targetEmail);
      }

      if (selectedAdminUserDetail && String(selectedAdminUserDetail.id) === targetId) {
        setSelectedAdminUserDetail(null);
      }
      setDeleteConfirmTarget(null);
      showToast(`Cadastro excluído: ${target.name}.`);
      await fetchSupabaseUsuarios();
    } catch (err: any) {
      const errMsg = err?.message || 'Não foi possível excluir. Tente de novo.';
      setDeleteUserError(errMsg);
      showToast(errMsg);
    } finally {
      setIsDeletingUser(false);
    }
  };

  const handleVerAvaliacoes = (userParsed: any) => {
    setSelectedUserReviewModal(userParsed);
  };

  const parsedUsers = supabaseUsers.map((u) => {
    const email = (u['e-mail'] || u.email || '').trim();
    const phone = (u.celular || u.whatsapp || '').trim();
    const login = (u.login || email.split('@')[0] || '').trim();
    const tipoNorm = String(u.tipo || '').trim().toLowerCase();
    const isPassenger = tipoNorm === 'passenger' || tipoNorm === 'passageiro';
    const isMotoboy =
      tipoNorm === 'motoboy' ||
      tipoNorm === 'motoboy_passageiro' ||
      tipoNorm === 'motoboy_entregas' ||
      (u.categoria && u.categoria.includes('moto'));
    const isAdminRow =
      tipoNorm === 'adm' ||
      tipoNorm === 'admin' ||
      tipoNorm === 'administrador' ||
      isAdminTipoValue(u.tipo) ||
      isPrimaryAdmEmail(email) ||
      email.toLowerCase() === 'admin@race.com.br' ||
      Boolean(
        currentUser &&
          isAppUserAdmin(currentUser) &&
          ((email && currentUser.email && email.toLowerCase() === currentUser.email.toLowerCase().trim()) ||
            (u.id !== undefined && u.id !== null && String(u.id) === String(currentUser.id)))
      );
    const userType = isAdminRow ? 'ADM' : isPassenger ? 'Passageiro' : isMotoboy ? 'Motoboy' : 'Motorista';

    let categoryLabel = 'Econômico';
    if (isAdminRow) {
      categoryLabel = 'Administrador';
    } else if (u.categoria === 'confort' || u.tipo === 'motorista_confort') {
      categoryLabel = 'Confort';
    } else if (u.categoria === 'moto_entrega' || String(u.tipo || '').includes('motoboy')) {
      categoryLabel = 'Motoboy Entregas';
    } else if (isPassenger) {
      categoryLabel = 'Passageiro';
    }

    const createdAtFormatted = u.created_at
      ? new Date(u.created_at).toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Recente';

    const currentStatus = userStatusMap[String(u.id)] || {
      status: u.status === 'bloqueado' ? 'bloqueado' : isPassenger ? 'passageiro' : (u.plano_ativo ? 'liberado' : 'pendente'),
    };

    const rawUnmaskedCnh = String(u.cnh || '').trim();
    const rawUnmaskedCpf = String(u.cpf || '').trim();
    const maskedCnh = maskLast4Digits(rawUnmaskedCnh);
    const maskedCpf = maskLast4Digits(rawUnmaskedCpf);
    const safeRaw = { ...u };
    delete (safeRaw as any).senha;
    if (safeRaw.cnh) safeRaw.cnh = maskedCnh;
    if (safeRaw.cpf) safeRaw.cpf = maskedCpf;

    const rowPhoto = extractPhotoFromRow(u);
    const isCurrentLoggedUser = Boolean(
      currentUser &&
      (
        (u.id !== undefined && u.id !== null && String(u.id) === String(currentUser.id)) ||
        (email && currentUser.email && email.toLowerCase() === currentUser.email.toLowerCase())
      )
    );
    const resolvedAvatar =
      rowPhoto ||
      (isCurrentLoggedUser ? String(currentUser?.avatar || '').trim() : '') ||
      storageAvatarMap[String(u.id)] ||
      null;

    return {
      raw: safeRaw,
      id: String(u.id),
      name: u.nome || 'Usuário Sem Nome',
      email,
      phone: phone || 'Não informado',
      login,
      isAdminRow,
      isPassenger,
      isMotoboy,
      userType,
      categoryLabel,
      categoryKey: u.categoria || (isPassenger ? 'passageiro' : 'economica'),
      plate: u.placa || '',
      model: u.modelo || '',
      year: u.ano || '',
      cnh: maskedCnh,
      cpf: maskedCpf,
      unmaskedCnh: rawUnmaskedCnh,
      unmaskedCpf: rawUnmaskedCpf,
      avatar: resolvedAvatar,
      rating: typeof u.rating === 'number' ? u.rating : 0,
      saldo: typeof u.saldo === 'number' ? u.saldo : 0.0,
      createdAt: u.created_at,
      createdAtFormatted,
      statusInfo: currentStatus,
    };
  });

  const adminUserEmails = new Set<string>(['admin@race.com.br']);
  const adminUserIds = new Set<string>();
  const passengerUserEmails = new Set<string>();
  parsedUsers.forEach((u) => {
    const em = u.email && u.email !== 'Sem e-mail' ? u.email.toLowerCase().trim() : '';
    if (u.isAdminRow) {
      if (em) adminUserEmails.add(em);
      if (u.id) adminUserIds.add(String(u.id).trim());
    } else if (u.isPassenger && em) {
      passengerUserEmails.add(em);
    }
  });
  if (currentUser && isAppUserAdmin(currentUser)) {
    if (currentUser.email) adminUserEmails.add(currentUser.email.toLowerCase().trim());
    if (currentUser.id) adminUserIds.add(String(currentUser.id).trim());
  }

  const isAdminEntry = (entry: {
    id?: string | number;
    email?: string;
    vehiclePlate?: string;
    vehicleModel?: string;
    tipo?: string;
  }): boolean => {
    const em = String(entry.email || '').trim().toLowerCase();
    const idStr = String(entry.id || '').trim();
    const plate = String(entry.vehiclePlate || '').trim().toUpperCase();
    const model = String(entry.vehicleModel || '').trim().toUpperCase();
    if (entry.tipo && isAdminTipoValue(entry.tipo)) return true;
    if (em && (adminUserEmails.has(em) || isPrimaryAdmEmail(em))) return true;
    if (idStr && adminUserIds.has(idStr)) return true;
    if (plate === 'ADM-2026' || model === 'VEÍCULO ADM RACE' || model === 'VEICULO ADM RACE') return true;
    return false;
  };

  const nonAdminUsers = parsedUsers.filter((u) => !u.isAdminRow);

  const overviewDrivers = parsedUsers.filter((u) => !u.isPassenger && !u.isAdminRow);
  const nonAdminDrivers = drivers.filter((d) => !isAdminEntry(d));

  const pendingDrivers = nonAdminDrivers.filter(
    (d) => d.pendingPayment && d.pendingPayment.status === 'pending'
  );

  // Lista consolidada de cadastros de motoristas para aprovação do ADM (Motoristas Pendentes — NUNCA inclui ADM)
  const mergedDriverApplications: DriverApplicationRecord[] = (() => {
    const byEmail = new Map<string, DriverApplicationRecord>();

    Object.entries(driverApplicationsMap).forEach(([em, rec]) => {
      const key = em.trim().toLowerCase();
      if (!key) return;
      if (isAdminEntry({ id: rec.id, email: key, vehiclePlate: rec.vehiclePlate, vehicleModel: rec.vehicleModel })) return;
      if (passengerUserEmails.has(key)) return;
      byEmail.set(key, rec);
    });

    nonAdminDrivers.forEach((d) => {
      const key = (d.email || '').trim().toLowerCase();
      if (!key) return;
      if (isAdminEntry(d) || passengerUserEmails.has(key)) return;
      const existing = byEmail.get(key);
      byEmail.set(key, {
        ...(existing || {}),
        id: d.id || existing?.id,
        email: key,
        name: d.name || existing?.name || 'Condutor',
        phone: d.phone || existing?.phone || '',
        whatsapp: d.phone || existing?.whatsapp || '',
        category: d.category || existing?.category || 'economica',
        vehicleModel: d.vehicleModel || existing?.vehicleModel || '',
        vehicleColor: d.vehicleColor || existing?.vehicleColor || '',
        vehiclePlate: (d.vehiclePlate || existing?.vehiclePlate || '').toUpperCase(),
        vehicleYear: d.vehicleYear || existing?.vehicleYear || 2023,
        cnh: d.cnh || existing?.cnh || '',
        cpf: d.cpf || existing?.cpf || '',
        pixKey: d.pixKey || existing?.pixKey || '',
        avatar: d.avatar || existing?.avatar || '',
        cnhFrontPhoto: d.cnhFrontPhoto || d.cnhPhoto || existing?.cnhFrontPhoto || '',
        cnhBackPhoto: d.cnhBackPhoto || existing?.cnhBackPhoto || '',
        crlvPhoto: d.crlvPhoto || existing?.crlvPhoto || '',
        vehiclePhoto: d.vehiclePhoto || existing?.vehiclePhoto || '',
        approvalStatus: existing?.approvalStatus || d.approvalStatus || 'pendente',
        rejectionReason: existing?.rejectionReason || d.rejectionReason || '',
        approvedAt: existing?.approvedAt || d.approvedAt || '',
        submittedAt: existing?.submittedAt || d.registrationDate || '',
        online: (existing?.approvalStatus || d.approvalStatus) === 'aprovado' && (existing?.online || d.status === 'online'),
        driverStatus: d.status,
      });
    });

    overviewDrivers.forEach((u) => {
      const key = (u.email || '').trim().toLowerCase();
      if (!key || key === 'sem e-mail') return;
      if (isAdminEntry({ id: u.id, email: key, vehiclePlate: u.plate, vehicleModel: u.model, tipo: u.raw?.tipo })) return;
      const existing = byEmail.get(key);
      const safeRawCnh = u.unmaskedCnh && !u.unmaskedCnh.includes('*') ? u.unmaskedCnh : '';
      const safeRawCpf = u.unmaskedCpf && !u.unmaskedCpf.includes('*') ? u.unmaskedCpf : '';
      const resolvedOverviewCat = normalizeRideCategory(
        existing?.category ||
          u.raw?.categoria ||
          (u.isMotoboy ? 'moto_entrega' : u.categoryKey)
      );
      byEmail.set(key, {
        ...(existing || {}),
        id: existing?.id || u.id,
        email: key,
        name: existing?.name || u.name,
        phone: existing?.phone || (u.phone !== 'Não informado' ? u.phone : ''),
        whatsapp: existing?.whatsapp || (u.phone !== 'Não informado' ? u.phone : ''),
        category: resolvedOverviewCat,
        vehicleModel: existing?.vehicleModel || u.model || '',
        vehicleColor: existing?.vehicleColor || u.raw?.cor || u.raw?.cor_veiculo || '',
        vehiclePlate: (existing?.vehiclePlate || u.plate || '').toUpperCase(),
        vehicleYear: existing?.vehicleYear || Number(u.year) || 0,
        cnh: (existing?.cnh && !existing.cnh.includes('*') ? existing.cnh : '') || safeRawCnh || '',
        cpf: (existing?.cpf && !existing.cpf.includes('*') ? existing.cpf : '') || safeRawCpf || '',
        pixKey: existing?.pixKey || u.raw?.chave_pix || u.raw?.pix || '',
        avatar: existing?.avatar || u.avatar || u.raw?.foto_perfil || '',
        cnhFrontPhoto: existing?.cnhFrontPhoto || u.raw?.cnh_frente || u.raw?.foto_cnh_frente || u.raw?.foto_cnh || '',
        cnhBackPhoto: existing?.cnhBackPhoto || u.raw?.cnh_verso || u.raw?.foto_cnh_verso || '',
        crlvPhoto: existing?.crlvPhoto || u.raw?.crlv || u.raw?.foto_crlv || '',
        vehiclePhoto: existing?.vehiclePhoto || u.raw?.foto_moto || u.raw?.foto_carro || u.raw?.foto_veiculo || u.raw?.vehiclePhoto || '',
        approvalStatus: existing?.approvalStatus || 'pendente',
        rejectionReason: existing?.rejectionReason || '',
        approvedAt: existing?.approvedAt || '',
        submittedAt: existing?.submittedAt || u.createdAt || '',
      });
    });

    return Array.from(byEmail.values()).filter(
      (app) => !isAdminEntry({ id: app.id, email: app.email, vehiclePlate: app.vehiclePlate, vehicleModel: app.vehicleModel })
    );
  })();

  const pendingApprovalsList = mergedDriverApplications.filter(
    (app) => app.approvalStatus === 'pendente'
  );
  const rejectedApprovalsList = mergedDriverApplications.filter(
    (app) => app.approvalStatus === 'reprovado'
  );
  const approvedApprovalsList = mergedDriverApplications.filter(
    (app) => app.approvalStatus === 'aprovado'
  );

  // Isolamento estrito: motorista Pendente/Reprovado aparece SOMENTE em Motoristas > Pendente
  const approvedDriverEmailsSet = new Set<string>(
    approvedApprovalsList
      .map((app) => String(app.email || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const approvedDriverIdsSet = new Set<string>(
    approvedApprovalsList
      .map((app) => String(app.id || '').trim())
      .filter(Boolean)
  );
  const pendingOrRejectedDriverEmailsSet = new Set<string>(
    [...pendingApprovalsList, ...rejectedApprovalsList]
      .map((app) => String(app.email || '').trim().toLowerCase())
      .filter((em) => Boolean(em) && !approvedDriverEmailsSet.has(em))
  );
  const pendingOrRejectedDriverIdsSet = new Set<string>(
    [...pendingApprovalsList, ...rejectedApprovalsList]
      .map((app) => String(app.id || '').trim())
      .filter((id) => Boolean(id) && !approvedDriverIdsSet.has(id))
  );

  const isPendingOrRejectedDriver = (
    id?: string | number,
    email?: string,
    isPassenger?: boolean
  ): boolean => {
    if (isPassenger) return false;
    const em = String(email || '').trim().toLowerCase();
    const idStr = String(id || '').trim();
    if (em && approvedDriverEmailsSet.has(em)) return false;
    if (idStr && approvedDriverIdsSet.has(idStr)) return false;
    if (em && pendingOrRejectedDriverEmailsSet.has(em)) return true;
    if (idStr && pendingOrRejectedDriverIdsSet.has(idStr)) return true;
    return false;
  };

  const approvedOverviewDrivers = overviewDrivers.filter(
    (u) => !isPendingOrRejectedDriver(u.id, u.email, false)
  );
  const approvedNonAdminUsers = nonAdminUsers.filter(
    (u) => u.isPassenger || !isPendingOrRejectedDriver(u.id, u.email, false)
  );

  const filteredUsers = approvedNonAdminUsers.filter((u) => {
    if (cadastrosSubTab === 'drivers' && u.isPassenger) return false;
    if (cadastrosSubTab === 'passengers' && !u.isPassenger) return false;
    if (driverFilterCategory !== 'all' && u.categoryKey !== driverFilterCategory) return false;

    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q) ||
      u.login.toLowerCase().includes(q) ||
      u.plate.toLowerCase().includes(q) ||
      u.model.toLowerCase().includes(q)
    );
  });

  const openDocumentPreview = (imageUrl: string, title: string) => {
    setPreviewDocTitle(title);
    setPreviewProofImage(imageUrl);
  };

  const handleApprovePendingDriver = async (app: DriverApplicationRecord) => {
    setProcessingApprovalEmail(app.email);
    try {
      const matchedDriver = drivers.find(
        (d) => (d.email || '').trim().toLowerCase() === app.email.toLowerCase()
      );
      const res = await approveOrRejectDriverSupabase({
        email: app.email,
        decision: 'aprovado',
        driverSnapshot: {
          ...matchedDriver,
          id: app.id || matchedDriver?.id || '',
          name: app.name || matchedDriver?.name || 'Condutor',
          email: app.email,
          phone: app.phone || matchedDriver?.phone || '',
          category: (app.category as any) || matchedDriver?.category || 'economica',
          vehicleModel: app.vehicleModel || matchedDriver?.vehicleModel || '',
          vehicleColor: app.vehicleColor || matchedDriver?.vehicleColor || '',
          vehiclePlate: app.vehiclePlate || matchedDriver?.vehiclePlate || '',
          vehicleYear: app.vehicleYear || matchedDriver?.vehicleYear || 2023,
          cnh: app.cnh || matchedDriver?.cnh || '',
          cpf: app.cpf || matchedDriver?.cpf || '',
          pixKey: app.pixKey || matchedDriver?.pixKey || '',
          avatar: app.avatar || matchedDriver?.avatar || '',
          cnhFrontPhoto: app.cnhFrontPhoto || matchedDriver?.cnhFrontPhoto || '',
          cnhBackPhoto: app.cnhBackPhoto || matchedDriver?.cnhBackPhoto || '',
          crlvPhoto: app.crlvPhoto || matchedDriver?.crlvPhoto || '',
          vehiclePhoto: app.vehiclePhoto || matchedDriver?.vehiclePhoto || '',
        },
      });
      setDriverApplicationsMap((prev) => ({
        ...prev,
        [app.email.toLowerCase()]: {
          ...app,
          approvalStatus: 'aprovado',
          rejectionReason: '',
          approvedAt: res.approvedAt || new Date().toISOString(),
          online: false,
          driverStatus: 'offline',
        },
      }));
      const matchedParsedRow = parsedUsers.find(
        (pu) => (pu.email && pu.email.toLowerCase() === app.email.toLowerCase()) || (app.id && String(pu.id) === String(app.id))
      );
      const statusKey = String(app.id || matchedParsedRow?.id || matchedDriver?.id || '').trim();
      if (statusKey) {
        setUserStatusMap((prev) => ({
          ...prev,
          [statusKey]: { status: 'liberado' },
        }));
      }
      if (matchedDriver) {
        onApproveDriver(matchedDriver.id);
      }
      const resolvedApprovedDriver: Driver = {
        ...(matchedDriver || ({} as Driver)),
        id: app.id || matchedDriver?.id || '',
        name: app.name || matchedDriver?.name || 'Condutor',
        avatar: app.avatar || matchedDriver?.avatar || '',
        phone: app.phone || matchedDriver?.phone || '',
        email: app.email,
        cnh: app.cnh || matchedDriver?.cnh || '',
        cpf: app.cpf || matchedDriver?.cpf || '',
        pixKey: app.pixKey || matchedDriver?.pixKey || '',
        category: (app.category as any) || matchedDriver?.category || 'economica',
        categoryConfigured: true,
        requirementsConfirmed: true,
        vehicleModel: app.vehicleModel || matchedDriver?.vehicleModel || '',
        vehiclePlate: app.vehiclePlate || matchedDriver?.vehiclePlate || '',
        vehicleColor: app.vehicleColor || matchedDriver?.vehicleColor || '',
        vehicleYear: app.vehicleYear || matchedDriver?.vehicleYear || 2023,
        cnhFrontPhoto: app.cnhFrontPhoto || matchedDriver?.cnhFrontPhoto || '',
        cnhBackPhoto: app.cnhBackPhoto || matchedDriver?.cnhBackPhoto || '',
        crlvPhoto: app.crlvPhoto || matchedDriver?.crlvPhoto || '',
        vehiclePhoto: app.vehiclePhoto || matchedDriver?.vehiclePhoto || '',
        approvalStatus: 'aprovado',
        rejectionReason: '',
        approvedAt: res.approvedAt || new Date().toISOString(),
        cnhVerified: true,
        vehicleVerified: true,
        rating: matchedDriver?.rating || 0,
        totalRides: matchedDriver?.totalRides || 0,
        status: 'offline',
        lat: matchedDriver?.lat || -23.0903,
        lng: matchedDriver?.lng || -47.2180,
        weeklyPlanActive: true,
        weeklyFeePaidAt: matchedDriver?.weeklyFeePaidAt || new Date().toISOString(),
        weeklyFeeExpiresAt: null,
        earningsToday: matchedDriver?.earningsToday || 0,
        earningsWeek: matchedDriver?.earningsWeek || 0,
        criminalRecordClear: true,
        registrationDate: matchedDriver?.registrationDate || new Date().toISOString().split('T')[0],
      };
      if (onApproveDriverApplication) {
        onApproveDriverApplication(app.email, resolvedApprovedDriver);
      }
      showToast(`✅ Motorista ${app.name || app.email} APROVADO! Agora ele já pode ficar online.`);
    } finally {
      setProcessingApprovalEmail(null);
    }
  };

  const handleRejectPendingDriver = async (app: DriverApplicationRecord) => {
    const reason = 'Um documento foi reprovado. Verifique suas fotos e envie novamente.';
    setProcessingApprovalEmail(app.email);
    try {
      const matchedDriver = drivers.find(
        (d) => (d.email || '').trim().toLowerCase() === app.email.toLowerCase()
      );
      await approveOrRejectDriverSupabase({
        email: app.email,
        decision: 'reprovado',
        rejectionReason: reason,
        driverSnapshot: matchedDriver,
      });
      setDriverApplicationsMap((prev) => ({
        ...prev,
        [app.email.toLowerCase()]: {
          ...app,
          approvalStatus: 'reprovado',
          rejectionReason: reason,
          online: false,
          driverStatus: 'offline',
        },
      }));
      if (onRejectDriverApplication) {
        onRejectDriverApplication(app.email, reason);
      }
      showToast(`❌ Cadastro de ${app.name || app.email} reprovado. Ele não aparecerá online.`);
    } finally {
      setProcessingApprovalEmail(null);
    }
  };

  // Financial calculations - Soma EXCLUSIVA das tabelas pagamentos e corridas do Supabase (15% Race / 85% Condutor)
  const activeWeeklySubs = approvedApprovalsList.length;
  const referralBonusesAdmin = supabasePagamentos.filter((p) => {
    if (p.tipo !== 'bonus_indicacao') return false;
    const meta = parseReferralBonusMeta(p.comprovante_url, p.chave_pix, p.valor);
    if (meta.indicatedRole !== 'passenger' && isPendingOrRejectedDriver(meta.indicatedId, meta.indicatedEmail, false)) {
      return false;
    }
    return true;
  });
  const driverBonusesAdmin = referralBonusesAdmin.filter(
    (p) => parseReferralBonusMeta(p.comprovante_url, p.chave_pix, p.valor).indicatedRole !== 'passenger'
  );
  const passengerBonusesAdmin = referralBonusesAdmin.filter(
    (p) => parseReferralBonusMeta(p.comprovante_url, p.chave_pix, p.valor).indicatedRole === 'passenger'
  );

  // Combina RPC adminReferrals com eventuais linhas de supabaseUsers que tenham indicado_por/indicado_por_codigo + hidrata fotos
  // NUNCA inclui motoristas ainda Pendentes/Reprovados (só entram após aprovação pelo ADM)
  const mergedReferralsAdmin: AdminReferralItem[] = (() => {
    const byKey = new Map<string, AdminReferralItem>();
    const findUserPhoto = (uid?: string, uEmail?: string): string => {
      const cleanId = String(uid || '').trim();
      const cleanEm = String(uEmail || '').trim().toLowerCase();
      const row = supabaseUsers.find(
        (u) =>
          (cleanId && String(u.id || '').trim() === cleanId) ||
          (cleanEm && String(u.email || '').trim().toLowerCase() === cleanEm)
      );
      return row ? extractPhotoFromRow(row) : '';
    };

    const findUserCode = (uid?: string, uEmail?: string): string => {
      const cleanId = String(uid || '').trim();
      const cleanEm = String(uEmail || '').trim().toLowerCase();
      const row = supabaseUsers.find(
        (u) =>
          (cleanId && String(u.id || '').trim() === cleanId) ||
          (cleanEm && String(u.email || '').trim().toLowerCase() === cleanEm)
      );
      return String(row?.codigo_indicacao || '').trim().toUpperCase();
    };

    const findUserCategoria = (uid?: string, uEmail?: string): string => {
      const cleanId = String(uid || '').trim();
      const cleanEm = String(uEmail || '').trim().toLowerCase();
      const row = supabaseUsers.find(
        (u) =>
          (cleanId && String(u.id || '').trim() === cleanId) ||
          (cleanEm && String(u.email || '').trim().toLowerCase() === cleanEm)
      );
      return String(row?.categoria || '').trim();
    };

    for (const r of adminReferrals) {
      const isPass = isPassengerReferralRole(r.tipo);
      if (!isPass && isPendingOrRejectedDriver(r.id, r.email, false)) continue;
      const key = String(r.id || r.email || '').trim().toLowerCase();
      if (key) {
        byKey.set(key, {
          ...r,
          categoria: r.categoria || findUserCategoria(r.id, r.email) || undefined,
          foto: r.foto || findUserPhoto(r.id, r.email),
          codigoIndicacao: r.codigoIndicacao || findUserCode(r.id, r.email) || undefined,
        });
      }
    }
    for (const u of supabaseUsers) {
      const indCode = String(u.codigo_usado || u.indicado_por_codigo || u.indicado_por || '').trim();
      if (!indCode) continue;
      const uid = String(u.id || '').trim();
      const uEmail = String(u.email || '').trim().toLowerCase();
      const isPass = isPassengerReferralRole(u.tipo);
      if (!isPass && isPendingOrRejectedDriver(uid, uEmail, false)) continue;
      const existing =
        (uid && byKey.get(uid.toLowerCase())) ||
        (uEmail && byKey.get(uEmail));
      if (existing) continue;

      const ridesCount = supabaseCorridas.filter((c) => {
        if (String(c.status || '').toLowerCase() !== 'finalizada') return false;
        if (isPass) {
          const pid = String(c.passengerId || '').trim();
          const pmail = String(c.passengerEmail || '').trim().toLowerCase();
          return (uid && pid === uid) || (uEmail && pmail === uEmail);
        }
        const did = String(c.driver?.id || '').trim();
        const dmail = String(c.driver?.email || '').trim().toLowerCase();
        return (uid && did === uid) || (uEmail && dmail === uEmail);
      }).length;

      const rawPor = String(u.indicado_por || '').trim();
      const rawCod = String(u.codigo_usado || u.indicado_por_codigo || '').trim().toUpperCase();
      const fallbackItem: AdminReferralItem = {
        id: uid || uEmail,
        nome: String(u.nome || u.login || 'Indicado'),
        email: uEmail,
        tipo: String(u.tipo || 'driver'),
        categoria: String(u.categoria || '').trim() || undefined,
        foto: extractPhotoFromRow(u),
        codigoIndicacao: String(u.codigo_indicacao || '').trim().toUpperCase() || undefined,
        indicadoPor: rawCod || rawPor,
        indicadoPorId: /^\d+$/.test(rawPor) ? rawPor : undefined,
        codigoUsado: rawCod || (/^\d+$/.test(rawPor) ? undefined : rawPor.toUpperCase()),
        createdAt: String(u.created_at || ''),
        ridesCount,
        bonusPaid: Boolean(u.bonus_pago),
      };
      byKey.set((uid || uEmail).toLowerCase(), fallbackItem);
    }
    return Array.from(byKey.values());
  })();

  const isLinkedToAdmReferralCode = (item: AdminReferralItem): boolean => {
    const myId = String(currentUser?.id || '').trim();
    const myEmail = String(currentUser?.email || '').trim().toLowerCase();
    const myPhoneDigits = normalizeReferralDigits(currentUser?.whatsapp || currentUser?.phone || '');
    const myCodeUpper = String(admReferralCode || FIXED_ADM_REFERRAL_CODE).trim().toUpperCase();
    const indId = String(item.indicadoPorId || '').trim();
    if (myId && indId && indId === myId) return true;
    const codUpper = String(item.codigoUsado || '').trim().toUpperCase();
    if (myCodeUpper && codUpper && codUpper === myCodeUpper) return true;
    const indRaw = String(item.indicadoPor || '').trim();
    const indUpper = indRaw.toUpperCase();
    const indLower = indRaw.toLowerCase();
    const indDigits = normalizeReferralDigits(indRaw);
    return Boolean(
      (myId && indRaw === myId) ||
        (myCodeUpper && indUpper === myCodeUpper) ||
        (myEmail && indLower === myEmail) ||
        (myPhoneDigits.length >= 8 &&
          indDigits.length >= 8 &&
          (indDigits.endsWith(myPhoneDigits) || myPhoneDigits.endsWith(indDigits)))
    );
  };

  const joseReferralsAdmin = mergedReferralsAdmin.filter(isLinkedToAdmReferralCode);
  const driverReferralsAdmin = joseReferralsAdmin.filter((item) => !isPassengerReferralRole(item.tipo));
  const passengerReferralsAdmin = joseReferralsAdmin.filter((item) => isPassengerReferralRole(item.tipo));

  // Helper global para resolver o usuário que indicou (nome + código + id + email)
  const resolveReferrerForCode = (codeOrPhoneOrId: string) => {
    const clean = String(codeOrPhoneOrId || '').trim();
    if (!clean) return null;
    const upper = clean.toUpperCase();
    const lower = clean.toLowerCase();
    const digits = normalizeReferralDigits(clean);
    const matched =
      supabaseUsers.find((u) => {
        if (String(u.id || '').trim() === clean) return true;
        const uCode = String(u.codigo_indicacao || '').trim().toUpperCase();
        if (uCode && uCode === upper) return true;
        const uEmail = String(u.email || '').trim().toLowerCase();
        const uLogin = String(u.login || '').trim().toLowerCase();
        if (uEmail === lower || uLogin === lower) return true;
        if (digits.length >= 8) {
          const w = normalizeReferralDigits(u.whatsapp || '');
          const c = normalizeReferralDigits(u.celular || '');
          if ((w && w.endsWith(digits)) || (c && c.endsWith(digits))) return true;
        }
        return false;
      }) || null;

    if (matched) return matched;

    const myId = String(currentUser?.id || '').trim();
    const myEmail = String(currentUser?.email || '').trim().toLowerCase();
    const myCodeUpper = String(admReferralCode || currentUser?.codigoIndicacao || '').trim().toUpperCase();
    if ((myId && clean === myId) || (myCodeUpper && upper === myCodeUpper)) {
      const admRow = supabaseUsers.find(
        (u) =>
          (myId && String(u.id || '').trim() === myId) ||
          (myEmail && String(u.email || u['e-mail'] || '').trim().toLowerCase() === myEmail)
      );
      if (admRow) {
        return { ...admRow, codigo_indicacao: admRow.codigo_indicacao || myCodeUpper };
      }
      if (currentUser) {
        return {
          id: myId,
          nome: currentUser.name || 'José da Cruz de Sousa',
          email: myEmail,
          codigo_indicacao: myCodeUpper,
        };
      }
    }
    return null;
  };

  // Controle Geral dos Beneficiados (TODOS os usuários: R$50 Motorista/Motoboy e R$10 Passageiro com trava 1 indicado = 1 bônus só)
  const allBeneficiaryRows = mergedReferralsAdmin.map((item) => {
    const isPass = isPassengerReferralRole(item.tipo);
    const requiredRides = isPass ? PASSENGER_REFERRAL_REQUIRED_RIDES : REFERRAL_REQUIRED_RIDES;
    const matchedPayment = referralBonusesAdmin.find((p) => {
      const meta = parseReferralBonusMeta(p.comprovante_url, p.chave_pix, p.valor);
      return (
        (meta.indicatedId && String(item.id || '') && meta.indicatedId === String(item.id)) ||
        (meta.indicatedEmail && item.email && meta.indicatedEmail.toLowerCase() === item.email.toLowerCase())
      );
    });
    const meta = matchedPayment
      ? parseReferralBonusMeta(matchedPayment.comprovante_url, matchedPayment.chave_pix, matchedPayment.valor)
      : null;
    const resolvedCategoria = item.categoria || meta?.indicatedCategory;
    const bonusAmount = getReferralBonusAmountForTarget(item.tipo, resolvedCategoria);

    const referrerUser = resolveReferrerForCode(item.indicadoPor);
    const referrerName = String(
      referrerUser?.nome || matchedPayment?.nome_motorista || item.indicadoPor || 'Indicador'
    ).trim();
    const referrerCode = String(
      referrerUser?.codigo_indicacao || item.indicadoPor || ''
    ).trim().toUpperCase();
    const referrerEmail = String(
      referrerUser?.email || matchedPayment?.email_motorista || ''
    ).trim().toLowerCase();

    const ridesCount = Math.max(
      Number(item.ridesCount || 0),
      item.bonusPaid || matchedPayment ? requiredRides : 0
    );
    const isPaidLocked = Boolean(
      meta?.paidFriday ||
        String(matchedPayment?.status || '').toLowerCase() === 'pago_sexta'
    );
    const isLiberado = Boolean(
      isPaidLocked || item.bonusPaid || ridesCount >= requiredRides || matchedPayment
    );
    const paidAtIso = isPaidLocked ? meta?.paidAt || matchedPayment?.data || null : null;
    const refDateIso = paidAtIso || matchedPayment?.data || item.createdAt || '';

    let rowStatus: 'waiting' | 'liberado' | 'pago' | 'used' = 'waiting';
    if (isPaidLocked) {
      rowStatus = 'pago';
    } else if (isPass) {
      rowStatus = isLiberado ? 'liberado' : 'waiting';
    } else if (isLiberado) {
      rowStatus = 'liberado';
    }

    const roleLabel = getReferralRoleDisplayLabel(item.tipo, resolvedCategoria);

    return {
      item,
      isPass,
      roleLabel,
      requiredRides,
      bonusAmount,
      ridesCount: Math.min(requiredRides, ridesCount),
      matchedPayment,
      meta,
      referrerUser,
      referrerName,
      referrerCode,
      referrerEmail,
      isLiberado,
      isPaidLocked,
      paidAtIso,
      refDateIso,
      rowStatus,
    };
  });

  // Marca status 'used' (💳 Crédito Usado) nas linhas R$10 dentro de allBeneficiaryRows via FIFO por indicador
  const usedBeneficiaryIds = new Set<string>();
  {
    const passByReferrer = new Map<string, typeof allBeneficiaryRows>();
    for (const r of allBeneficiaryRows) {
      if (!r.isPass || !r.isLiberado) continue;
      const key = r.referrerUser ? `user:${r.referrerUser.id}` : `code:${r.referrerCode}`;
      const arr = passByReferrer.get(key) || [];
      arr.push(r);
      passByReferrer.set(key, arr);
    }
    for (const [, list] of passByReferrer.entries()) {
      const sampleUser = list[0]?.referrerUser;
      const totalReleasedBRL = list.length * PASSENGER_REFERRAL_BONUS_AMOUNT;
      const ridesCreditUsedSum = sampleUser
        ? supabaseCorridas
            .filter((c) => {
              const cid = String(c.passengerId || '').trim();
              const cmail = String(c.passengerEmail || '').trim().toLowerCase();
              const uid = String(sampleUser.id || '').trim();
              const umail = String(sampleUser.email || '').trim().toLowerCase();
              return (uid && cid === uid) || (umail && cmail === umail);
            })
            .reduce((acc, c) => acc + Number(c.creditUsed || 0), 0)
        : 0;
      const isReferrerPassenger = sampleUser ? isPassengerReferralRole(sampleUser.tipo) : false;
      const currentSaldo = sampleUser ? Math.max(0, Number(sampleUser.saldo || 0)) : 0;
      const saldoGapUsed = isReferrerPassenger ? Math.max(0, totalReleasedBRL - currentSaldo) : 0;
      let remainingConsumed = Math.max(ridesCreditUsedSum, saldoGapUsed);
      for (const entry of [...list].sort(
        (a, b) => new Date(a.item.createdAt || 0).getTime() - new Date(b.item.createdAt || 0).getTime()
      )) {
        if (remainingConsumed >= PASSENGER_REFERRAL_BONUS_AMOUNT - 0.01) {
          usedBeneficiaryIds.add(String(entry.item.id || entry.item.email));
          remainingConsumed -= PASSENGER_REFERRAL_BONUS_AMOUNT;
        }
      }
    }
  }

  const allBeneficiaryRowsWithUsage = allBeneficiaryRows.map((row) => {
    const key = String(row.item.id || row.item.email);
    if (!row.isPaidLocked && row.isPass && row.isLiberado && usedBeneficiaryIds.has(key)) {
      return { ...row, rowStatus: 'used' as const };
    }
    return row;
  });

  // Minhas Indicações do ADM (usado no MyReferralsControlSection dentro da aba Indicações & Bônus)
  const admOwnMergedReferrals: ReferralCandidateItem[] = (() => {
    const myId = String(currentUser?.id || '').trim();
    const myEmail = String(currentUser?.email || '').trim().toLowerCase();
    const myPhoneDigits = normalizeReferralDigits(currentUser?.whatsapp || currentUser?.phone || '');
    const myCodeUpper = String(admReferralCode || currentUser?.codigoIndicacao || '').trim().toUpperCase();
    const matchingFromAdmin = mergedReferralsAdmin.filter((item) => {
      const indId = String(item.indicadoPorId || '').trim();
      if (myId && indId && indId === myId) return true;

      const codUpper = String(item.codigoUsado || '').trim().toUpperCase();
      if (myCodeUpper && codUpper && codUpper === myCodeUpper) return true;

      const indRaw = String(item.indicadoPor || '').trim();
      const indUpper = indRaw.toUpperCase();
      const indLower = indRaw.toLowerCase();
      const indDigits = normalizeReferralDigits(indRaw);
      return (
        (myId && indRaw === myId) ||
        (myCodeUpper && indUpper === myCodeUpper) ||
        (myEmail && indLower === myEmail) ||
        (myPhoneDigits.length >= 8 && indDigits.length >= 8 && (indDigits.endsWith(myPhoneDigits) || myPhoneDigits.endsWith(indDigits)))
      );
    });
    const combined = new Map<string, ReferralCandidateItem>();
    for (const r of admOwnReferrals) {
      if (!isPassengerReferralRole(r.tipo) && isPendingOrRejectedDriver(r.id, r.email, false)) {
        continue;
      }
      combined.set(String(r.id || r.email).toLowerCase(), r);
    }
    for (const r of matchingFromAdmin) {
      const key = String(r.id || r.email).toLowerCase();
      const existing = combined.get(key);
      combined.set(key, existing ? { ...existing, foto: existing.foto || r.foto } : r);
    }
    return Array.from(combined.values());
  })();

  const handleOpenFixReferral = (u: any, linkedCode: string) => {
    setFixReferralTarget({
      id: String(u.id || '').trim(),
      name: String(u.name || 'Usuário').trim(),
      email: u.email === 'Sem e-mail' ? '' : String(u.email || '').trim().toLowerCase(),
      currentCode: linkedCode,
    });
    setFixReferralCodeInput(linkedCode || admReferralCode || '');
    setFixReferralError(null);
  };

  const handleConfirmFixReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fixReferralTarget || isFixingReferral) return;
    const cleanCode = fixReferralCodeInput.trim().toUpperCase();
    if (!cleanCode) {
      setFixReferralError('Informe o código de indicação (ex: JOSE492).');
      return;
    }
    setIsFixingReferral(true);
    setFixReferralError(null);
    try {
      const res = await fixUserReferralAdminSupabase({
        targetUserId: fixReferralTarget.id,
        targetEmail: fixReferralTarget.email,
        referralCode: cleanCode,
      });
      if (!res.success) {
        setFixReferralError(res.error || 'Não foi possível vincular a indicação.');
        return;
      }
      const savedTargetName = fixReferralTarget.name;
      const savedCode = res.referralCode || cleanCode;
      setFixReferralTarget(null);
      showToast(`🎁 Indicação corrigida! ${savedTargetName} agora está vinculado(a) ao código ${savedCode}.`);
      await fetchSupabaseUsuarios();
    } finally {
      setIsFixingReferral(false);
    }
  };

  const admOwnBonusPayments = referralBonusesAdmin.filter((p) => {
    const pEmail = String(p.email_motorista || '').trim().toLowerCase();
    const pId = String(p.id_motorista || '').trim();
    const myEmail = String(currentUser?.email || '').trim().toLowerCase();
    const myId = String(currentUser?.id || '').trim();
    return (myEmail && pEmail === myEmail) || (myId && pId === myId);
  });

  const handleMarkBeneficiaryAsPaid = async (row: (typeof allBeneficiaryRowsWithUsage)[number]) => {
    const key = String(row.item.id || row.item.email);
    if (row.isPaidLocked) {
      showToast('🔒 Este beneficiado já teve o bônus marcado como PAGO anteriormente (trava 1 bônus por indicado).');
      return;
    }
    setMarkingBonusPaidId(key);
    try {
      const res = await markReferralBonusPaidByAdminSupabase({
        indicatedId: String(row.item.id || ''),
        indicatedName: row.item.nome,
        indicatedEmail: row.item.email,
        indicatedRole: row.isPass ? 'passenger' : 'driver',
        indicatedCategory: row.item.categoria,
        ridesCount: row.ridesCount,
        requiredRides: row.requiredRides,
        bonusAmount: row.bonusAmount,
        referrerId: row.referrerUser?.id || row.matchedPayment?.id_motorista || null,
        referrerName: row.referrerName,
        referrerEmail: row.referrerEmail,
        existingPaymentId: row.matchedPayment?.id || null,
        existingComprovanteUrl: row.matchedPayment?.comprovante_url || null,
      });

      if (res.alreadyLocked) {
        showToast('🔒 Trava ativada: 1 indicado = 1 bônus só. Esse bônus já foi pago anteriormente!');
        await fetchSupabaseUsuarios();
        return;
      }

      if (!res.success) {
        showToast(`⚠️ Não foi possível salvar o pagamento no Supabase: ${res.error || 'verifique RLS'}`);
        return;
      }

      if (res.paymentRow) {
        setSupabasePagamentos((prev) => {
          const exists = prev.some((p) => String(p.id) === String(res.paymentRow!.id));
          if (exists) {
            return prev.map((p) => (String(p.id) === String(res.paymentRow!.id) ? res.paymentRow! : p));
          }
          return [res.paymentRow!, ...prev];
        });
      }
      setAdminReferrals((prev) =>
        prev.map((r) => (String(r.id) === String(row.item.id) ? { ...r, bonusPaid: true } : r))
      );
      showToast(
        `✅ Bônus de ${formatBRL(row.bonusAmount)} marcado como PAGO para ${row.referrerName} (indicado: ${row.item.nome}). Trava ativada!`
      );
    } finally {
      setMarkingBonusPaidId(null);
    }
  };

  // Calcula status dos créditos R$10 (⏳ Aguardando 1ª corrida / ✅ Crédito Liberado / 💳 Crédito Usado)
  const passengerReferralEntries = (() => {
    const paymentMatchedFor = (item: AdminReferralItem) =>
      passengerBonusesAdmin.find((p) => {
        const meta = parseReferralBonusMeta(p.comprovante_url, p.chave_pix, p.valor);
        return (
          (meta.indicatedId && meta.indicatedId === String(item.id)) ||
          (meta.indicatedEmail && meta.indicatedEmail.toLowerCase() === item.email.toLowerCase())
        );
      });

    const findReferrerUser = (codeOrPhone: string) => {
      const clean = String(codeOrPhone || '').trim();
      if (!clean) return null;
      const upper = clean.toUpperCase();
      const lower = clean.toLowerCase();
      const digits = normalizeReferralDigits(clean);
      return (
        supabaseUsers.find((u) => {
          const uCode = String(u.codigo_indicacao || '').trim().toUpperCase();
          if (uCode && uCode === upper) return true;
          const uEmail = String(u.email || '').trim().toLowerCase();
          const uLogin = String(u.login || '').trim().toLowerCase();
          if (uEmail === lower || uLogin === lower) return true;
          if (digits.length >= 8) {
            const w = normalizeReferralDigits(u.whatsapp || '');
            const c = normalizeReferralDigits(u.celular || '');
            if ((w && w.endsWith(digits)) || (c && c.endsWith(digits))) return true;
          }
          return false;
        }) || null
      );
    };

    const rawEntries = passengerReferralsAdmin.map((item) => {
      const matchedPayment = paymentMatchedFor(item);
      const completedRides = Math.min(
        PASSENGER_REFERRAL_REQUIRED_RIDES,
        Math.max(Number(item.ridesCount || 0), item.bonusPaid || matchedPayment ? 1 : 0)
      );
      const isReleased = Boolean(
        item.bonusPaid || completedRides >= PASSENGER_REFERRAL_REQUIRED_RIDES || matchedPayment
      );
      const referrerUser = findReferrerUser(item.indicadoPor);
      const referrerKey = referrerUser
        ? `user:${referrerUser.id}`
        : `code:${String(item.indicadoPor || '').trim().toUpperCase()}`;
      return {
        item,
        matchedPayment,
        completedRides,
        isReleased,
        referrerUser,
        referrerKey,
      };
    });

    // FIFO per referrer to determine ✅ Crédito Liberado vs 💳 Crédito Usado
    const usedIds = new Set<string>();
    const byReferrer = new Map<string, typeof rawEntries>();
    for (const entry of rawEntries) {
      if (!entry.isReleased) continue;
      const list = byReferrer.get(entry.referrerKey) || [];
      list.push(entry);
      byReferrer.set(entry.referrerKey, list);
    }

    for (const [, list] of byReferrer.entries()) {
      const sampleUser = list[0]?.referrerUser;
      const totalReleasedBRL = list.length * PASSENGER_REFERRAL_BONUS_AMOUNT;
      const ridesCreditUsedSum = sampleUser
        ? supabaseCorridas
            .filter((c) => {
              const cid = String(c.passengerId || '').trim();
              const cmail = String(c.passengerEmail || '').trim().toLowerCase();
              const uid = String(sampleUser.id || '').trim();
              const umail = String(sampleUser.email || '').trim().toLowerCase();
              return (uid && cid === uid) || (umail && cmail === umail);
            })
            .reduce((acc, c) => acc + Number(c.creditUsed || 0), 0)
        : 0;
      const isReferrerPassenger = sampleUser ? isPassengerReferralRole(sampleUser.tipo) : false;
      const currentSaldo = sampleUser ? Math.max(0, Number(sampleUser.saldo || 0)) : 0;
      const saldoGapUsed = isReferrerPassenger ? Math.max(0, totalReleasedBRL - currentSaldo) : 0;
      let remainingConsumed = Math.max(ridesCreditUsedSum, saldoGapUsed);

      const oldestFirst = [...list].sort(
        (a, b) => new Date(a.item.createdAt || 0).getTime() - new Date(b.item.createdAt || 0).getTime()
      );
      for (const entry of oldestFirst) {
        if (remainingConsumed >= PASSENGER_REFERRAL_BONUS_AMOUNT - 0.01) {
          usedIds.add(String(entry.item.id || entry.item.email));
          remainingConsumed -= PASSENGER_REFERRAL_BONUS_AMOUNT;
        }
      }
    }

    return rawEntries.map((entry) => {
      const key = String(entry.item.id || entry.item.email);
      const status: 'waiting' | 'released' | 'used' = !entry.isReleased
        ? 'waiting'
        : usedIds.has(key)
        ? 'used'
        : 'released';
      return { ...entry, status };
    });
  })();

  const creditedPassengerCount = Math.max(
    passengerReferralEntries.filter((e) => e.isReleased).length,
    passengerBonusesAdmin.length
  );
  const totalPassengerCreditsBRL =
    passengerBonusesAdmin.length >= creditedPassengerCount && passengerBonusesAdmin.length > 0
      ? passengerBonusesAdmin.reduce((acc, p) => acc + Number(p.valor || PASSENGER_REFERRAL_BONUS_AMOUNT), 0)
      : Number((creditedPassengerCount * PASSENGER_REFERRAL_BONUS_AMOUNT).toFixed(2));
  const isFinalizedCorrida = (r: Ride): boolean => isFinalizedRideStatus(r.status);
  const isCashCorrida = (r: Ride): boolean => isCashPaymentShared(r.paymentMethod);
  const isAsaasDigitalCorrida = (r: Ride): boolean => isDigitalPaymentShared(r.paymentMethod);
  const getCorridaFinancialSplit = (r: Ride) => getRideCashSplit(r);
  const isSameLocalDay = (isoDate?: string, refDate: Date = new Date()): boolean => {
    if (!isoDate) return false;
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return false;
    return (
      d.getFullYear() === refDate.getFullYear() &&
      d.getMonth() === refDate.getMonth() &&
      d.getDate() === refDate.getDate()
    );
  };

  // Somente corridas com status finalizada / completed entram em cálculos financeiros (canceladas nunca entram)
  const finalizedCorridas = [...supabaseCorridas]
    .filter(isFinalizedCorrida)
    .sort((a, b) => {
      const ta = new Date(a.completedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.completedAt || b.createdAt || 0).getTime();
      return tb - ta;
    });

  const finalizedTodayCorridas = finalizedCorridas.filter((r) =>
    isSameLocalDay(r.completedAt || r.createdAt)
  );
  const finalizedTodayCount = finalizedTodayCorridas.length;
  const finalizedTodayTotalValue = Number(
    finalizedTodayCorridas
      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).total, 0)
      .toFixed(2)
  );

  const totalRidesAdmin = supabaseCorridas.length;
  const finalizedRidesCountAdmin = finalizedCorridas.length;
  const totalArrecadadoAdmin = Number(
    finalizedCorridas
      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).total, 0)
      .toFixed(2)
  );
  const raceCommissionAdmin = Number(
    finalizedCorridas
      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).commission15, 0)
      .toFixed(2)
  );
  const totalDriversNet85Finalized = Number(
    finalizedCorridas
      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).driverNet85, 0)
      .toFixed(2)
  );

  const paidCashCommissionRideIds = extractPaidCashCommissionRideIds(
    supabasePagamentos,
    supabaseCorridas
  );
  const finalizedCashCorridas = finalizedCorridas.filter(isCashCorrida);
  const unpaidFinalizedCashCorridas = finalizedCashCorridas.filter(
    (r) => !paidCashCommissionRideIds.has(String(r.id))
  );
  const cashCommission15Receivable = Number(
    unpaidFinalizedCashCorridas
      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).commission15, 0)
      .toFixed(2)
  );

  // Asaas: somente Pix e Cartão de corridas finalizadas (dinheiro não passa no Asaas nem entra no repasse)
  const finalizedAsaasDigitalCorridas = finalizedCorridas.filter(isAsaasDigitalCorrida);
  const asaasDigitalTotalReceived = Number(
    finalizedAsaasDigitalCorridas
      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).total, 0)
      .toFixed(2)
  );
  const asaasDigitalUnpaidNet85Raw = Number(
    finalizedAsaasDigitalCorridas
      .filter((r) => !r.repassado)
      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).driverNet85, 0)
      .toFixed(2)
  );
  const paidRepassesDigitalTotal = Number(
    supabasePagamentos
      .filter((p) => {
        const tipo = String(p.tipo || '').toLowerCase().trim();
        const st = String(p.status || '').toLowerCase().trim();
        const isRepasseTipo =
          tipo === 'saque' ||
          tipo === 'repasse' ||
          tipo === 'repasse_sexta' ||
          tipo === 'repasse_garantido';
        const isPaid =
          st === 'pago' ||
          st === 'paid' ||
          st === 'approved' ||
          st === 'aprovado' ||
          st === 'pago_sexta' ||
          st === 'confirmed';
        return isRepasseTipo && isPaid;
      })
      .reduce((acc, p) => acc + Number(p.valor || 0), 0)
      .toFixed(2)
  );
  const repassarSextaUnpaidDigitalNet85 = Number(
    Math.max(0, asaasDigitalUnpaidNet85Raw - paidRepassesDigitalTotal).toFixed(2)
  );
  const repasseMotoristasAdmin = repassarSextaUnpaidDigitalNet85;

  // Dados Financeiros Asaas (Saldo, Total Recebido, Repasse Sexta - SOMENTE Pix/Cartão)
  const [asaasData, setAsaasData] = useState<AsaasBalanceInfo>({
    balance: 0,
    totalReceived: 0,
    raceCommission15: 0,
    repassarSexta85: 0,
    nextPayoutDate: 'Toda Sexta-feira às 18:00',
    isLive: false,
  });
  const [isLoadingAsaasData, setIsLoadingAsaasData] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setIsLoadingAsaasData(true);
    getAsaasFinancialSummary(asaasDigitalTotalReceived)
      .then((res) => {
        if (isMounted) {
          setAsaasData({
            ...res,
            totalReceived: asaasDigitalTotalReceived,
            repassarSexta85: repassarSextaUnpaidDigitalNet85,
          });
          setIsLoadingAsaasData(false);
        }
      })
      .catch(() => {
        if (isMounted) setIsLoadingAsaasData(false);
      });
    return () => {
      isMounted = false;
    };
  }, [asaasDigitalTotalReceived, repassarSextaUnpaidDigitalNet85]);

  const ratedReviews = reviewsList.filter((r) => r.rating > 0);
  const avgFleetRating = (
    ratedReviews.length > 0
      ? (ratedReviews.reduce((acc, d) => acc + d.rating, 0) / ratedReviews.length).toFixed(2)
      : '0.00'
  );

  const exportReportCSV = () => {
    const rows = [
      ['ID', 'Nome', 'Categoria', 'Placa', 'Avaliação', 'Status Conta', 'Ganhos Líquidos (85%)'],
      ...drivers.map((d) => [
        d.id,
        d.name,
        d.category,
        d.vehiclePlate,
        d.rating.toString(),
        d.status === 'online' ? 'ONLINE' : 'OFFLINE',
        d.earningsWeek.toString(),
      ]),
    ];

    const csvContent =
      'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(';')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `RACE_relatorio_operacoes_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportSafeBackupJSON = () => {
    const safeUsers = parsedUsers.map((u) => ({
      id: u.id,
      nome: u.name,
      email: u.email,
      whatsapp: u.phone,
      login: u.login,
      tipo: u.userType,
      categoria: u.categoryLabel,
      placa: u.plate,
      modelo: u.model,
      ano: u.year,
      cnh_mascarada: u.cnh,
      cpf_mascarado: u.cpf,
      rating: u.rating,
      created_at: u.createdAt,
    }));

    const backupPayload = {
      app: 'RACE Indaiatuba',
      exportedAt: new Date().toISOString(),
      securityNote: 'Senhas gerenciadas exclusivamente pelo Supabase Auth (nenhuma coluna de senha em public.usuarios) e CPF/CNH mascarados (últimos 4 dígitos).',
      usuarios: safeUsers,
      corridas: supabaseCorridas,
      pagamentos: supabasePagamentos,
    };

    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `RACE_backup_seguro_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Backup JSON seguro baixado com sucesso (sem senhas e com CPF/CNH mascarados).');
  };

  const isFocusedFooterView =
    activeFooterTab === 'admin_rides' || activeFooterTab === 'admin_drivers';

  return (
    <div ref={adminRootRef} className="space-y-5">
      {/* Cabeçalho completo de Visão Geral ADM (oculto nas telas diretas de Corridas e Motoristas do rodapé) */}
      {!isFocusedFooterView && (
        <>
          {/* Admin Title & Live Status in White Theme */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-md">
            <div>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold border border-amber-300">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <h2 className="font-heading font-black text-slate-950 text-xl sm:text-2xl">
                  Painel Administrativo RACE Master
                </h2>
              </div>
              <p className="text-sm text-slate-600 mt-1 font-medium">
                Monitoramento de frota em tempo real, auditoria de segurança e análise de dados
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {onOpenShare && (
                <button
                  onClick={onOpenShare}
                  className="flex items-center gap-2 px-3.5 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs sm:text-sm font-bold rounded-xl border border-emerald-300 transition-all cursor-pointer shadow-xs active:scale-95"
                >
                  <Share2 className="w-4 h-4 text-emerald-700" />
                  <span>Compartilhar App</span>
                </button>
              )}
              <button
                onClick={exportReportCSV}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs sm:text-sm font-bold rounded-xl border border-slate-300 transition-all cursor-pointer shadow-xs active:scale-95"
              >
                <Download className="w-4 h-4 text-slate-800" />
                <span>Exportar CSV</span>
              </button>
              <span className="text-xs sm:text-sm bg-emerald-50 text-emerald-800 border border-emerald-300 px-3 py-2 rounded-xl font-mono font-bold flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 radar-pulse" />
                Servidores 100% OK
              </span>
            </div>
          </div>
        </>
      )}

      {/* Menu ADM: Visão Geral, Condutores, Corridas, Indicação e Bônus, Lugares Pedidos */}
      {!isFocusedFooterView && (
      <div className="bg-white border border-slate-200 p-2 rounded-2xl grid grid-cols-2 sm:grid-cols-5 gap-2 shadow-sm">
        <button
          type="button"
          onClick={() => {
            setActiveTab('overview');
            onSelectFooterTab?.('admin');
          }}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
            effectiveTab === 'overview'
              ? 'bg-amber-500 text-slate-950 shadow'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <TrendingUp className="w-4 h-4 shrink-0" />
          <span>Visão Geral</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('pending_drivers');
            setMotoristasSubTab('pendente');
          }}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
            isMotoristasTab
              ? 'bg-amber-500 text-slate-950 shadow'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <UserCheck className="w-4 h-4 text-[#ff6a00] shrink-0" />
          <span>Condutores</span>
          {pendingApprovalsList.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-[#ff6a00] text-white">
              {pendingApprovalsList.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('rides')}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
            effectiveTab === 'rides'
              ? 'bg-amber-500 text-slate-950 shadow'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Car className="w-4 h-4 shrink-0" />
          <span>Corridas ({totalRidesAdmin})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('referrals')}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
            effectiveTab === 'referrals'
              ? 'bg-[#ff6a00] text-white shadow'
              : 'text-orange-700 hover:text-orange-950 hover:bg-orange-50'
          }`}
        >
          <Gift className="w-4 h-4 shrink-0" />
          <span>Indicação e Bônus ({admOwnMergedReferrals.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('missing_places')}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 col-span-2 sm:col-span-1 ${
            effectiveTab === 'missing_places'
              ? 'bg-slate-950 text-amber-400 shadow'
              : 'text-slate-700 hover:text-slate-950 hover:bg-slate-100'
          }`}
        >
          <MapPin className="w-4 h-4 shrink-0" />
          <span>LUGARES PEDIDOS</span>
          {missingPlaces.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-slate-950">
              {missingPlaces.length}
            </span>
          )}
        </button>
      </div>
      )}

      {/* TAB 1: VISÃO GERAL (SOMENTE NÚMEROS: TOTAL DE CORRIDAS, VOLUME DE CORRIDAS, CONDUTORES ATIVOS) */}
      {effectiveTab === 'overview' && (
        <div className="space-y-4">
          {/* 3 Números Principais da Visão Geral */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-md">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 font-mono">
                  Corridas Finalizadas
                </span>
                <Car className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-3xl sm:text-4xl font-heading font-black text-slate-950">
                {finalizedRidesCountAdmin}
              </div>
              <p className="text-xs text-slate-500 font-medium mt-1">
                {totalRidesAdmin} registrada(s) • canceladas não entram nos totais
              </p>
            </div>

            <div className="bg-white border border-emerald-200 rounded-3xl p-5 shadow-md">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 font-mono">
                  Volume Finalizadas
                </span>
                <DollarSign className="w-5 h-5 text-emerald-600" />
              </div>
              <div className="text-3xl sm:text-4xl font-heading font-black text-emerald-700">
                {formatBRL(totalArrecadadoAdmin)}
              </div>
              <p className="text-xs text-emerald-700/80 font-medium mt-1">
                Soma de todas as corridas finalizadas
              </p>
            </div>

            <div className="bg-white border border-amber-200 rounded-3xl p-5 shadow-md">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-800 font-mono">
                  Condutores Ativos
                </span>
                <UserCheck className="w-5 h-5 text-amber-600" />
              </div>
              <div className="text-3xl sm:text-4xl font-heading font-black text-slate-950">
                {approvedApprovalsList.length}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs text-slate-500 font-medium">
                  {pendingApprovalsList.length > 0
                    ? `${pendingApprovalsList.length} pendente(s) em Condutores > Pendente`
                    : 'Somente condutores aprovados'}
                </p>
                {pendingApprovalsList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('pending_drivers');
                      setMotoristasSubTab('pendente');
                    }}
                    className="text-xs font-heading font-black text-[#ff6a00] hover:underline cursor-pointer"
                  >
                    Ver Pendentes →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* PAINEL DE CÓDIGOS DE EMBARQUE PARA CONFERÊNCIA ADM (SOMENTE CORRIDAS DO SUPABASE) */}
          {(() => {
            const merged = new Map<string, Ride>();
            supabaseCorridas.forEach((r) => merged.set(r.id, r));
            rides.forEach((r) => {
              if (!merged.has(r.id)) merged.set(r.id, r);
            });
            const ridesWithCode = Array.from(merged.values()).filter((r) => Boolean(r.confirmationCode));
            if (ridesWithCode.length === 0) return null;
            return (
              <div className="bg-amber-300/95 border-2 border-amber-500 rounded-3xl p-4 sm:p-5 shadow-md space-y-3 text-slate-950">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-slate-950 shrink-0" />
                    <h3 className="font-heading font-black text-sm sm:text-base uppercase tracking-wide">
                      Códigos de Embarque Ativos / Recentes (Conferência ADM)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('rides')}
                    className="px-3 py-1 bg-slate-950 text-amber-300 font-heading font-black text-xs rounded-xl cursor-pointer hover:bg-slate-800"
                  >
                    Ver Todas em Corridas
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {ridesWithCode.slice(0, 6).map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border-2 border-amber-500 rounded-2xl p-3 flex items-center justify-between gap-3 shadow-xs"
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] font-mono font-bold text-slate-500 block truncate">
                          {r.id} • {r.status}
                        </span>
                        <span className="font-heading font-black text-xs text-slate-900 block truncate">
                          {r.pickup.address}
                        </span>
                        <span className="text-[11px] text-slate-600 font-semibold block truncate">
                          {formatBRL(r.price)}
                        </span>
                      </div>
                      <div className="bg-slate-950 text-amber-300 px-3 py-1.5 rounded-xl font-mono font-black text-2xl tracking-[0.2em] shrink-0">
                        {r.confirmationCode}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* PAINEL OFICIAL ASAAS: Saldo Asaas, Total Recebido, Repasse Sexta */}
          <div className="bg-gradient-to-br from-slate-900 via-zinc-950 to-slate-900 border-2 border-emerald-500/80 rounded-3xl p-5 sm:p-6 shadow-xl text-white space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-emerald-400 shrink-0">
                  <Wallet className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-heading font-black text-lg sm:text-xl text-white">
                      Painel Financeiro Asaas
                    </h3>
                    <span className="text-[11px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      {asaasData.isLive ? 'Asaas API Conectada' : 'Asaas via Edge Function'}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Exclusivo Pix e Cartão via Asaas (corridas em dinheiro e canceladas não entram aqui)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => {
                    setIsLoadingAsaasData(true);
                    getAsaasFinancialSummary(asaasDigitalTotalReceived).then((res) => {
                      setAsaasData({
                        ...res,
                        totalReceived: asaasDigitalTotalReceived,
                        repassarSexta85: repassarSextaUnpaidDigitalNet85,
                      });
                      setIsLoadingAsaasData(false);
                      showToast('✅ Saldo e dados financeiros do Asaas atualizados!');
                    });
                  }}
                  disabled={isLoadingAsaasData}
                  className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-heading font-bold text-xs rounded-xl border border-zinc-700 transition-all cursor-pointer flex items-center gap-2"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingAsaasData ? 'animate-spin text-emerald-400' : ''}`} />
                  <span>Atualizar Asaas</span>
                </button>
              </div>
            </div>

            {/* 3 Cards de Métricas Financeiras Asaas (Somente Pix / Cartão) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {/* 1. Saldo Asaas */}
              <div className="bg-zinc-900/80 border border-emerald-500/30 rounded-2xl p-4 relative overflow-hidden">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-zinc-400 font-bold uppercase tracking-wider font-mono">Saldo Asaas</span>
                  <Wallet className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-heading font-black text-emerald-400">
                  {formatBRL(asaasData.balance)}
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Saldo Pix/Cartão na conta Asaas
                </p>
              </div>

              {/* 2. Total Recebido */}
              <div className="bg-zinc-900/80 border border-zinc-700/80 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-zinc-400 font-bold uppercase tracking-wider font-mono">Total Recebido</span>
                  <DollarSign className="w-4 h-4 text-white" />
                </div>
                <div className="text-2xl sm:text-3xl font-heading font-black text-white">
                  {formatBRL(asaasDigitalTotalReceived)}
                </div>
                <p className="text-[11px] text-zinc-400 mt-1">
                  Finalizadas via Pix/Cartão no Asaas
                </p>
              </div>

              {/* 3. Valor a Repassar Sexta para Condutores (Somente Pix/Cartão não repassado) */}
              <div className="bg-zinc-900/80 border border-emerald-500/40 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-emerald-400 font-bold uppercase tracking-wider font-mono">
                    Repassar Sexta
                  </span>
                  <Calendar className="w-4 h-4 text-emerald-400" />
                </div>
                <div className="text-2xl sm:text-3xl font-heading font-black text-emerald-300">
                  {formatBRL(repassarSextaUnpaidDigitalNet85)}
                </div>
                <p className="text-[11px] text-emerald-400 mt-1 font-bold">
                  85% Pix/Cartão não repassado (dinheiro não entra)
                </p>
              </div>
            </div>

            {/* Banner de Repasse Sexta-feira às 18:00 */}
            <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-2xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-zinc-200">
                  <strong>Próximo Repasse Semanal (Pix/Cartão):</strong> Toda sexta-feira às 18:00 o admin repassa {formatBRL(repassarSextaUnpaidDigitalNet85)} referente a corridas Pix/Cartão ainda não repassadas.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const rows = [
                    [
                      'Condutor',
                      'Chave PIX',
                      'Total Pix/Cartão',
                      'Líquido a Repassar (85%)',
                      'Taxa Race (15%)',
                    ],
                    ...approvedOverviewDrivers.map((d) => {
                      const dEmail = (d.email || '').toLowerCase();
                      const dId = String(d.id || '');
                      const digitalUnpaidRides = finalizedAsaasDigitalCorridas.filter(
                        (r) =>
                          !r.repassado &&
                          ((dId && String(r.driver?.id || '') === dId) ||
                            (dEmail && String(r.driver?.email || '').toLowerCase() === dEmail) ||
                            (d.name && String(r.driver?.name || '').toLowerCase() === d.name.toLowerCase()))
                      );
                      const driverDigitalTotal = Number(
                        digitalUnpaidRides
                          .reduce((acc, r) => acc + getCorridaFinancialSplit(r).total, 0)
                          .toFixed(2)
                      );
                      const driverDigitalNetRaw = Number(
                        digitalUnpaidRides
                          .reduce((acc, r) => acc + getCorridaFinancialSplit(r).driverNet85, 0)
                          .toFixed(2)
                      );
                      const driverDigitalFee = Number(
                        digitalUnpaidRides
                          .reduce((acc, r) => acc + getCorridaFinancialSplit(r).commission15, 0)
                          .toFixed(2)
                      );
                      const driverPaidRepasse = supabasePagamentos
                        .filter((p) => {
                          const tipo = String(p.tipo || '').toLowerCase().trim();
                          const st = String(p.status || '').toLowerCase().trim();
                          const isRepasseTipo =
                            tipo === 'saque' ||
                            tipo === 'repasse' ||
                            tipo === 'repasse_sexta' ||
                            tipo === 'repasse_garantido';
                          const isPaid =
                            st === 'pago' ||
                            st === 'paid' ||
                            st === 'approved' ||
                            st === 'aprovado' ||
                            st === 'pago_sexta' ||
                            st === 'confirmed';
                          if (!isRepasseTipo || !isPaid) return false;
                          return (
                            (dId && String(p.id_motorista || '') === dId) ||
                            (dEmail && String(p.email_motorista || '').toLowerCase() === dEmail)
                          );
                        })
                        .reduce((acc, p) => acc + Number(p.valor || 0), 0);
                      const driverNetToRepass = Number(
                        Math.max(0, driverDigitalNetRaw - driverPaidRepasse).toFixed(2)
                      );
                      return [
                        d.name,
                        d.raw?.chave_pix || d.phone || 'PIX pendente',
                        driverDigitalTotal.toFixed(2),
                        driverNetToRepass.toFixed(2),
                        driverDigitalFee.toFixed(2),
                      ];
                    })
                  ];
                  const csv = '\uFEFF' + rows.map((r) => r.join(';')).join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `race_repasse_sexta_${new Date().toISOString().split('T')[0]}.csv`;
                  a.click();
                  showToast('Folha de repasse de sexta-feira (Pix/Cartão) exportada com sucesso!');
                }}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl cursor-pointer shrink-0 transition-all flex items-center gap-1.5 self-end sm:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar Repasse Sexta</span>
              </button>
            </div>
          </div>

          {/* 4 CARTÕES FINANCEIROS DAS CORRIDAS FINALIZADAS (TABELA CORRIDAS) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {/* 1. Corridas Finalizadas Hoje */}
            <div className="bg-white border-2 border-slate-200 rounded-3xl p-4 sm:p-5 shadow-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-black uppercase tracking-wider text-slate-600">
                  Corridas Finalizadas Hoje
                </span>
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              </div>
              <div className="flex items-baseline gap-2 pt-1 flex-wrap">
                <span className="text-2xl sm:text-3xl font-heading font-black text-slate-950">
                  {finalizedTodayCount}
                </span>
                <span className="text-xs font-bold text-slate-500">
                  {finalizedTodayCount === 1 ? 'corrida' : 'corridas'}
                </span>
              </div>
              <div className="text-lg font-heading font-black text-emerald-700">
                {formatBRL(finalizedTodayTotalValue)}
              </div>
              <p className="text-[11px] text-slate-500 font-medium">
                Quantidade e valor total finalizados hoje
              </p>
            </div>

            {/* 2. Comissão RACE 15% */}
            <div className="bg-white border-2 border-[#ff6a00]/40 rounded-3xl p-4 sm:p-5 shadow-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-black uppercase tracking-wider text-[#ff6a00]">
                  Comissão RACE 15%
                </span>
                <TrendingUp className="w-5 h-5 text-[#ff6a00] shrink-0" />
              </div>
              <div className="text-2xl sm:text-3xl font-heading font-black text-slate-950 pt-1">
                {formatBRL(raceCommissionAdmin)}
              </div>
              <p className="text-[11px] text-slate-600 font-medium pt-1">
                Soma dos 15% de todas as {finalizedRidesCountAdmin} corridas finalizadas
              </p>
            </div>

            {/* 3. Comissão em Dinheiro a Receber */}
            <div className="bg-amber-50 border-2 border-amber-400 rounded-3xl p-4 sm:p-5 shadow-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-black uppercase tracking-wider text-amber-900">
                  Comissão em Dinheiro a Receber
                </span>
                <Banknote className="w-5 h-5 text-amber-700 shrink-0" />
              </div>
              <div className="text-2xl sm:text-3xl font-heading font-black text-amber-950 pt-1">
                {formatBRL(cashCommission15Receivable)}
              </div>
              <p className="text-[11px] text-amber-900/90 font-semibold pt-1">
                15% das {unpaidFinalizedCashCorridas.length} pendente(s) em dinheiro (condutor recebeu em mãos e deve à RACE)
              </p>
            </div>

            {/* 4. Ganho dos Condutores 85% */}
            <div className="bg-emerald-50 border-2 border-emerald-400 rounded-3xl p-4 sm:p-5 shadow-md space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-black uppercase tracking-wider text-emerald-900">
                  Ganho dos Condutores 85%
                </span>
                <Wallet className="w-5 h-5 text-emerald-700 shrink-0" />
              </div>
              <div className="text-2xl sm:text-3xl font-heading font-black text-emerald-900 pt-1">
                {formatBRL(totalDriversNet85Finalized)}
              </div>
              <p className="text-[11px] text-emerald-800 font-semibold pt-1">
                Soma do líquido 85% dos condutores nas corridas finalizadas
              </p>
            </div>
          </div>

          {/* SEÇÃO COMISSÃO A RECEBER - ACERTO DE SEXTA, POR CONDUTOR (DINHEIRO) */}
          {(() => {
            interface DriverCashGroup {
              key: string;
              driverId: string;
              driverEmail: string;
              name: string;
              avatar: string;
              plate: string;
              categoryLabel: string;
              whatsapp: string;
              unpaidRides: Ride[];
              paidRides: Ride[];
            }

            const groupsMap = new Map<string, DriverCashGroup>();

            const findMatchedUser = (ride: Ride) => {
              const dEmail = String(ride.driver?.email || '').trim().toLowerCase();
              const dId = String(ride.driver?.id || '').trim();
              const dName = String(ride.driver?.name || '').trim().toLowerCase();
              return (
                approvedOverviewDrivers.find(
                  (u) =>
                    (dEmail && u.email?.toLowerCase() === dEmail) ||
                    (dId && String(u.id) === dId) ||
                    (dName && u.name?.toLowerCase() === dName)
                ) ||
                parsedUsers.find(
                  (u) =>
                    !u.isPassenger &&
                    ((dEmail && u.email?.toLowerCase() === dEmail) ||
                      (dId && String(u.id) === dId) ||
                      (dName && u.name?.toLowerCase() === dName))
                )
              );
            };

            for (const ride of finalizedCashCorridas) {
              const matched = findMatchedUser(ride);
              const dEmail = String(ride.driver?.email || matched?.email || '').trim().toLowerCase();
              const dId = String(ride.driver?.id || matched?.id || '').trim();
              const dName = String(ride.driver?.name || matched?.name || 'Condutor').trim();
              const groupKey = dEmail
                ? `em:${dEmail}`
                : dId
                ? `id:${dId}`
                : `nm:${dName.toLowerCase()}`;

              let group = groupsMap.get(groupKey);
              if (!group) {
                const rawPhone =
                  ride.driver?.phone ||
                  (matched?.phone && matched.phone !== 'Não informado' ? matched.phone : '') ||
                  matched?.raw?.whatsapp ||
                  matched?.raw?.celular ||
                  '';
                const plate = (
                  ride.driver?.vehiclePlate ||
                  matched?.plate ||
                  matched?.raw?.placa ||
                  ''
                )
                  .toString()
                  .toUpperCase()
                  .trim();
                const avatar = ride.driver?.avatar || matched?.avatar || '';
                const categoryLabel = getCategoryDisplayLabel(
                  ride.driver?.category || matched?.raw?.categoria || ride.category
                );

                group = {
                  key: groupKey,
                  driverId: dId,
                  driverEmail: dEmail,
                  name: dName,
                  avatar,
                  plate,
                  categoryLabel,
                  whatsapp: rawPhone,
                  unpaidRides: [],
                  paidRides: [],
                };
                groupsMap.set(groupKey, group);
              }

              if (paidCashCommissionRideIds.has(String(ride.id))) {
                group.paidRides.push(ride);
              } else {
                group.unpaidRides.push(ride);
              }
            }

            const allGroups = Array.from(groupsMap.values());
            const pendingGroups = allGroups
              .filter((g) => g.unpaidRides.length > 0)
              .sort((a, b) => {
                const aDebt = a.unpaidRides.reduce(
                  (acc, r) => acc + getCorridaFinancialSplit(r).commission15,
                  0
                );
                const bDebt = b.unpaidRides.reduce(
                  (acc, r) => acc + getCorridaFinancialSplit(r).commission15,
                  0
                );
                return bDebt - aDebt;
              });
            const paidGroups = allGroups.filter(
              (g) => g.unpaidRides.length === 0 && g.paidRides.length > 0
            );
            const visibleGroups =
              cashSettlementFilter === 'pendente' ? pendingGroups : paidGroups;

            return (
              <div className="bg-white border-2 border-amber-400/80 rounded-3xl p-4 sm:p-6 shadow-md space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <h4 className="font-heading font-black text-slate-950 text-base sm:text-lg flex items-center gap-2">
                      <Banknote className="w-5 h-5 text-amber-700 shrink-0" />
                      <span>Comissão a Receber • Acerto de Sexta (Dinheiro)</span>
                    </h4>
                    <p className="text-xs text-slate-600 font-medium mt-0.5">
                      Agrupado por condutor (somente finalizadas em dinheiro). Semana fecha quinta 23:59, acerto sexta.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCashSettlementFilter('pendente')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-heading font-black border transition-all cursor-pointer ${
                        cashSettlementFilter === 'pendente'
                          ? 'bg-amber-500 text-slate-950 border-amber-600 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Pendentes ({pendingGroups.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCashSettlementFilter('pago')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-heading font-black border transition-all cursor-pointer ${
                        cashSettlementFilter === 'pago'
                          ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Pagos ({paidGroups.length})
                    </button>
                  </div>
                </div>

                {visibleGroups.length === 0 ? (
                  <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-6 text-center text-xs sm:text-sm text-slate-600 font-medium">
                    {cashSettlementFilter === 'pendente'
                      ? 'Nenhuma comissão em dinheiro pendente de recebimento no momento.'
                      : 'Nenhum acerto em dinheiro marcado como pago ainda.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleGroups.map((group) => {
                      const isPending = group.unpaidRides.length > 0;
                      const activeRides = isPending ? group.unpaidRides : group.paidRides;
                      const ridesCount = activeRides.length;
                      const totalCommission = Number(
                        activeRides
                          .reduce((acc, r) => acc + getCorridaFinancialSplit(r).commission15, 0)
                          .toFixed(2)
                      );
                      const fridayInfo = getNextFridaySettlementInfo(activeRides);
                      const isExpanded = expandedCashDriverKey === group.key;
                      const waUrl = buildWhatsAppDebtChargeUrl({
                        phone: group.whatsapp,
                        driverName: group.name,
                        totalOwed: totalCommission,
                        ridesCount,
                        dueDateLabel: fridayInfo.settlementFridayLabel,
                      });

                      return (
                        <div
                          key={group.key}
                          className={`rounded-2xl border-2 transition-all overflow-hidden ${
                            isPending
                              ? 'bg-amber-50/40 border-amber-300'
                              : 'bg-emerald-50/40 border-emerald-300'
                          }`}
                        >
                          {/* Cabeçalho clicável do condutor */}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() =>
                              setExpandedCashDriverKey(isExpanded ? null : group.key)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setExpandedCashDriverKey(isExpanded ? null : group.key);
                              }
                            }}
                            className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 cursor-pointer hover:bg-white/60 transition-colors"
                          >
                            <div className="flex items-start sm:items-center gap-3 min-w-0">
                              {group.avatar ? (
                                <img
                                  src={group.avatar}
                                  alt={group.name}
                                  className="w-12 h-12 rounded-full object-cover border-2 border-amber-500 shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-full bg-slate-950 text-amber-300 flex items-center justify-center font-heading font-black text-base border-2 border-amber-500 shrink-0">
                                  {(group.name || 'C').trim().charAt(0).toUpperCase()}
                                </div>
                              )}

                              <div className="min-w-0 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-heading font-black text-slate-950 text-sm sm:text-base">
                                    {group.name}
                                  </span>
                                  {group.plate && (
                                    <span className="text-[11px] font-mono font-black bg-white text-slate-900 px-2 py-0.5 rounded border border-slate-300 uppercase">
                                      {group.plate}
                                    </span>
                                  )}
                                  <span className="text-[11px] font-bold bg-slate-200 text-slate-800 px-2 py-0.5 rounded">
                                    {group.categoryLabel}
                                  </span>
                                  <span
                                    className={`text-[10px] font-mono font-black px-2.5 py-0.5 rounded-full border uppercase ${
                                      isPending
                                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                                        : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                    }`}
                                  >
                                    {isPending ? 'PENDENTE' : 'PAGO'}
                                  </span>
                                </div>

                                <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-slate-600 font-medium">
                                  <span>
                                    WhatsApp:{' '}
                                    <strong className="text-slate-900">
                                      {group.whatsapp || 'Não informado'}
                                    </strong>
                                  </span>
                                  <span>&bull;</span>
                                  <span>
                                    Corridas em dinheiro:{' '}
                                    <strong className="text-slate-950">{ridesCount}</strong>
                                  </span>
                                  <span>&bull;</span>
                                  <span>
                                    Próxima sexta:{' '}
                                    <strong className="text-amber-900">
                                      {fridayInfo.settlementFridayLabel}
                                    </strong>
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-2.5 pt-2 lg:pt-0 border-t lg:border-t-0 border-amber-200/70">
                              <div className="text-left sm:text-right">
                                <span className="text-[10px] font-mono font-bold uppercase text-slate-500 block">
                                  {isPending ? 'Total Devedor (15%)' : 'Total Recebido (15%)'}
                                </span>
                                <span
                                  className={`text-xl font-heading font-black ${
                                    isPending ? 'text-rose-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {formatBRL(totalCommission)}
                                </span>
                              </div>

                              <div
                                className="flex items-center gap-2 flex-wrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {isPending && (
                                  <>
                                    <a
                                      href={waUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs inline-flex items-center gap-1.5 shadow-xs transition-all"
                                    >
                                      <MessageCircle className="w-3.5 h-3.5" />
                                      <span>COBRAR NO WHATSAPP</span>
                                    </a>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmCashReceiptTarget({
                                          key: group.key,
                                          driverId: group.driverId,
                                          driverEmail: group.driverEmail,
                                          driverName: group.name,
                                          ridesCount,
                                          rideIds: activeRides.map((r) => String(r.id)),
                                          amount: totalCommission,
                                          dueDateLabel: fridayInfo.settlementFridayLabel,
                                        })
                                      }
                                      className="px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-amber-300 font-heading font-black text-xs inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition-all"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                                      <span>MARCAR RECEBIDO</span>
                                    </button>
                                  </>
                                )}

                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedCashDriverKey(isExpanded ? null : group.key)
                                  }
                                  className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-heading font-black text-xs inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <span>{isExpanded ? 'Ocultar corridas' : `Ver ${ridesCount} corrida(s)`}</span>
                                  <ChevronRight
                                    className={`w-3.5 h-3.5 transition-transform ${
                                      isExpanded ? 'rotate-90' : ''
                                    }`}
                                  />
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Detalhamento das corridas em dinheiro ao tocar no condutor */}
                          {isExpanded && (
                            <div className="bg-white border-t border-amber-200 p-3.5 sm:p-4 space-y-2.5">
                              <div className="flex items-center justify-between text-xs text-slate-500 font-bold">
                                <span>Corridas em dinheiro ({activeRides.length})</span>
                                <span>Semana fecha quinta {fridayInfo.closeThursdayLabel} 23:59 • Acerto sexta {fridayInfo.settlementFridayLabel}</span>
                              </div>
                              <div className="space-y-2">
                                {activeRides.map((r) => {
                                  const sp = getCorridaFinancialSplit(r);
                                  const dt = (r.completedAt || r.createdAt)
                                    ? new Date(r.completedAt || r.createdAt).toLocaleString('pt-BR', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : '-';
                                  return (
                                    <div
                                      key={`cash-item-${r.id}`}
                                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="space-y-0.5 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="font-mono font-bold text-slate-600">{dt}</span>
                                          <span className="text-slate-400">&bull;</span>
                                          <span className="font-bold text-slate-950">
                                            Cliente: {r.passengerName || 'Cliente'}
                                          </span>
                                        </div>
                                        <p className="text-slate-700 truncate">
                                          <strong>Coleta:</strong> {r.pickup?.address || '-'}
                                        </p>
                                        <p className="text-slate-600 truncate">
                                          <strong>Entrega/Destino:</strong> {r.destination?.address || '-'}
                                        </p>
                                      </div>

                                      <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center sm:text-right shrink-0 bg-white p-2 rounded-xl border border-slate-200">
                                        <div>
                                          <span className="text-[10px] text-slate-500 uppercase font-bold block">Total</span>
                                          <span className="font-heading font-black text-slate-950">{formatBRL(sp.total)}</span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] text-rose-700 uppercase font-bold block">Comissão 15%</span>
                                          <span className="font-heading font-black text-rose-700">{formatBRL(sp.commission15)}</span>
                                        </div>
                                        <div>
                                          <span className="text-[10px] text-emerald-700 uppercase font-bold block">Líquido 85%</span>
                                          <span className="font-heading font-black text-emerald-700">{formatBRL(sp.driverNet85)}</span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Modal de Confirmação MARCAR RECEBIDO */}
                {confirmCashReceiptTarget && (
                  <div className="fixed inset-0 z-[1400] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
                    <div className="bg-white border-2 border-slate-900 rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                        <h4 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                          Confirmar Recebimento
                        </h4>
                        <button
                          type="button"
                          disabled={isSavingCashReceipt}
                          onClick={() => setConfirmCashReceiptTarget(null)}
                          className="text-slate-400 hover:text-slate-800 p-1 cursor-pointer"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="space-y-2 text-sm text-slate-700">
                        <p>
                          Confirmar que você recebeu a comissão em dinheiro de{' '}
                          <strong className="text-slate-950">{confirmCashReceiptTarget.driverName}</strong>?
                        </p>
                        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="text-slate-600 font-bold">Corridas em dinheiro:</span>
                            <strong className="text-slate-950">{confirmCashReceiptTarget.ridesCount}</strong>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600 font-bold">Vencimento:</span>
                            <strong className="text-slate-950">Sexta {confirmCashReceiptTarget.dueDateLabel}</strong>
                          </div>
                          <div className="flex justify-between pt-1 border-t border-amber-200 text-sm">
                            <span className="text-amber-950 font-black">Valor Recebido (15%):</span>
                            <strong className="text-emerald-700 font-heading font-black">
                              {formatBRL(confirmCashReceiptTarget.amount)}
                            </strong>
                          </div>
                        </div>
                        <p className="text-xs text-slate-500">
                          O condutor sairá da lista de pendentes e as corridas continuarão salvas no histórico normalmente.
                        </p>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          disabled={isSavingCashReceipt}
                          onClick={() => setConfirmCashReceiptTarget(null)}
                          className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-heading font-bold text-xs sm:text-sm cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={isSavingCashReceipt}
                          onClick={async () => {
                            const target = confirmCashReceiptTarget;
                            if (!target) return;
                            setIsSavingCashReceipt(true);
                            try {
                              const res = await markCashCommissionReceivedSupabase({
                                driverId: target.driverId,
                                driverEmail: target.driverEmail,
                                driverName: target.driverName,
                                rideIds: target.rideIds,
                                amount: target.amount,
                                weekClosingDate: target.dueDateLabel,
                                markedByAdminEmail: currentUser?.email,
                              });
                              if (!res.success) {
                                showToast(`Erro ao marcar recebimento: ${res.error || 'tente novamente'}`);
                                return;
                              }
                              const paidSet = new Set(target.rideIds);
                              setSupabaseCorridas((prev) =>
                                prev.map((r) =>
                                  paidSet.has(String(r.id)) ? { ...r, comissaoRecebida: true } : r
                                )
                              );
                              setSupabasePagamentos((prev) => [
                                {
                                  id: `local-cash-${Date.now()}`,
                                  id_motorista: target.driverId,
                                  nome_motorista: target.driverName,
                                  email_motorista: target.driverEmail,
                                  valor: target.amount,
                                  tipo: 'comissao_dinheiro_recebida',
                                  status: 'pago',
                                  data: new Date().toISOString(),
                                  chave_pix: 'ACERTO_DINHEIRO_SEXTA',
                                  comprovante_url: JSON.stringify({
                                    kind: 'comissao_dinheiro_recebida',
                                    rideIds: target.rideIds,
                                  }),
                                },
                                ...prev,
                              ]);
                              setConfirmCashReceiptTarget(null);
                              setExpandedCashDriverKey(null);
                              showToast(
                                `✅ Comissão de ${formatBRL(target.amount)} (${target.driverName}) marcada como recebida!`
                              );
                            } finally {
                              setIsSavingCashReceipt(false);
                            }
                          }}
                          className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs sm:text-sm inline-flex items-center gap-1.5 shadow cursor-pointer disabled:opacity-60"
                        >
                          {isSavingCashReceipt ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          <span>{isSavingCashReceipt ? 'Salvando...' : 'Confirmar Recebimento'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* LISTA DAS CORRIDAS FINALIZADAS NO ADM FINANCEIRO */}
          <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h4 className="font-heading font-black text-slate-950 text-base sm:text-lg flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <span>Corridas Finalizadas ({finalizedCorridas.length})</span>
                </h4>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Somente status finalizada entra nos cálculos financeiros. Corridas canceladas não entram em nenhum total.
                </p>
              </div>
              <span className="text-[11px] font-mono font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto shrink-0">
                15% RACE • 85% Condutor
              </span>
            </div>

            {finalizedCorridas.length === 0 ? (
              <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-8 text-center text-sm text-slate-500 font-medium">
                Nenhuma corrida finalizada registrada até o momento.
              </div>
            ) : (
              <>
                {/* Tabela Desktop */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 uppercase font-mono text-[11px]">
                        <th className="py-2.5 pr-3 font-black">Data</th>
                        <th className="py-2.5 pr-3 font-black">Cliente</th>
                        <th className="py-2.5 pr-3 font-black">Condutor</th>
                        <th className="py-2.5 pr-3 font-black">Categoria</th>
                        <th className="py-2.5 pr-3 font-black">Pagamento</th>
                        <th className="py-2.5 pr-3 font-black text-right">Valor Total</th>
                        <th className="py-2.5 pr-3 font-black text-right">Comissão 15%</th>
                        <th className="py-2.5 font-black text-right">Líquido 85%</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {finalizedCorridas.map((ride) => {
                        const split = getCorridaFinancialSplit(ride);
                        const dateStr = (ride.completedAt || ride.createdAt)
                          ? new Date(ride.completedAt || ride.createdAt).toLocaleString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-';
                        const isCash = isCashCorrida(ride);
                        return (
                          <tr
                            key={`fin-${ride.id}`}
                            onClick={() => {
                              setSelectedAdminRideDetail(ride);
                              setShowRideDetailMap(false);
                            }}
                            className="hover:bg-orange-50/40 cursor-pointer transition-colors"
                          >
                            <td className="py-3 pr-3 font-mono text-slate-700 whitespace-nowrap">{dateStr}</td>
                            <td className="py-3 pr-3 font-bold text-slate-900">
                              {ride.passengerName || 'Cliente'}
                            </td>
                            <td className="py-3 pr-3 font-bold text-slate-800">
                              {ride.driver?.name || 'Condutor'}
                              {ride.driver?.vehiclePlate ? (
                                <span className="ml-1 font-mono text-[10px] text-slate-500">
                                  ({ride.driver.vehiclePlate})
                                </span>
                              ) : null}
                            </td>
                            <td className="py-3 pr-3">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-[11px]">
                                {ride.category === 'moto_entrega' ? (
                                  <Bike className="w-3 h-3 text-[#ff6a00]" />
                                ) : (
                                  <Car className="w-3 h-3 text-slate-600" />
                                )}
                                {getCategoryDisplayLabel(ride.category)}
                              </span>
                            </td>
                            <td className="py-3 pr-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded font-bold text-[11px] border ${
                                  isCash
                                    ? 'bg-amber-50 text-amber-900 border-amber-300'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                }`}
                              >
                                {formatRidePaymentLabel(ride.paymentMethod)}
                              </span>
                            </td>
                            <td className="py-3 pr-3 text-right font-heading font-black text-slate-950 whitespace-nowrap">
                              {formatBRL(split.total)}
                            </td>
                            <td className="py-3 pr-3 text-right font-heading font-black text-[#ff6a00] whitespace-nowrap">
                              {formatBRL(split.commission15)}
                            </td>
                            <td className="py-3 text-right font-heading font-black text-emerald-700 whitespace-nowrap">
                              {formatBRL(split.driverNet85)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Cards Mobile */}
                <div className="md:hidden space-y-2.5">
                  {finalizedCorridas.map((ride) => {
                    const split = getCorridaFinancialSplit(ride);
                    const dateStr = (ride.completedAt || ride.createdAt)
                      ? new Date(ride.completedAt || ride.createdAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '-';
                    const isCash = isCashCorrida(ride);
                    return (
                      <div
                        key={`fin-mob-${ride.id}`}
                        onClick={() => {
                          setSelectedAdminRideDetail(ride);
                          setShowRideDetailMap(false);
                        }}
                        className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-mono font-bold text-slate-600">{dateStr}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-bold bg-slate-200 text-slate-800 px-2 py-0.5 rounded">
                              {getCategoryDisplayLabel(ride.category)}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                                isCash
                                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {formatRidePaymentLabel(ride.paymentMethod)}
                            </span>
                          </div>
                        </div>

                        <div className="text-xs space-y-0.5">
                          <p className="text-slate-700">
                            Cliente: <strong className="text-slate-950">{ride.passengerName || 'Cliente'}</strong>
                          </p>
                          <p className="text-slate-700">
                            Condutor: <strong className="text-slate-950">{ride.driver?.name || 'Condutor'}</strong>
                            {ride.driver?.vehiclePlate ? ` (${ride.driver.vehiclePlate})` : ''}
                          </p>
                        </div>

                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-center">
                          <div>
                            <span className="text-[10px] text-slate-500 uppercase font-bold block">Total</span>
                            <span className="text-xs font-heading font-black text-slate-950">{formatBRL(split.total)}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-[#ff6a00] uppercase font-bold block">Comissão 15%</span>
                            <span className="text-xs font-heading font-black text-[#ff6a00]">{formatBRL(split.commission15)}</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-emerald-700 uppercase font-bold block">Líquido 85%</span>
                            <span className="text-xs font-heading font-black text-emerald-700">{formatBRL(split.driverNet85)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Configurações — Número do Suporte */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-md space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center border border-slate-200 shrink-0">
                  <Phone className="w-4 h-4 text-[#ff6a00]" />
                </div>
                <div>
                  <h4 className="font-heading font-black text-slate-950 text-sm sm:text-base">
                    Configurações
                  </h4>
                  <p className="text-xs text-slate-500 font-medium">
                    Contato oficial do Suporte RACE exibido para passageiros, motoristas e motoboys
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1 space-y-1">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Número do Suporte
                </label>
                <input
                  type="tel"
                  value={adminSupportPhone}
                  onChange={(e) => setAdminSupportPhone(e.target.value)}
                  placeholder="(19) 92003-2074"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-mono font-bold text-slate-950 focus:outline-none focus:border-[#ff6a00]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const saved = saveSupportPhoneDisplay(adminSupportPhone);
                  setAdminSupportPhone(saved);
                  showToast(`Número do Suporte salvo: ${saved}`);
                }}
                className="px-5 py-2.5 bg-slate-950 hover:bg-slate-800 text-white font-heading font-black text-xs sm:text-sm rounded-xl transition-all cursor-pointer shrink-0"
              >
                Salvar Número
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SELETOR 2 ABAS DE MOTORISTAS: PENDENTE (ANTES DE APROVAR) E ATIVADOS (DEPOIS DE APROVAR) */}
      {isMotoristasTab && (
        <div className="bg-white border border-slate-200 p-2 rounded-2xl grid grid-cols-2 gap-2 shadow-sm">
          <button
            type="button"
            onClick={() => setMotoristasSubTab('pendente')}
            className={`py-3 px-4 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-2 ${
              motoristasSubTab === 'pendente'
                ? 'bg-[#ff6a00] text-white shadow'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>Pendente ({pendingApprovalsList.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMotoristasSubTab('ativados')}
            className={`py-3 px-4 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-2 ${
              motoristasSubTab === 'ativados'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Ativados ({approvedApprovalsList.length})</span>
          </button>
        </div>
      )}

      {/* TAB MOTORISTAS > PENDENTE: APROVAÇÃO COM FOTOS CNH FRENTE/VERSO, CRLV, PLACA E MODELO/COR */}
      {isMotoristasTab && motoristasSubTab === 'pendente' && (
        <div className="space-y-4">
          {actionToast && (
            <div className="bg-slate-950 text-white border-2 border-[#ff6a00] p-3.5 rounded-2xl flex items-center justify-between shadow-lg">
              <span className="font-heading font-black text-xs sm:text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {actionToast}
              </span>
              <button
                type="button"
                onClick={() => setActionToast(null)}
                className="text-zinc-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 text-[#ff6a00] flex items-center justify-center font-bold border border-amber-300">
                  <UserCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-xl">
                    Condutor Pendente — Aprovação Rápida
                  </h3>
                  <span className="text-xs font-mono font-bold text-slate-500">
                    5 fotos lado a lado (Perfil, CNH Frente, CNH Verso, CRLV e Carro Frente) • Somente aprovados ficam ONLINE
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300">
                {pendingApprovalsList.length} Pendentes
              </span>
              <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-900 border border-emerald-300">
                {approvedApprovalsList.length} Aprovados
              </span>
              <button
                type="button"
                onClick={fetchSupabaseUsuarios}
                disabled={isLoadingUsers}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-heading font-black text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingUsers ? 'animate-spin text-[#ff6a00]' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>
          </div>

          {pendingApprovalsList.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-3 shadow-sm">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="font-heading font-black text-slate-900 text-lg">
                Nenhum Motorista Aguardando Aprovação
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto font-medium">
                Quando um novo usuário escolher &ldquo;Quero ser motorista&rdquo; e enviar CNH (frente e verso), CRLV, placa, modelo e cor, o cadastro aparecerá aqui para sua aprovação.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingApprovalsList.map((app) => {
                const isBusy = processingApprovalEmail === app.email;
                const docItems = [
                  { label: '1. Foto de Perfil', url: app.avatar },
                  { label: '2. CNH Frente', url: app.cnhFrontPhoto },
                  { label: '3. CNH Verso', url: app.cnhBackPhoto },
                  { label: '4. CRLV', url: app.crlvPhoto },
                  {
                    label:
                      app.category === 'moto_entrega'
                        ? '5. Foto da moto'
                        : '5. Foto do carro (Frente)',
                    url: app.vehiclePhoto,
                  },
                ];
                const hasAll5Photos = docItems.every((d) => Boolean(String(d.url || '').trim()));
                const isMotoApp = app.category === 'moto_entrega';
                const missingCheck = evaluateConductorMissingFields({
                  profilePhoto: app.avatar,
                  cnhFrontPhoto: app.cnhFrontPhoto,
                  cnhBackPhoto: app.cnhBackPhoto,
                  crlvPhoto: app.crlvPhoto,
                  vehiclePhoto: app.vehiclePhoto,
                  vehicleModel: app.vehicleModel,
                  vehicleColor: app.vehicleColor,
                  vehiclePlate: app.vehiclePlate,
                  vehicleYear: app.vehicleYear,
                  cpf: app.cpf,
                  cnh: app.cnh,
                  pixKey: app.pixKey,
                  isMoto: isMotoApp,
                });
                const waMessage = buildPendingConductorWhatsAppMessage({
                  name: app.name,
                  missingItems: missingCheck.missingItems,
                });
                const waUrl = buildPendingConductorWhatsAppUrl(
                  app.whatsapp || app.phone,
                  waMessage
                );
                const normalizedAppEmail = String(app.email || '').trim().toLowerCase();
                const wasMsgSent = Boolean(sentPendingMsgEmails[normalizedAppEmail]);

                return (
                  <div
                    key={app.email}
                    className={`bg-white border-2 rounded-3xl p-5 sm:p-6 shadow-md space-y-4 ${
                      missingCheck.isComplete ? 'border-emerald-500' : 'border-amber-400'
                    }`}
                  >
                    {/* Cabeçalho do Motorista */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200">
                      <div className="flex items-center gap-3.5">
                        {app.avatar ? (
                          <img
                            src={app.avatar}
                            alt={app.name}
                            onClick={() => openDocumentPreview(app.avatar!, `Foto de Perfil — ${app.name}`)}
                            className={`w-14 h-14 rounded-full object-cover border-2 cursor-pointer shrink-0 ${
                              missingCheck.isComplete ? 'border-emerald-500' : 'border-amber-500'
                            }`}
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-amber-100 text-amber-900 border-2 border-amber-500 flex items-center justify-center font-heading font-black text-xl shrink-0">
                            {(app.name || 'M').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-heading font-black text-slate-950 text-lg">
                              {app.name || 'Condutor RACE'}
                            </h4>
                            <span
                              className={`text-xs font-mono font-black px-2.5 py-0.5 rounded-full border uppercase ${
                                missingCheck.isComplete
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                                  : 'bg-rose-100 text-rose-900 border-rose-300'
                              }`}
                            >
                              {missingCheck.isComplete ? 'AGUARDANDO APROVAÇÃO' : 'FALTANDO DOCUMENTOS'}
                            </span>
                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200 uppercase">
                              {String(app.category || 'economica').replace('_', ' ')}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 font-mono mt-0.5">
                            {app.email} &bull; WhatsApp: <strong className="text-slate-900">{app.whatsapp || app.phone || 'Não informado'}</strong>
                          </p>
                        </div>
                      </div>

                      <div className="text-left sm:text-right text-xs font-mono text-slate-500">
                        <span className="block font-bold">Enviado em:</span>
                        <span>{app.submittedAt ? new Date(app.submittedAt).toLocaleString('pt-BR') : 'Recentemente'}</span>
                      </div>
                    </div>

                    {/* Dados do Veículo, CPF, CNH e Chave PIX */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-slate-500 block font-bold uppercase text-[10px]">Modelo</span>
                        <strong className="text-slate-950 text-sm">{app.vehicleModel || '—'}</strong>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-slate-500 block font-bold uppercase text-[10px]">Cor</span>
                        <strong className="text-slate-950 text-sm">{app.vehicleColor || '—'}</strong>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-slate-500 block font-bold uppercase text-[10px]">Placa</span>
                        <strong className="text-slate-950 font-mono text-sm uppercase">{app.vehiclePlate || '—'}</strong>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-slate-500 block font-bold uppercase text-[10px]">Ano</span>
                        <strong className="text-slate-950 font-mono text-sm">{app.vehicleYear || '—'}</strong>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-slate-500 block font-bold uppercase text-[10px]">CPF</span>
                        <strong className="text-slate-950 font-mono text-sm">{app.cpf || '—'}</strong>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                        <span className="text-slate-500 block font-bold uppercase text-[10px]">CNH</span>
                        <strong className="text-slate-950 font-mono text-sm">{app.cnh || '—'}</strong>
                      </div>
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 col-span-2 sm:col-span-2 lg:col-span-1">
                        <span className="text-slate-500 block font-bold uppercase text-[10px]">Chave PIX</span>
                        <strong className="text-slate-950 font-mono text-xs break-all">{app.pixKey || '—'}</strong>
                      </div>
                    </div>

                    {/* 5 Fotos Lado a Lado (Único local com fotos dos documentos • Clique para ampliar) */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-heading font-black text-slate-700 uppercase tracking-wider block">
                          5 Fotos Obrigatórias (Toque em qualquer foto para ampliar):
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        {docItems.map((doc) => (
                          <div
                            key={doc.label}
                            className="bg-slate-50 border border-slate-200 rounded-2xl p-2.5 flex flex-col items-center gap-2"
                          >
                            <span className="text-[11px] font-heading font-black text-slate-800 text-center">
                              {doc.label}
                            </span>
                            {doc.url ? (
                              <button
                                type="button"
                                onClick={() => openDocumentPreview(doc.url!, `${doc.label} — ${app.name}`)}
                                className="w-full group relative rounded-xl overflow-hidden border border-slate-300 cursor-pointer"
                              >
                                <img
                                  src={doc.url}
                                  alt={doc.label}
                                  className="w-full h-28 object-cover group-hover:scale-105 transition-transform"
                                />
                                <span className="absolute bottom-1 right-1 bg-slate-950/80 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                                  Ampliar
                                </span>
                              </button>
                            ) : (
                              <div className="w-full h-28 rounded-xl bg-rose-50 border border-dashed border-rose-300 flex items-center justify-center text-xs font-heading font-black text-rose-600 text-center px-2">
                                Não enviada
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Botão verde: WhatsApp + Sino do Condutor */}
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 space-y-2.5">
                      {!missingCheck.isComplete && (
                        <div className="bg-rose-50 border border-rose-300 rounded-xl px-3 py-2 text-xs text-rose-900 font-bold">
                          Falta enviar: {missingCheck.missingItems.join(', ')}
                        </div>
                      )}
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          savePendingConductorBellMessageCloud(
                            app.email,
                            waMessage,
                            missingCheck.missingItems
                          ).catch(() => {});
                          setSentPendingMsgEmails((prev) => ({
                            ...prev,
                            [normalizedAppEmail]: true,
                          }));
                        }}
                        className="w-full px-4 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-black text-xs sm:text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer text-center"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" />
                        <span>
                          {missingCheck.isComplete
                            ? 'Enviar mensagem - Aguardando aprovação'
                            : 'Enviar mensagem - Aguardando completar cadastro'}
                        </span>
                      </a>
                      <div className="bg-white/90 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 font-medium leading-relaxed whitespace-pre-line">
                        <span className="text-[10px] font-mono font-black uppercase text-emerald-700 block mb-1">
                          Mensagem pronta (Equipe RACE):
                        </span>
                        {waMessage}
                      </div>
                      {wasMsgSent && (
                        <p className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>WhatsApp aberto e mensagem salva no sino 🔔 do condutor quando ele abrir o link.</span>
                        </p>
                      )}
                    </div>

                    {/* Botões Editar / Completar, Excluir, ❌ Reprovar e ✅ Aprovar */}
                    <div className="flex items-center justify-end gap-2.5 flex-wrap pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const matchedParsed = parsedUsers.find(
                            (pu) =>
                              (pu.email && pu.email.toLowerCase() === normalizedAppEmail) ||
                              (app.id && String(pu.id) === String(app.id))
                          );
                          if (matchedParsed) {
                            handleOpenAdminEditUser(matchedParsed);
                            return;
                          }
                          handleOpenAdminEditUser({
                            isPendingAppOnly: true,
                            isPassenger: false,
                            isAdminRow: false,
                            isMotoboy: isMotoApp,
                            id: app.id || normalizedAppEmail,
                            name: app.name || 'Condutor RACE',
                            email: app.email,
                            phone: app.whatsapp || app.phone || '',
                            login: app.email,
                            model: app.vehicleModel || '',
                            plate: app.vehiclePlate || '',
                            year: app.vehicleYear || '',
                            cpf: app.cpf || '',
                            cnh: app.cnh || '',
                            unmaskedCpf: app.cpf || '',
                            unmaskedCnh: app.cnh || '',
                            avatar: app.avatar || '',
                            raw: {
                              tipo: isMotoApp ? 'motoboy' : 'driver',
                              categoria: app.category || (isMotoApp ? 'moto_entrega' : 'economica'),
                              cor: app.vehicleColor || '',
                              chave_pix: app.pixKey || '',
                              foto_perfil: app.avatar || '',
                            },
                          });
                        }}
                        className="flex-1 sm:flex-none px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-heading font-black text-xs sm:text-sm shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
                        title="Preencher ou corrigir Cor, CPF, modelo, placa, CNH e outros dados"
                      >
                        <Pencil className="w-4 h-4" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy || isDeletingUser}
                        onClick={() => handleRequestExcluirCondutorApp(app)}
                        className="flex-1 sm:flex-none px-4 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-heading font-black text-xs sm:text-sm shadow-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
                        title="Excluir condutor permanentemente do Supabase"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Excluir</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectPendingDriver(app)}
                        className="flex-1 sm:flex-none px-5 py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <span>❌ Reprovar</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprovePendingDriver(app)}
                        title={
                          missingCheck.isComplete && hasAll5Photos
                            ? 'Aprovar condutor'
                            : 'Aprovar condutor mesmo se faltar Cor, CPF ou outro dado'
                        }
                        className="flex-1 sm:flex-none px-6 py-3 rounded-xl font-heading font-black text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white shadow-md cursor-pointer active:scale-95 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <span>
                            {missingCheck.isComplete ? '✅ Aprovar' : '✅ Aprovar mesmo assim'}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Lista de Reprovados (com opção de ver fotos ou reaprovar) */}
          {rejectedApprovalsList.length > 0 && (
            <div className="bg-white border border-rose-200 rounded-3xl p-5 space-y-3 shadow-sm">
              <h4 className="font-heading font-black text-rose-900 text-sm uppercase tracking-wider">
                Cadastros Reprovados ({rejectedApprovalsList.length})
              </h4>
              <div className="space-y-2.5">
                {rejectedApprovalsList.map((app) => (
                  <div
                    key={app.email}
                    className="bg-rose-50/70 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <strong className="font-heading font-black text-slate-950 text-sm">{app.name}</strong>
                        <span className="font-mono text-slate-600">{app.email}</span>
                        <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-rose-200 text-rose-800">
                          {app.vehicleModel} • {app.vehicleColor} • {app.vehiclePlate}
                        </span>
                      </div>
                      {app.rejectionReason && (
                        <p className="text-rose-800 font-medium">Motivo: {app.rejectionReason}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {app.cnhFrontPhoto && (
                        <button
                          type="button"
                          onClick={() => openDocumentPreview(app.cnhFrontPhoto!, `CNH (Frente) — ${app.name}`)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold cursor-pointer"
                        >
                          Ver CNH Frente
                        </button>
                      )}
                      {app.crlvPhoto && (
                        <button
                          type="button"
                          onClick={() => openDocumentPreview(app.crlvPhoto!, `CRLV — ${app.name}`)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-bold cursor-pointer"
                        >
                          Ver CRLV
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleApprovePendingDriver(app)}
                        className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs cursor-pointer"
                      >
                        Aprovar Agora
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingUser}
                        onClick={() => handleRequestExcluirCondutorApp(app)}
                        className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-heading font-black text-xs cursor-pointer flex items-center gap-1 active:scale-95 disabled:opacity-50"
                        title="Excluir condutor permanentemente do Supabase"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Excluir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB SAQUES: LISTA DE SAQUES PENDENTES E BOTÃO PAGAR */}
      {effectiveTab === 'withdrawals' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold border border-emerald-300">
                  <ArrowDownCircle className="w-6 h-6 text-emerald-700" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-xl">
                    Solicitações de Saque dos Motoristas
                  </h3>
                  <span className="text-xs font-mono font-bold text-slate-500">
                    Repasses via PIX toda sexta-feira diretamente para o condutor
                  </span>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-2 font-medium">
                Passageiros pagam dentro do app via Asaas e o motorista recebe via PIX toda sexta-feira.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300">
                {pendingWithdrawals.length} {pendingWithdrawals.length === 1 ? 'pendente' : 'pendentes'}
              </span>
            </div>
          </div>

          {/* Lista de Saques */}
          {withdrawalsList.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-3 shadow-sm">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="font-heading font-black text-slate-900 text-lg">
                Nenhum Saque Solicitado no Momento
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto font-medium">
                Assim que os motoristas acumularem saldo de corridas pagas e solicitarem saque, os pedidos aparecerão aqui para repasse via PIX.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {withdrawalsList.map((w) => (
                <div
                  key={w.id}
                  className={`bg-white border-2 rounded-3xl p-5 sm:p-6 shadow-md transition-all space-y-4 ${
                    w.status === 'pending' ? 'border-amber-400' : 'border-slate-200 opacity-90'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-heading font-black text-slate-950 text-base sm:text-lg">
                          {w.driverName}
                        </span>
                        <span className="font-mono text-xs text-slate-500 font-bold">
                          #{w.id}
                        </span>
                        <span
                          className={`text-[10px] font-mono font-black px-2.5 py-0.5 rounded-full uppercase border ${
                            w.status === 'pending'
                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                              : 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          }`}
                        >
                          {w.status === 'pending' ? '⏳ Pendente de Envio' : '✓ Pago via PIX'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {w.driverPhone && `WhatsApp: ${w.driverPhone} • `}
                        Solicitado em {new Date(w.requestedAt).toLocaleString('pt-BR')}
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <span className="text-[11px] font-bold text-slate-500 uppercase block">Valor Líquido a Transferir</span>
                      <span className="text-2xl sm:text-3xl font-heading font-black text-emerald-700">
                        {formatBRL(w.netAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Detalhes Financeiros: Saldo Acumulado e Valor do PIX */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-slate-500 block font-medium">
                        Saldo Acumulado:
                      </span>
                      <span className="font-heading font-black text-slate-900 text-sm">
                        {formatBRL(w.grossAmount)}
                      </span>
                    </div>
                    <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                      <span className="text-emerald-800 block font-medium">Valor do PIX ao Motorista:</span>
                      <span className="font-heading font-black text-emerald-900 text-sm">
                        {formatBRL(w.netAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Chave PIX e Botão Pagar */}
                  <div className="bg-slate-100/80 p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-700">Chave PIX do Motorista:</span>
                      <span className="font-mono font-black text-sm bg-white px-3 py-1 rounded-lg border border-slate-300 text-slate-950 shadow-xs">
                        {w.pixKey}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(w.pixKey);
                          setCopiedKey(w.id);
                          setTimeout(() => setCopiedKey(null), 2500);
                        }}
                        className="text-xs bg-white hover:bg-slate-50 text-slate-700 font-bold px-2.5 py-1 rounded-lg border border-slate-300 cursor-pointer transition-all flex items-center gap-1 active:scale-95"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedKey === w.id ? 'Copiado!' : 'Copiar'}</span>
                      </button>
                    </div>

                    {w.status === 'pending' ? (
                      <button
                        type="button"
                        onClick={() => handlePayWithdrawal(w.id, w.driverName, w.netAmount)}
                        className="bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-heading font-black text-xs sm:text-sm py-2.5 px-5 rounded-xl shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer border border-emerald-400"
                      >
                        <Check className="w-4 h-4" />
                        <span>Pagar {formatBRL(w.netAmount)}</span>
                      </button>
                    ) : (
                      <div className="text-xs text-emerald-800 font-bold flex items-center gap-1.5">
                        <CheckCheck className="w-4 h-4 text-emerald-600" />
                        <span>Pago via PIX em {w.paidAt ? new Date(w.paidAt).toLocaleDateString('pt-BR') : 'Hoje'}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PAGAMENTOS PENDENTES (AUDITORIA PIX MANUAL) */}
      {effectiveTab === 'payments' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold border border-amber-300">
                  <Wallet className="w-6 h-6 text-emerald-700" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-xl">
                    Auditoria de Repasses e Saques via PIX
                  </h3>
                  <span className="text-xs font-mono font-bold text-slate-500">
                    Conta: {RACE_PIX_BANK} &bull; Modelo: 85% Condutor / 15% Race
                  </span>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-2 font-medium">
                Confira os comprovantes bancários e solicitações de repasse. Motoristas recebem 85% líquido de cada corrida sem cobrança de mensalidade.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 border border-amber-300">
                {pendingDrivers.length} {pendingDrivers.length === 1 ? 'pendente' : 'pendentes'}
              </span>
            </div>
          </div>

          {/* Lista de Pagamentos Pendentes */}
          {pendingDrivers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center space-y-3 shadow-sm">
              <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h4 className="font-heading font-black text-slate-900 text-lg">
                Nenhum Pagamento Pendente de Auditoria
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto font-medium">
                Todos os comprovantes PIX enviados pelos motoristas foram auditados. Novos comprovantes aparecerão aqui assim que enviados pelo condutor.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {pendingDrivers.map((driver) => {
                const pending = driver.pendingPayment!;
                const formattedDate = pending.sentAt
                  ? new Date(pending.sentAt).toLocaleString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Recentemente';

                return (
                  <div
                    key={driver.id}
                    className="bg-white border-2 border-amber-300 rounded-3xl p-5 sm:p-6 shadow-md hover:shadow-lg transition-all space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-100">
                      {/* Motorista info */}
                      <div className="flex items-center gap-3.5">
                        {(() => {
                          const matchedAvatar =
                            driver.avatar ||
                            parsedUsers.find(
                              (pu) =>
                                pu.id === driver.id ||
                                (driver.email && pu.email.toLowerCase() === driver.email.toLowerCase())
                            )?.avatar;
                          return matchedAvatar ? (
                            <img
                              src={matchedAvatar}
                              alt={driver.name}
                              className="w-13 h-13 rounded-2xl object-cover border-2 border-amber-400 shadow-xs shrink-0"
                            />
                          ) : (
                            <div className="w-13 h-13 rounded-2xl bg-amber-100 text-amber-800 border-2 border-amber-400 shadow-xs shrink-0 flex items-center justify-center font-heading font-black text-lg">
                              {(driver.name || 'M').charAt(0).toUpperCase()}
                            </div>
                          );
                        })()}
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                              {driver.name}
                            </h4>
                            <span className="text-[11px] font-mono font-bold bg-slate-100 px-2 py-0.5 rounded text-slate-700 border border-slate-200 uppercase">
                              {driver.category}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 font-medium mt-0.5 flex items-center gap-1.5">
                            <Phone className="w-3.5 h-3.5 text-slate-500" />
                            <span>{driver.phone}</span>
                            <span className="text-slate-300">&bull;</span>
                            <span>{driver.vehicleModel} ({driver.vehiclePlate})</span>
                          </p>
                        </div>
                      </div>

                      {/* Valor e Data */}
                      <div className="text-left sm:text-right">
                        <span className="text-xs font-mono font-bold text-slate-500 block">
                          Valor Declarado
                        </span>
                        <span className="text-xl sm:text-2xl font-heading font-black text-emerald-700 block">
                          {formatBRL(pending.amount || WEEKLY_FEE)}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono font-bold flex items-center sm:justify-end gap-1 mt-0.5">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                          <span>Enviado: {formattedDate}</span>
                        </span>
                      </div>
                    </div>

                    {/* Detalhes do Comprovante */}
                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="space-y-1">
                        <span className="font-mono font-bold text-slate-500 uppercase block text-[11px]">
                          Código / ID do Comprovante:
                        </span>
                        <span className="font-mono font-black text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-300 inline-block text-xs sm:text-sm select-all">
                          {pending.comprovanteId}
                        </span>
                      </div>

                      {pending.comprovanteUrl && (
                        <button
                          type="button"
                          onClick={() => setPreviewProofImage(pending.comprovanteUrl || null)}
                          className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 font-heading font-black rounded-xl border border-slate-300 shadow-xs cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
                        >
                          <FileText className="w-4 h-4 text-emerald-600" />
                          <span>Visualizar Print Anexo</span>
                        </button>
                      )}
                    </div>

                    {/* Botões de Ação */}
                    <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onRejectWeeklyPayment && onRejectWeeklyPayment(driver)}
                        className="w-full sm:w-auto px-5 py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2"
                      >
                        <XCircle className="w-4 h-4 text-rose-600" />
                        <span>Reprovar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onApproveWeeklyPayment && onApproveWeeklyPayment(driver)}
                        className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-200" />
                        <span>Ativar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB MOTORISTAS > ATIVADOS (CONSOLIDADO: QUEM GANHOU QUANTO + GESTÃO DE CADASTROS + BENEFICIADOS) */}
      {isMotoristasTab && motoristasSubTab === 'ativados' && (
        <div className="space-y-4">
          {/* Toast de feedback de ação */}
          {actionToast && (
            <div className="bg-slate-950 text-white border-2 border-[#ff6a00] p-3.5 rounded-2xl flex items-center justify-between shadow-lg animate-bounce">
              <span className="font-heading font-black text-xs sm:text-sm flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                {actionToast}
              </span>
              <button
                type="button"
                onClick={() => setActionToast(null)}
                className="text-zinc-400 hover:text-white p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Painel Direto: Quem Ganhou Quanto (somente condutores ATIVADOS) */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg flex items-center gap-2">
                  <Users className="w-5 h-5 text-amber-600" />
                  <span>Quem Ganhou Quanto • Condutores Ativados</span>
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Condutores ativados: corridas feitas, valor das corridas, ganho líquido e saldo para repasse.
                </p>
              </div>
              <span className="text-xs font-mono font-bold px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-900 border border-emerald-300 shrink-0">
                {approvedOverviewDrivers.length} Ativado(s)
              </span>
            </div>

            {isLoadingUsers ? (
              <div className="text-center py-6 text-slate-500 text-sm flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-amber-600" />
                <span>Carregando motoristas ativados do Supabase...</span>
              </div>
            ) : approvedOverviewDrivers.length === 0 ? (
              <div className="text-center py-6 text-slate-500 text-sm">
                Nenhum condutor ativado ainda. Aprove em Condutores &gt; Pendente para aparecer aqui.
              </div>
            ) : (
              <div className="space-y-3">
                {approvedOverviewDrivers.map((driver) => {
                  const driverRides = finalizedCorridas.filter(
                    (r) =>
                      r.driver?.id === driver.id ||
                      (driver.email && r.driver?.email?.toLowerCase() === driver.email?.toLowerCase()) ||
                      (driver.name && r.driver?.name?.toLowerCase() === driver.name?.toLowerCase())
                  );
                  const driverRidesCount = driverRides.length;
                  const driverTotalArrecadado = Number(
                    driverRides.reduce((acc, r) => acc + getCorridaFinancialSplit(r).total, 0).toFixed(2)
                  );
                  const driverEarningsNet = Number(
                    driverRides
                      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).driverNet85, 0)
                      .toFixed(2)
                  );
                  const driverCommissionRace = Number(
                    driverRides
                      .reduce((acc, r) => acc + getCorridaFinancialSplit(r).commission15, 0)
                      .toFixed(2)
                  );
                  const driverSaldoRepassar = driverEarningsNet;

                  return (
                    <div
                      key={driver.id}
                      className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-slate-300 transition-all"
                    >
                      <div className="flex items-center gap-3">
                        {driver.avatar ? (
                          <img
                            src={driver.avatar}
                            alt={driver.name}
                            className="w-12 h-12 rounded-full object-cover border-2 border-emerald-500 shadow-xs shrink-0"
                          />
                        ) : (
                          <div className={`w-12 h-12 rounded-full flex items-center justify-center font-heading font-black text-sm border-2 shadow-xs shrink-0 ${
                            driver.isMotoboy ? 'bg-cyan-100 text-cyan-800 border-cyan-300' : 'bg-emerald-100 text-emerald-800 border-emerald-400'
                          }`}>
                            {driver.name ? driver.name.charAt(0).toUpperCase() : 'M'}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-heading font-black text-slate-950 text-sm sm:text-base">
                              {driver.name}
                            </h4>
                            {driver.plate && (
                              <span className="text-[11px] font-mono bg-white text-slate-800 px-2 py-0.5 rounded border border-slate-300 font-bold uppercase">
                                {driver.plate}
                              </span>
                            )}
                            <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded uppercase">
                              ATIVADO
                            </span>
                            <span className="text-[11px] font-bold text-slate-700 bg-slate-200 px-2 py-0.5 rounded uppercase">
                              {driver.categoryLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-1 text-xs text-slate-500 font-medium flex-wrap">
                            <span>E-mail: <strong className="text-slate-800">{driver.email}</strong></span>
                            <span>&bull;</span>
                            <span>WhatsApp: <strong className="text-slate-800">{driver.phone}</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 justify-between md:justify-end border-t md:border-t-0 pt-2 md:pt-0 border-slate-200">
                        <div className="grid grid-cols-4 gap-2 text-center bg-white p-2.5 rounded-xl border border-slate-200 text-xs shadow-xs">
                          <div className="px-1">
                            <span className="text-[10px] text-slate-400 font-bold uppercase block">Corridas</span>
                            <span className="font-heading font-black text-slate-900">{driverRidesCount}</span>
                          </div>
                          <div className="px-1 border-l border-slate-100">
                            <span className="text-[10px] text-slate-400 font-bold uppercase block">Total</span>
                            <span className="font-heading font-black text-slate-900">{formatBRL(driverTotalArrecadado)}</span>
                          </div>
                          <div className="px-1 border-l border-slate-100">
                            <span className="text-[10px] text-emerald-700 font-bold uppercase block">
                              Ganho
                            </span>
                            <span className="font-heading font-black text-emerald-600">{formatBRL(driverEarningsNet)}</span>
                          </div>
                          <div className="px-1 border-l border-slate-100">
                            <span className="text-[10px] text-blue-700 font-bold uppercase block">Saldo</span>
                            <span className="font-heading font-black text-blue-700">{formatBRL(driverSaldoRepassar)}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleOpenAdminEditUser(driver)}
                            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-heading font-black text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                            title="Editar usuário e foto"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLiberar7Dias(driver.raw)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                            title="Ativar condutor permanentemente"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ativar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBloquear(driver.raw)}
                            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-heading font-black text-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                            title="Bloquear condutor"
                          >
                            <XCircle className="w-3.5 h-3.5 text-rose-600" />
                            <span>Bloquear</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerAvaliacoes(driver)}
                            className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 font-heading font-black text-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                            title="Ver avaliações do condutor"
                          >
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                            <span>Ver avaliações</span>
                          </button>
                          <button
                            type="button"
                            disabled={isDeletingUser}
                            onClick={() => handleRequestExcluirUsuario(driver)}
                            className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-heading font-black text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95 disabled:opacity-50"
                            title="Excluir condutor permanentemente do Supabase"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Excluir</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* BARRA DE AÇÕES GERAIS: ATIVAR TODOS E REMOVER TODOS */}
          <div className="bg-gradient-to-r from-slate-950 to-zinc-900 text-white border border-zinc-800 rounded-3xl p-5 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#ff6a00]/20 border border-[#ff6a00]/40 flex items-center justify-center text-[#ff6a00]">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-base sm:text-lg text-white">
                    Gestão de Cadastros Ativados no RACE
                  </h3>
                  <p className="text-xs text-zinc-400">
                    {approvedOverviewDrivers.length} condutores ativados • {approvedNonAdminUsers.filter(u => u.isPassenger).length} passageiros
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap w-full md:w-auto">
              {/* Botão ATIVAR TODOS OS CADASTROS */}
              <button
                type="button"
                onClick={() => {
                  if (onActivateAllDrivers) {
                    onActivateAllDrivers();
                    showToast('✅ Todos os motoristas foram ativados permanentemente e liberados para ficar ONLINE!');
                  }
                }}
                className="flex-1 sm:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-heading font-black text-xs sm:text-sm rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                title="Ativar e liberar todos os motoristas com status ONLINE"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Ativar Todos ({approvedOverviewDrivers.length})</span>
              </button>

              {/* Botão REMOVER TODOS OS CADASTROS */}
              <button
                type="button"
                onClick={() => setIsConfirmRemoveAllModalOpen(true)}
                className="flex-1 sm:flex-none px-4 py-2.5 bg-rose-700 hover:bg-rose-600 active:scale-95 text-white font-heading font-black text-xs sm:text-sm rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                title="Remover todos os cadastros"
              >
                <Trash2 className="w-4 h-4" />
                <span>Remover Todos</span>
              </button>
            </div>
          </div>

          {/* SUB-ABAS: TODOS VS MOTORISTAS/MOTOBOYS ATIVADOS VS PASSAGEIROS (SUPABASE) */}
          <div className="bg-white border border-slate-200 p-1.5 rounded-2xl flex items-center gap-2 shadow-xs flex-wrap">
            <button
              type="button"
              onClick={() => setCadastrosSubTab('all')}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 min-w-[140px] ${
                cadastrosSubTab === 'all'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Database className="w-4 h-4 text-slate-900" />
              <span>Todos ({approvedNonAdminUsers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setCadastrosSubTab('drivers')}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 min-w-[140px] ${
                cadastrosSubTab === 'drivers'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Car className="w-4 h-4 text-slate-900" />
              <span>Condutores & Motos ({approvedOverviewDrivers.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setCadastrosSubTab('passengers')}
              className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-heading font-black transition-all cursor-pointer flex items-center justify-center gap-1.5 min-w-[140px] ${
                cadastrosSubTab === 'passengers'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Users className="w-4 h-4 text-slate-900" />
              <span>Passageiros ({approvedNonAdminUsers.filter(u => u.isPassenger).length})</span>
            </button>
          </div>

          {/* Filters, Search & Atualizar Supabase */}
          <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-3.5 shadow-md">
            <div className="relative flex-1 w-full">
              <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nome, e-mail, login, WhatsApp, placa ou modelo no Supabase..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-11 pr-4 py-2.5 text-sm sm:text-base text-slate-950 placeholder-slate-400 focus:outline-none focus:border-amber-500 font-medium"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-5 h-5 text-slate-500 shrink-0" />
              <select
                value={driverFilterCategory}
                onChange={(e) => setDriverFilterCategory(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs sm:text-sm text-slate-800 focus:outline-none focus:border-amber-500 font-medium flex-1 sm:flex-none"
              >
                <option value="all">Todas Categorias</option>
                <option value="economica">Econômica</option>
                <option value="confort">Confort</option>
                <option value="moto_entrega">Moto Entrega</option>
                <option value="passenger">Passageiro</option>
              </select>

              <button
                type="button"
                onClick={fetchSupabaseUsuarios}
                disabled={isLoadingUsers}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-heading font-black text-xs transition-all cursor-pointer flex items-center gap-1.5 shrink-0 active:scale-95 shadow-xs"
                title="Sincronizar com o Supabase agora"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingUsers ? 'animate-spin text-[#ff6a00]' : ''}`} />
                <span className="hidden sm:inline">Recarregar</span>
              </button>
            </div>
          </div>

          {supabaseUsersError && (
            <div className="bg-rose-50 border border-rose-300 text-rose-900 p-4 rounded-2xl text-xs sm:text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                <span>Aviso Supabase: {supabaseUsersError}</span>
              </div>
              <button
                type="button"
                onClick={fetchSupabaseUsuarios}
                className="px-3 py-1 bg-rose-600 text-white rounded-lg text-xs font-bold hover:bg-rose-500 cursor-pointer"
              >
                Tentar Novamente
              </button>
            </div>
          )}

          {/* LISTA COMPLETA DE USUÁRIOS DO SUPABASE (TABELA public.usuarios) */}
          <div className="space-y-3.5">
            {isLoadingUsers ? (
              <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center text-slate-500 space-y-3 shadow-sm">
                <RefreshCw className="w-8 h-8 animate-spin text-amber-500 mx-auto" />
                <p className="font-heading font-bold text-base text-slate-800">
                  Consultando tabela public.usuarios no Supabase...
                </p>
                <p className="text-xs text-slate-400">
                  Carregando fotos, nomes, contatos e dados veiculares da nuvem
                </p>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-3xl p-10 text-center text-slate-500 shadow-sm space-y-2">
                <p className="font-heading font-bold text-base text-slate-800">
                  Nenhum cadastro encontrado para os filtros selecionados.
                </p>
                <p className="text-xs text-slate-500">
                  {searchQuery ? `Nenhum resultado para "${searchQuery}".` : 'Nenhum usuário registrado no Supabase nesta categoria.'}
                </p>
              </div>
            ) : (
              filteredUsers.map((u) => {
                const refMatch = mergedReferralsAdmin.find((r) => {
                  const rId = String(r.id || '').trim();
                  const rEmail = String(r.email || '').trim().toLowerCase();
                  return (
                    (u.id && rId && rId === String(u.id).trim()) ||
                    (u.email && u.email !== 'Sem e-mail' && rEmail && rEmail === u.email.toLowerCase())
                  );
                });
                const rawLinkedCode = String(
                  refMatch?.codigoUsado ||
                    refMatch?.indicadoPor ||
                    u.raw?.codigo_usado ||
                    u.raw?.indicado_por_codigo ||
                    u.raw?.indicado_por ||
                    ''
                )
                  .trim()
                  .toUpperCase();
                const linkedReferrer = rawLinkedCode ? resolveReferrerForCode(rawLinkedCode) : null;
                const displayLinkedCode = String(
                  linkedReferrer?.codigo_indicacao || rawLinkedCode || ''
                )
                  .trim()
                  .toUpperCase();

                return (
                <div
                  key={u.id}
                  onClick={() => handleOpenAdminUserDetail(u, displayLinkedCode)}
                  className="bg-white border border-slate-200 hover:border-[#ff6a00] rounded-3xl p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 shadow-md transition-all cursor-pointer group"
                >
                  <div className="flex items-start sm:items-center gap-4 flex-1 min-w-0 w-full sm:w-auto">
                    {/* Foto (se tiver no cadastro) */}
                    {u.avatar ? (
                      <img
                        src={u.avatar}
                        alt={u.name}
                        className="w-14 h-14 rounded-full object-cover border-2 border-[#ff6a00] shadow-sm shrink-0"
                      />
                    ) : (
                      <div className={`w-14 h-14 rounded-full flex items-center justify-center font-heading font-black text-lg border-2 shadow-sm shrink-0 ${
                        u.isPassenger 
                          ? 'bg-blue-100 text-blue-800 border-blue-300' 
                          : u.isMotoboy 
                          ? 'bg-cyan-100 text-cyan-800 border-cyan-300' 
                          : 'bg-amber-100 text-amber-800 border-amber-400'
                      }`}>
                        {u.name ? u.name.charAt(0).toUpperCase() : 'U'}
                      </div>
                    )}

                    <div className="space-y-1.5 flex-1 min-w-0">
                      {/* Nome + Badges de Tipo e Categoria */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-heading font-black text-slate-900 text-base sm:text-lg">
                          {u.name}
                        </h4>

                        {/* Tipo: Motorista / Motoboy / Passageiro */}
                        <span className={`text-xs px-2.5 py-0.5 rounded-full font-mono font-bold border ${
                          u.isPassenger
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : u.isMotoboy
                            ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                            : 'bg-amber-50 text-amber-900 border-amber-300'
                        }`}>
                          {u.userType}
                        </span>

                        {/* Categoria: Econômico, Confort, Motoboy Entregas */}
                        <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-bold border border-slate-200">
                          {u.categoryLabel}
                        </span>

                        {u.plate && (
                          <span className="text-xs font-mono bg-slate-900 text-amber-400 px-2.5 py-0.5 rounded font-bold uppercase">
                            {u.plate}
                          </span>
                        )}

                        <span className="text-xs text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded">
                          ⭐ {u.rating.toFixed(1)}
                        </span>

                        {!u.isAdminRow && (
                          displayLinkedCode ? (
                            <span className="text-xs font-mono font-bold bg-orange-50 text-orange-800 border border-orange-200 px-2.5 py-0.5 rounded-full">
                              🎁 Indicado por: {displayLinkedCode}
                            </span>
                          ) : (
                            <span className="text-xs font-medium bg-slate-100 text-slate-500 border border-slate-200 px-2.5 py-0.5 rounded-full">
                              Sem indicante
                            </span>
                          )
                        )}

                        <span className="text-[11px] font-heading font-black text-[#ff6a00] bg-orange-50 group-hover:bg-[#ff6a00] group-hover:text-white border border-orange-200 px-2.5 py-0.5 rounded-full transition-colors inline-flex items-center gap-1">
                          <Eye className="w-3 h-3" />
                          <span>Ficha completa</span>
                        </span>
                      </div>

                      {/* Dados veiculares e documentos mascarados (apenas 4 últimos dígitos) */}
                      {(u.model || u.cnh || u.cpf) && (
                        <p className="text-xs sm:text-sm text-slate-600 font-medium">
                          {u.model && <span>{u.model} {u.year ? `(${u.year})` : ''}</span>}
                          {u.model && (u.cnh || u.cpf) && <span> &bull; </span>}
                          {u.cnh && <span className="font-mono">CNH: {u.cnh}</span>}
                          {u.cnh && u.cpf && <span> &bull; </span>}
                          {u.cpf && <span className="font-mono">CPF: {u.cpf}</span>}
                        </p>
                      )}

                      {/* E-mail, WhatsApp, Login, Data de cadastro (created_at) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs text-slate-600 font-medium pt-1">
                        <div>
                          <span className="text-slate-400 text-[10px] block font-bold uppercase">E-mail:</span>
                          <strong className="text-slate-900 truncate block">{u.email}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 text-[10px] block font-bold uppercase">WhatsApp:</span>
                          <strong className="text-slate-900 block">{u.phone}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 text-[10px] block font-bold uppercase">Login:</span>
                          <strong className="text-slate-900 block font-mono">{u.login}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400 text-[10px] block font-bold uppercase">Data de Cadastro:</span>
                          <span className="text-slate-700 block">{u.createdAtFormatted}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Lado Direito: Saldo, Modelo 85%/15% e os 3 Botões (Liberar 7 dias, Bloquear, Ver avaliações) */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 w-full lg:w-auto pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-200">
                    {/* Saldo e Modelo */}
                    <div className="flex items-center gap-2.5 text-left lg:text-right flex-wrap">
                      <div className="bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
                        <span className="text-[10px] text-slate-500 block font-bold uppercase">Saldo em Carteira</span>
                        <strong className="text-sm font-heading font-black text-emerald-700">
                          R$ {u.saldo.toFixed(2)}
                        </strong>
                      </div>

                      <div className="bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
                        <span className="text-[10px] text-slate-500 block font-bold uppercase">Modelo de Repasse</span>
                        <span className={`text-xs font-black block ${
                          u.statusInfo.status === 'bloqueado'
                            ? 'text-rose-700'
                            : u.isPassenger
                            ? 'text-blue-700'
                            : 'text-emerald-700'
                        }`}>
                          {u.statusInfo.status === 'bloqueado'
                            ? '⛔ Bloqueado'
                            : u.isPassenger
                            ? 'Passageiro'
                            : 'Condutor Ativo'}
                        </span>
                      </div>
                    </div>

                    {/* Botões de Controle ADM: Editar, Corrigir indicação, Ativar, Bloquear, Remover, Ver avaliações */}
                    <div
                      className="flex items-center gap-1.5 flex-wrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Botão Editar */}
                      <button
                        type="button"
                        onClick={() => handleOpenAdminEditUser(u)}
                        className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-heading font-black text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                        title="Editar nome, e-mail, WhatsApp e foto"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      {/* Botão Corrigir Vínculo (ex: vincular Antônio Carlos ID 37 ao JOSE492) */}
                      {!u.isAdminRow && (
                        <button
                          type="button"
                          onClick={() => handleOpenFixReferral(u, displayLinkedCode)}
                          className="px-3 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-300 font-heading font-black text-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                          title="Vincular ou corrigir código de indicação deste usuário"
                        >
                          <Gift className="w-3.5 h-3.5 text-[#ff6a00]" />
                          <span>Corrigir vínculo</span>
                        </button>
                      )}

                      {/* Botão 1: Ativar */}
                      <button
                        type="button"
                        onClick={() => handleLiberar7Dias(u.raw)}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                        title="Ativar usuário"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Ativar</span>
                      </button>

                      {/* Botão 2: Bloquear */}
                      <button
                        type="button"
                        onClick={() => handleBloquear(u.raw)}
                        className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-heading font-black text-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                        title="Bloquear usuário"
                      >
                        <XCircle className="w-3.5 h-3.5 text-amber-600" />
                        <span>Bloquear</span>
                      </button>

                      {/* Botão 3: Excluir usuário */}
                      <button
                        type="button"
                        disabled={isDeletingUser}
                        onClick={() => handleRequestExcluirUsuario(u)}
                        className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-heading font-black text-xs shadow-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95 disabled:opacity-50"
                        title="Excluir cadastro permanentemente do Supabase"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Excluir</span>
                      </button>

                      {/* Botão 4: Ver avaliações */}
                      <button
                        type="button"
                        onClick={() => handleVerAvaliacoes(u)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 font-heading font-black text-xs transition-all cursor-pointer flex items-center gap-1 active:scale-95"
                        title="Ver avaliações e comentários deste usuário"
                      >
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                        <span>Avaliações</span>
                      </button>
                    </div>
                  </div>
                </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SISTEMA COMPLETO DE CORRIDAS (ADM) */}
      {effectiveTab === 'rides' && (() => {
        const rq = rideSearchQuery.trim().toLowerCase();
        const filteredRides = supabaseCorridas.filter((ride) => {
          if (!rq) return true;
          return (
            String(ride.id || '').toLowerCase().includes(rq) ||
            String(ride.passengerName || '').toLowerCase().includes(rq) ||
            String(ride.driver?.name || '').toLowerCase().includes(rq) ||
            String(ride.driver?.vehiclePlate || '').toLowerCase().includes(rq) ||
            String(ride.pickup?.address || '').toLowerCase().includes(rq) ||
            String(ride.destination?.address || '').toLowerCase().includes(rq) ||
            String(ride.status || '').toLowerCase().includes(rq)
          );
        });

        const completedCount = supabaseCorridas.filter(
          (r) => r.status === 'completed' || r.status === 'finalizada'
        ).length;
        const activeCount = supabaseCorridas.filter(
          (r) =>
            r.status === 'in_progress' ||
            r.status === 'em_andamento' ||
            r.status === 'accepted' ||
            r.status === 'aceita' ||
            r.status === 'driver_assigned' ||
            r.status === 'driver_arriving' ||
            r.status === 'pendente' ||
            r.status === 'searching' ||
            r.status === 'procurando' ||
            r.status === 'procurando_motorista'
        ).length;

        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-[#ff6a00]" />
                    <span>Sistema Completo de Corridas ({supabaseCorridas.length})</span>
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    Toque em qualquer corrida para abrir os dados completos de passageiro, motorista, trajeto, pagamento e mapa.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1 rounded-full">
                    Finalizadas: {completedCount}
                  </span>
                  <span className="text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200 px-3 py-1 rounded-full">
                    Em andamento: {activeCount}
                  </span>
                  <button
                    type="button"
                    onClick={fetchSupabaseUsuarios}
                    disabled={isLoadingUsers}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-heading font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#ff6a00] ${isLoadingUsers ? 'animate-spin' : ''}`} />
                    <span>{isLoadingUsers ? 'Atualizando...' : 'Atualizar'}</span>
                  </button>
                </div>
              </div>

              {/* Busca rápida de corridas */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={rideSearchQuery}
                  onChange={(e) => setRideSearchQuery(e.target.value)}
                  placeholder="Buscar por passageiro, motorista, placa, endereço ou ID..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-xs sm:text-sm font-bold text-slate-900 outline-none"
                />
              </div>

              <div className="space-y-3">
                {filteredRides.length === 0 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-10 text-center space-y-2">
                    <MapPin className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="font-heading font-black text-slate-800 text-base">
                      {rideSearchQuery ? 'Nenhuma corrida encontrada para a busca' : 'Nenhuma corrida ainda'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {rideSearchQuery
                        ? `Nenhum resultado para "${rideSearchQuery}".`
                        : 'Assim que uma corrida real for realizada no aplicativo, ela aparecerá aqui direto do Supabase.'}
                    </p>
                  </div>
                ) : (
                  filteredRides.map((ride) => {
                    const statusBadge = formatRideStatusInfo(ride.status);
                    const split = calculateRideSplitForDriver(ride.originalPrice ?? ride.price, ride.driver, ride.createdAt);
                    const dEarns =
                      typeof ride.driverEarnings === 'number' && typeof ride.platformFee === 'number' && ride.platformFee > 0
                        ? ride.driverEarnings
                        : split.driverEarnings;
                    const pFee =
                      typeof ride.platformFee === 'number' && ride.platformFee > 0
                        ? ride.platformFee
                        : split.platformFee;
                    const rideDateFormatted = ride.createdAt
                      ? new Date(ride.createdAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Recente';

                    return (
                      <div
                        key={ride.id}
                        onClick={() => {
                          setSelectedAdminRideDetail(ride);
                          setShowRideDetailMap(false);
                        }}
                        className="bg-slate-50 hover:bg-orange-50/40 p-4 rounded-2xl border border-slate-200 hover:border-[#ff6a00] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm transition-all cursor-pointer group"
                      >
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-amber-800 text-xs sm:text-sm">
                              {ride.id}
                            </span>
                            <span className="bg-slate-200 text-slate-800 px-2 py-0.5 rounded text-[11px] uppercase font-extrabold">
                              {ride.category.replace('_', ' ')}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border ${statusBadge.cls}`}>
                              {statusBadge.label}
                            </span>
                            <span className="bg-white border border-slate-300 text-slate-700 px-2 py-0.5 rounded text-[11px] font-bold inline-flex items-center gap-1">
                              <CreditCard className="w-3 h-3 text-[#ff6a00]" />
                              {formatRidePaymentLabel(ride.paymentMethod)}
                            </span>
                            <span className="text-[11px] text-slate-500 font-mono">
                              {rideDateFormatted}
                            </span>
                            {ride.confirmationCode && (
                              <span className="bg-slate-950 text-[#ff6a00] border border-[#ff6a00]/60 px-2 py-0.5 rounded-lg font-mono font-black text-[11px] tracking-wider">
                                🔐 {ride.confirmationCode}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 font-semibold">
                            <span>
                              👤 Passageiro: <strong className="text-slate-950">{ride.passengerName || 'Passageiro'}</strong>
                            </span>
                            <span>
                              🚗 Motorista:{' '}
                              <strong className="text-slate-950">
                                {ride.driver?.name || 'Aguardando motorista'}
                              </strong>
                              {ride.driver?.vehiclePlate ? ` (${ride.driver.vehiclePlate})` : ''}
                            </span>
                            <span>
                              📏 <strong>{Number(ride.distanceKm || 0).toFixed(1)} km</strong>
                            </span>
                          </div>

                          <p className="text-slate-900 font-medium text-xs sm:text-sm truncate">
                            <strong>Origem:</strong> {ride.pickup.address}
                          </p>
                          <p className="text-slate-600 text-xs sm:text-sm truncate">
                            <strong>Destino:</strong> {ride.destination.address}
                          </p>
                        </div>

                        <div className="text-left sm:text-right sm:shrink-0 flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200">
                          <div>
                            <div className="font-heading font-black text-slate-950 text-lg">
                              {formatBRL(ride.price)}
                            </div>
                            <span className="text-xs text-emerald-700 block font-extrabold">
                              Condutor (85%): {formatBRL(dEarns)}
                            </span>
                            <span className="text-[11px] text-amber-700 block font-bold">
                              Taxa Race (15%): {formatBRL(pFee)}
                            </span>
                          </div>

                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 group-hover:bg-[#ff6a00] text-white font-heading font-black text-xs transition-colors">
                            <span>Ver corrida</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB 4: PERFORMANCE REPORTS & DATA ANALYSIS */}
      {effectiveTab === 'reports' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-md space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h3 className="font-heading font-black text-slate-950 text-xl flex items-center gap-2.5">
                <BarChart3 className="w-6 h-6 text-amber-600" />
                <span>Relatórios Detalhados e Análise de Desempenho</span>
              </h3>
              <p className="text-sm text-slate-600 font-medium mt-0.5">
                Métricas operacionais consolidadas para tomada de decisão
              </p>
            </div>
            <button
              onClick={exportReportCSV}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm px-5 py-2.5 rounded-xl transition-all cursor-pointer flex items-center gap-2 shadow"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Baixar CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200 space-y-2">
              <span className="text-xs text-slate-500 uppercase font-black block">Tarifas Praticadas</span>
              <p className="text-slate-900 text-sm font-bold">Econômica: R$ 2,50 / km</p>
              <p className="text-slate-900 text-sm font-bold">Confort: R$ 3,50 / km</p>
              <p className="text-slate-900 text-sm font-bold">Moto Entrega Flash: R$ 2,00 / km</p>
            </div>

            <div className="bg-purple-50 p-5 rounded-2xl border border-purple-200 space-y-2">
              <span className="text-xs text-purple-900 uppercase font-black block">Regras Oficiais de Liberação do Modelo Confort</span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm text-purple-950 font-medium pt-1">
                <div className="bg-white p-3 rounded-xl border border-purple-200">
                  <strong className="block text-slate-900">Etios Sedan, Voyage, Prisma, Logan, Cobalt:</strong>
                  <span className="font-bold text-purple-800">Ano de fabricação a partir de 2019</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-purple-200">
                  <strong className="block text-slate-900">Argo e Polo:</strong>
                  <span className="font-bold text-purple-800">Ano de fabricação a partir de 2023</span>
                </div>
                <div className="bg-white p-3 rounded-xl border border-purple-200">
                  <strong className="block text-slate-900">Demais modelos (SUV, CR-V, Sedã):</strong>
                  <span className="font-bold text-purple-800">Ano de fabricação a partir de 2018</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: REVIEWS & RECLAMAÇÕES (O QUE DEU ERRADO?) */}
      {effectiveTab === 'reviews' && (
        <div className="space-y-6 animate-fade-in">
          {/* Header & Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-black">
                <Star className="w-6 h-6 fill-amber-500 text-amber-500" />
              </div>
              <div>
                <span className="text-xs text-slate-500 font-bold uppercase block">Média da Frota</span>
                <span className="font-heading font-black text-2xl text-slate-900">
                  {avgFleetRating}{' '}
                  <span className="text-amber-500 text-lg">★</span>
                </span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-black">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs text-slate-500 font-bold uppercase block">Total de Avaliações</span>
                <span className="font-heading font-black text-2xl text-slate-900">
                  {reviewsList.length}
                </span>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black ${
                criticalIssues.length > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
              }`}>
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs text-slate-500 font-bold uppercase block">Reclamações Críticas (1-2★)</span>
                <span className={`font-heading font-black text-2xl ${
                  criticalIssues.length > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}>
                  {criticalIssues.length} {criticalIssues.length === 1 ? 'caso' : 'casos'}
                </span>
              </div>
            </div>
          </div>

          {/* Destaque para Reclamações 1 e 2 estrelas: "O que deu errado?" */}
          <div className="bg-white border-2 border-rose-300 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-rose-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-600 text-white flex items-center justify-center font-black shadow-sm">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                    Reclamações Críticas &bull; "O que deu errado?" (1 e 2 Estrelas)
                  </h3>
                  <p className="text-xs text-slate-600 font-medium">
                    Relatórios enviados pelos passageiros para auditoria imediata da administração RACE
                  </p>
                </div>
              </div>
              <span className="px-3 py-1 bg-rose-100 text-rose-800 text-xs font-bold rounded-full border border-rose-200">
                {criticalIssues.length} pendência(s) de atenção
              </span>
            </div>

            {criticalIssues.length === 0 ? (
              <div className="p-6 text-center bg-emerald-50 rounded-2xl border border-emerald-200">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
                <p className="font-heading font-black text-emerald-950 text-sm">
                  Nenhuma reclamação crítica pendente!
                </p>
                <p className="text-xs text-emerald-700 mt-1">
                  Todos os passageiros avaliaram os condutores com 3 ou mais estrelas.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {criticalIssues.map((issue) => (
                  <div
                    key={issue.id}
                    className="p-4 sm:p-5 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-rose-200 text-rose-800 font-bold flex items-center justify-center text-sm border border-rose-300">
                          {issue.passengerName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-heading font-black text-slate-950 text-sm">
                              {issue.passengerName}
                            </span>
                            <span className="text-xs text-slate-500 font-medium">avaliou</span>
                            <span className="font-bold text-slate-900 text-sm">
                              {issue.driverName}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 font-mono">
                            {issue.driverVehicle} &bull; {new Date(issue.createdAt).toLocaleDateString('pt-BR')} às {new Date(issue.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 bg-rose-600 text-white px-3 py-1 rounded-xl text-xs font-black shadow-xs self-start sm:self-auto">
                        <span>{issue.rating}</span>
                        <Star className="w-3.5 h-3.5 fill-white" />
                      </div>
                    </div>

                    {/* Comentário geral do passageiro */}
                    {issue.comment && (
                      <div className="text-xs text-slate-700 bg-white p-3 rounded-xl border border-rose-200/80">
                        <strong className="text-slate-900 block mb-0.5">Comentário do passageiro:</strong>
                        &ldquo;{issue.comment}&rdquo;
                      </div>
                    )}

                    {/* Campo obrigatório de incidente: O que deu errado? */}
                    <div className="text-xs text-rose-950 bg-rose-100/90 p-3.5 rounded-xl border-2 border-rose-300 space-y-1">
                      <div className="flex items-center gap-1.5 font-heading font-black text-rose-900 text-xs">
                        <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                        <span>Relatório: O que deu errado?</span>
                      </div>
                      <p className="font-bold leading-relaxed">
                        {issue.issueComment || 'O passageiro não detalhou o incidente, mas atribuiu nota baixa.'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Todas as Avaliações com Filtro */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                  Histórico de Todas as Avaliações ({reviewsList.length})
                </h3>
                <p className="text-xs text-slate-600 font-medium">
                  Feed completo com notas, elogios, comentários e tags de feedback
                </p>
              </div>

              {/* Filtros por estrelas */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setReviewFilterStars('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    reviewFilterStars === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Todas ({reviewsList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReviewFilterStars('issues')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    reviewFilterStars === 'issues'
                      ? 'bg-rose-600 text-white'
                      : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                  }`}
                >
                  Alertas (1-2★) ({criticalIssues.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReviewFilterStars('5')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    reviewFilterStars === '5'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  5★ ({reviewsList.filter((r) => r.rating === 5).length})
                </button>
                <button
                  type="button"
                  onClick={() => setReviewFilterStars('4')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    reviewFilterStars === '4'
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  4★ ({reviewsList.filter((r) => r.rating === 4).length})
                </button>
              </div>
            </div>

            {/* Lista Filtrada */}
            {(() => {
              const displayed = reviewsList.filter((r) => {
                if (reviewFilterStars === 'issues') return r.rating <= 2;
                if (reviewFilterStars === '5') return r.rating === 5;
                if (reviewFilterStars === '4') return r.rating === 4;
                if (reviewFilterStars === '3') return r.rating === 3;
                return true;
              });

              if (displayed.length === 0) {
                return (
                  <p className="text-center text-slate-500 text-xs py-8 font-medium">
                    Nenhuma avaliação encontrada para o filtro selecionado.
                  </p>
                );
              }

              return (
                <div className="divide-y divide-slate-100">
                  {displayed.map((r) => (
                    <div key={r.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-slate-900 text-white font-bold flex items-center justify-center text-xs">
                            {r.passengerName.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <span className="font-heading font-black text-xs text-slate-900 block">
                              {r.passengerName}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              Motorista: <strong>{r.driverName}</strong> ({r.driverVehicle})
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`w-3.5 h-3.5 ${
                                  star <= r.rating
                                    ? 'text-amber-500 fill-amber-500'
                                    : 'text-slate-300'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] text-slate-400 font-mono">
                            {new Date(r.createdAt).toLocaleDateString('pt-BR')}
                          </span>
                        </div>
                      </div>

                      {r.comment && (
                        <p className="text-xs text-slate-700 pl-10 font-medium">
                          &ldquo;{r.comment}&rdquo;
                        </p>
                      )}

                      {r.issueComment && (
                        <div className="ml-10 text-[11px] text-rose-800 bg-rose-50 p-2 rounded-lg border border-rose-200">
                          <strong>O que deu errado:</strong> {r.issueComment}
                        </div>
                      )}

                      {r.tags && r.tags.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pl-10 pt-0.5">
                          {r.tags.map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-medium"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB: INDICAÇÕES & BÔNUS (MEUS BENEFICIADOS DO ADM + VISÃO R$50 LARANJA & R$10 AZUL) */}
      {effectiveTab === 'referrals' && (
        <div className="space-y-6 animate-fade-in">
          {/* BLOCO DO PRÓPRIO ADM: CÓDIGO + COMPARTILHAR + MEUS BENEFICIADOS / MINHAS INDICAÇÕES */}
          <div className="bg-gradient-to-br from-orange-600 via-orange-500 to-amber-500 text-white rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
            <div className="space-y-1.5">
              <span className="text-[11px] font-black uppercase tracking-widest bg-black/25 px-3 py-1 rounded-full inline-block">
                Indicar e Ganhar (ADM) &bull; Seu código: {admReferralCode}
              </span>
              <h3 className="font-heading font-black text-xl sm:text-2xl flex items-center gap-2">
                <Gift className="w-6 h-6" />
                <span>Seu código: {admReferralCode}</span>
              </h3>
              <p className="text-xs sm:text-sm font-black text-yellow-200 pt-1">
                {RACE_BENEFITS_TITLE}
              </p>
              <div className="space-y-1 text-xs sm:text-sm font-semibold text-amber-50 leading-snug">
                {RACE_BENEFITS_LINES.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </div>

            <PersonalReferralShareBox
              code={admReferralCode}
              role="admin"
            />
          </div>

          <MyReferralsControlSection
            referrals={admOwnMergedReferrals}
            bonusPayments={admOwnBonusPayments}
            creditBalance={Number(currentUser?.creditBalance || 0)}
            isLoading={isLoadingUsers}
            onRefresh={fetchSupabaseUsuarios}
            titleSubtitle={`Somente indicações confirmadas vinculadas ao código ${admReferralCode} (motoristas pendentes só aparecem aqui após aprovação).`}
          />

          {/* SEÇÃO 1 (LARANJA): R$50 MOTORISTA / MOTOBOY ENTREGAS */}
          <div className="bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 text-white rounded-3xl p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-heading font-black text-xl sm:text-2xl flex items-center gap-2">
                <Gift className="w-6 h-6" />
                <span>Indicação R$50 &bull; TODO MUNDO GANHA</span>
              </h3>
              <p className="text-xs sm:text-sm text-amber-50 font-medium">
                VOCÊ ganha R$ 50,00 por Motorista ou Motoboy Entregas ao completar 10 corridas (e ELE ganha R$ 20,00 de bônus)!
              </p>
            </div>
            <button
              type="button"
              onClick={fetchSupabaseUsuarios}
              className="px-4 py-2.5 rounded-xl bg-black/25 hover:bg-black/40 border border-white/30 text-white text-xs font-heading font-black flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Atualizar Dados</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
              <span className="text-xs font-bold uppercase text-slate-500 block">Indicados Cadastrados</span>
              <span className="text-3xl font-heading font-black text-slate-950">{driverReferralsAdmin.length}</span>
            </div>
            <div className="bg-white border border-emerald-200 rounded-2xl p-5 shadow-xs">
              <span className="text-xs font-bold uppercase text-emerald-700 block">Bônus Pagos (R$50)</span>
              <span className="text-3xl font-heading font-black text-emerald-700">{driverBonusesAdmin.length}</span>
            </div>
            <div className="bg-white border border-orange-200 rounded-2xl p-5 shadow-xs">
              <span className="text-xs font-bold uppercase text-orange-700 block">Total em Bônus Creditados</span>
              <span className="text-3xl font-heading font-black text-[#ff6a00]">
                {formatBRL(driverBonusesAdmin.reduce((acc, p) => acc + Number(p.valor || REFERRAL_BONUS_AMOUNT), 0))}
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
            <h4 className="font-heading font-black text-slate-950 text-base">
              Indicações Registradas ({driverReferralsAdmin.length})
            </h4>
            {driverReferralsAdmin.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhuma indicação de Motorista OU Motoboy registrada ainda em public.usuarios.
              </p>
            ) : (
              <div className="space-y-3">
                {driverReferralsAdmin.map((item) => {
                  const itemBonus = getReferralBonusAmountForTarget(item.tipo, item.categoria);
                  const itemRoleLabel = getReferralRoleDisplayLabel(item.tipo, item.categoria);
                  return (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-heading font-black text-slate-950 text-sm">{item.nome}</span>
                          <span className="text-[11px] font-mono bg-white border border-slate-300 px-2 py-0.5 rounded text-slate-700 font-bold">
                            {itemRoleLabel}
                          </span>
                          <span className="text-[11px] font-mono bg-slate-900 text-white px-2 py-0.5 rounded font-black">
                            R${itemBonus}
                          </span>
                          {item.bonusPaid ? (
                            <span className="text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">
                              ✓ Bônus R${itemBonus} Creditado
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full">
                              Progresso: {item.ridesCount}/{REFERRAL_REQUIRED_RIDES} corridas
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">
                          E-mail: <strong>{item.email}</strong> &bull; Indicado por WhatsApp/Código: <strong className="font-mono text-[#ff6a00]">{item.indicadoPor}</strong>
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
            <h4 className="font-heading font-black text-slate-950 text-base">
              Histórico de Bônus Pago (tipo = bonus_indicacao)
            </h4>
            {driverBonusesAdmin.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhum bônus de indicação R$50 criado em public.pagamentos ainda.
              </p>
            ) : (
              <div className="space-y-2.5">
                {driverBonusesAdmin.map((bonus, idx) => {
                  const meta = parseReferralBonusMeta(bonus.comprovante_url, bonus.chave_pix, bonus.valor);
                  const resolvedBonusVal = Number(bonus.valor || meta.bonusAmount || REFERRAL_BONUS_AMOUNT);
                  return (
                    <div
                      key={bonus.id || `adm-bonus-${idx}`}
                      className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-black text-emerald-950">
                          Indicador: {bonus.nome_motorista || bonus.email_motorista}
                        </p>
                        <p className="text-xs text-emerald-800 font-medium">
                          {formatReferralBonusMessage(meta.indicatedName)}
                        </p>
                      </div>
                      <span className="font-mono font-black text-emerald-700 text-base shrink-0">
                        +{formatBRL(resolvedBonusVal)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SEÇÃO 2 (AZUL): R$10 PASSAGEIRO INDICA PASSAGEIRO */}
          <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-sky-500 text-white rounded-3xl p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-heading font-black text-xl sm:text-2xl flex items-center gap-2">
                <Gift className="w-6 h-6" />
                <span>Promoção Indicação R$10 - Passageiro Indica Passageiro</span>
              </h3>
              <p className="text-xs sm:text-sm text-blue-50 font-medium">
                Acompanhe suas indicações de passageiros e seus créditos de R$10 gerados automaticamente ao completar a 1ª corrida do indicado.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchSupabaseUsuarios}
              className="px-4 py-2.5 rounded-xl bg-black/25 hover:bg-black/40 border border-white/30 text-white text-xs font-heading font-black flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Atualizar Dados</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-blue-200 rounded-2xl p-5 shadow-xs">
              <span className="text-xs font-bold uppercase text-blue-800 block">
                PASSAGEIROS INDICADOS CADASTRADOS
              </span>
              <span className="text-3xl font-heading font-black text-slate-950">
                {passengerReferralsAdmin.length}
              </span>
            </div>
            <div className="bg-white border border-emerald-200 rounded-2xl p-5 shadow-xs">
              <span className="text-xs font-bold uppercase text-emerald-700 block">
                CRÉDITOS LIBERADOS (R$10)
              </span>
              <span className="text-3xl font-heading font-black text-emerald-700">
                {creditedPassengerCount}
              </span>
            </div>
            <div className="bg-white border border-sky-200 rounded-2xl p-5 shadow-xs">
              <span className="text-xs font-bold uppercase text-blue-700 block">
                TOTAL EM CRÉDITOS DE PASSAGEIRO
              </span>
              <span className="text-3xl font-heading font-black text-blue-600">
                {formatBRL(totalPassengerCreditsBRL)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-blue-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
            <h4 className="font-heading font-black text-slate-950 text-base">
              Indicações de Passageiros ({passengerReferralsAdmin.length})
            </h4>
            {passengerReferralEntries.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhuma indicação de passageiro registrada ainda em public.usuarios.
              </p>
            ) : (
              <div className="space-y-3">
                {passengerReferralEntries.map(({ item, completedRides, status }) => (
                  <div
                    key={item.id || item.email}
                    className="p-4 rounded-2xl border border-blue-200 bg-blue-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-heading font-black text-slate-950 text-sm">{item.nome}</span>
                        <span className="text-[11px] font-mono bg-white border border-blue-200 px-2 py-0.5 rounded text-blue-900 font-bold">
                          Progresso: {completedRides}/{PASSENGER_REFERRAL_REQUIRED_RIDES} corrida
                        </span>
                        <span className="text-[11px] font-mono bg-blue-100 border border-blue-300 px-2 py-0.5 rounded text-blue-900 font-black">
                          Valor: R$10
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        E-mail: <strong>{item.email}</strong> &bull; Indicado por WhatsApp/Código:{' '}
                        <strong className="font-mono text-blue-700">{item.indicadoPor}</strong>
                      </p>
                    </div>
                    <div className="shrink-0">
                      {status === 'waiting' && (
                        <span className="inline-flex items-center text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300 px-3 py-1 rounded-full">
                          ⏳ Aguardando 1ª corrida
                        </span>
                      )}
                      {status === 'released' && (
                        <span className="inline-flex items-center text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 px-3 py-1 rounded-full">
                          ✅ Crédito Liberado
                        </span>
                      )}
                      {status === 'used' && (
                        <span className="inline-flex items-center text-[11px] font-black bg-slate-200 text-slate-800 border border-slate-300 px-3 py-1 rounded-full">
                          💳 Crédito Usado
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {passengerBonusesAdmin.length > 0 && (
            <div className="bg-white border border-blue-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
              <h4 className="font-heading font-black text-slate-950 text-base">
                Histórico de Créditos R$10 Liberados (Passageiro)
              </h4>
              <div className="space-y-2.5">
                {passengerBonusesAdmin.map((bonus, idx) => {
                  const meta = parseReferralBonusMeta(bonus.comprovante_url, bonus.chave_pix, bonus.valor);
                  return (
                    <div
                      key={bonus.id || `adm-pass-bonus-${idx}`}
                      className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-xs font-black text-blue-950">
                          Indicador: {bonus.nome_motorista || bonus.email_motorista}
                        </p>
                        <p className="text-xs text-blue-800 font-medium">
                          {formatPassengerReferralBonusMessage(meta.indicatedName)}
                        </p>
                      </div>
                      <span className="font-mono font-black text-blue-700 text-base shrink-0">
                        +{formatBRL(Number(bonus.valor || PASSENGER_REFERRAL_BONUS_AMOUNT))}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CONTROLE GERAL DOS BENEFICIADOS (CONSOLIDADO DENTRO DE MOTORISTAS > ATIVADOS — SEM MOTORISTAS PENDENTES) */}
      {(effectiveTab === 'beneficiaries' || (isMotoristasTab && motoristasSubTab === 'ativados')) && (() => {
        const filteredRows = allBeneficiaryRowsWithUsage.filter((row) => {
          const nameFilter = beneficiaryFilterName.trim().toLowerCase();
          if (nameFilter) {
            const matchIndicated = row.item.nome.toLowerCase().includes(nameFilter);
            const matchReferrer = row.referrerName.toLowerCase().includes(nameFilter);
            const matchEmail = row.item.email.toLowerCase().includes(nameFilter);
            if (!matchIndicated && !matchReferrer && !matchEmail) return false;
          }
          const codeFilter = beneficiaryFilterCode.trim().toLowerCase();
          if (codeFilter) {
            const c1 = row.referrerCode.toLowerCase();
            const c2 = String(row.item.indicadoPor || '').toLowerCase();
            if (!c1.includes(codeFilter) && !c2.includes(codeFilter)) return false;
          }
          if (beneficiaryFilterStatus !== 'all' && row.rowStatus !== beneficiaryFilterStatus) {
            return false;
          }
          if (beneficiaryFilterDate) {
            const targetDate = beneficiaryFilterDate;
            const dCreated = row.item.createdAt ? row.item.createdAt.slice(0, 10) : '';
            const dPaid = row.paidAtIso ? row.paidAtIso.slice(0, 10) : '';
            if (dCreated !== targetDate && dPaid !== targetDate) return false;
          }
          return true;
        });

        const totalBeneficiariesCount = allBeneficiaryRowsWithUsage.length;
        const paidRows = allBeneficiaryRowsWithUsage.filter(
          (r) => r.rowStatus === 'pago' || r.rowStatus === 'used'
        );
        const pendingRows = allBeneficiaryRowsWithUsage.filter(
          (r) => r.rowStatus === 'waiting' || r.rowStatus === 'liberado'
        );
        const totalPaidBRL = paidRows.reduce((acc, r) => acc + r.bonusAmount, 0);
        const totalPendingBRL = pendingRows.reduce((acc, r) => acc + r.bonusAmount, 0);

        return (
          <div className="space-y-6 animate-fade-in">
            {/* Cabeçalho */}
            <div className="bg-gradient-to-r from-slate-950 via-blue-950 to-slate-900 text-white rounded-3xl p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-blue-500/40">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-400/40 px-3 py-0.5 rounded-full">
                  SEM LIMITE DE INDICAÇÃO &bull; TRAVA ANTI-DUPLICIDADE ATIVA
                </span>
                <h3 className="font-heading font-black text-xl sm:text-2xl flex items-center gap-2">
                  <Users className="w-6 h-6 text-sky-400" />
                  <span>Controle Geral dos Beneficiados (Todos os Usuários)</span>
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 font-medium">
                  Audite todas as indicações R$50 (Motorista e Motoboy Entregas) e R$10 (Passageiro). 1 indicado = 1 bônus só; ao marcar como Pago grava data e trava.
                </p>
              </div>
              <button
                type="button"
                onClick={fetchSupabaseUsuarios}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-heading font-black flex items-center gap-1.5 cursor-pointer shrink-0 shadow"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Atualizar Tudo</span>
              </button>
            </div>

            {/* Totais Gerais */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
                <span className="text-xs font-bold uppercase text-slate-500 block">
                  Total beneficiados
                </span>
                <span className="text-3xl font-heading font-black text-slate-950">
                  {totalBeneficiariesCount}
                </span>
                <span className="text-xs text-slate-500 block mt-0.5">
                  R$50: {allBeneficiaryRowsWithUsage.filter((r) => !r.isPass).length} &bull; R$10: {allBeneficiaryRowsWithUsage.filter((r) => r.isPass).length}
                </span>
              </div>
              <div className="bg-white border border-emerald-200 rounded-2xl p-5 shadow-xs">
                <span className="text-xs font-bold uppercase text-emerald-700 block">
                  Total pago
                </span>
                <span className="text-3xl font-heading font-black text-emerald-700">
                  {formatBRL(totalPaidBRL)}
                </span>
                <span className="text-xs text-emerald-700 block mt-0.5">
                  {paidRows.length} beneficiado(s) pago(s)/usado(s)
                </span>
              </div>
              <div className="bg-white border border-amber-200 rounded-2xl p-5 shadow-xs">
                <span className="text-xs font-bold uppercase text-amber-700 block">
                  Total pendente
                </span>
                <span className="text-3xl font-heading font-black text-[#ff6a00]">
                  {formatBRL(totalPendingBRL)}
                </span>
                <span className="text-xs text-amber-700 block mt-0.5">
                  {pendingRows.length} aguardando meta ou pagamento sexta
                </span>
              </div>
            </div>

            {/* Filtros */}
            <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h4 className="font-heading font-black text-slate-950 text-sm flex items-center gap-2">
                  <Filter className="w-4 h-4 text-blue-600" />
                  <span>Filtros por Nome, Código, Status e Data</span>
                </h4>
                {(beneficiaryFilterName || beneficiaryFilterCode || beneficiaryFilterStatus !== 'all' || beneficiaryFilterDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBeneficiaryFilterName('');
                      setBeneficiaryFilterCode('');
                      setBeneficiaryFilterStatus('all');
                      setBeneficiaryFilterDate('');
                    }}
                    className="text-xs font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                    Filtrar por Nome
                  </label>
                  <input
                    type="text"
                    value={beneficiaryFilterName}
                    onChange={(e) => setBeneficiaryFilterName(e.target.value)}
                    placeholder="Indicador ou indicado..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                    Filtrar por Código
                  </label>
                  <input
                    type="text"
                    value={beneficiaryFilterCode}
                    onChange={(e) => setBeneficiaryFilterCode(e.target.value)}
                    placeholder="Ex: JOSE492..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-900 uppercase focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                    Filtrar por Status
                  </label>
                  <select
                    value={beneficiaryFilterStatus}
                    onChange={(e) => setBeneficiaryFilterStatus(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 bg-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="all">Todos os Status</option>
                    <option value="waiting">⏳ Aguardando corridas</option>
                    <option value="liberado">✅ Liberado (Pronto p/ pagar)</option>
                    <option value="pago">💸 Pago na sexta (Travado)</option>
                    <option value="used">💳 Crédito Usado</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-slate-500 block mb-1">
                    Filtrar por Data
                  </label>
                  <input
                    type="date"
                    value={beneficiaryFilterDate}
                    onChange={(e) => setBeneficiaryFilterDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono font-bold text-slate-900 bg-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Tabela Geral de Beneficiados */}
            <div className="bg-white border border-slate-200 rounded-3xl shadow-md overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                <h4 className="font-heading font-black text-slate-950 text-base">
                  Beneficiados Encontrados ({filteredRows.length})
                </h4>
                <span className="text-xs font-mono text-slate-500">
                  Trava: 1 indicado = 1 bônus só
                </span>
              </div>

              {filteredRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Nenhum registro encontrado para os filtros selecionados.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-heading font-black uppercase text-slate-700">
                        <th className="py-3 px-4">Quem indicou (nome + código)</th>
                        <th className="py-3 px-4">Quem foi indicado (nome + tipo)</th>
                        <th className="py-3 px-4">Bônus R$10 ou R$50</th>
                        <th className="py-3 px-4">Data</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Marcar como Pago</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredRows.map((row) => {
                        const rowKey = String(row.item.id || row.item.email);
                        const isBusy = markingBonusPaidId === rowKey;
                        const photoSrc = row.item.foto ? withPhotoCacheBuster(row.item.foto) : '';
                        const createdDateText = row.item.createdAt
                          ? new Date(row.item.createdAt).toLocaleDateString('pt-BR')
                          : '-';
                        const paidDateText = row.paidAtIso
                          ? new Date(row.paidAtIso).toLocaleDateString('pt-BR')
                          : '';

                        return (
                          <tr key={rowKey} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3.5 px-4 align-middle">
                              <p className="font-heading font-black text-slate-950 text-xs sm:text-sm">
                                {row.referrerName}
                              </p>
                              <span className="inline-block mt-0.5 font-mono text-[11px] font-bold bg-orange-50 text-orange-800 border border-orange-200 px-2 py-0.5 rounded">
                                {row.referrerCode || row.item.indicadoPor}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 align-middle">
                              <div className="flex items-center gap-2.5">
                                <div className="w-9 h-9 rounded-full border border-slate-300 bg-zinc-900 overflow-hidden flex items-center justify-center shrink-0">
                                  {photoSrc ? (
                                    <img
                                      src={photoSrc}
                                      alt={row.item.nome}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <span className="font-heading font-black text-xs text-white">
                                      {(row.item.nome || 'I').charAt(0).toUpperCase()}
                                    </span>
                                  )}
                                </div>
                                <div>
                                  <p className="font-heading font-black text-slate-950 text-xs sm:text-sm">
                                    {row.item.nome}
                                  </p>
                                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                    <span
                                      className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                                        row.isPass
                                          ? 'bg-blue-100 text-blue-900 border-blue-300'
                                          : 'bg-orange-100 text-orange-900 border-orange-300'
                                      }`}
                                    >
                                      {row.roleLabel}
                                    </span>
                                    <span className="text-[11px] font-mono text-slate-500">
                                      {row.ridesCount}/{row.requiredRides} corridas
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3.5 px-4 align-middle">
                              <span
                                className={`inline-flex items-center font-mono font-black text-xs px-2.5 py-1 rounded-full border ${
                                  row.isPass
                                    ? 'bg-blue-50 text-blue-800 border-blue-300'
                                    : 'bg-orange-50 text-orange-800 border-orange-300'
                                }`}
                              >
                                {row.isPass ? 'R$10 crédito' : `R$${row.bonusAmount} PIX`}
                              </span>
                            </td>

                            <td className="py-3.5 px-4 align-middle font-mono text-xs text-slate-700">
                              <div>Cad: {createdDateText}</div>
                              {paidDateText && (
                                <div className="text-emerald-700 font-black mt-0.5">
                                  Pago: {paidDateText}
                                </div>
                              )}
                            </td>

                            <td className="py-3.5 px-4 align-middle">
                              {row.rowStatus === 'waiting' && (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                                  {row.isPass ? '⏳ Aguardando 1ª corrida' : '⏳ Aguardando'}
                                </span>
                              )}
                              {row.rowStatus === 'liberado' && (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-black">
                                  {row.isPass ? '✅ Crédito Liberado' : '✅ Liberado'}
                                </span>
                              )}
                              {row.rowStatus === 'pago' && (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-600 text-white border border-emerald-500 text-[11px] font-black">
                                  💸 Pago na sexta
                                </span>
                              )}
                              {row.rowStatus === 'used' && (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-200 text-slate-800 border border-slate-300 text-[11px] font-black">
                                  💳 Crédito Usado
                                </span>
                              )}
                            </td>

                            <td className="py-3.5 px-4 align-middle text-right">
                              {row.isPaidLocked ? (
                                <button
                                  type="button"
                                  disabled
                                  className="px-3 py-1.5 rounded-xl bg-slate-200 text-slate-700 border border-slate-300 font-heading font-black text-[11px] inline-flex items-center gap-1 cursor-not-allowed"
                                  title="1 indicado = 1 bônus só. Já pago e travado."
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>Pago ({paidDateText || 'Travado'})</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy || !row.isLiberado}
                                  onClick={() => handleMarkBeneficiaryAsPaid(row)}
                                  className={`px-3.5 py-2 rounded-xl font-heading font-black text-xs inline-flex items-center gap-1.5 transition-all ${
                                    row.isLiberado
                                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow cursor-pointer active:scale-95'
                                      : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                  }`}
                                  title={
                                    row.isLiberado
                                      ? 'Marcar bônus como pago e travar pagamento duplicado'
                                      : `Aguardando completar ${row.requiredRides} ${row.requiredRides === 1 ? 'corrida' : 'corridas'}`
                                  }
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  )}
                                  <span>Marcar como Pago</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB: NUVEM SUPABASE */}
      {effectiveTab === 'supabase' && (
        <div className="space-y-6 animate-fade-in">
          {/* Top Banner de Conexão */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-950 to-black text-white p-6 rounded-3xl border border-zinc-800 shadow-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 flex items-center justify-center font-black">
                  <Cloud className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-xl text-white flex items-center gap-2">
                    <span>Nuvem Supabase Conectada</span>
                    <span className="text-[11px] bg-emerald-900/80 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 rounded-full font-mono">
                      LIVE
                    </span>
                  </h3>
                  <p className="text-xs text-zinc-400 font-medium">
                    Persistência em nuvem oficial para substituir o armazenamento local mantendo isolamento de dados
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={isTestingSupabase}
                  onClick={async () => {
                    setIsTestingSupabase(true);
                    try {
                      const health = await testSupabaseConnection();
                      setSupabaseHealth(health);
                      showToast(health.details);
                    } finally {
                      setIsTestingSupabase(false);
                    }
                  }}
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-heading font-black transition-all cursor-pointer flex items-center gap-2 shadow-sm active:scale-95 disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingSupabase ? 'animate-spin' : ''}`} />
                  <span>{isTestingSupabase ? 'Testando...' : 'Testar Conexão'}</span>
                </button>

                <button
                  type="button"
                  disabled={isSyncingSupabase}
                  onClick={async () => {
                    setIsSyncingSupabase(true);
                    let count = 0;
                    try {
                      for (const d of drivers) {
                        if (
                          isPrimaryAdmEmail(d.email) ||
                          String(d.vehiclePlate || '').trim().toUpperCase() === 'ADM-2026'
                        ) {
                          continue;
                        }
                        await saveUsuarioSupabase({
                          nome: d.name,
                          email: d.email,
                          celular: d.phone,
                          whatsapp: d.phone,
                          login: d.email.split('@')[0],
                          senha: '',
                          tipo: d.category === 'economica' ? 'motorista_economico' : d.category === 'confort' ? 'motorista_confort' : 'motoboy_entregas',
                          categoria: d.category,
                          placa: d.vehiclePlate,
                          modelo: d.vehicleModel,
                          ano: d.vehicleYear,
                          cnh: d.cnh,
                          foto: d.avatar,
                          rating: d.rating,
                          saldo: d.walletBalance || 0,
                        });
                        count++;
                      }
                      for (const p of passengers) {
                        if (isAppUserAdmin(p) || isPrimaryAdmEmail(p.email)) {
                          continue;
                        }
                        await saveUsuarioSupabase({
                          nome: p.name,
                          email: p.email,
                          celular: p.phone,
                          whatsapp: p.whatsapp || p.phone,
                          login: p.login || p.email.split('@')[0],
                          senha: '',
                          tipo: 'passenger',
                          foto: p.avatar,
                          rating: p.rating || 0,
                        });
                        count++;
                      }
                      showToast(`Sincronização concluída! ${count} cadastros enviados para a nuvem Supabase.`);
                    } catch (err: any) {
                      showToast(`Erro na sincronização: ${err?.message || 'Tente novamente'}`);
                    } finally {
                      setIsSyncingSupabase(false);
                    }
                  }}
                  className="px-4 py-2.5 bg-[#ff6a00] hover:bg-[#e05e00] text-white rounded-xl text-xs font-heading font-black transition-all cursor-pointer flex items-center gap-2 shadow-sm active:scale-95 disabled:opacity-50"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>{isSyncingSupabase ? 'Enviando...' : 'Sincronizar Cadastros'}</span>
                </button>
              </div>
            </div>

            {/* Credenciais e Detalhes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-zinc-800">
              <div className="bg-zinc-900/80 p-3 rounded-xl border border-zinc-800 space-y-1">
                <span className="text-zinc-400 font-mono text-[11px] uppercase block">Project URL (Supabase)</span>
                <span className="text-emerald-400 font-mono font-bold select-all break-all block">{SUPABASE_URL}</span>
              </div>
              <div className="bg-zinc-900/80 p-3 rounded-xl border border-zinc-800 space-y-1">
                <span className="text-zinc-400 font-mono text-[11px] uppercase block">Publishable Anon Key</span>
                <span className="text-[#ff6a00] font-mono font-bold select-all break-all block">{SUPABASE_ANON_KEY}</span>
              </div>
            </div>

            {supabaseHealth && (
              <div className={`p-3.5 rounded-xl border text-xs ${
                supabaseHealth.connected ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200' : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
              }`}>
                <strong>Status do Teste:</strong> {supabaseHealth.details}
              </div>
            )}
          </div>

          {/* 3 Tabelas Oficiais Criadas no Supabase */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Tabela 1: usuarios */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-black">
                  <Users className="w-5 h-5" />
                </div>
                <span className="text-[11px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-mono font-bold">
                  public.usuarios
                </span>
              </div>
              <h4 className="font-heading font-black text-slate-900 text-base">Tabela de Usuários</h4>
              <p className="text-xs text-slate-600 font-medium leading-relaxed">
                Armazena motoristas, motoboys, passageiros e login administrativo.
              </p>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] font-mono text-slate-700 space-y-0.5">
                <p>• id (chave primária)</p>
                <p>• nome, email, celular, whatsapp</p>
                <p>• login (somente identificador; senha no Supabase Auth)</p>
                <p>• tipo, categoria</p>
                <p>• placa, modelo, ano, cnh (mascarada), foto</p>
                <p>• rating, saldo, divida</p>
              </div>
            </div>

            {/* Tabela 2: corridas */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-black">
                  <Car className="w-5 h-5" />
                </div>
                <span className="text-[11px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full font-mono font-bold">
                  public.corridas
                </span>
              </div>
              <h4 className="font-heading font-black text-slate-900 text-base">Tabela de Corridas</h4>
              <p className="text-xs text-slate-600 font-medium leading-relaxed">
                Histórico em tempo real de cada corrida realizada com isolamento estrito de acesso.
              </p>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] font-mono text-slate-700 space-y-0.5">
                <p>• id (chave primária)</p>
                <p>• id_passageiro, email_passageiro</p>
                <p>• id_motorista, email_motorista</p>
                <p>• origem (JSONB), destino (JSONB)</p>
                <p>• valor, status, data</p>
                <p>• rating_dado, comentario</p>
              </div>
            </div>

            {/* Tabela 3: pagamentos */}
            <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-black">
                  <Wallet className="w-5 h-5" />
                </div>
                <span className="text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-mono font-bold">
                  public.pagamentos
                </span>
              </div>
              <h4 className="font-heading font-black text-slate-900 text-base">Tabela de Pagamentos</h4>
              <p className="text-xs text-slate-600 font-medium leading-relaxed">
                Registro de corridas pagas no app e saques de condutores (85% repasse / 15% Race).
              </p>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] font-mono text-slate-700 space-y-0.5">
                <p>• id (chave primária)</p>
                <p>• id_motorista, nome_motorista</p>
                <p>• valor (tarifa da corrida ou saque)</p>
                <p>• status (pending, approved, completed)</p>
                <p>• chave_pix do condutor para repasse</p>
                <p>• data, comprovante_url</p>
              </div>
            </div>
          </div>

          {/* Regras de Isolamento de Dados, Segurança & Backup */}
          <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h4 className="font-heading font-black text-slate-950 text-base flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <span>Segurança RLS, Proteção de Chaves & Backup Diário</span>
              </h4>
              <button
                type="button"
                onClick={exportSafeBackupJSON}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-heading font-black transition-all cursor-pointer flex items-center gap-2 shrink-0 active:scale-95"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                <span>Exportar Backup JSON (Seguro)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700">
              <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200">
                <strong className="text-emerald-950 block mb-1">Passageiro (RLS Ativo):</strong>
                Vê exclusivamente suas próprias corridas solicitadas e histórico de rotas.
              </div>
              <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200">
                <strong className="text-amber-950 block mb-1">Motorista / Motoboy (RLS Ativo):</strong>
                Vê corridas disponíveis da sua categoria e suas próprias corridas aceitas.
              </div>
              <div className="p-3.5 bg-purple-50 rounded-2xl border border-purple-200">
                <strong className="text-purple-950 block mb-1">Admin Geral (role = 'admin'):</strong>
                Acesso total via RLS ativo nas 5 tabelas (<code className="font-mono">usuarios</code>, <code className="font-mono">corridas</code>, <code className="font-mono">motoristas</code>, <code className="font-mono">pagamentos</code>, <code className="font-mono">avaliacoes</code>), autenticação Supabase Auth e CPF/CNH mascarados.
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
                <strong className="text-slate-900 block">Chave Asaas Protegida no Backend:</strong>
                <p className="text-slate-600 leading-relaxed">
                  Nenhuma chave secreta fica no código do navegador. A variável <code className="font-mono bg-slate-200 px-1 rounded">ASAAS_API_KEY</code> é lida exclusivamente no servidor (<code className="font-mono bg-slate-200 px-1 rounded">/api/asaas</code> ou Edge Function <code className="font-mono bg-slate-200 px-1 rounded">asaas-proxy</code>).
                </p>
              </div>
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
                <strong className="text-slate-900 block">Automated Daily Backups (Supabase):</strong>
                <p className="text-slate-600 leading-relaxed">
                  No painel do Supabase, acesse <strong className="text-slate-800">Settings &rarr; Database &rarr; Backups</strong> para confirmar os backups automáticos diários (Daily Backups) da sua base de produção.
                </p>
              </div>
            </div>
          </div>

          {/* Script SQL para o Supabase SQL Editor */}
          <div className="bg-slate-950 text-white rounded-3xl p-5 sm:p-6 border border-zinc-800 shadow-md space-y-4">
            <div className="bg-rose-950/70 border border-rose-500/70 rounded-2xl p-4 text-xs text-rose-100 space-y-1">
              <strong className="text-white block uppercase tracking-wider">
                Ação obrigatória no Supabase para remover &ldquo;SEM RESTRIÇÕES / RLS desativado&rdquo;:
              </strong>
              <p className="text-rose-200 leading-relaxed">
                1) Clique em <strong>Copiar SQL Completo</strong> &nbsp;&rarr;&nbsp; 2) Abra o <strong>SQL Editor</strong> no seu painel do Supabase &nbsp;&rarr;&nbsp; 3) Cole e clique em <strong>RUN</strong>. Isso apaga políticas permissivas antigas e ativa RLS restrito em <code>usuarios</code>, <code>corridas</code>, <code>pagamentos</code>, <code>motoristas</code> e <code>avaliacoes</code>.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="font-heading font-black text-base text-white flex items-center gap-2">
                  <Database className="w-5 h-5 text-[#ff6a00]" />
                  <span>Script SQL para o Supabase SQL Editor</span>
                </h4>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Execute este código no SQL Editor do seu projeto Supabase para ativar o RLS e corrigir todas as políticas
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
                  setCopiedSQL(true);
                  showToast('Código SQL copiado para a área de transferência!');
                  setTimeout(() => setCopiedSQL(false), 3000);
                }}
                className="px-4 py-2.5 bg-white text-slate-950 hover:bg-slate-100 rounded-xl text-xs font-heading font-black transition-all cursor-pointer flex items-center gap-2 shrink-0 active:scale-95"
              >
                {copiedSQL ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSQL ? 'SQL Copiado!' : 'Copiar SQL Completo'}</span>
              </button>
            </div>

            <pre className="p-4 bg-black/60 rounded-2xl border border-zinc-800 text-[11px] font-mono text-zinc-300 overflow-x-auto max-h-64 leading-relaxed select-all">
              {SUPABASE_SETUP_SQL}
            </pre>
          </div>
        </div>
      )}

      {/* Modal de Prévia de Documento / Comprovante Anexo */}
      {previewProofImage && (
        <div className="fixed inset-0 z-[1400] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 space-y-4 shadow-2xl border border-slate-300 animate-scale-up">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h4 className="font-heading font-black text-slate-950 text-base flex items-center gap-2">
                <FileText className="w-5 h-5 text-emerald-600" />
                <span>{previewDocTitle}</span>
              </h4>
              <button
                type="button"
                onClick={() => setPreviewProofImage(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
                title="Fechar"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-[65vh] overflow-auto overscroll-contain rounded-2xl border border-slate-200 bg-slate-100 p-2 text-center">
              <img
                src={previewProofImage}
                alt="Comprovante"
                className="max-w-full h-auto object-contain rounded-xl mx-auto shadow-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setPreviewProofImage(null)}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-heading font-black py-3 rounded-xl text-xs sm:text-sm transition-all cursor-pointer"
            >
              Fechar Visualização
            </button>
          </div>
        </div>
      )}

      {/* Modal de Confirmação: Remover Todos os Cadastros */}
      {isConfirmRemoveAllModalOpen && (
        <div className="fixed inset-0 z-[1200] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border-2 border-rose-500 animate-scale-up">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div className="text-center space-y-2">
              <h4 className="font-heading font-black text-slate-950 text-lg">
                Remover Todos os Cadastros?
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
                Esta ação irá excluir permanentemente <strong>todos os cadastros</strong> de motoristas e passageiros do sistema. O acesso oficial da administração (<strong className="text-slate-900">admin@race.com.br</strong>) continuará preservado.
              </p>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmRemoveAllModalOpen(false)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (onRemoveAllAccounts) {
                    await onRemoveAllAccounts();
                  }
                  setSupabaseUsers((prev) =>
                    prev.filter(
                      (u) =>
                        String(u.tipo || '').toUpperCase() === 'ADM' ||
                        String(u['e-mail'] || u.email || '').toLowerCase() === 'admin@race.com.br'
                    )
                  );
                  setSupabaseCorridas([]);
                  setSupabasePagamentos([]);
                  setWithdrawalsList([]);
                  setReviewsList([]);
                  setIsConfirmRemoveAllModalOpen(false);
                  showToast('🗑️ Todos os dados e cadastros não-ADM foram zerados no Supabase!');
                }}
                className="flex-1 py-3 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-heading font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95"
              >
                Sim, Zerar e Remover Todos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação: Excluir Cadastro Individual */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-[1200] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border-2 border-red-600 animate-scale-up">
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div className="text-center space-y-2">
              <h4 className="font-heading font-black text-slate-950 text-lg">
                Excluir Cadastro?
              </h4>
              <p className="text-xs sm:text-sm text-slate-700 font-medium leading-relaxed">
                Tem certeza que quer excluir <strong>{deleteConfirmTarget.name}</strong>? Essa pessoa poderá se cadastrar de novo.
              </p>
              {deleteConfirmTarget.email && (
                <p className="text-xs text-slate-500 font-mono">
                  {deleteConfirmTarget.email}
                </p>
              )}
              {deleteUserError && (
                <div className="bg-red-50 border border-red-300 text-red-800 rounded-xl p-3 text-xs font-bold text-left flex items-start gap-2 mt-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{deleteUserError}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={() => {
                  setDeleteUserError(null);
                  setDeleteConfirmTarget(null);
                }}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={handleConfirmDeleteSingleUser}
                className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-heading font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {isDeletingUser ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Excluindo...</span>
                  </>
                ) : (
                  <span>Excluir</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Corrigir Indicação (Vincular usuário existente a um código de indicação no Supabase) */}
      {fixReferralTarget && (
        <div className="fixed inset-0 z-[1200] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <form
            onSubmit={handleConfirmFixReferral}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border-2 border-orange-400 animate-scale-up"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-orange-100 text-[#ff6a00] flex items-center justify-center">
                  <Gift className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                    Corrigir Vínculo
                  </h4>
                  <p className="text-xs text-slate-500 font-medium">
                    Vincular {fixReferralTarget.name} (ID {fixReferralTarget.id})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isFixingReferral && setFixReferralTarget(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-slate-700 block">
                Código de quem indicou
              </label>
              <input
                type="text"
                value={fixReferralCodeInput}
                onChange={(e) => {
                  setFixReferralCodeInput(e.target.value.toUpperCase());
                  if (fixReferralError) setFixReferralError(null);
                }}
                placeholder="Ex: JOSE492"
                className="w-full px-4 py-3 rounded-xl border-2 border-slate-300 focus:border-[#ff6a00] outline-none font-mono font-black text-base uppercase tracking-wider text-slate-950"
              />
              {admReferralCode && (
                <button
                  type="button"
                  onClick={() => {
                    setFixReferralCodeInput(admReferralCode);
                    setFixReferralError(null);
                  }}
                  className="text-xs font-bold text-[#ff6a00] hover:underline cursor-pointer"
                >
                  Usar meu código ({admReferralCode})
                </button>
              )}
              {fixReferralError && (
                <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {fixReferralError}
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                disabled={isFixingReferral}
                onClick={() => setFixReferralTarget(null)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-heading font-black text-xs sm:text-sm transition-all cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isFixingReferral}
                className="flex-1 py-3 rounded-xl bg-[#ff6a00] hover:bg-orange-500 text-white font-heading font-black text-xs sm:text-sm shadow-md transition-all cursor-pointer active:scale-95 disabled:opacity-60 flex items-center justify-center gap-1.5"
              >
                {isFixingReferral ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Salvando...</span>
                  </>
                ) : (
                  <span>Salvar Indicação</span>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Ver Avaliações do Condutor */}
      {selectedUserReviewModal && (
        <div className="fixed inset-0 z-[1200] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full border border-slate-300 shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Star className="w-5 h-5 fill-amber-500 text-amber-500" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                    Avaliações &bull; {selectedUserReviewModal.name}
                  </h3>
                  <span className="text-xs text-slate-500 font-medium">
                    {selectedUserReviewModal.userType} &bull; {selectedUserReviewModal.categoryLabel}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserReviewModal(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Cartão de Resumo */}
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-slate-500 block font-bold uppercase">Nota Média</span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="text-3xl font-heading font-black text-slate-950">
                    ⭐ {selectedUserReviewModal.rating.toFixed(1)}
                  </span>
                  <span className="text-xs text-slate-500 font-medium">/ 5.0</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] text-slate-500 block font-bold uppercase">Veículo / Placa</span>
                <span className="text-xs font-bold text-slate-800">
                  {selectedUserReviewModal.model || 'Veículo homologado'}
                </span>
                {selectedUserReviewModal.plate && (
                  <span className="block text-xs font-mono font-bold text-amber-700">
                    {selectedUserReviewModal.plate}
                  </span>
                )}
              </div>
            </div>

            {/* Lista de Avaliações */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-heading font-black text-slate-900 uppercase tracking-wider">
                Comentários dos Passageiros de Indaiatuba:
              </h4>

              {(() => {
                const matchedReviews = reviewsList.filter(
                  (r) =>
                    r.driverId === selectedUserReviewModal.id ||
                    (selectedUserReviewModal.name && r.driverName.toLowerCase() === selectedUserReviewModal.name.toLowerCase())
                );

                if (matchedReviews.length === 0) {
                  return (
                    <div className="p-4 bg-slate-50 rounded-2xl text-center text-slate-500 text-xs space-y-1">
                      <p className="font-bold text-slate-700">Condutor em início de atividades</p>
                      <p>Nenhuma reclamação ou ocorrência registrada contra este perfil.</p>
                      <span className="text-[11px] text-amber-700 font-bold block pt-1">
                        Novas avaliações após o término das corridas serão listadas aqui em tempo real.
                      </span>
                    </div>
                  );
                }

                return matchedReviews.map((rev) => (
                  <div key={rev.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{rev.passengerName}</span>
                      <span className="text-xs font-black text-amber-600 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        ⭐ {rev.rating}.0
                      </span>
                    </div>
                    {rev.comment && (
                      <p className="text-xs text-slate-700 italic">&ldquo;{rev.comment}&rdquo;</p>
                    )}
                    {rev.issueComment && (
                      <p className="text-xs text-rose-700 font-medium bg-rose-50 p-2 rounded-lg border border-rose-200">
                        ⚠️ O que deu errado: {rev.issueComment}
                      </p>
                    )}
                    <span className="text-[10px] text-slate-400 block pt-0.5">
                      {new Date(rev.createdAt).toLocaleDateString('pt-BR')} às {new Date(rev.createdAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ));
              })()}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setSelectedUserReviewModal(null);
                  setActiveTab('reviews');
                  onSelectFooterTab?.('admin');
                }}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-heading font-black text-xs rounded-xl cursor-pointer transition-colors shadow-xs"
              >
                Ver Todas as Avaliações
              </button>
              <button
                type="button"
                onClick={() => setSelectedUserReviewModal(null)}
                className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-heading font-black text-xs rounded-xl cursor-pointer transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal ADM: Ficha Completa do Motorista / Usuário (Sistema Completo de Motoristas) */}
      {selectedAdminUserDetail && (() => {
        const liveUser =
          parsedUsers.find((p) => String(p.id) === String(selectedAdminUserDetail.id)) ||
          selectedAdminUserDetail;
        const statusNow = userStatusMap[String(liveUser.id)] || liveUser.statusInfo;
        const isBlocked = statusNow?.status === 'bloqueado';

        return (
          <div className="fixed inset-0 z-[1150] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-2xl w-full border-2 border-[#ff6a00] shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain">
              {/* Header */}
              <div className="sticky top-0 z-10 bg-slate-950 text-white px-5 py-4 rounded-t-[22px] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {liveUser.avatar ? (
                    <button
                      type="button"
                      onClick={() => openDocumentPreview(liveUser.avatar, `Foto de Perfil — ${liveUser.name}`)}
                      className="shrink-0 cursor-pointer"
                      title="Clique para ampliar foto"
                    >
                      <img
                        src={liveUser.avatar}
                        alt={liveUser.name}
                        className="w-14 h-14 rounded-full object-cover border-2 border-[#ff6a00] shadow"
                      />
                    </button>
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-amber-100 text-amber-800 border-2 border-[#ff6a00] flex items-center justify-center font-heading font-black text-xl shrink-0">
                      {(liveUser.name || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-heading font-black text-white text-base sm:text-lg truncate">
                        {liveUser.name}
                      </h3>
                      <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-full bg-[#ff6a00] text-white">
                        {liveUser.userType}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-amber-300">
                        ⭐ {Number(liveUser.rating || 0).toFixed(1)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 font-medium truncate">
                      {liveUser.categoryLabel} &bull; ID #{liveUser.id} &bull; Cadastro: {liveUser.createdAtFormatted}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAdminUserDetail(null)}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
                  title="Fechar ficha"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                {/* Saldo, Repasse e Códigos */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5">
                    <span className="text-[10px] font-black uppercase text-emerald-700 block">Saldo em Carteira</span>
                    <strong className="text-xl font-heading font-black text-emerald-800">
                      R$ {Number(liveUser.saldo || 0).toFixed(2)}
                    </strong>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5">
                    <span className="text-[10px] font-black uppercase text-slate-500 block">Modelo de Repasse</span>
                    <strong
                      className={`text-sm font-heading font-black block mt-0.5 ${
                        isBlocked ? 'text-rose-700' : liveUser.isPassenger ? 'text-blue-700' : 'text-emerald-700'
                      }`}
                    >
                      {isBlocked
                        ? '⛔ Bloqueado'
                        : liveUser.isPassenger
                        ? 'Passageiro'
                        : 'Condutor Ativo'}
                    </strong>
                  </div>

                  <div className="bg-orange-50 border border-orange-200 rounded-2xl p-3.5">
                    <span className="text-[10px] font-black uppercase text-orange-800 block">Código / Indicação</span>
                    <strong className="text-sm font-mono font-black text-[#ff6a00] block mt-0.5">
                      {detailUserMeta.ownCode || detailUserMeta.linkedCode || FIXED_ADM_REFERRAL_CODE}
                    </strong>
                    {detailUserMeta.linkedCode && !liveUser.isAdminRow && (
                      <span className="text-[11px] font-bold text-orange-900 block">
                        Indicado por: {detailUserMeta.linkedCode}
                      </span>
                    )}
                  </div>
                </div>

                {/* Dados Pessoais e de Contato */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <h4 className="font-heading font-black text-slate-900 text-xs uppercase tracking-wider border-b border-slate-200 pb-2">
                    👤 Dados Pessoais e Contato
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Nome Completo</span>
                      <strong className="text-slate-950">{liveUser.name}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">E-mail</span>
                      <strong className="text-slate-950 font-mono break-all">{liveUser.email || 'Não informado'}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">WhatsApp</span>
                      <strong className="text-slate-950 font-mono">{liveUser.phone || 'Não informado'}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Chave PIX</span>
                      <strong className="text-slate-950 font-mono break-all">
                        {detailUserMeta.pixKey || 'Não informada'}
                      </strong>
                    </div>
                    {!liveUser.isPassenger && (
                      <>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">CNH</span>
                          <strong className="text-slate-950 font-mono">{detailUserMeta.cnh || 'Não informada'}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">CPF</span>
                          <strong className="text-slate-950 font-mono">{detailUserMeta.cpf || 'Não informado'}</strong>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Dados do Veículo (Motoristas e Motoboys) */}
                {!liveUser.isPassenger && !liveUser.isAdminRow && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                    <h4 className="font-heading font-black text-slate-900 text-xs uppercase tracking-wider border-b border-slate-200 pb-2">
                      🚗 Dados do Veículo
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Veículo / Categoria</span>
                        <strong className="text-slate-950">{liveUser.categoryLabel}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Modelo</span>
                        <strong className="text-slate-950">{liveUser.model || 'Não informado'}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Cor</span>
                        <strong className="text-slate-950">{detailUserMeta.vehicleColor || 'Não informada'}</strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Placa</span>
                        <strong className="text-slate-950 font-mono uppercase">
                          {liveUser.plate || 'Não informada'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Ano</span>
                        <strong className="text-slate-950 font-mono">
                          {detailUserMeta.vehicleYear || liveUser.year || 'Não informado'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Status Documentos</span>
                        {(() => {
                          const detailApproval = String(detailUserMeta.approvalStatus || '').toLowerCase();
                          if (detailApproval === 'aprovado' || statusNow?.status === 'liberado') {
                            return <strong className="text-emerald-700 uppercase text-xs">APROVADO</strong>;
                          }
                          if (detailApproval === 'reprovado' || statusNow?.status === 'bloqueado') {
                            return <strong className="text-rose-700 uppercase text-xs">REPROVADO</strong>;
                          }
                          const detailMissing = evaluateConductorMissingFields({
                            profilePhoto: liveUser.avatar,
                            cnhFrontPhoto: detailUserMeta.cnhFrontPhoto,
                            cnhBackPhoto: detailUserMeta.cnhBackPhoto,
                            crlvPhoto: detailUserMeta.crlvPhoto,
                            vehiclePhoto: detailUserMeta.vehiclePhoto,
                            vehicleModel: liveUser.model,
                            vehicleColor: detailUserMeta.vehicleColor,
                            vehiclePlate: liveUser.plate,
                            vehicleYear: detailUserMeta.vehicleYear || liveUser.year,
                            cpf: detailUserMeta.cpf,
                            cnh: detailUserMeta.cnh,
                            pixKey: detailUserMeta.pixKey,
                            isMoto: liveUser.isMotoboy,
                          });
                          return (
                            <strong
                              className={`uppercase text-xs ${
                                detailMissing.isComplete ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {detailMissing.isComplete ? 'AGUARDANDO APROVAÇÃO' : 'FALTANDO DOCUMENTOS'}
                            </strong>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Fotos dos documentos enviados pelo Condutor (toque para ampliar) */}
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <span className="text-[10px] font-bold uppercase text-slate-500 block">
                        Documentos Enviados (Toque na foto para ampliar):
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {[
                          { label: 'Perfil', url: liveUser.avatar || driverApplicationsMap[String(liveUser.email || '').trim().toLowerCase()]?.avatar || '' },
                          { label: 'CNH Frente', url: detailUserMeta.cnhFrontPhoto },
                          { label: 'CNH Verso', url: detailUserMeta.cnhBackPhoto },
                          { label: 'CRLV', url: detailUserMeta.crlvPhoto },
                          { label: liveUser.isMotoboy ? 'Moto' : 'Veículo', url: detailUserMeta.vehiclePhoto },
                        ].map((doc) => (
                          <div
                            key={doc.label}
                            className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-col items-center gap-1"
                          >
                            <span className="text-[10px] font-bold text-slate-700">{doc.label}</span>
                            {doc.url ? (
                              <button
                                type="button"
                                onClick={() => openDocumentPreview(doc.url!, `${doc.label} — ${liveUser.name}`)}
                                className="w-full cursor-pointer rounded-lg overflow-hidden border border-slate-300"
                              >
                                <img
                                  src={doc.url}
                                  alt={doc.label}
                                  className="w-full h-16 object-cover hover:scale-105 transition-transform"
                                />
                              </button>
                            ) : (
                              <div className="w-full h-16 rounded-lg bg-rose-50 border border-dashed border-rose-300 flex items-center justify-center text-[10px] font-bold text-rose-600 text-center px-1">
                                Não enviada
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Botões de Ação ADM */}
                {(() => {
                  const isPendingConductorDetail =
                    !liveUser.isPassenger &&
                    !liveUser.isAdminRow &&
                    detailUserMeta.approvalStatus !== 'aprovado';
                  const detailMissingCheck = evaluateConductorMissingFields({
                    profilePhoto: liveUser.avatar,
                    cnhFrontPhoto: detailUserMeta.cnhFrontPhoto,
                    cnhBackPhoto: detailUserMeta.cnhBackPhoto,
                    crlvPhoto: detailUserMeta.crlvPhoto,
                    vehiclePhoto: detailUserMeta.vehiclePhoto,
                    vehicleModel: liveUser.model,
                    vehicleColor: detailUserMeta.vehicleColor,
                    vehiclePlate: liveUser.plate,
                    vehicleYear: detailUserMeta.vehicleYear || liveUser.year,
                    cpf: detailUserMeta.cpf,
                    cnh: detailUserMeta.cnh,
                    pixKey: detailUserMeta.pixKey,
                    isMoto: liveUser.isMotoboy,
                  });
                  return (
                    <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleLiberar7Dias(liveUser.raw)}
                        title={
                          isPendingConductorDetail && !detailMissingCheck.isComplete
                            ? 'Aprovar condutor mesmo faltando Cor, CPF ou outro dado'
                            : 'Ativar e aprovar condutor'
                        }
                        className="flex-1 min-w-[100px] py-2.5 px-3 rounded-xl font-heading font-black text-xs flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer active:scale-95"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isPendingConductorDetail
                            ? detailMissingCheck.isComplete
                              ? 'Aprovar'
                              : 'Aprovar mesmo assim'
                            : 'Ativar'}
                        </span>
                      </button>

                  <button
                    type="button"
                    onClick={() => handleBloquear(liveUser.raw)}
                    className="flex-1 min-w-[100px] py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-heading font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <XCircle className="w-4 h-4 text-amber-600" />
                    <span>Bloquear</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenAdminEditUser(liveUser)}
                    className="flex-1 min-w-[100px] py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-heading font-black text-xs shadow-xs cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Pencil className="w-4 h-4" />
                    <span>Editar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleVerAvaliacoes(liveUser)}
                    className="flex-1 min-w-[105px] py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 font-heading font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    <span>Avaliações</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRequestExcluirUsuario(liveUser)}
                    className="flex-1 min-w-[100px] py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-heading font-black text-xs cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>Excluir</span>
                  </button>
                </div>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal ADM: Tela Completa da Corrida (Sistema Completo de Corridas + Ver no Mapa) */}
      {selectedAdminRideDetail && (() => {
        const ride = selectedAdminRideDetail;
        const statusBadge = formatRideStatusInfo(ride.status);
        const split = calculateRideSplitForDriver(ride.originalPrice ?? ride.price, ride.driver, ride.createdAt);
        const dEarns =
          typeof ride.driverEarnings === 'number' && typeof ride.platformFee === 'number' && ride.platformFee > 0
            ? ride.driverEarnings
            : split.driverEarnings;
        const pFee =
          typeof ride.platformFee === 'number' && ride.platformFee > 0
            ? ride.platformFee
            : split.platformFee;

        // Enriquece foto/WhatsApp do passageiro e do motorista com os dados da tabela usuarios/drivers
        const matchedPassengerUser = parsedUsers.find((u) => {
          const rEmail = String(ride.passengerEmail || '').trim().toLowerCase();
          const rName = String(ride.passengerName || '').trim().toLowerCase();
          return (
            (ride.passengerId && String(u.id) === String(ride.passengerId)) ||
            (rEmail && u.email && u.email.toLowerCase() === rEmail) ||
            (rName && u.name.toLowerCase() === rName)
          );
        });
        const passengerPhoto = ride.passengerAvatar || matchedPassengerUser?.avatar || '';
        const passengerPhone = ride.passengerPhone || matchedPassengerUser?.phone || 'Não informado';

        const matchedDriverObj =
          ride.driver ||
          drivers.find((d) => d.id === ride.driver?.id);
        const matchedDriverUser = parsedUsers.find((u) => {
          const dEmail = String(matchedDriverObj?.email || '').trim().toLowerCase();
          const dName = String(matchedDriverObj?.name || '').trim().toLowerCase();
          return (
            (matchedDriverObj?.id && String(u.id) === String(matchedDriverObj.id)) ||
            (dEmail && u.email && u.email.toLowerCase() === dEmail) ||
            (dName && u.name.toLowerCase() === dName)
          );
        });
        const driverPhoto = matchedDriverObj?.avatar || matchedDriverUser?.avatar || '';
        const driverPhone = matchedDriverObj?.phone || matchedDriverUser?.phone || 'Não informado';
        const driverCar = [
          matchedDriverObj?.vehicleModel || matchedDriverUser?.model || '',
          matchedDriverObj?.vehicleColor || '',
        ]
          .filter(Boolean)
          .join(' • ');
        const driverPlate = matchedDriverObj?.vehiclePlate || matchedDriverUser?.plate || '';

        const rideDateStr = ride.createdAt
          ? new Date(ride.createdAt).toLocaleString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'Data não registrada';

        return (
          <div className="fixed inset-0 z-[1150] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-2xl w-full border-2 border-[#ff6a00] shadow-2xl max-h-[92vh] overflow-y-auto overscroll-contain">
              {/* Header */}
              <div className="sticky top-0 z-10 bg-slate-950 text-white px-5 py-4 rounded-t-[22px] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-heading font-black text-white text-base sm:text-lg">
                      Detalhes da Corrida
                    </h3>
                    <span className="font-mono text-xs bg-white/15 text-[#ff6a00] font-black px-2 py-0.5 rounded">
                      {ride.id}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border ${statusBadge.cls}`}>
                      {statusBadge.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 font-medium mt-0.5">
                    {ride.category.replace('_', ' ').toUpperCase()} &bull; {rideDateStr}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAdminRideDetail(null);
                    setShowRideDetailMap(false);
                  }}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
                  title="Fechar detalhes"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                {/* Passageiro e Motorista lado a lado */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Card Passageiro */}
                  <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 space-y-2.5">
                    <span className="text-[10px] font-heading font-black uppercase tracking-wider text-blue-700 block">
                      👤 Passageiro
                    </span>
                    <div className="flex items-center gap-3">
                      {passengerPhoto ? (
                        <img
                          src={passengerPhoto}
                          alt={ride.passengerName || 'Passageiro'}
                          className="w-12 h-12 rounded-full object-cover border-2 border-blue-500 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-blue-100 text-blue-800 border-2 border-blue-400 flex items-center justify-center font-heading font-black text-lg shrink-0">
                          {(ride.passengerName || 'P').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-heading font-black text-slate-950 text-sm truncate">
                          {ride.passengerName || 'Passageiro'}
                        </p>
                        <p className="text-xs text-slate-700 font-mono flex items-center gap-1 mt-0.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">{passengerPhone}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card Motorista */}
                  <div className="bg-orange-50/70 border border-orange-200 rounded-2xl p-4 space-y-2.5">
                    <span className="text-[10px] font-heading font-black uppercase tracking-wider text-orange-800 block">
                      🚗 Motorista
                    </span>
                    <div className="flex items-center gap-3">
                      {driverPhoto ? (
                        <img
                          src={driverPhoto}
                          alt={matchedDriverObj?.name || 'Motorista'}
                          className="w-12 h-12 rounded-full object-cover border-2 border-[#ff6a00] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-900 border-2 border-[#ff6a00] flex items-center justify-center font-heading font-black text-lg shrink-0">
                          {(matchedDriverObj?.name || 'M').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-heading font-black text-slate-950 text-sm truncate">
                          {matchedDriverObj?.name || 'Aguardando motorista'}
                        </p>
                        <p className="text-xs text-slate-700 font-mono flex items-center gap-1 mt-0.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">{driverPhone}</span>
                        </p>
                        {(driverCar || driverPlate) && (
                          <p className="text-xs text-slate-800 font-bold mt-1 flex items-center gap-1.5 flex-wrap">
                            <span>{driverCar || 'Veículo cadastrado'}</span>
                            {driverPlate && (
                              <span className="font-mono bg-slate-900 text-amber-400 px-1.5 py-0.5 rounded text-[10px] uppercase">
                                {driverPlate}
                              </span>
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Origem e Destino */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-emerald-500 border-2 border-emerald-200 mt-1 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase text-slate-400 block">Origem</span>
                      <p className="text-xs sm:text-sm font-bold text-slate-950">{ride.pickup.address}</p>
                    </div>
                  </div>
                  <div className="border-l-2 border-dashed border-slate-300 ml-1.5 h-3" />
                  <div className="flex items-start gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-[#ff6a00] border-2 border-orange-200 mt-1 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase text-slate-400 block">Destino</span>
                      <p className="text-xs sm:text-sm font-bold text-slate-950">{ride.destination.address}</p>
                    </div>
                  </div>
                </div>

                {/* KM, Valor, Pagamento, Status e Data */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">Distância (KM)</span>
                    <strong className="text-base font-heading font-black text-slate-950">
                      {Number(ride.distanceKm || 0).toFixed(1)} km
                    </strong>
                    {ride.durationMinutes ? (
                      <span className="text-[11px] text-slate-500 block">~{ride.durationMinutes} min</span>
                    ) : null}
                  </div>

                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                    <span className="text-[10px] font-black uppercase text-emerald-700 block">Valor</span>
                    <strong className="text-base font-heading font-black text-emerald-800">
                      {formatBRL(ride.price)}
                    </strong>
                    <span className="text-[10px] font-bold text-emerald-700 block">
                      Condutor (85%): {formatBRL(dEarns)}
                    </span>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">Forma de Pagamento</span>
                    <strong className="text-sm font-heading font-black text-slate-950 flex items-center gap-1 mt-0.5">
                      <CreditCard className="w-3.5 h-3.5 text-[#ff6a00]" />
                      {formatRidePaymentLabel(ride.paymentMethod)}
                    </strong>
                    <span className="text-[10px] font-bold text-slate-500 block">
                      {ride.paymentStatus === 'paid' ? 'Pago' : 'Pendente'}
                    </span>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">Data</span>
                    <strong className="text-xs font-mono font-black text-slate-950 block mt-0.5">
                      {rideDateStr}
                    </strong>
                    <span className="text-[10px] font-bold text-amber-700 block">
                      Taxa Race (15%): {formatBRL(pFee)}
                    </span>
                  </div>
                </div>

                {/* Botão Ver no Mapa (abre mapa interativo embutido dentro do ADM) */}
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowRideDetailMap((prev) => !prev)}
                    className="w-full py-3.5 px-5 rounded-2xl bg-slate-950 hover:bg-slate-800 text-white font-heading font-black text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.99]"
                  >
                    <Navigation className="w-4 h-4 text-[#ff6a00]" />
                    <span>{showRideDetailMap ? 'Ocultar Mapa da Corrida' : 'Ver no mapa'}</span>
                  </button>

                  {showRideDetailMap && (
                    <div className="space-y-2 animate-fade-in">
                      <div className="h-72 sm:h-80 w-full rounded-2xl overflow-hidden border-2 border-slate-300 relative shadow-inner">
                        <MapRealtime
                          drivers={matchedDriverObj ? [matchedDriverObj] : []}
                          pickup={ride.pickup}
                          destination={ride.destination}
                          activeDriver={matchedDriverObj || null}
                          rideStatus={ride.status}
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 font-mono text-center">
                        Origem: {Number(ride.pickup.lat || 0).toFixed(5)}, {Number(ride.pickup.lng || 0).toFixed(5)} &bull; Destino:{' '}
                        {Number(ride.destination.lat || 0).toFixed(5)}, {Number(ride.destination.lng || 0).toFixed(5)}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAdminRideDetail(null);
                      setShowRideDetailMap(false);
                    }}
                    className="px-5 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-heading font-black text-xs rounded-xl cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal ADM: Editar Usuário (Nome, E-mail, WhatsApp, Foto + SALVAR ALTERAÇÕES) */}
      {editingAdminUser && (
        <div className="fixed inset-0 z-[1250] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full border-2 border-emerald-500 shadow-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Pencil className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg">
                    Editar Usuário (ADM)
                  </h3>
                  <span className="text-xs text-slate-500 font-medium">
                    {editingAdminUser.userType} &bull; Login: <strong className="font-mono">{editingAdminUser.login}</strong>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingAdminUser(null)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdminUserChanges} className="space-y-4">
              <input
                ref={adminEditPhotoRef}
                type="file"
                accept="image/*"
                onChange={handleAdminEditAvatarChange}
                className="hidden"
              />

              {/* Prévia e Troca da Foto */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
                <div
                  onClick={() => adminEditPhotoRef.current?.click()}
                  className="relative cursor-pointer shrink-0"
                >
                  {editUserAvatar ? (
                    <img
                      src={editUserAvatar}
                      alt={editUserName || 'Usuário'}
                      className="w-20 h-20 rounded-full object-cover border-4 border-[#ff6a00] shadow-md"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-amber-100 text-amber-800 border-4 border-[#ff6a00] shadow-md flex items-center justify-center font-heading font-black text-2xl">
                      {(editUserName || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute bottom-0 right-0 p-1.5 rounded-full bg-[#ff6a00] text-white border-2 border-white shadow">
                    <Camera className="w-3.5 h-3.5" />
                  </span>
                </div>

                <div className="flex-1 text-center sm:text-left space-y-2">
                  {hasPendingEditAvatar ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-heading font-black text-emerald-700 bg-emerald-100 border border-emerald-300 px-3 py-1 rounded-full">
                      <Check className="w-3.5 h-3.5" />
                      Prévia da nova foto pronta — clique em SALVAR ALTERAÇÕES
                    </span>
                  ) : (
                    <p className="text-xs font-bold text-slate-600">
                      Toque na foto para trocar pela galeria antes de salvar.
                    </p>
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() => adminEditPhotoRef.current?.click()}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-heading font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#ff6a00]" />
                      <span>{hasPendingEditAvatar ? 'Escolher Outra Foto' : 'Trocar Foto'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    value={editUserName}
                    onChange={(e) => setEditUserName(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-bold text-sm outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={editUserEmail}
                    onChange={(e) => setEditUserEmail(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                    WhatsApp / Celular
                  </label>
                  <input
                    type="tel"
                    value={editUserPhone}
                    onChange={(e) => setEditUserPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                  />
                </div>

                {!editingAdminUser.isPassenger && !editingAdminUser.isAdminRow && (
                  <>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        Veículo (Categoria)
                      </label>
                      <select
                        value={editUserCategory}
                        onChange={(e) => setEditUserCategory(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-bold text-sm outline-none cursor-pointer"
                      >
                        <option value="economica">Carro Econômico</option>
                        <option value="confort">Carro Confort</option>
                        <option value="moto_entrega">Motoboy Entregas</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        Modelo
                      </label>
                      <input
                        type="text"
                        value={editUserModel}
                        onChange={(e) => setEditUserModel(e.target.value)}
                        placeholder="Ex: Onix, HB20, CG 160"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-bold text-sm outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        Cor
                      </label>
                      <input
                        type="text"
                        value={editUserColor}
                        onChange={(e) => setEditUserColor(e.target.value)}
                        placeholder="Ex: Prata, Preto, Branco"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-bold text-sm outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        Placa
                      </label>
                      <input
                        type="text"
                        value={editUserPlate}
                        onChange={(e) => setEditUserPlate(e.target.value.toUpperCase())}
                        placeholder="ABC-1234 ou ABC1D23"
                        maxLength={8}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm uppercase outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        Ano
                      </label>
                      <input
                        type="number"
                        value={editUserYear}
                        onChange={(e) => setEditUserYear(e.target.value)}
                        placeholder="Ex: 2022"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        CPF
                      </label>
                      <input
                        type="text"
                        value={editUserCpf}
                        onChange={(e) => setEditUserCpf(e.target.value)}
                        placeholder="000.000.000-00"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        CNH
                      </label>
                      <input
                        type="text"
                        value={editUserCnh}
                        onChange={(e) => setEditUserCnh(e.target.value)}
                        placeholder="11 dígitos da CNH"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                        Chave PIX
                      </label>
                      <input
                        type="text"
                        value={editUserPixKey}
                        onChange={(e) => setEditUserPixKey(e.target.value)}
                        placeholder="CPF, celular, e-mail ou chave aleatória"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] text-slate-950 font-mono font-bold text-sm outline-none"
                      />
                    </div>
                  </>
                )}
              </div>

              {editUserError && (
                <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-xl p-3 text-xs font-bold">
                  {editUserError}
                </div>
              )}

              {/* Botão Grande Verde SALVAR ALTERAÇÕES no final */}
              <div className="pt-2 space-y-2">
                <button
                  type="submit"
                  disabled={isSavingAdminUser}
                  className="w-full py-4 px-6 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-black text-base rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {isSavingAdminUser ? (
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
                <button
                  type="button"
                  onClick={() => setEditingAdminUser(null)}
                  className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-heading font-bold text-xs rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* TAB: LUGARES PEDIDOS (EXCLUSIVO DO ADM) */}
      {effectiveTab === 'missing_places' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-heading font-black text-slate-950 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-amber-600" />
                <span>Lugares Pedidos</span>
              </h2>
              <p className="text-xs font-medium text-slate-500">
                Buscas por voz ou digitação não encontradas. Nenhum lugar é aprovado sem sua confirmação.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadMissingPlacesForAdmin()}
              disabled={isLoadingMissingPlaces}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMissingPlaces ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>

          {missingPlacesTableMissing && (
            <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-black text-amber-950">
                    Crie a tabela lugares_nao_encontrados no SQL Editor do Supabase para ativar o salvamento.
                  </p>
                  <p className="text-xs text-amber-900 mt-0.5">
                    Copie o SQL abaixo, execute no painel do Supabase e clique em Atualizar.
                  </p>
                </div>
              </div>
              <pre className="text-[11px] bg-slate-950 text-amber-200 p-3 rounded-xl overflow-x-auto max-h-48 whitespace-pre-wrap">
                {MISSING_PLACES_SETUP_SQL}
              </pre>
              <button
                type="button"
                onClick={() => {
                  try {
                    void navigator.clipboard.writeText(MISSING_PLACES_SETUP_SQL);
                    setActionToast('SQL copiado! Cole no SQL Editor do Supabase.');
                    setTimeout(() => setActionToast(null), 3500);
                  } catch {}
                }}
                className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs font-black uppercase inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copiar SQL</span>
              </button>
            </div>
          )}

          {missingPlacesError && !missingPlacesTableMissing && (
            <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-2xl p-3 text-xs font-bold">
              {missingPlacesError}
            </div>
          )}

          {isLoadingMissingPlaces && missingPlaces.length === 0 ? (
            <div className="py-10 flex items-center justify-center gap-2 text-slate-500 text-sm font-bold">
              <Loader2 className="w-5 h-5 animate-spin text-amber-600" />
              <span>Carregando lugares pedidos...</span>
            </div>
          ) : !missingPlacesTableMissing && missingPlaces.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-black text-slate-700">
                Nenhum lugar pedido pendente no momento.
              </p>
              <p className="text-xs text-slate-500">
                Quando passageiros buscarem um lugar que não existe na lista, ele aparecerá aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {missingPlaces.map((item) => {
                const isIgnoring = String(ignoringMissingPlaceId) === String(item.id);
                return (
                  <div
                    key={String(item.id)}
                    className="border-2 border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-base font-black text-slate-950 break-words">
                          {item.nome_buscado}
                        </p>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-500 text-slate-950">
                          {item.quantidade} {item.quantidade === 1 ? 'busca' : 'buscas'}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-700 break-words">
                        Endereço digitado depois:{' '}
                        <span className="font-black text-slate-950">
                          {item.endereco_digitado_depois || 'Ainda não informado'}
                        </span>
                      </p>
                      {item.ultima_data && (
                        <p className="text-[11px] font-medium text-slate-500">
                          Última busca: {new Date(item.ultima_data).toLocaleString('pt-BR')}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openApproveMissingPlaceModal(item)}
                        className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Check className="w-4 h-4 shrink-0" />
                        <span>APROVAR</span>
                      </button>
                      <button
                        type="button"
                        disabled={isIgnoring}
                        onClick={() => void handleIgnoreMissingPlace(item)}
                        className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-800 text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {isIgnoring ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <X className="w-4 h-4 shrink-0" />
                        )}
                        <span>IGNORAR</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal de confirmação para APROVAR lugar pedido */}
      {approvingMissingPlace && (
        <div className="fixed inset-0 z-[1250] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border-2 border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-heading font-black text-slate-950">
                  Confirmar e aprovar lugar
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Confirme o nome e o endereço completo com número e bairro antes de liberar para todos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovingMissingPlace(null)}
                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmApproveMissingPlace} className="space-y-3">
              <div>
                <label className="block text-xs font-black uppercase text-slate-700 mb-1">
                  Nome do lugar
                </label>
                <input
                  type="text"
                  value={approveFormName}
                  onChange={(e) => setApproveFormName(e.target.value)}
                  placeholder="Ex: Padaria Santa Clara"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-emerald-600 focus:outline-none text-sm font-bold text-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-black uppercase text-slate-700 mb-1">
                  Rua / Avenida
                </label>
                <input
                  type="text"
                  value={approveFormStreet}
                  onChange={(e) => setApproveFormStreet(e.target.value)}
                  placeholder="Ex: Av. Presidente Kennedy"
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-emerald-600 focus:outline-none text-sm font-bold text-slate-950"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-black uppercase text-slate-700 mb-1">
                    Número
                  </label>
                  <input
                    type="text"
                    value={approveFormNumber}
                    onChange={(e) => setApproveFormNumber(e.target.value)}
                    placeholder="Ex: 895"
                    className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-300 focus:border-emerald-600 focus:outline-none text-sm font-bold text-slate-950"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-black uppercase text-slate-700 mb-1">
                    Bairro
                  </label>
                  <input
                    type="text"
                    value={approveFormNeighborhood}
                    onChange={(e) => setApproveFormNeighborhood(e.target.value)}
                    placeholder="Ex: Cidade Nova"
                    className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-emerald-600 focus:outline-none text-sm font-bold text-slate-950"
                  />
                </div>
              </div>

              {approveFormError && (
                <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-xl p-2.5 text-xs font-bold">
                  {approveFormError}
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isSavingApprovePlace}
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black uppercase inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isSavingApprovePlace ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  <span>Confirmar e Aprovar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setApprovingMissingPlace(null)}
                  className="px-4 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black uppercase cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {actionToast && (
        <div
          role="alert"
          className={`fixed bottom-5 right-5 left-5 sm:left-auto sm:max-w-md z-[1300] p-4 rounded-2xl flex items-center justify-between gap-3 shadow-2xl border-2 ${
            actionToast.includes('não pode') || actionToast.toLowerCase().includes('erro')
              ? 'bg-rose-950 text-white border-rose-500'
              : 'bg-slate-950 text-white border-[#ff6a00]'
          }`}
        >
          <span className="font-heading font-black text-xs sm:text-sm flex items-center gap-2">
            {actionToast.includes('não pode') || actionToast.toLowerCase().includes('erro') ? (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{actionToast}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionToast(null)}
            className="text-zinc-300 hover:text-white p-1 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
