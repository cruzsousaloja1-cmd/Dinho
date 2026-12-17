import { AppUser, Driver, Ride, UserRole, UserTipo } from '../types';
import {
  saveUsuarioSupabase,
  getUsuarioSupabase,
  loginUsuarioSupabase,
  saveCorridaSupabase,
  deleteUsuarioSupabase,
  zerarDadosTesteSupabase,
  updateDriverOnlineStatusSupabase,
  mapSupabaseRowToDriver,
  normalizeRideCategory,
  getWorkCategoryFullTitle,
  fetchDriverApplicationsSupabase,
  mergeDriverWithApplication,
  extractPhotoFromRow,
  isPrimaryAdmEmail,
} from '../supabase';

export interface StoredUserAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  whatsapp?: string;
  login?: string;
  role: UserRole;
  tipo?: UserTipo;
  placa?: string;
  password?: string;
  avatar?: string;
  rating?: number;
  driverData?: Driver;
  rides?: Ride[];
  createdAt: string;
  indicadoPor?: string;
  codigoIndicacao?: string;
  indicadoPorCodigo?: string;
  bonusPago?: boolean;
  aceitou_contrato?: boolean;
  aceitou_termos?: boolean;
  aceitou_lgpd?: boolean;
  documentos_aceitos?: boolean;
  data_aceite?: string;
}

export const ADMIN_EMAIL = 'admin@race.com.br';

export function normalizeEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

export function isAdminTipoValue(rawTipo?: unknown): boolean {
  const normalized = String(rawTipo || '').trim().toLowerCase();
  return normalized === 'adm' || normalized === 'admin' || normalized === 'administrador';
}

export function isMotoCategoryValue(rawCat?: unknown): boolean {
  const normalized = String(rawCat || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!normalized) return false;
  if (normalized.includes('moto')) return true;
  const norm = normalizeRideCategory(normalized);
  return norm === 'moto_passageiro' || norm === 'moto_entrega';
}

export function isMotoTipoValue(rawTipo?: unknown): boolean {
  const normalized = String(rawTipo || '').trim().toLowerCase();
  return (
    normalized === 'motoboy' ||
    normalized === 'motoboy_passageiro' ||
    normalized === 'motoboy_entregas' ||
    normalized === 'moto_passageiro' ||
    normalized === 'moto_entrega' ||
    normalized === 'moto' ||
    normalized.includes('motoboy')
  );
}

export function isDriverTipoValue(rawTipo?: unknown): boolean {
  const normalized = String(rawTipo || '').trim().toLowerCase();
  return (
    normalized === 'driver' ||
    normalized === 'motorista' ||
    normalized === 'motorista_economico' ||
    normalized === 'motorista_confort' ||
    isMotoTipoValue(normalized)
  );
}

export function isPassengerTipoValue(rawTipo?: unknown): boolean {
  const normalized = String(rawTipo || '').trim().toLowerCase();
  return normalized === 'passenger' || normalized === 'passageiro' || normalized === '';
}

export function isAppUserAdmin(user?: Partial<AppUser> | null): boolean {
  if (!user) return false;
  const cleanEmail = normalizeEmail(user.email || user.login || '');
  return Boolean(
    isAdminTipoValue(user.tipo) ||
      isPrimaryAdmEmail(cleanEmail) ||
      cleanEmail === ADMIN_EMAIL ||
      user.role === 'admin' ||
      user.isAdmin
  );
}

export function isAppUserDriver(user?: Partial<AppUser> | null): boolean {
  if (!user || isAppUserAdmin(user)) return false;
  return Boolean(
    user.role === 'driver' ||
      user.role === 'motoboy' ||
      Boolean(user.driverData) ||
      isDriverTipoValue(user.tipo) ||
      isMotoCategoryValue(user.categoria)
  );
}

