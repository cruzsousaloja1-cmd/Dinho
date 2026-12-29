import React, { useState, useRef, useEffect } from 'react';
import { AppUser, Driver, LocationPoint, Ride } from '../types';
import { 
  User, 
  Mail, 
  Phone, 
  MapPin, 
  LogOut, 
  Navigation, 
  Crosshair, 
  CheckCircle2, 
  ShieldCheck, 
  Clock, 
  Share2, 
  Headphones, 
  Star,
  KeyRound,
  Camera,
  Pencil,
  Loader2,
  X,
  Check,
  MessageCircle,
  Car,
  Copy,
  Gift,
  Wallet,
  Download,
  FileText,
  Volume2,
  VolumeX,
  Banknote,
  Calendar
} from 'lucide-react';
import {
  requestCurrentLocationFast,
  openAppLocationSettings,
  GPS_MANUAL_FALLBACK_MESSAGE,
  GPS_PERMISSION_DENIED_MESSAGE,
} from '../services/addressSearchService';
import { saveSessionUser, isAppUserAdmin, isAppUserDriver, isAppUserMotoboy } from '../services/userService';
import {
  isAudioEnabled,
  setAudioEnabled,
  testIncomingCallRingtone,
  stopIncomingCallRingtone,
  isIncomingRingtonePlaying,
  subscribeIncomingRingState,
  isAudioBlockedOrLowVolume,
} from '../services/audioNotificationService';
import { formatBRL } from '../services/pricingService';
import {
  getSupportPhoneDisplay,
  getSupportTelHref,
  getSupportWhatsappUrl,
} from '../config/pricing';
import {
  extractPhotoFromRow,
  getUsuarioSupabase,
  saveUsuarioSupabase,
  supabase,
  uploadProfilePhotoSupabase,
  withPhotoCacheBuster,
  ensureUserReferralCodeSupabase,
  getDriverReferralsAndBonusesSupabase,
  getPagamentosSupabase,
  getCorridasSupabase,
  ReferralCandidateItem,
  SupabasePagamentoRow,
} from '../supabase';
import { validateAndCompressPhotoFile, validatePhotoMax2MB } from '../utils/imageCompression';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { LegalDocumentModal, FullLegalDocType } from './LegalDocumentModal';
import {
  shareReferralWithLogo,
  isPassengerReferralRole,
  getReferralRoleDisplayLabel,
  parseReferralBonusMeta,
  PASSENGER_REFERRAL_BONUS_AMOUNT,
  PASSENGER_REFERRAL_REQUIRED_RIDES,
  REFERRAL_BONUS_AMOUNT,
  REFERRAL_REQUIRED_RIDES,
  preloadRaceLogoBlob,
} from '../services/promoService';
import {
  formatPaymentMethodUpper,
  isCashPaymentMethod,
  isDigitalPixOrCardPaymentMethod,
  isFinalizedRideStatus,
  getRideCashSplit,
  getNextFridaySettlementInfo,
  extractPaidCashCommissionRideIds,
} from '../services/settlementService';

interface PassengerAccountViewProps {
  currentUser: AppUser | null;
  currentDriver?: Driver | null;
  currentAddress?: string;
  pickup?: LocationPoint | null;
  onUpdateAddress?: (address: string, lat: number, lng: number) => void;
  onLogout: () => void;
  onNavigateToHistory: () => void;
  onOpenSupport?: () => void;
  onOpenShare?: () => void;
  onUpdateAvatar?: (avatarBase64: string) => void;
  onUpdateProfile?: (updatedUser: AppUser) => void;
  onOpenPrivacyPage?: () => void;
  onWantToBeDriver?: () => void;
}