export function isAppUserMotoboy(
  user?: Partial<AppUser> | null,
  driver?: Partial<Driver> | null
): boolean {
  if (!user && !driver) return false;
  if (user && isAppUserAdmin(user)) return false;

  const hasHydratedDriver = Boolean(
    driver && (driver.id || driver.email || driver.vehiclePlate)
  );
  const resolvedCategory =
    (hasHydratedDriver ? driver?.category : undefined) ||
    user?.driverData?.category ||
    user?.categoria;

  if (resolvedCategory) {
    const catLower = String(resolvedCategory).trim().toLowerCase();
    if (catLower === 'economica' || catLower === 'confort') {
      return false;
    }
    if (isMotoCategoryValue(catLower)) {
      return true;
    }
  }

  return Boolean(
    user?.role === 'motoboy' ||
      isMotoTipoValue(user?.tipo) ||
      isMotoCategoryValue(user?.categoria)
  );
}

export function getConductorRoleLabel(
  user?: Partial<AppUser> | null,
  driver?: Partial<Driver> | null
): 'Motoboy' | 'Motorista' {
  return isAppUserMotoboy(user, driver) ? 'Motoboy' : 'Motorista';
}

export function getUserStorageKey(email: string): string {
  return `race_user_${normalizeEmail(email)}`;
}

export function getUserRidesStorageKey(email: string): string {
  return `race_rides_${normalizeEmail(email)}`;
}

export const LOGGED_USER_STORAGE_KEY = 'race_usuario_logado';

/**
 * Salva o usuário logado em localStorage (race_usuario_logado = { login, senha, tipo, nome, foto, ... })
 * para não pedir cadastro novamente enquanto não clicar em Sair.
 */
export function saveSessionUser(user: AppUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      localStorage.removeItem('race_current_user');
      localStorage.removeItem(LOGGED_USER_STORAGE_KEY);
      return;
    }

    let existingSaved: any = null;
    try {
      const rawExisting = localStorage.getItem(LOGGED_USER_STORAGE_KEY);
      if (rawExisting) existingSaved = JSON.parse(rawExisting);
    } catch {}

    const cleanEmail = normalizeEmail(user.email || existingSaved?.email || '');
    const resolvedLogin = (user.login || existingSaved?.login || cleanEmail).trim().toLowerCase();
    const isAdminSession =
      isAppUserAdmin(user) || isPrimaryAdmEmail(cleanEmail) || cleanEmail === ADMIN_EMAIL;
    const resolvedFoto = user.avatar !== undefined ? user.avatar : (existingSaved?.foto || existingSaved?.avatar || '');
    const resolvedDriverData = isAdminSession ? undefined : (user.driverData || existingSaved?.driverData);
    const sanitizedDriverData = resolvedDriverData
      ? (() => {
          const clone = { ...resolvedDriverData };
          delete (clone as any).password;
          return clone;
        })()
      : undefined;

    const fullSavedSession = {
      id: user.id || existingSaved?.id || '',
      login: resolvedLogin,
      email: cleanEmail,
      tipo: isAdminSession ? 'ADM' : (user.tipo || user.role || existingSaved?.tipo || 'passenger'),
      categoria: isAdminSession
        ? ''
        : (user.categoria || resolvedDriverData?.category || existingSaved?.categoria || ''),
      role: isAdminSession ? 'admin' : user.role,
      nome: user.name || existingSaved?.nome || '',
      name: user.name || existingSaved?.nome || '',
      foto: resolvedFoto,
      avatar: resolvedFoto,
      phone: user.phone || existingSaved?.phone || '',
      whatsapp: user.whatsapp || user.phone || existingSaved?.whatsapp || '',
      placa: isAdminSession ? '' : (user.placa || existingSaved?.placa || ''),
      rating: user.rating ?? existingSaved?.rating ?? 0,
      isAdmin: isAdminSession ? true : user.isAdmin,
      createdAt: user.createdAt || existingSaved?.createdAt || '',
      indicadoPor: user.indicadoPor !== undefined ? user.indicadoPor : (existingSaved?.indicadoPor || ''),
      codigoIndicacao: user.codigoIndicacao || user.driverData?.codigoIndicacao || existingSaved?.codigoIndicacao || '',
      indicadoPorCodigo:
        user.indicadoPorCodigo !== undefined
          ? user.indicadoPorCodigo
          : (existingSaved?.indicadoPorCodigo || ''),
      bonusPago: user.bonusPago ?? existingSaved?.bonusPago ?? false,
      creditBalance:
        user.creditBalance !== undefined
          ? Number(user.creditBalance || 0)
          : Number(existingSaved?.creditBalance ?? existingSaved?.saldo ?? 0),
      driverData: isAdminSession ? undefined : sanitizedDriverData,
    };

    try {
      localStorage.setItem(LOGGED_USER_STORAGE_KEY, JSON.stringify(fullSavedSession));
    } catch {
      // Caso a foto ou driverData excedam a cota, garante ao menos os dados principais em race_usuario_logado
      const compactSavedSession = {
        ...fullSavedSession,
        driverData: resolvedDriverData
          ? {
              ...resolvedDriverData,
              avatar: '',
              vehiclePhoto: '',
              cnhPhoto: '',
              cnhFrontPhoto: '',
              cnhBackPhoto: '',
              crlvPhoto: '',
            }
          : undefined,
      };
      try {
        localStorage.setItem(LOGGED_USER_STORAGE_KEY, JSON.stringify(compactSavedSession));
      } catch {
        localStorage.setItem(
          LOGGED_USER_STORAGE_KEY,
          JSON.stringify({ ...compactSavedSession, foto: '', avatar: '' })
        );
      }
    }

    const minimalSession = {
      id: fullSavedSession.id,
      name: fullSavedSession.name,
      email: fullSavedSession.email,
      login: fullSavedSession.login,
      role: fullSavedSession.role,
      tipo: fullSavedSession.tipo,
      isAdmin: fullSavedSession.isAdmin,
    };
    localStorage.setItem('race_current_user', JSON.stringify(minimalSession));
  } catch {}
}

export function getSessionUser(): AppUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawSaved =
      localStorage.getItem(LOGGED_USER_STORAGE_KEY) ||
      localStorage.getItem('race_current_user');
    if (!rawSaved) return null;
    const parsed = JSON.parse(rawSaved);
    if (!parsed || (!parsed.email && !parsed.login)) return null;

    const cleanEmail = normalizeEmail(parsed.email || parsed.login || '');
    const tipoStr = String(parsed.tipo || parsed.role || 'passenger');
    const tipoLower = tipoStr.toLowerCase().trim();
    const isAdmin =
      isAdminTipoValue(tipoStr) ||
      isPrimaryAdmEmail(cleanEmail) ||
      cleanEmail === ADMIN_EMAIL ||
      Boolean(parsed.isAdmin) ||
      parsed.role === 'admin';
      const resolvedSessionCat = isAdmin
      ? undefined
      : (parsed.categoria || parsed.driverData?.category || undefined);
    const isMoto =
      !isAdmin &&
      (parsed.role === 'motoboy' ||
        isMotoTipoValue(tipoLower) ||
        isMotoCategoryValue(resolvedSessionCat));
    const isDriver =
      !isAdmin &&
      (parsed.role === 'driver' || isDriverTipoValue(tipoLower) || isMoto);

    const role: UserRole = isAdmin ? 'admin' : isMoto ? 'motoboy' : isDriver ? 'driver' : 'passenger';

    return {
      id: String(parsed.id || ''),
      name: parsed.nome || parsed.name || '',
      email: cleanEmail,
      phone: parsed.phone || parsed.whatsapp || '',
      whatsapp: parsed.whatsapp || parsed.phone || '',
      login: parsed.login || cleanEmail,
      role,
      tipo: (isAdmin ? 'ADM' : tipoStr) as UserTipo,
      categoria: resolvedSessionCat ? String(resolvedSessionCat) : undefined,
      isAdmin: isAdmin || undefined,
      placa: isAdmin ? '' : (parsed.placa || ''),
      avatar: parsed.foto || parsed.avatar || '',
      rating: Number(parsed.rating || 0),
      createdAt: parsed.createdAt || undefined,
      indicadoPor: parsed.indicadoPor || undefined,
      codigoIndicacao: parsed.codigoIndicacao || undefined,
      indicadoPorCodigo: parsed.indicadoPorCodigo || undefined,
      bonusPago: Boolean(parsed.bonusPago),
      creditBalance: Number(parsed.creditBalance ?? parsed.saldo ?? 0),
      driverData: isAdmin ? undefined : parsed.driverData,
    };
  } catch {}
  return null;
}