export const PassengerAccountView: React.FC<PassengerAccountViewProps> = ({
  currentUser,
  currentDriver,
  currentAddress,
  pickup,
  onUpdateAddress,
  onLogout,
  onNavigateToHistory,
  onOpenSupport,
  onOpenShare,
  onUpdateAvatar,
  onUpdateProfile,
  onOpenPrivacyPage,
  onWantToBeDriver,
}) => {
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsPermissionDenied, setGpsPermissionDenied] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [userAvatar, setUserAvatar] = useState<string>(currentUser?.avatar || '');
  const [draftName, setDraftName] = useState<string>(currentUser?.name || '');
  const [draftEmail, setDraftEmail] = useState<string>(currentUser?.email || '');
  const [draftPhone, setDraftPhone] = useState<string>(
    currentUser?.whatsapp || currentUser?.phone || ''
  );
  const [draftAvatar, setDraftAvatar] = useState<string>(currentUser?.avatar || '');
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [hasPendingAvatarPreview, setHasPendingAvatarPreview] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState<string | null>(null);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [openLegalDoc, setOpenLegalDoc] = useState<FullLegalDocType | null>(null);
  const [referralCode, setReferralCode] = useState<string>(
    currentUser?.codigoIndicacao || currentUser?.driverData?.codigoIndicacao || ''
  );
  const [creditBalance, setCreditBalance] = useState<number>(
    Number(currentUser?.creditBalance || 0)
  );
  const [copiedCodeHeader, setCopiedCodeHeader] = useState(false);
  const [copiedCodeCard, setCopiedCodeCard] = useState(false);
  const [showDownloadLogoFallback, setShowDownloadLogoFallback] = useState(false);
  const [logoDownloadedNotice, setLogoDownloadedNotice] = useState(false);
  const [myReferrals, setMyReferrals] = useState<ReferralCandidateItem[]>([]);
  const [myBonusPayments, setMyBonusPayments] = useState<SupabasePagamentoRow[]>([]);
  const [myDriverRides, setMyDriverRides] = useState<Ride[]>([]);
  const [myWithdrawalPayments, setMyWithdrawalPayments] = useState<SupabasePagamentoRow[]>([]);
  const [myAllPayments, setMyAllPayments] = useState<SupabasePagamentoRow[]>([]);
  const [isLoadingMyReferrals, setIsLoadingMyReferrals] = useState(false);
  const [isLoadingDriverEarnings, setIsLoadingDriverEarnings] = useState(false);
  const [isCallAudioOn, setIsCallAudioOn] = useState<boolean>(() => isAudioEnabled());
  const [isTestingCallSound, setIsTestingCallSound] = useState<boolean>(() => isIncomingRingtonePlaying());
  const [callSoundTestNotice, setCallSoundTestNotice] = useState<string | null>(null);
  const [isTestLowVolume, setIsTestLowVolume] = useState<boolean>(() => isAudioBlockedOrLowVolume());
  const [supportPhone, setSupportPhone] = useState<string>(() => getSupportPhoneDisplay());

  useEffect(() => {
    const syncSupportPhone = () => setSupportPhone(getSupportPhoneDisplay());
    window.addEventListener('race_support_phone_updated', syncSupportPhone);
    const syncRing = () => {
      setIsTestingCallSound(isIncomingRingtonePlaying());
    };
    const onAudioToggle = () => {
      setIsCallAudioOn(isAudioEnabled());
      setIsTestLowVolume(isAudioBlockedOrLowVolume());
    };
    const unsub = subscribeIncomingRingState(syncRing);
    window.addEventListener('race_audio_toggle', onAudioToggle);
    return () => {
      unsub();
      window.removeEventListener('race_audio_toggle', onAudioToggle);
      window.removeEventListener('race_support_phone_updated', syncSupportPhone);
    };
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCreditBalance(Number(currentUser?.creditBalance || 0));
  }, [currentUser?.creditBalance]);

  const loadMyPassengerReferrals = async () => {
    if (!currentUser?.email && !currentUser?.id) return;
    setIsLoadingMyReferrals(true);
    const driverAccount = isAppUserDriver(currentUser) && !isAppUserAdmin(currentUser);
    if (driverAccount) {
      setIsLoadingDriverEarnings(true);
    }
    try {
      const effectiveCode = String(
        referralCode || currentUser?.codigoIndicacao || currentUser?.driverData?.codigoIndicacao || ''
      )
        .trim()
        .toUpperCase();
      const userWithCode: AppUser = effectiveCode
        ? { ...currentUser, codigoIndicacao: effectiveCode }
        : currentUser;
      const [refs, payments, driverRides] = await Promise.all([
        getDriverReferralsAndBonusesSupabase(userWithCode).catch(() => [] as ReferralCandidateItem[]),
        getPagamentosSupabase(userWithCode).catch(() => [] as SupabasePagamentoRow[]),
        driverAccount
          ? getCorridasSupabase(userWithCode).catch(() => [] as Ride[])
          : Promise.resolve([] as Ride[]),
      ]);
      setMyReferrals(refs);
      setMyBonusPayments(payments.filter((p) => p.tipo === 'bonus_indicacao'));
      setMyAllPayments(payments);
      if (driverAccount) {
        setMyWithdrawalPayments(
          payments.filter((p) =>
            ['saque', 'repasse', 'repasse_sexta', 'repasse_garantido'].includes(
              String(p.tipo || '').toLowerCase().trim()
            )
          )
        );
        setMyDriverRides(driverRides);
      }
    } finally {
      setIsLoadingMyReferrals(false);
      if (driverAccount) {
        setIsLoadingDriverEarnings(false);
      }
    }
  };

  useEffect(() => {
    loadMyPassengerReferrals();
  }, [currentUser?.id, currentUser?.email, referralCode, currentDriver?.totalRides, currentDriver?.earningsToday]);

  useEffect(() => {
    if (!isEditingProfile && !hasPendingAvatarPreview) {
      setUserAvatar((prev) => currentUser?.avatar || prev || '');
      setDraftAvatar((prev) => currentUser?.avatar || prev || '');
      setPendingPhotoFile(null);
      setDraftName(currentUser?.name || '');
      setDraftEmail(currentUser?.email || '');
      setDraftPhone(currentUser?.whatsapp || currentUser?.phone || '');
    }
  }, [currentUser, isEditingProfile, hasPendingAvatarPreview]);

  useEffect(() => {
    let active = true;
    const loadProfilePhotoFromSupabase = async () => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const authUser = authData?.user;
        const targetEmail = String(currentUser?.email || authUser?.email || '').trim().toLowerCase();
        if (!targetEmail) return;

        let row: any = null;
        try {
          const { data } = await supabase
            .from('usuarios')
            .select('foto, avatar, saldo, codigo_indicacao')
            .eq('email', targetEmail)
            .single();
          row = data;
        } catch {}

        if (!row) {
          try {
            row = await getUsuarioSupabase(targetEmail);
          } catch {}
        }

        if (active && row && row.saldo !== undefined && row.saldo !== null) {
          const liveSaldo = Number(row.saldo || 0);
          setCreditBalance(liveSaldo);
          if (currentUser && liveSaldo !== Number(currentUser.creditBalance || 0)) {
            const updatedUser: AppUser = { ...currentUser, creditBalance: liveSaldo };
            saveSessionUser(updatedUser);
            if (onUpdateProfile) {
              onUpdateProfile(updatedUser);
            }
          }
        }

        const rawFoto = String(
          row?.avatar ||
            row?.foto ||
            authUser?.user_metadata?.avatar_url ||
            authUser?.user_metadata?.foto ||
            currentUser?.avatar ||
            ''
        ).trim();

        const fotoUrl = rawFoto ? withPhotoCacheBuster(rawFoto) : '';
        console.log('fotoUrl carregada:', fotoUrl);

        if (!active || !fotoUrl || hasPendingAvatarPreview) return;

        setUserAvatar(fotoUrl);
        if (!isEditingProfile) {
          setDraftAvatar(fotoUrl);
        }
        if (onUpdateAvatar && fotoUrl !== currentUser?.avatar) {
          onUpdateAvatar(fotoUrl);
        }
      } catch (err) {
        console.log('fotoUrl carregada: erro ao consultar usuarios', err);
      }
    };

    loadProfilePhotoFromSupabase();
    return () => {
      active = false;
    };
  }, [currentUser?.email]);

  useEffect(() => {
    preloadRaceLogoBlob().catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const localCode = String(
      currentUser?.codigoIndicacao || currentUser?.driverData?.codigoIndicacao || ''
    )
      .trim()
      .toUpperCase();
    if (localCode) {
      setReferralCode(localCode);
    }
    const ensureCode = async () => {
      if (!currentUser?.email && !currentUser?.id) return;
      const ensured = await ensureUserReferralCodeSupabase({
        id: currentUser.id,
        email: currentUser.email,
        name: currentUser.name,
        currentCode: currentUser.codigoIndicacao,
      });
      if (!active || !ensured) return;
      setReferralCode(ensured);
      if (ensured !== currentUser.codigoIndicacao) {
        const updatedUser: AppUser = {
          ...currentUser,
          codigoIndicacao: ensured,
          driverData: currentUser.driverData
            ? { ...currentUser.driverData, codigoIndicacao: ensured }
            : currentUser.driverData,
        };
        saveSessionUser(updatedUser);
        if (onUpdateProfile) {
          onUpdateProfile(updatedUser);
        }
      }
    };
    ensureCode();
    return () => {
      active = false;
    };
  }, [currentUser?.id, currentUser?.email, currentUser?.codigoIndicacao]);

  const handleOpenEditProfile = () => {
    setDraftName(currentUser?.name || '');
    setDraftEmail(currentUser?.email || '');
    setDraftPhone(currentUser?.whatsapp || currentUser?.phone || '');
    setDraftAvatar(userAvatar || currentUser?.avatar || '');
    setPendingPhotoFile(null);
    setHasPendingAvatarPreview(false);
    setProfileErrorMsg(null);
    setProfileSuccessMsg(null);
    setIsEditingProfile(true);
  };

  const handleCancelEditProfile = () => {
    setDraftName(currentUser?.name || '');
    setDraftEmail(currentUser?.email || '');
    setDraftPhone(currentUser?.whatsapp || currentUser?.phone || '');
    setDraftAvatar(currentUser?.avatar || userAvatar || '');
    setPendingPhotoFile(null);
    setHasPendingAvatarPreview(false);
    setProfileErrorMsg(null);
    setIsEditingProfile(false);
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const sizeErr = validatePhotoMax2MB(file);
    if (sizeErr) {
      setProfileErrorMsg(sizeErr);
      setProfileSuccessMsg(null);
      if (e.target) e.target.value = '';
      return;
    }

    try {
      const { dataUrl } = await validateAndCompressPhotoFile(file);
      if (dataUrl) {
        // Mostra prévia da nova foto na hora no círculo e no formulário antes de salvar
        setDraftAvatar(dataUrl);
        setPendingPhotoFile(file);
        setHasPendingAvatarPreview(true);
        setProfileErrorMsg(null);
        setProfileSuccessMsg(null);
        setIsEditingProfile(true);
      }
    } catch (err: any) {
      console.log('Erro ao processar foto do passageiro:', err);
      setProfileErrorMsg(err?.message || 'Não foi possível processar a imagem escolhida. Tente outra foto.');
    } finally {
      if (e.target) {
        e.target.value = '';
      }
    }
  };

  const handleSaveProfileChanges = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanName = draftName.trim();
    const cleanEmail = draftEmail.trim().toLowerCase();
    const cleanPhone = draftPhone.trim();

    if (!cleanName) {
      setProfileErrorMsg('Informe seu nome completo.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setProfileErrorMsg('Informe um e-mail válido.');
      return;
    }

    setIsSavingProfile(true);
    setProfileErrorMsg(null);
    setProfileSuccessMsg(null);

    try {
      const isChangingPhoto = Boolean(hasPendingAvatarPreview || pendingPhotoFile);
      let photoToSave = draftAvatar || userAvatar || currentUser?.avatar || '';
      let storageErrorDetail = '';

      if (photoToSave && (pendingPhotoFile || photoToSave.startsWith('data:image'))) {
        const uploadRes = await uploadProfilePhotoSupabase({
          photo: pendingPhotoFile || photoToSave,
          identifier: cleanEmail || currentUser?.id || 'usuario',
        });
        if (!uploadRes.url && uploadRes.error) {
          setProfileErrorMsg(uploadRes.error);
          return;
        }
        if (!uploadRes.storageUploaded && uploadRes.error) {
          storageErrorDetail = uploadRes.error;
        }
        photoToSave = uploadRes.url || uploadRes.compressedDataUrl || photoToSave;
      }

      const isAdmAccount = isAppUserAdmin(currentUser);
      const res = await saveUsuarioSupabase({
        id: currentUser?.id,
        previousEmail: currentUser?.email,
        nome: cleanName,
        email: cleanEmail,
        celular: cleanPhone,
        whatsapp: cleanPhone,
        login: currentUser?.login || currentUser?.email || cleanEmail,
        tipo: isAdmAccount ? 'ADM' : (currentUser?.tipo || 'passenger'),
        categoria: isAdmAccount ? '' : undefined,
        placa: isAdmAccount ? '' : undefined,
        modelo: isAdmAccount ? '' : undefined,
        foto: photoToSave || undefined,
        avatar: photoToSave || undefined,
        rating: currentUser?.rating || 0,
      });

      if (!res.success) {
        const combinedError = storageErrorDetail
          ? `Storage: ${storageErrorDetail} | Banco: ${res.error || 'Erro ao salvar alterações.'}`
          : res.error || 'Erro ao salvar alterações no Supabase. Tente novamente.';
        setProfileErrorMsg(combinedError);
        return;
      }

      const returnedPhotoRaw = extractPhotoFromRow(res.data) || photoToSave || '';
      if (isChangingPhoto && !returnedPhotoRaw) {
        setProfileErrorMsg(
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

      const updatedUser: AppUser = {
        ...(currentUser || {
          id: res.data?.id ? String(res.data.id) : 'local',
          role: 'passenger',
          rating: 0,
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
        }),
        id: res.data?.id ? String(res.data.id) : currentUser?.id || 'local',
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        whatsapp: cleanPhone,
        avatar: fotoUrlBusted,
        ...(isAdmAccount
          ? { role: 'admin' as const, tipo: 'ADM' as const, isAdmin: true, placa: '', driverData: undefined }
          : {}),
      };

      setUserAvatar(fotoUrlBusted);
      setDraftAvatar(fotoUrlBusted);
      setPendingPhotoFile(null);
      setHasPendingAvatarPreview(false);
      saveSessionUser(updatedUser);
      if (onUpdateAvatar && fotoUrlBusted) {
        onUpdateAvatar(fotoUrlBusted);
      }
      if (onUpdateProfile) {
        onUpdateProfile(updatedUser);
      }

      setIsEditingProfile(false);
      setProfileSuccessMsg(isChangingPhoto ? 'Foto salva!' : 'Perfil atualizado com sucesso!');
      setTimeout(() => setProfileSuccessMsg(null), 6000);
    } catch (err: any) {
      setProfileErrorMsg(err?.message || 'Falha ao salvar perfil. Tente novamente.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const [activeAddress, setActiveAddress] = useState(
    pickup?.address || currentAddress || 'Clique em Atualizar com Meu GPS para detectar sua localização'
  );

  const isUserMotoboy = isAppUserMotoboy(currentUser, currentDriver);
  const isUserDriver = isAppUserDriver(currentUser);
  const displayName =
    currentUser?.name ||
    (isUserMotoboy ? 'Motoboy RACE' : isUserDriver ? 'Motorista RACE' : 'Passageiro RACE');
  const displayEmail = currentUser?.email || '';
  const displayPhone = currentUser?.whatsapp || currentUser?.phone || 'Não informado';
  const displayLogin = currentUser?.login || currentUser?.email || '';
  const visibleAvatar =
    isEditingProfile || hasPendingAvatarPreview
      ? draftAvatar || userAvatar
      : userAvatar || currentUser?.avatar || '';

  // Atualizar endereço com GPS Real em Indaiatuba-SP (compatível com Chrome e WebView do Median)
  const handleUpdateGps = async () => {
    if (isLocating) return;

    setIsLocating(true);
    setGpsPermissionDenied(false);
    setGpsStatus('Buscando GPS...');

    try {
      const result = await requestCurrentLocationFast({
        maxWaitMs: 15000,
        onStatusMessage: (msg) => setGpsStatus(msg),
      });
      if (
        result.status === 'ok' &&
        result.fullAddress &&
        typeof result.lat === 'number' &&
        typeof result.lng === 'number'
      ) {
        setActiveAddress(result.fullAddress);
        if (onUpdateAddress) onUpdateAddress(result.fullAddress, result.lat, result.lng);
        setGpsPermissionDenied(false);
        setGpsStatus('📍 Localização GPS atualizada com sucesso!');
        return;
      }
      setGpsPermissionDenied(result.errorCode === 'PERMISSION_DENIED');
      setGpsStatus(GPS_MANUAL_FALLBACK_MESSAGE);
    } catch {
      setGpsPermissionDenied(false);
      setGpsStatus(GPS_MANUAL_FALLBACK_MESSAGE);
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <div className="space-y-5 animate-fade-in pb-10">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarFileChange}
        className="hidden"
        id="passenger-avatar-file-input"
      />

      {profileSuccessMsg && (
        <div className="bg-emerald-50 border-2 border-emerald-500 text-emerald-950 rounded-2xl p-4 shadow-md flex items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span className="font-heading font-black text-sm">{profileSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setProfileSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 p-1 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {profileErrorMsg && (
        <div className="bg-rose-50 border-2 border-rose-500 text-rose-950 rounded-2xl p-4 shadow-md flex items-center justify-between gap-3 animate-fade-in">
          <div className="text-xs sm:text-sm font-bold leading-snug">{profileErrorMsg}</div>
          <button
            type="button"
            onClick={() => setProfileErrorMsg(null)}
            className="text-rose-700 hover:text-rose-950 p-1 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Header do Perfil do Passageiro */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div 
            onClick={() => fileInputRef.current?.click()}
            className="relative group cursor-pointer shrink-0"
          >
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-3 border-[#ff6a00] overflow-hidden shadow-lg bg-zinc-900 ring-4 ring-[#ff6a00]/20 flex items-center justify-center">
              {visibleAvatar ? (
                <img
                  src={visibleAvatar}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-heading font-black text-2xl sm:text-3xl text-[#ff6a00]">
                  {displayName.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              className="absolute bottom-0 right-0 p-1.5 rounded-full bg-[#ff6a00] hover:bg-[#e05e00] text-white shadow-md border-2 border-white transition-all cursor-pointer active:scale-95"
              title="Trocar foto pela galeria do celular"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-heading font-black text-slate-950 text-xl sm:text-2xl">
                {displayName}
              </h2>
              {isAppUserAdmin(currentUser) ? (
                <span className="bg-amber-100 text-amber-900 border border-amber-400 text-xs px-2.5 py-0.5 rounded-full font-black flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                  ADM • Administrador
                </span>
              ) : isUserMotoboy ? (
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Motoboy Ativo
                </span>
              ) : isUserDriver ? (
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Motorista Ativo
                </span>
              ) : (
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs px-2.5 py-0.5 rounded-full font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Passageiro Ativo
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 mt-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-heading font-black text-[#ff6a00] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Trocar foto</span>
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={handleOpenEditProfile}
                className="text-xs font-heading font-black text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Editar perfil</span>
              </button>
              <span className="text-slate-300">•</span>
              <button
                type="button"
                onClick={() => setIsChangePasswordOpen(true)}
                className="text-xs font-heading font-black text-slate-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#ff6a00]" />
                <span>Alterar senha</span>
              </button>
            </div>

            <div className="flex items-center gap-3 mt-1 text-xs text-slate-600 font-medium">
              <span className="flex items-center gap-1 text-amber-600 font-bold">
                <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                {(currentUser?.rating || 0).toFixed(1)} Avaliação
              </span>
              <span>•</span>
              <span className="font-mono text-slate-500">ID: {currentUser?.id || '-'}</span>
            </div>

            {referralCode && (
              <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                <div className="inline-flex items-center gap-2 flex-wrap bg-orange-50 border border-orange-300 rounded-xl px-3 py-1.5">
                  <span className="text-xs font-bold text-slate-800">
                    Seu código de indicação:{' '}
                    <strong className="font-mono font-black text-[#ff6a00] tracking-wider">
                      {referralCode}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        navigator.clipboard.writeText(referralCode);
                      } catch {}
                      setCopiedCodeHeader(true);
                      setTimeout(() => setCopiedCodeHeader(false), 2500);
                    }}
                    className="px-2.5 py-0.5 rounded-lg bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-[11px] inline-flex items-center gap-1 cursor-pointer active:scale-95 transition-all"
                  >
                    {copiedCodeHeader ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCodeHeader ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>

                {!isAppUserDriver(currentUser) && (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 border ${
                      creditBalance > 0
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : 'bg-blue-50 border-blue-200 text-blue-900'
                    }`}
                  >
                    <Wallet
                      className={`w-3.5 h-3.5 shrink-0 ${
                        creditBalance > 0 ? 'text-emerald-600' : 'text-blue-600'
                      }`}
                    />
                    <span className="text-xs font-bold">
                      Seu crédito: <strong className="font-mono font-black">{formatBRL(creditBalance)}</strong> - Use na próxima corrida
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 font-heading font-black text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer shadow-xs active:scale-95"
          title="Sair da Conta"
        >
          <LogOut className="w-4 h-4 text-rose-600" />
          <span>Sair</span>
        </button>
      </div>

      {/* 2. EDITAR PERFIL ou DADOS CADASTRAIS */}
      {isEditingProfile ? (
        <form
          onSubmit={handleSaveProfileChanges}
          className="bg-white border-2 border-emerald-500 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5 animate-fade-in"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg flex items-center gap-2">
              <Pencil className="w-5 h-5 text-[#ff6a00]" />
              <span>Editar Perfil</span>
            </h3>
            <button
              type="button"
              onClick={handleCancelEditProfile}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-heading font-bold text-xs cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          {/* Prévia da Foto Nova */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="relative cursor-pointer shrink-0"
            >
              <div className="w-24 h-24 rounded-full border-4 border-[#ff6a00] overflow-hidden shadow-lg bg-zinc-900 flex items-center justify-center">
                {draftAvatar ? (
                  <img
                    src={draftAvatar}
                    alt="Prévia da foto"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-heading font-black text-3xl text-[#ff6a00]">
                    {(draftName || displayName).charAt(0).toUpperCase()}
                  </span>
                )}
              </div>
              <span className="absolute bottom-0 right-0 p-2 rounded-full bg-[#ff6a00] text-white border-2 border-white shadow">
                <Camera className="w-4 h-4" />
              </span>
            </div>

            <div className="flex-1 text-center sm:text-left space-y-2">
              {hasPendingAvatarPreview ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-heading font-black text-emerald-700 bg-emerald-100 border border-emerald-300 px-3 py-1 rounded-full">
                  <Check className="w-3.5 h-3.5" />
                  Prévia da nova foto pronta — clique em SALVAR ALTERAÇÕES abaixo
                </span>
              ) : (
                <p className="text-xs font-bold text-slate-600">
                  Toque na foto ou no botão ao lado para abrir a galeria e trocar sua foto de perfil.
                </p>
              )}
              <div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-heading font-black text-xs inline-flex items-center gap-2 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#ff6a00]" />
                  <span>{hasPendingAvatarPreview ? 'Escolher Outra Foto' : 'Escolher Foto na Galeria'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                Nome Completo
              </label>
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                required
                placeholder="Seu nome completo"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] focus:ring-2 focus:ring-[#ff6a00]/20 text-slate-950 font-bold text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                E-mail
              </label>
              <input
                type="email"
                value={draftEmail}
                onChange={(e) => setDraftEmail(e.target.value)}
                required
                placeholder="seu@email.com"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] focus:ring-2 focus:ring-[#ff6a00]/20 text-slate-950 font-mono font-bold text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-heading font-black text-slate-700 uppercase block">
                WhatsApp / Celular
              </label>
              <input
                type="tel"
                value={draftPhone}
                onChange={(e) => setDraftPhone(e.target.value)}
                placeholder="(19) 99999-9999"
                className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-300 focus:border-[#ff6a00] focus:ring-2 focus:ring-[#ff6a00]/20 text-slate-950 font-mono font-bold text-sm outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-heading font-black text-slate-500 uppercase block">
                Login (não alterável)
              </label>
              <div className="w-full px-4 py-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 font-mono font-bold text-sm">
                {displayLogin}
              </div>
            </div>
          </div>

          {profileErrorMsg && (
            <div className="bg-rose-50 border border-rose-300 text-rose-900 rounded-2xl p-3 text-xs font-bold">
              {profileErrorMsg}
            </div>
          )}

          {/* Botão Grande Verde SALVAR ALTERAÇÕES no final */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="w-full py-4 px-6 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-black text-base rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2.5 uppercase tracking-wider cursor-pointer disabled:opacity-60"
            >
              {isSavingProfile ? (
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
          </div>
        </form>
      ) : (
        <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg flex items-center gap-2">
              <User className="w-5 h-5 text-[#ff6a00]" />
              <span>Meus Dados Cadastrais</span>
            </h3>

            <button
              type="button"
              onClick={handleOpenEditProfile}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-heading font-black text-xs flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Editar perfil</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Nome */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
              <span className="text-[11px] font-mono font-bold text-slate-500 uppercase block tracking-wider">
                Nome Completo
              </span>
              <p className="font-heading font-black text-slate-900 text-sm sm:text-base mt-0.5">
                {displayName}
              </p>
            </div>

            {/* E-mail */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
              <span className="text-[11px] font-mono font-bold text-slate-500 uppercase block tracking-wider">
                E-mail Cadastrado
              </span>
              <p className="font-mono font-bold text-slate-900 text-sm sm:text-base mt-0.5 break-all">
                {displayEmail}
              </p>
            </div>

            {/* WhatsApp */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
              <span className="text-[11px] font-mono font-bold text-slate-500 uppercase block tracking-wider">
                WhatsApp / Celular
              </span>
              <p className="font-mono font-bold text-slate-900 text-sm sm:text-base mt-0.5">
                {displayPhone}
              </p>
            </div>

            {/* Login */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
              <span className="text-[11px] font-mono font-bold text-slate-500 uppercase block tracking-wider">
                Login (Nome de Usuário)
              </span>
              <p className="font-mono font-bold text-slate-900 text-sm sm:text-base mt-0.5">
                {displayLogin}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 2B. MINHAS INDICAÇÕES + MEUS GANHOS (Motorista/Motoboy) ou MEUS CRÉDITOS (Passageiro) */}
      {!isAppUserAdmin(currentUser) && (() => {
        const isDriverOrMoto = isUserDriver || isUserMotoboy;

        const findBonusPayment = (item: ReferralCandidateItem) =>
          myBonusPayments.find((p) => {
            const meta = parseReferralBonusMeta(p.comprovante_url, p.chave_pix, p.valor);
            const idMatch = meta.indicatedId && String(item.id || '') && meta.indicatedId === String(item.id);
            const emailMatch =
              meta.indicatedEmail &&
              item.email &&
              meta.indicatedEmail.toLowerCase() === item.email.toLowerCase();
            return Boolean(idMatch || emailMatch);
          });

        const referralItems = myReferrals.map((item) => {
          const isPass = isPassengerReferralRole(item.tipo);
          const matchedPayment = findBonusPayment(item);
          const meta = matchedPayment
            ? parseReferralBonusMeta(matchedPayment.comprovante_url, matchedPayment.chave_pix, matchedPayment.valor)
            : null;
          const requiredRides = isPass ? PASSENGER_REFERRAL_REQUIRED_RIDES : REFERRAL_REQUIRED_RIDES;
          const bonusAmount = isPass ? PASSENGER_REFERRAL_BONUS_AMOUNT : REFERRAL_BONUS_AMOUNT;
          const ridesCount = Math.max(
            Number(item.ridesCount || 0),
            item.bonusPaid || matchedPayment ? requiredRides : 0
          );
          const isPaidFriday = Boolean(
            meta?.paidFriday || String(matchedPayment?.status || '').toLowerCase() === 'pago_sexta'
          );
          const isEarned = Boolean(isPaidFriday || item.bonusPaid || ridesCount >= requiredRides || matchedPayment);
          const typeLabel = isPass
            ? 'Passageiro'
            : String(item.categoria || item.tipo || '').toLowerCase().includes('moto')
            ? 'Motoboy'
            : getReferralRoleDisplayLabel(item.tipo, item.categoria || meta?.indicatedCategory);
          const statusLabel = isPaidFriday
            ? 'Pago'
            : isEarned
            ? isPass
              ? 'Liberado'
              : 'Ganho (aguardando sexta)'
            : `Pendente (${Math.min(ridesCount, requiredRides)}/${requiredRides})`;
          return {
            id: String(item.id || item.email),
            name: item.nome || 'Indicado',
            typeLabel,
            isPass,
            statusLabel,
            isEarned,
            isPaidFriday,
            bonusAmount,
          };
        });

        const totalBonusEarned = Number(
          referralItems.filter((r) => r.isEarned).reduce((acc, r) => acc + r.bonusAmount, 0).toFixed(2)
        );
        const totalBonusPending = Number(
          referralItems
            .filter((r) => (r.isPass ? !r.isEarned : !r.isPaidFriday))
            .reduce((acc, r) => acc + r.bonusAmount, 0)
            .toFixed(2)
        );
        const passengerPendingCredit = Number(
          referralItems
            .filter((r) => r.isPass && !r.isEarned)
            .reduce((acc, r) => acc + r.bonusAmount, 0)
            .toFixed(2)
        );

        // Cálculos reais de MEUS GANHOS (85% líquido já com 15% descontado — sem mostrar valor do passageiro)
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()).getTime();
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

        const completedDriverRides = myDriverRides.filter((r) => isFinalizedRideStatus(r.status));

        const getNetEarning = (r: Ride): number =>
          typeof r.driverEarnings === 'number' && r.driverEarnings > 0
            ? Number(r.driverEarnings.toFixed(2))
            : Number((Math.max(0, Number(r.originalPrice ?? r.price ?? 0)) * 0.85).toFixed(2));

        let earnedToday = 0;
        let earnedWeek = 0;
        let earnedMonth = 0;
        let earnedAllRidesNet = 0;

        for (const r of completedDriverRides) {
          const net = getNetEarning(r);
          earnedAllRidesNet += net;
          const rawDate = r.createdAt || '';
          const ts = rawDate ? new Date(rawDate).getTime() : NaN;
          if (!Number.isNaN(ts)) {
            if (ts >= startOfToday) earnedToday += net;
            if (ts >= startOfWeek) earnedWeek += net;
            if (ts >= startOfMonth) earnedMonth += net;
          }
        }

        const totalAlreadyReceived = Number(
          myWithdrawalPayments
            .filter((p) => {
              const st = String(p.status || '').toLowerCase();
              return ['pago', 'paid', 'concluido', 'concluído', 'aprovado', 'approved', 'pago_sexta', 'confirmed'].includes(st);
            })
            .reduce((acc, p) => acc + Math.max(0, Number(p.valor || 0)), 0)
            .toFixed(2)
        );
        const pendingToReceive = Number(Math.max(0, earnedAllRidesNet - totalAlreadyReceived).toFixed(2));
        const recentDriverRides = completedDriverRides.slice(0, 8);

        const paidCashCommissionRideIds = extractPaidCashCommissionRideIds(myAllPayments, completedDriverRides);
        const unpaidCashRides = completedDriverRides.filter(
          (r) => isCashPaymentMethod(r.paymentMethod) && !paidCashCommissionRideIds.has(String(r.id))
        );
        const cashCommissionOwed15 = Number(
          unpaidCashRides.reduce((acc, r) => acc + getRideCashSplit(r).commission15, 0).toFixed(2)
        );
        const cashFridayInfo = getNextFridaySettlementInfo(unpaidCashRides);
        const pixCardPendingGross = Number(
          completedDriverRides
            .filter((r) => isDigitalPixOrCardPaymentMethod(r.paymentMethod) && !r.repassado)
            .reduce((acc, r) => acc + getNetEarning(r), 0)
            .toFixed(2)
        );
        const pixCardPayoutAvailable = Number(Math.max(0, pixCardPendingGross - totalAlreadyReceived).toFixed(2));
        const cashDiscountOnFridayPayout = Number(
          Math.min(pixCardPayoutAvailable, cashCommissionOwed15).toFixed(2)
        );
        const finalFridayPixPayout = Number(
          Math.max(0, pixCardPayoutAvailable - cashCommissionOwed15).toFixed(2)
        );
        const remainingCashCommissionToPay = Number(
          Math.max(0, cashCommissionOwed15 - pixCardPayoutAvailable).toFixed(2)
        );

        const handleCopyReferralCodeOnly = () => {
          if (!referralCode) return;
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(referralCode);
            }
          } catch {}
          setCopiedCodeCard(true);
          setTimeout(() => setCopiedCodeCard(false), 2500);
        };

        const handleShareReferral = () => {
          if (!referralCode) return;
          const audience = isUserMotoboy ? 'motoboy' : isUserDriver ? 'driver' : 'passenger';
          shareReferralWithLogo(referralCode, audience).catch(() => {});
        };

        return (
          <div className="space-y-5">
            {/* MINHAS INDICAÇÕES */}
            <div className="bg-white border-2 border-[#ff6a00]/40 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#ff6a00] border border-orange-200 flex items-center justify-center shrink-0">
                    <Gift className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg uppercase">
                      Minhas Indicações
                    </h3>
                    <p className="text-xs text-slate-600 font-medium">
                      {isDriverOrMoto
                        ? 'R$ 10 na 1ª corrida do passageiro • R$ 50 nas 10 corridas do motorista/motoboy'
                        : 'R$ 10 de crédito quando quem você indicou fizer a 1ª corrida'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Código de indicação grande + COPIAR + COMPARTILHAR */}
              <div className="bg-slate-950 text-white rounded-2xl p-4 sm:p-5 space-y-3 text-center">
                <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-amber-300 block">
                  Seu código de indicação
                </span>
                <p className="font-mono font-black text-3xl sm:text-4xl tracking-widest text-white select-all">
                  {referralCode || '—'}
                </p>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyReferralCodeOnly}
                    disabled={!referralCode}
                    className="py-3 px-4 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-heading font-black text-xs sm:text-sm uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {copiedCodeCard ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedCodeCard ? 'COPIADO!' : 'COPIAR'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleShareReferral}
                    disabled={!referralCode}
                    className="py-3 px-4 rounded-xl bg-[#ff6a00] hover:bg-[#e05e00] text-white font-heading font-black text-xs sm:text-sm uppercase flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>COMPARTILHAR</span>
                  </button>
                </div>
              </div>

              {/* Resumo de quantidade, pendente e já ganho */}
              <div className={`grid gap-2.5 ${isDriverOrMoto ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 text-center">
                  <span className="text-[11px] font-bold text-slate-500 uppercase block">Indicados</span>
                  <p className="font-heading font-black text-xl text-slate-950 mt-0.5">{referralItems.length}</p>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-center">
                  <span className="text-[11px] font-bold text-amber-800 uppercase block">Bônus pendente</span>
                  <p className="font-heading font-black text-base sm:text-lg text-[#ff6a00] mt-0.5">
                    {formatBRL(totalBonusPending)}
                  </p>
                </div>
                {isDriverOrMoto && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-center">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase block">Já ganho</span>
                    <p className="font-heading font-black text-base sm:text-lg text-emerald-700 mt-0.5">
                      {formatBRL(totalBonusEarned)}
                    </p>
                  </div>
                )}
              </div>

              {/* Lista de indicados */}
              {isLoadingMyReferrals ? (
                <div className="py-5 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[#ff6a00]" />
                  <span>Carregando indicações...</span>
                </div>
              ) : referralItems.length === 0 ? (
                <div className="py-5 px-4 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                  <p className="text-sm font-heading font-black text-slate-700">
                    Nenhuma indicação ainda
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {referralItems.map((ref) => (
                    <div
                      key={ref.id}
                      className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-heading font-black text-slate-950 text-sm truncate">{ref.name}</p>
                        <div className="flex items-center gap-2 flex-wrap mt-0.5">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-300 text-slate-700">
                            {ref.typeLabel}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                              ref.isEarned
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                : 'bg-amber-50 text-amber-800 border-amber-300'
                            }`}
                          >
                            {ref.statusLabel}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono font-black text-sm text-slate-950 shrink-0">
                        {formatBRL(ref.bonusAmount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* MEUS GANHOS (Exclusivo Motorista e Motoboy) */}
            {isDriverOrMoto ? (
              <div className="bg-white border-2 border-emerald-500/40 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg uppercase">
                      Meus Ganhos
                    </h3>
                    <p className="text-xs text-slate-600 font-medium">
                      Valores já com 15% descontado (85% seu)
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">Hoje</span>
                    <p className="font-heading font-black text-base sm:text-lg text-slate-950 mt-0.5">
                      {formatBRL(earnedToday)}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">Semana</span>
                    <p className="font-heading font-black text-base sm:text-lg text-slate-950 mt-0.5">
                      {formatBRL(earnedWeek)}
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                    <span className="text-[11px] font-bold text-slate-500 uppercase block">Mês</span>
                    <p className="font-heading font-black text-base sm:text-lg text-slate-950 mt-0.5">
                      {formatBRL(earnedMonth)}
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3">
                    <span className="text-[11px] font-bold text-emerald-800 uppercase block">Total recebido</span>
                    <p className="font-heading font-black text-base sm:text-lg text-emerald-700 mt-0.5">
                      {formatBRL(totalAlreadyReceived)}
                    </p>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 col-span-2 sm:col-span-2">
                    <span className="text-[11px] font-bold text-amber-800 uppercase block">Pendente para receber</span>
                    <p className="font-heading font-black text-lg text-[#ff6a00] mt-0.5">
                      {formatBRL(pendingToReceive)}
                    </p>
                  </div>
                </div>

                {/* COMISSÃO A PAGAR PARA A RACE (15% DAS CORRIDAS EM DINHEIRO) */}
                <div className="bg-amber-50/80 border-2 border-amber-400 rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2 border-b border-amber-200 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 border border-amber-300 flex items-center justify-center shrink-0">
                        <Banknote className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-heading font-black text-xs sm:text-sm uppercase text-slate-950">
                          Comissão a pagar para a RACE
                        </h4>
                        <p className="text-[11px] font-medium text-amber-900">
                          15% das corridas recebidas em dinheiro • Semana fecha quinta 23:59, acerto sexta
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-heading font-black px-2 py-1 rounded-lg border shrink-0 ${
                        cashCommissionOwed15 > 0
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      }`}
                    >
                      {cashCommissionOwed15 > 0 ? 'PENDENTE' : 'EM DIA'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="bg-white border border-amber-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold uppercase text-slate-500 block">
                        Total 15% em dinheiro
                      </span>
                      <p className="font-heading font-black text-lg text-rose-700 mt-0.5">
                        {formatBRL(cashCommissionOwed15)}
                      </p>
                    </div>
                    <div className="bg-white border border-amber-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold uppercase text-slate-500 block">
                        Corridas em dinheiro
                      </span>
                      <p className="font-heading font-black text-lg text-slate-950 mt-0.5">
                        {unpaidCashRides.length} {unpaidCashRides.length === 1 ? 'corrida' : 'corridas'}
                      </p>
                    </div>
                    <div className="bg-white border border-amber-200 rounded-xl p-3">
                      <span className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-amber-700" />
                        <span>Vencimento sexta</span>
                      </span>
                      <p className="font-heading font-black text-base text-amber-900 mt-0.5">
                        {cashFridayInfo.settlementFridayLabel}
                      </p>
                    </div>
                  </div>

                  {pixCardPayoutAvailable > 0 && (
                    <div className="bg-white border border-emerald-300 rounded-xl p-3 space-y-1.5 text-xs">
                      <p className="font-heading font-black uppercase text-[11px] text-emerald-900">
                        Acerto de Sexta (Desconto automático no repasse Pix/Cartão)
                      </p>
                      <div className="flex items-center justify-between text-slate-700">
                        <span>Repasse Pix/Cartão a receber (85%):</span>
                        <span className="font-mono font-bold text-slate-950">{formatBRL(pixCardPayoutAvailable)}</span>
                      </div>
                      {cashDiscountOnFridayPayout > 0 && (
                        <div className="flex items-center justify-between text-rose-700">
                          <span>(-) Comissão 15% em dinheiro devida:</span>
                          <span className="font-mono font-bold">-{formatBRL(cashDiscountOnFridayPayout)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between border-t border-slate-200 pt-1.5 font-heading font-black text-emerald-700">
                        <span>(=) Repasse final na sexta:</span>
                        <span className="font-mono text-sm">{formatBRL(finalFridayPixPayout)}</span>
                      </div>
                      {remainingCashCommissionToPay > 0 && (
                        <div className="flex items-center justify-between text-rose-700 font-bold pt-0.5">
                          <span>Saldo restante a pagar para a RACE:</span>
                          <span className="font-mono">{formatBRL(remainingCashCommissionToPay)}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {unpaidCashRides.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-heading font-black uppercase text-amber-900">
                        Corridas em dinheiro pendentes de acerto
                      </p>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                        {unpaidCashRides.map((cr) => {
                          const split = getRideCashSplit(cr);
                          const dt = cr.createdAt ? new Date(cr.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
                          return (
                            <div
                              key={`cash-${cr.id}`}
                              className="bg-white border border-amber-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-slate-900 truncate">
                                  {cr.passengerName || 'Cliente'} • {cr.destination?.address || cr.pickup?.address || 'Entrega/Corrida'}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {dt ? `${dt} • ` : ''}Total: {formatBRL(split.total)}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="text-[10px] font-bold uppercase text-rose-700 block">15% RACE</span>
                                <span className="font-mono font-black text-rose-700">{formatBRL(split.commission15)}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  <h4 className="text-xs font-heading font-black uppercase text-slate-700">
                    Últimas corridas (seu ganho líquido)
                  </h4>
                  {isLoadingDriverEarnings ? (
                    <div className="py-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                      <span>Carregando ganhos...</span>
                    </div>
                  ) : recentDriverRides.length === 0 ? (
                    <div className="py-4 px-4 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300">
                      <p className="text-xs sm:text-sm font-bold text-slate-600">
                        Nenhuma corrida finalizada ainda
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {recentDriverRides.map((r) => {
                        const dateStr = r.createdAt
                          ? new Date(r.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
                          : '';
                        const payLabel = formatPaymentMethodUpper(r.paymentMethod);
                        return (
                          <div
                            key={r.id}
                            className="p-3 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 truncate">
                                {r.destination?.address || r.pickup?.address || 'Corrida finalizada'}
                              </p>
                              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                {dateStr && (
                                  <span className="text-[11px] font-mono text-slate-500">{dateStr}</span>
                                )}
                                <span
                                  className={`text-[10px] font-heading font-black px-1.5 py-0.5 rounded border ${
                                    payLabel === 'DINHEIRO'
                                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                                      : payLabel === 'NÃO INFORMADO'
                                      ? 'bg-slate-200 text-slate-700 border-slate-300'
                                      : 'bg-blue-100 text-blue-900 border-blue-300'
                                  }`}
                                >
                                  {payLabel}
                                </span>
                              </div>
                            </div>
                            <span className="font-mono font-black text-sm text-emerald-700 shrink-0">
                              {formatBRL(getNetEarning(r))}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* MEUS CRÉDITOS (Exclusivo Passageiro) */
              <div className="bg-white border-2 border-blue-500/40 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
                <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg uppercase">
                      Meus Créditos
                    </h3>
                    <p className="text-xs text-slate-600 font-medium">
                      R$ 10 quando quem você indicou fizer a 1ª corrida
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                    <span className="text-xs font-bold text-emerald-800 uppercase block">
                      Crédito disponível para corrida
                    </span>
                    <p className="font-heading font-black text-2xl sm:text-3xl text-emerald-700 mt-1">
                      {formatBRL(creditBalance)}
                    </p>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                    <span className="text-xs font-bold text-amber-800 uppercase block">
                      Crédito pendente
                    </span>
                    <p className="font-heading font-black text-2xl sm:text-3xl text-[#ff6a00] mt-1">
                      {formatBRL(passengerPendingCredit)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* 3. ENDEREÇO COM MEU GPS */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-emerald-600" />
            <h3 className="font-heading font-black text-slate-950 text-base sm:text-lg">
              Endereço com Meu GPS
            </h3>
          </div>

          <button
            type="button"
            onClick={handleUpdateGps}
            disabled={isLocating}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-heading font-black text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs disabled:opacity-50"
          >
            <Crosshair className={`w-3.5 h-3.5 ${isLocating ? 'animate-spin' : ''}`} />
            <span>{isLocating ? 'Buscando GPS preciso...' : 'Atualizar com Meu GPS'}</span>
          </button>
        </div>

        {gpsStatus && (
          <div className={`border rounded-2xl p-3 text-xs font-bold space-y-2 ${
            gpsPermissionDenied
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : gpsStatus === GPS_MANUAL_FALLBACK_MESSAGE
              ? 'bg-slate-100 border-slate-300 text-slate-800'
              : 'bg-emerald-50 border-emerald-300 text-emerald-900'
          }`}>
            <div className="flex items-start gap-2">
              <CheckCircle2 className={`w-4 h-4 shrink-0 mt-0.5 ${
                gpsPermissionDenied
                  ? 'text-amber-600'
                  : gpsStatus === GPS_MANUAL_FALLBACK_MESSAGE
                  ? 'text-slate-600'
                  : 'text-emerald-600'
              }`} />
              <span className="leading-relaxed">
                {gpsPermissionDenied ? GPS_PERMISSION_DENIED_MESSAGE : gpsStatus}
              </span>
            </div>
            {(gpsPermissionDenied || gpsStatus === GPS_MANUAL_FALLBACK_MESSAGE) && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleUpdateGps}
                  disabled={isLocating}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-800 hover:bg-emerald-50 text-xs font-bold cursor-pointer"
                >
                  Tentar de novo
                </button>
                {gpsPermissionDenied && (
                  <button
                    type="button"
                    onClick={() => {
                      const opened = openAppLocationSettings();
                      if (!opened) void handleUpdateGps();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    Abrir Configurações
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-mono font-bold text-slate-500">
            <Navigation className="w-3.5 h-3.5 text-[#ff6a00]" />
            <span>Localização Atual Detectada em Indaiatuba:</span>
          </div>
          <p className="font-heading font-black text-slate-900 text-sm sm:text-base">
            {activeAddress}
          </p>
          <p className="text-[11px] text-slate-500 font-mono">
            Cidade oficial: Indaiatuba - SP &bull; GPS ativo e calibrado
          </p>
        </div>
      </div>

      {/* 4. ATALHOS RÁPIDOS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={onNavigateToHistory}
          className="p-4 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-xs transition-all cursor-pointer text-left flex items-center gap-3 group active:scale-95"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200 group-hover:bg-[#ff6a00] group-hover:text-white transition-colors">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <strong className="block text-slate-900 font-heading font-black text-xs sm:text-sm">
              Minhas Atividades
            </strong>
            <span className="text-[11px] text-slate-500 font-medium">
              Histórico de corridas
            </span>
          </div>
        </button>

        {onOpenSupport && (
          <button
            type="button"
            onClick={onOpenSupport}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-xs transition-all cursor-pointer text-left flex items-center gap-3 group active:scale-95"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center border border-blue-200 group-hover:bg-blue-600 group-hover:text-white transition-colors">
              <Headphones className="w-5 h-5" />
            </div>
            <div>
              <strong className="block text-slate-900 font-heading font-black text-xs sm:text-sm">
                Suporte RACE
              </strong>
              <span className="text-[11px] text-slate-500 font-medium">
                {supportPhone}
              </span>
            </div>
          </button>
        )}

        {onOpenShare && (
          <button
            type="button"
            onClick={onOpenShare}
            className="p-4 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-xs transition-all cursor-pointer text-left flex items-center gap-3 group active:scale-95"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
              <Share2 className="w-5 h-5" />
            </div>
            <div>
              <strong className="block text-slate-900 font-heading font-black text-xs sm:text-sm">
                Compartilhar App
              </strong>
              <span className="text-[11px] text-slate-500 font-medium">
                Indicar para amigos
              </span>
            </div>
          </button>
        )}
      </div>

      {/* 4B. SOM DA CHAMADA (Para Motorista e Motoboy) */}
      {(isUserDriver || isUserMotoboy) && !isAppUserAdmin(currentUser) && (
        <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-md space-y-3.5">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#ff6a00] border border-orange-200 flex items-center justify-center shrink-0">
                {isCallAudioOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5 text-rose-600" />}
              </div>
              <div>
                <h3 className="font-heading font-black text-slate-950 text-base">
                  Som da Chamada
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  Toque alto e vibração forte quando chegar nova corrida (até 30s)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !isCallAudioOn;
                setAudioEnabled(next);
                setIsCallAudioOn(next);
                setIsTestLowVolume(!next || isAudioBlockedOrLowVolume());
                if (!next) {
                  stopIncomingCallRingtone();
                }
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-heading font-black border cursor-pointer shrink-0 ${
                isCallAudioOn
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-rose-50 text-rose-700 border-rose-300'
              }`}
            >
              {isCallAudioOn ? 'Som Ativado' : 'Som Desligado'}
            </button>
          </div>

          {(!isCallAudioOn || isTestLowVolume) && (
            <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-2xl px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
              <VolumeX className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Aumente o volume para ouvir as chamadas!</span>
            </div>
          )}

          {callSoundTestNotice && (
            <div className="bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-2xl px-3.5 py-2.5 text-xs font-bold">
              {callSoundTestNotice}
            </div>
          )}

          <button
            type="button"
            onClick={async () => {
              if (isTestingCallSound) {
                stopIncomingCallRingtone();
                setCallSoundTestNotice(null);
                return;
              }
              const res = await testIncomingCallRingtone();
              setIsCallAudioOn(true);
              setIsTestLowVolume(res.lowVolume);
              setCallSoundTestNotice(
                res.lowVolume
                  ? 'Aumente o volume para ouvir as chamadas!'
                  : 'Tocando som da chamada e vibrando o celular! Se estiver baixo, aumente o volume para ouvir as chamadas!'
              );
            }}
            className={`w-full py-3.5 px-5 rounded-2xl font-heading font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2.5 shadow-md transition-all cursor-pointer active:scale-[0.99] ${
              isTestingCallSound
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-slate-950 hover:bg-slate-800 text-white'
            }`}
          >
            <Volume2 className={`w-5 h-5 ${isTestingCallSound ? 'animate-bounce' : 'text-[#ff6a00]'}`} />
            <span>{isTestingCallSound ? 'PARAR SOM' : 'TESTAR SOM'}</span>
          </button>
        </div>
      )}

      {/* 5. QUERO SER MOTORISTA, SUPORTE NO WHATSAPP & PRIVACIDADE LGPD */}
      <div className="space-y-3 pt-1">
        {onWantToBeDriver && currentUser?.role === 'passenger' && (
          <button
            type="button"
            onClick={onWantToBeDriver}
            className="w-full py-4 px-5 bg-[#ff6a00] hover:bg-[#e05e00] active:scale-[0.99] text-white font-heading font-black text-sm sm:text-base rounded-2xl shadow-lg shadow-[#ff6a00]/20 transition-all flex items-center justify-center gap-2.5 uppercase tracking-wider cursor-pointer"
          >
            <Car className="w-5 h-5 shrink-0" />
            <span>Quero ser motorista RACE</span>
          </button>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="text-xs sm:text-sm text-slate-900 space-y-0.5">
            <p className="font-heading font-black">Suporte RACE - Precisa de ajuda?</p>
            <p className="font-bold text-slate-700">📞 Ligar: {supportPhone}</p>
            <p className="font-bold text-slate-700">💬 WhatsApp: {supportPhone}</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={getSupportTelHref()}
              className="py-3 px-4 bg-slate-950 hover:bg-slate-800 active:scale-[0.99] text-white font-heading font-black text-xs sm:text-sm rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 uppercase tracking-wider"
            >
              <Phone className="w-4 h-4 text-amber-400 shrink-0" />
              <span>LIGAR</span>
            </a>
            <a
              href={getSupportWhatsappUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white font-heading font-black text-xs sm:text-sm rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 uppercase tracking-wider"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>WHATSAPP</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setOpenLegalDoc('termos')}
            className="w-full py-3.5 px-4 bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-900 border-2 border-slate-200 hover:border-[#ff6a00]/60 font-heading font-black text-xs sm:text-sm rounded-2xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-[#ff6a00] shrink-0" />
            <span>Termos de Uso</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenLegalDoc('privacidade')}
            className="w-full py-3.5 px-4 bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-900 border-2 border-slate-200 hover:border-emerald-500/60 font-heading font-black text-xs sm:text-sm rounded-2xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Política de Privacidade</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenLegalDoc('contrato')}
            className="w-full py-3.5 px-4 bg-white hover:bg-slate-50 active:scale-[0.99] text-slate-900 border-2 border-slate-200 hover:border-blue-500/60 font-heading font-black text-xs sm:text-sm rounded-2xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Contrato de Parceria</span>
          </button>
        </div>
      </div>

      {/* 6. BOTÃO SAIR DA CONTA */}
      <div className="pt-1">
        <button
          type="button"
          onClick={onLogout}
          className="w-full py-4 bg-slate-950 hover:bg-slate-900 active:scale-95 text-white font-heading font-black text-sm sm:text-base rounded-2xl shadow-md transition-all cursor-pointer border border-zinc-800 flex items-center justify-center gap-2.5 uppercase tracking-wider"
        >
          <LogOut className="w-5 h-5 text-rose-500" />
          <span>Sair da Minha Conta</span>
        </button>
      </div>

      <ForgotPasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        initialIdentifier={currentUser?.email || ''}
        onPasswordResetSuccess={(_id, msg) => {
          setIsChangePasswordOpen(false);
          setProfileErrorMsg(null);
          setProfileSuccessMsg(msg || 'Senha alterada com sucesso!');
          setTimeout(() => setProfileSuccessMsg(null), 6000);
        }}
      />

      <LegalDocumentModal
        doc={openLegalDoc}
        onClose={() => setOpenLegalDoc(null)}
      />
    </div>
  );
};