/**
 * Converte uma linha da tabela public.usuarios do Supabase para AppUser e Driver
 */
export function mapSupabaseRowToAppUser(cloudUser: any): { user: AppUser; driver?: Driver } {
  const cleanEmail = normalizeEmail(cloudUser['e-mail'] || cloudUser.email || '');
  // 1. Verifica PRIMEIRO o campo tipo = ADM ou e-mail oficial do ADM (nunca usa categoria para decidir ADM nem cria driverData para ADM)
  const isCloudAdmin =
    isAdminTipoValue(cloudUser.tipo) || isPrimaryAdmEmail(cleanEmail) || cleanEmail === ADMIN_EMAIL;

  if (isCloudAdmin) {
    const adminPayload: AppUser = {
      id: String(cloudUser.id),
      name: cloudUser.nome || 'Administrador Geral',
      email: cleanEmail,
      phone: cloudUser.celular || cloudUser.whatsapp || '',
      whatsapp: cloudUser.whatsapp || cloudUser.celular || '',
      login: cloudUser.login || cleanEmail,
      role: 'admin',
      tipo: 'ADM' as UserTipo,
      isAdmin: true,
      placa: '',
      avatar: extractPhotoFromRow(cloudUser),
      rating: Number(cloudUser.rating || 0),
      driverData: undefined,
      debtAmount: 0,
      isBlockedDebt: false,
      createdAt: cloudUser.created_at || cloudUser.data_cadastro || undefined,
      indicadoPor: cloudUser.indicado_por || cloudUser.indicado_por_codigo || '',
      codigoIndicacao: cloudUser.codigo_indicacao || '',
      indicadoPorCodigo: cloudUser.indicado_por_codigo || cloudUser.indicado_por || '',
      bonusPago: Boolean(cloudUser.bonus_pago),
      creditBalance: Number(cloudUser.saldo || 0),
    };
    return { user: adminPayload, driver: undefined };
  }

  const tipoLower = String(cloudUser.tipo || '').toLowerCase().trim();
  const rawCatNorm = cloudUser.categoria ? normalizeRideCategory(cloudUser.categoria) : null;
  const isMoto =
    isMotoTipoValue(tipoLower) ||
    rawCatNorm === 'moto_passageiro' ||
    rawCatNorm === 'moto_entrega';

  const isDriver = isDriverTipoValue(tipoLower) || isMoto;

  const driverObj: Driver | undefined = isDriver ? mapSupabaseRowToDriver(cloudUser) : undefined;
  const role: UserRole = isMoto ? 'motoboy' : isDriver ? 'driver' : 'passenger';

  const userPayload: AppUser = {
    id: String(cloudUser.id),
    name: cloudUser.nome || '',
    email: cleanEmail,
    phone: cloudUser.celular || cloudUser.whatsapp || '',
    whatsapp: cloudUser.whatsapp || cloudUser.celular || '',
    login: cloudUser.login || cleanEmail,
    role,
    tipo: (cloudUser.tipo as UserTipo) || role,
    categoria: cloudUser.categoria ? String(cloudUser.categoria) : (driverObj?.category || undefined),
    isAdmin: undefined,
    placa: cloudUser.placa || '',
    avatar: extractPhotoFromRow(cloudUser),
    rating: Number(cloudUser.rating || 0),
    driverData: driverObj,
    debtAmount: Number(cloudUser.divida || 0),
    isBlockedDebt: Boolean(cloudUser.bloqueado_divida || Number(cloudUser.divida || 0) > 0),
    debtRideId: cloudUser.corrida_divida_id ? String(cloudUser.corrida_divida_id) : undefined,
    createdAt: cloudUser.created_at || cloudUser.data_cadastro || undefined,
    indicadoPor: cloudUser.indicado_por || cloudUser.indicado_por_codigo || '',
    codigoIndicacao: cloudUser.codigo_indicacao || '',
    indicadoPorCodigo: cloudUser.indicado_por_codigo || cloudUser.indicado_por || '',
    bonusPago: Boolean(cloudUser.bonus_pago),
    creditBalance: Number(cloudUser.saldo || 0),
  };

  return { user: userPayload, driver: driverObj };
}

/**
 * Sincroniza a conta do usuário diretamente no Supabase (sem armazenar dados em localStorage)
 */
export async function saveUserAccount(
  account: StoredUserAccount,
  setActiveSession: boolean = true
): Promise<{ success: boolean; data?: any; error?: string }> {
  const cleanEmail = normalizeEmail(account.email);
  if (!cleanEmail) return { success: false, error: 'E-mail inválido.' };

  const isAdminAccount =
    isAdminTipoValue(account.tipo) ||
    isPrimaryAdmEmail(cleanEmail) ||
    cleanEmail === ADMIN_EMAIL ||
    account.role === 'admin';

  const normalizedTipo = isAdminAccount
    ? 'ADM'
    : String(
        account.tipo || (account.role === 'passenger' ? 'passenger' : account.role === 'motoboy' ? 'motoboy' : 'driver')
      )
        .trim()
        .toLowerCase();

  const isMotoRoleOrCat =
    account.role === 'motoboy' ||
    normalizedTipo.includes('moto') ||
    account.driverData?.category === 'moto_passageiro' ||
    account.driverData?.category === 'moto_entrega';
  const dbTipo = isAdminAccount
    ? 'ADM'
    : account.role === 'passenger' && !normalizedTipo.includes('moto') && !normalizedTipo.includes('driver') && !normalizedTipo.includes('motorista')
    ? 'passenger'
    : isMotoRoleOrCat
    ? 'motoboy'
    : 'driver';

  const currentUserPayload: AppUser = {
    id: account.id,
    name: account.name,
    email: cleanEmail,
    phone: account.phone,
    whatsapp: account.whatsapp || account.phone,
    login: account.login || cleanEmail,
    role: isAdminAccount ? 'admin' : account.role,
    tipo: dbTipo as UserTipo,
    categoria: isAdminAccount ? '' : (account.driverData?.category || undefined),
    isAdmin: isAdminAccount || undefined,
    placa: isAdminAccount ? '' : (account.placa || account.driverData?.vehiclePlate || ''),
    avatar: account.avatar,
    rating: account.rating || 0,
    driverData: isAdminAccount ? undefined : account.driverData,
  };

  const isConfiguredDriver = Boolean(
    !isAdminAccount &&
    account.driverData?.categoryConfigured !== false &&
    account.driverData?.vehiclePlate?.trim() &&
    account.driverData?.vehicleModel?.trim()
  );

  try {
    const res = await saveUsuarioSupabase({
      nome: account.name,
      email: cleanEmail,
      celular: account.phone,
      whatsapp: account.whatsapp || account.phone,
      login: account.login || cleanEmail,
      senha: account.password,
      tipo: dbTipo,
      categoria: isAdminAccount
        ? ''
        : account.role === 'passenger'
        ? undefined
        : account.driverData?.category
        ? account.driverData.category
        : isConfiguredDriver
        ? (isMotoRoleOrCat ? 'moto_passageiro' : 'economica')
        : undefined,
      placa: isAdminAccount ? '' : account.role === 'passenger' ? undefined : (account.placa || account.driverData?.vehiclePlate || undefined),
      modelo: isAdminAccount ? '' : account.role === 'passenger' ? undefined : (account.driverData?.vehicleModel || undefined),
      cor: isAdminAccount ? undefined : account.role === 'passenger' ? undefined : (account.driverData?.vehicleColor || undefined),
      ano: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.vehicleYear || undefined),
      cnh: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.cnh || undefined),
      cpf: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.cpf || undefined),
      chave_pix: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.pixKey || undefined),
      foto_veiculo: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.vehiclePhoto || undefined),
      foto_moto:
        account.role === 'passenger' || isAdminAccount
          ? undefined
          : (account.role === 'motoboy' ||
              account.driverData?.category === 'moto_passageiro' ||
              account.driverData?.category === 'moto_entrega')
          ? (account.driverData?.vehiclePhoto || undefined)
          : undefined,
      foto_carro:
        account.role === 'passenger' || isAdminAccount
          ? undefined
          : account.role === 'driver' &&
            account.driverData?.category !== 'moto_passageiro' &&
            account.driverData?.category !== 'moto_entrega'
          ? (account.driverData?.vehiclePhoto || undefined)
          : undefined,
      cnh_frente: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.cnhFrontPhoto || account.driverData?.cnhPhoto || undefined),
      cnh_verso: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.cnhBackPhoto || undefined),
      crlv: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.crlvPhoto || undefined),
      foto_cnh: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.cnhFrontPhoto || account.driverData?.cnhPhoto || undefined),
      foto_cnh_frente: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.cnhFrontPhoto || account.driverData?.cnhPhoto || undefined),
      foto_cnh_verso: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.cnhBackPhoto || undefined),
      foto_crlv: account.role === 'passenger' || isAdminAccount ? undefined : (account.driverData?.crlvPhoto || undefined),
      exigencias_confirmadas: account.role === 'passenger' || isAdminAccount ? undefined : account.driverData?.requirementsConfirmed,
      foto_perfil: account.avatar || '',
      foto: account.avatar || '',
      avatar: account.avatar || '',
      rating: account.rating || 0,
      saldo: isAdminAccount ? undefined : (account.driverData?.walletBalance || 0),
      indicado_por: account.indicadoPor || account.driverData?.indicadoPor || undefined,
      codigo_indicacao: account.codigoIndicacao || account.driverData?.codigoIndicacao || undefined,
      indicado_por_codigo: account.indicadoPorCodigo || account.driverData?.indicadoPorCodigo || undefined,
      aceitou_contrato: account.aceitou_contrato,
      aceitou_termos: account.aceitou_termos,
      aceitou_lgpd: account.aceitou_lgpd,
      documentos_aceitos: account.documentos_aceitos,
      data_aceite: account.data_aceite,
    });

    if (!res.success) {
      return { success: false, error: res.error || 'Falha ao salvar conta no Supabase.' };
    }

    if (setActiveSession) {
      saveSessionUser({
        ...currentUserPayload,
        id: res.data?.id !== undefined && res.data?.id !== null ? String(res.data.id) : currentUserPayload.id,
        createdAt: res.data?.created_at || currentUserPayload.createdAt || account.createdAt,
        indicadoPor: res.data?.indicado_por ?? (account.indicadoPor || currentUserPayload.indicadoPor),
        codigoIndicacao:
          res.data?.codigo_indicacao ||
          account.codigoIndicacao ||
          currentUserPayload.driverData?.codigoIndicacao ||
          undefined,
        indicadoPorCodigo:
          res.data?.indicado_por_codigo ?? (account.indicadoPorCodigo || currentUserPayload.indicadoPorCodigo),
        bonusPago: Boolean(res.data?.bonus_pago ?? account.bonusPago),
      });
    }
    return res;
  } catch (cloudErr: any) {
    console.warn('Aviso de sincronização Supabase usuarios:', cloudErr);
    return { success: false, error: cloudErr?.message || 'Erro ao sincronizar conta no Supabase.' };
  }
}

export function getUserAccount(_email: string): StoredUserAccount | null {
  return null;
}

export function getStoredAdminPassword(): string | null {
  return null;
}

export function findLocalUserAccount(_identifier: string): StoredUserAccount | null {
  return null;
}

export function updateUserPasswordLocal(_identifier: string, _newPassword: string): void {
  // Senhas são persistidas exclusivamente no Supabase (public.usuarios)
}

export function verifyUserLogin(
  _emailInput: string,
  _passwordInput: string
): { success: boolean; error?: string; user?: AppUser; driver?: Driver } {
  return { success: false, error: 'Use a autenticação online do Supabase.' };
}

/**
 * Autenticação estritamente via Supabase (tabela public.usuarios)
 */
export async function verifyUserLoginAsync(
  emailInput: string,
  passwordInput: string
): Promise<{ success: boolean; error?: string; user?: AppUser; driver?: Driver }> {
  const cleanIdentifier = emailInput.trim().toLowerCase();
  if (!cleanIdentifier || !passwordInput) {
    return { success: false, error: 'Por favor, informe seu Login ou E-mail e sua senha.' };
  }

  try {
    const authRes = await loginUsuarioSupabase(cleanIdentifier, passwordInput);
    if (!authRes.success || !authRes.data) {
      return {
        success: false,
        error: authRes.error || 'Usuário não encontrado ou senha incorreta no Supabase.',
      };
    }

    let { user: userPayload, driver: driverObj } = mapSupabaseRowToAppUser(authRes.data);
    // Se for ADM (tipo = ADM ou e-mail ADM), libera direto para o Painel ADM sem consultar documentos ou categoria
    if (isAppUserAdmin(userPayload)) {
      const cleanAdminUser: AppUser = {
        ...userPayload,
        role: 'admin',
        tipo: 'ADM' as UserTipo,
        isAdmin: true,
        placa: '',
        driverData: undefined,
      };
      saveSessionUser(cleanAdminUser);
      return { success: true, user: cleanAdminUser, driver: undefined };
    }
    if (driverObj && driverObj.email) {
      try {
        const appsMap = await fetchDriverApplicationsSupabase(driverObj.email);
        const appRec = appsMap[driverObj.email.toLowerCase()];
        if (appRec) {
          driverObj = mergeDriverWithApplication(driverObj, appRec);
          userPayload = { ...userPayload, driverData: driverObj };
        }
      } catch {}
    }
    saveSessionUser(userPayload);

    return { success: true, user: userPayload, driver: driverObj };
  } catch (err) {
    console.warn('Erro ao autenticar no Supabase:', err);
    return {
      success: false,
      error: 'Erro de conexão com o Supabase. Tente novamente.',
    };
  }
}

export function getIsolatedUserRides(_currentUser: AppUser | null): Ride[] {
  return [];
}

/**
 * Salva uma nova corrida diretamente no Supabase (tabela public.corridas)
 */
export function saveIsolatedRide(ride: Ride, currentUser: AppUser | null): void {
  saveCorridaSupabase(ride, currentUser).catch((cloudErr) => {
    console.warn('Aviso de sincronização Supabase corridas:', cloudErr);
  });
}

/**
 * Remove um cadastro individual do Supabase (motorista ou passageiro)
 */
export function deleteUserAccount(email: string, id?: string): void {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || cleanEmail === ADMIN_EMAIL || isPrimaryAdmEmail(cleanEmail)) return;

  deleteUsuarioSupabase({ id, email: cleanEmail }).catch(() => {});

  const session = getSessionUser();
  if (session && normalizeEmail(session.email) === cleanEmail) {
    saveSessionUser(null);
  }
}

/**
 * Zera TODOS os dados de teste no Supabase (corridas, pagamentos e usuários não-ADM)
 */
export async function deleteAllUserAccounts(): Promise<void> {
  await zerarDadosTesteSupabase();
}

/**
 * Ativa TODOS os cadastros de motoristas/motoboys no Supabase
 */
export function activateAllDriverAccounts(currentDrivers: Driver[]): Driver[] {
  const now = new Date();

  const updatedDrivers = currentDrivers.map((driver) => {
    const isApproved = driver.approvalStatus === 'aprovado';
    const updated: Driver = {
      ...driver,
      weeklyFeePaidAt: now.toISOString(),
      weeklyFeeExpiresAt: null,
      weeklyPlanExpiresAt: null,
      weeklyPlanActive: true,
      weeklyPlanPrice: 0,
      status: isApproved ? 'online' : driver.approvalStatus === 'reprovado' ? 'offline' : 'pending_approval',
      cnhVerified: isApproved,
      vehicleVerified: isApproved,
      pendingPayment: driver.pendingPayment
        ? {
            ...driver.pendingPayment,
            status: 'approved',
          }
        : null,
    };

    if (isApproved && (driver.id || driver.email)) {
      updateDriverOnlineStatusSupabase({
        id: driver.id,
        email: driver.email,
        status: 'online',
        approvalStatus: 'aprovado',
      }).catch(() => {});
    }

    return updated;
  });

  return updatedDrivers;
}

export function getAllRegisteredPassengers(): AppUser[] {
  return [];
}

