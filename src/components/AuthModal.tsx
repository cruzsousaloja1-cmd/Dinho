import React, { useState } from 'react';
import { AppUser, Driver, VehicleCategory } from '../types';
import { 
  validateComfortEligibility, 
  COMFORT_POPULAR_MODELS, 
  ComfortValidationResult 
} from '../services/vehicleValidationService';
import { WEEKLY_SUBSCRIPTION_PRICE } from '../services/pricingService';
import { 
  X, 
  LogIn, 
  UserPlus, 
  Car, 
  Bike, 
  ShieldCheck, 
  Lock, 
  Eye, 
  EyeOff, 
  Sparkles, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowRight,
  Zap,
  Camera
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { verifyUserLoginAsync, saveUserAccount, isAppUserAdmin } from '../services/userService';
import { compressImageToMax200KB } from '../utils/imageCompression';
import { isValidEmail, isValidWhatsApp11, isValidPassword } from '../utils/security';
import { validateCNH, validateCPF, validatePlate } from '../utils/documentValidation';
import { LegalConsentSection } from './LegalConsentSection';
import { checkDuplicateRegistrationSupabase, saveDriverApplicationSupabase } from '../supabase';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthSuccess: (user: AppUser, driver?: Driver) => void;
  onOpenPrivacyPage?: () => void;
  initialMode?: 'login' | 'register';
  initialRole?: 'passenger' | 'driver';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onAuthSuccess,
  onOpenPrivacyPage,
  initialMode = 'login',
  initialRole = 'passenger',
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [role, setRole] = useState<'passenger' | 'driver'>(initialRole);

  // Form Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatar, setAvatar] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Driver-specific fields
  const [driverCategory, setDriverCategory] = useState<VehicleCategory>('confort');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [cpf, setCpf] = useState('');
  const [cnh, setCnh] = useState('');
  const [cnhFrontPhoto, setCnhFrontPhoto] = useState('');
  const [cnhBackPhoto, setCnhBackPhoto] = useState('');
  const [crlvPhoto, setCrlvPhoto] = useState('');

  // Validation & Feedback
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [comfortNotice, setComfortNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [acceptedContract, setAcceptedContract] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedLgpd, setAcceptedLgpd] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToMax200KB(file);
      if (compressed) {
        setAvatar(compressed);
        setErrorMessage(null);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao processar foto selecionada (máx 2MB).');
    }
  };

  const handleDocUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToMax200KB(file);
      if (compressed) {
        setter(compressed);
        setErrorMessage(null);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Erro ao processar documento selecionado (máx 2MB).');
    }
  };

  if (!isOpen) return null;

  // Real-time comfort evaluation
  const comfortCheck: ComfortValidationResult = validateComfortEligibility(
    vehicleModel,
    parseInt(vehicleYear, 10) || 0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setComfortNotice(null);

    if (!email || !password) {
      setErrorMessage('Por favor, preencha o login (e-mail) e a senha.');
      return;
    }

    if (password.length < 4) {
      setErrorMessage('A senha deve ter pelo menos 4 caracteres.');
      return;
    }

    if (mode === 'login') {
      setIsSubmitting(true);
      try {
        const res = await verifyUserLoginAsync(email, password);
        if (!res.success || !res.user) {
          setErrorMessage(res.error || 'Login ou senha incorretos.');
          return;
        }
        if (isAppUserAdmin(res.user)) {
          const cleanAdminUser: AppUser = {
            ...res.user,
            role: 'admin',
            tipo: 'ADM',
            isAdmin: true,
            placa: '',
            driverData: undefined,
          };
          try {
            confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
          } catch {}
          onAuthSuccess(cleanAdminUser, undefined);
          onClose();
          return;
        }
        try {
          confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
        } catch {}
        onAuthSuccess(res.user, res.driver);
        onClose();
        return;
      } finally {
        setIsSubmitting(false);
      }
    }

    if (mode === 'register') {
      const cleanEmail = email.replace(/\s+/g, '').trim().toLowerCase();
      const cleanPhone = phone.replace(/\D/g, '');

      if (!avatar) {
        setErrorMessage('Adicione sua foto para concluir o cadastro.');
        return;
      }
      if (!name || !cleanPhone) {
        setErrorMessage('Por favor, informe seu nome completo e telefone.');
        return;
      }
      if (!isValidEmail(cleanEmail)) {
        setErrorMessage('E-mail inválido. Digite um e-mail válido com @ e .com (ex: nome@dominio.com).');
        return;
      }
      if (!isValidWhatsApp11(cleanPhone)) {
        setErrorMessage('WhatsApp inválido! Informe exatamente 11 dígitos com DDD + 9 (ex: 19999999999).');
        return;
      }
      if (!isValidPassword(password)) {
        setErrorMessage('A senha de cadastro deve conter no mínimo 6 dígitos.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage('A confirmação de senha não confere com a senha digitada.');
        return;
      }
      if (role !== 'passenger' && (!acceptedContract || !acceptedTerms || !acceptedLgpd || !acceptedPrivacy)) {
        setErrorMessage('Marque os 4 documentos para trabalhar');
        return;
      }
      let normalizedAuthPlate = vehiclePlate.trim().toUpperCase();
      let normalizedAuthCnh = cnh.trim();
      let normalizedAuthCpf = cpf.trim();
      if (role === 'driver') {
        if (!vehicleModel.trim()) {
          setErrorMessage('Faltando: Modelo do veículo. Preencha o modelo para continuar.');
          return;
        }
        if (!vehicleColor.trim()) {
          setErrorMessage('Faltando: Cor do veículo. Preencha a cor para continuar.');
          return;
        }
        if (!vehiclePlate.trim()) {
          setErrorMessage('Faltando: Placa do veículo. Preencha a placa para continuar.');
          return;
        }
        if (!cpf.trim()) {
          setErrorMessage('Faltando: CPF. Preencha seu CPF para continuar.');
          return;
        }
        const cpfCheck = validateCPF(cpf);
        if (!cpfCheck.valid) {
          setErrorMessage(cpfCheck.error || 'CPF inválido. Digite o CPF correto.');
          return;
        }
        normalizedAuthCpf = cpfCheck.normalized || normalizedAuthCpf;

        const plateCheck = validatePlate(vehiclePlate);
        if (!plateCheck.valid) {
          setErrorMessage(plateCheck.error || 'Placa inválida. Digite ABC-1234 ou ABC1D23.');
          return;
        }
        normalizedAuthPlate = plateCheck.normalized || normalizedAuthPlate;

        const cnhCheck = validateCNH(cnh);
        if (!cnhCheck.valid) {
          setErrorMessage(cnhCheck.error || 'CNH inválida.');
          return;
        }
        normalizedAuthCnh = cnhCheck.normalized || normalizedAuthCnh;

        if (!cnhFrontPhoto || !cnhBackPhoto || !crlvPhoto) {
          setErrorMessage('Envie as fotos da CNH (Frente), CNH (Verso) e CRLV para aprovação do ADM.');
          return;
        }
      }

      setIsSubmitting(true);
      try {
        const dupCheck = await checkDuplicateRegistrationSupabase({
          email: cleanEmail,
          whatsapp: cleanPhone,
        });
        if (dupCheck.isDuplicate) {
          setErrorMessage(
            dupCheck.message || 'Este e-mail já está cadastrado. Clique em Entrar ou em Esqueci minha senha.'
          );
          return;
        }

        let createdDriver: Driver | undefined = undefined;
        let finalCategory = driverCategory;
        let comfortEligible = false;
        let reason = '';

        if (role === 'driver') {
          const yearNum = parseInt(vehicleYear, 10) || 2023;
          if (driverCategory === 'confort') {
            const check = validateComfortEligibility(vehicleModel, yearNum);
            if (!check.eligible) {
              finalCategory = 'economica';
              comfortEligible = false;
              reason = `Homologado na Econômica: ${check.ruleDescription}`;
              setComfortNotice(
                `Aviso Confort: Seu ${vehicleModel} (${yearNum}) não atende à exigência mínima (${check.ruleDescription}). Homologado na categoria RACE Econômica (85% para você, 15% Race)!`
              );
            } else {
              comfortEligible = true;
              reason = `Aprovado Confort (${check.badgeText})`;
            }
          }

          const confirmedNow = new Date().toISOString();
          createdDriver = {
            id: '',
            name: name.trim() || (cleanEmail.split('@')[0].toUpperCase()),
            avatar: avatar,
            phone: cleanPhone,
            email: cleanEmail,
            cpf: normalizedAuthCpf,
            cnh: normalizedAuthCnh ? `${normalizedAuthCnh} (EAR Aprovado)` : '',
            category: finalCategory,
            vehicleModel: vehicleModel.trim(),
            vehiclePlate: normalizedAuthPlate,
            vehicleColor: vehicleColor.trim(),
            vehicleYear: parseInt(vehicleYear, 10) || 2023,
            cnhPhoto: cnhFrontPhoto,
            cnhFrontPhoto,
            cnhBackPhoto,
            crlvPhoto,
            approvalStatus: 'pendente',
            categoryConfigured: true,
            requirementsConfirmed: true,
            requirementsConfirmedAt: confirmedNow,
            documentosAceitos: true,
            dataAceite: confirmedNow,
            rating: 0,
            totalRides: 0,
            status: 'pending_approval',
            lat: -23.5615,
            lng: -46.6558,
            weeklyPlanActive: true,
            weeklyPlanExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            weeklyPlanPrice: WEEKLY_SUBSCRIPTION_PRICE,
            earningsToday: 0,
            earningsWeek: 0,
            cnhVerified: false,
            vehicleVerified: false,
            criminalRecordClear: true,
            registrationDate: confirmedNow.split('T')[0],
            comfortEligible,
            comfortEligibilityReason: reason,
          };
        }

        const confirmedAt = new Date().toISOString();
        const isMotoAuth =
          createdDriver?.category === 'moto_passageiro' || createdDriver?.category === 'moto_entrega';
        const userTipo = role === 'driver' ? (isMotoAuth ? 'motoboy' : 'driver') : 'passenger';
        const appUser: AppUser = {
          id: '',
          name: name.trim() || (cleanEmail.split('@')[0]),
          email: cleanEmail,
          phone: cleanPhone,
          whatsapp: cleanPhone,
          role: isMotoAuth ? 'motoboy' : role,
          tipo: userTipo,
          placa: createdDriver?.vehiclePlate || '',
          avatar: avatar,
          rating: 0,
          driverData: createdDriver,
        };

        const saveRes = await saveUserAccount({
          id: appUser.id,
          name: appUser.name,
          email: cleanEmail,
          phone: cleanPhone,
          whatsapp: cleanPhone,
          role: appUser.role,
          tipo: userTipo,
          placa: createdDriver?.vehiclePlate || '',
          password,
          avatar: avatar || '',
          rating: 0,
          driverData: createdDriver,
          createdAt: confirmedAt,
          documentos_aceitos: true,
          aceitou_contrato: true,
          aceitou_termos: true,
          aceitou_lgpd: true,
          data_aceite: confirmedAt,
        }, true);

        if (!saveRes.success) {
          setErrorMessage(saveRes.error || 'Erro ao concluir cadastro no Supabase.');
          return;
        }

        if (saveRes.data?.id !== undefined && saveRes.data?.id !== null) {
          appUser.id = String(saveRes.data.id);
        }

        if (createdDriver) {
          createdDriver.id = appUser.id;
          await saveDriverApplicationSupabase({
            id: appUser.id,
            email: cleanEmail,
            name: appUser.name,
            phone: cleanPhone,
            whatsapp: cleanPhone,
            category: createdDriver.category,
            vehicleModel: createdDriver.vehicleModel,
            vehicleColor: createdDriver.vehicleColor,
            vehiclePlate: createdDriver.vehiclePlate,
            vehicleYear: createdDriver.vehicleYear,
            cnh: normalizedAuthCnh || cnh,
            cpf: normalizedAuthCpf,
            avatar,
            cnhFrontPhoto,
            cnhBackPhoto,
            crlvPhoto,
            approvalStatus: 'pendente',
            online: false,
            driverStatus: 'pending_approval',
            documentosAceitos: true,
            dataAceite: confirmedAt,
          }).catch(() => {});
          if (isMotoAuth) {
            appUser.role = 'motoboy';
            appUser.tipo = 'motoboy';
          }
        }

        try {
          confetti({ particleCount: 50, spread: 60, origin: { y: 0.6 } });
        } catch {}
        onAuthSuccess(appUser, createdDriver);
        onClose();
        return;
      } finally {
        setIsSubmitting(false);
      }
    }
  };


  return (
    <div className="fixed inset-0 z-[1200] flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-6 sm:p-7 shadow-2xl relative my-auto">
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer transition-colors"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-2xl bg-slate-950 text-white flex items-center justify-center font-heading font-black text-2xl italic border border-slate-800 shadow">
            R
          </div>
          <div>
            <h3 className="font-heading font-black text-slate-950 text-xl sm:text-2xl">
              {mode === 'login' ? 'Entrar com Login e Senha' : 'Criar Cadastro RACE'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 font-medium">
              Entre direto na Central de Atendimento de Corridas
            </p>
          </div>
        </div>

        {/* Mode Switcher: Login vs Cadastro */}
        <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200 mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMessage(null);
            }}
            className={`flex-1 py-2.5 rounded-xl font-heading font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${
              mode === 'login'
                ? 'bg-amber-500 text-slate-950 shadow-md'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>Fazer Login</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMessage(null);
            }}
            className={`flex-1 py-2.5 rounded-xl font-heading font-black text-xs sm:text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${
              mode === 'register'
                ? 'bg-amber-500 text-slate-950 shadow-md'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Novo Cadastro</span>
          </button>
        </div>

        {/* Role Selector: Passageiro vs Motorista/Motoboy */}
        <div className="mb-4">
          <label className="text-xs font-bold text-slate-700 block mb-1.5">
            Perfil de Acesso:
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRole('passenger')}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                role === 'passenger'
                  ? 'bg-slate-950 text-white border-slate-900 shadow-md'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Car className="w-5 h-5 shrink-0" />
              <div>
                <span className="font-heading font-black text-xs sm:text-sm block">Passageiro</span>
                <span className="text-[11px] opacity-80 block">Solicitar corridas</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setRole('driver')}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                role === 'driver'
                  ? 'bg-slate-950 text-white border-slate-900 shadow-md'
                  : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Zap className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <span className="font-heading font-black text-xs sm:text-sm block">Motorista / Motoboy</span>
                <span className="text-[11px] opacity-80 block font-mono text-emerald-400 font-bold">85% seu • 15% Race</span>
              </div>
            </button>
          </div>
        </div>

        {/* Error or Success Feedback */}
        {successMessage && (
          <div className="mb-4 bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs sm:text-sm p-3.5 rounded-2xl font-bold flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="mb-4 bg-rose-50 border border-rose-300 text-rose-800 text-xs sm:text-sm p-3.5 rounded-2xl font-bold flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {comfortNotice && (
          <div className="mb-4 bg-purple-50 border border-purple-300 text-purple-900 text-xs sm:text-sm p-3.5 rounded-2xl font-bold flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-700 shrink-0" />
            <span>{comfortNotice}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <>
              <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-3">
                <label className="w-14 h-14 rounded-full bg-slate-200 border-2 border-amber-500 flex items-center justify-center overflow-hidden cursor-pointer shrink-0">
                  {avatar ? (
                    <img src={avatar} alt="Foto" className="w-full h-full object-cover" />
                  ) : (
                    <Camera className="w-6 h-6 text-slate-600" />
                  )}
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                </label>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-bold text-slate-900 block">Foto de Perfil * (Obrigatória)</span>
                  <span className="text-[11px] text-slate-600 block">
                    {avatar ? 'Foto anexada com sucesso' : 'Toque no círculo ao lado para enviar sua foto'}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Seu Nome Completo"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    WhatsApp / Telefone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(19) 99999-9999"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">
              Login (E-mail de Acesso) *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="seu.email@exemplo.com"
              className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Senha de Acesso *
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Mínimo 6 dígitos' : 'Sua senha'}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Confirmar Senha *
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repita sua senha"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-sm sm:text-base text-slate-950 focus:outline-none focus:border-amber-500 font-medium"
                />
              </div>
            )}
          </div>

          {/* If registering as Driver/Motoboy, show vehicle & Comfort fields */}
          {mode === 'register' && role === 'driver' && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 mt-2">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <span className="text-xs font-black uppercase text-slate-900 font-mono flex items-center gap-1.5">
                  <Car className="w-4 h-4 text-amber-700" /> Dados do Veículo & Categoria
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-0.5">
                    Categoria Desejada
                  </label>
                  <select
                    value={driverCategory}
                    onChange={(e) => setDriverCategory(e.target.value as VehicleCategory)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-amber-500"
                  >
                    <option value="confort">RACE Confort (R$ 3,50/km)</option>
                    <option value="economica">RACE Econômica (R$ 2,50/km)</option>
                    <option value="moto_passageiro">RACE Moto Passageiro</option>
                    <option value="moto_entrega">RACE Flash Entrega</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-0.5">
                    Ano de Fabricação
                  </label>
                  <input
                    type="number"
                    value={vehicleYear}
                    onChange={(e) => setVehicleYear(e.target.value)}
                    placeholder="2024"
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-0.5">
                    Placa *
                  </label>
                  <input
                    type="text"
                    required
                    value={vehiclePlate}
                    onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                    placeholder="Ex: ABC1D23"
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-mono font-bold uppercase focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-0.5">
                    Modelo *
                  </label>
                  <input
                    type="text"
                    required
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="Ex: Corolla / Argo"
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-0.5">
                    Cor *
                  </label>
                  <input
                    type="text"
                    required
                    value={vehicleColor}
                    onChange={(e) => setVehicleColor(e.target.value)}
                    placeholder="Ex: Prata"
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-0.5">
                    CPF *
                  </label>
                  <input
                    type="text"
                    required
                    value={cpf}
                    onChange={(e) => setCpf(e.target.value)}
                    placeholder="000.000.000-00"
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-mono font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-700 block mb-0.5">
                    CNH *
                  </label>
                  <input
                    type="text"
                    required
                    value={cnh}
                    onChange={(e) => setCnh(e.target.value)}
                    placeholder="00000000000"
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 font-mono font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <label className={`p-2 rounded-xl border-2 text-center cursor-pointer flex flex-col items-center justify-center min-h-[72px] ${cnhFrontPhoto ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-dashed border-slate-300 hover:border-amber-500'}`}>
                  <input type="file" accept="image/*" onChange={(e) => handleDocUpload(e, setCnhFrontPhoto)} className="hidden" />
                  {cnhFrontPhoto ? <img src={cnhFrontPhoto} alt="CNH Frente" className="w-full h-10 object-cover rounded mb-1" /> : <Camera className="w-4 h-4 text-amber-600 mb-1" />}
                  <span className="text-[10px] font-bold text-slate-800">{cnhFrontPhoto ? 'CNH Frente ✓' : 'CNH Frente *'}</span>
                </label>
                <label className={`p-2 rounded-xl border-2 text-center cursor-pointer flex flex-col items-center justify-center min-h-[72px] ${cnhBackPhoto ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-dashed border-slate-300 hover:border-amber-500'}`}>
                  <input type="file" accept="image/*" onChange={(e) => handleDocUpload(e, setCnhBackPhoto)} className="hidden" />
                  {cnhBackPhoto ? <img src={cnhBackPhoto} alt="CNH Verso" className="w-full h-10 object-cover rounded mb-1" /> : <Camera className="w-4 h-4 text-amber-600 mb-1" />}
                  <span className="text-[10px] font-bold text-slate-800">{cnhBackPhoto ? 'CNH Verso ✓' : 'CNH Verso *'}</span>
                </label>
                <label className={`p-2 rounded-xl border-2 text-center cursor-pointer flex flex-col items-center justify-center min-h-[72px] ${crlvPhoto ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-dashed border-slate-300 hover:border-amber-500'}`}>
                  <input type="file" accept="image/*" onChange={(e) => handleDocUpload(e, setCrlvPhoto)} className="hidden" />
                  {crlvPhoto ? <img src={crlvPhoto} alt="CRLV" className="w-full h-10 object-cover rounded mb-1" /> : <Camera className="w-4 h-4 text-amber-600 mb-1" />}
                  <span className="text-[10px] font-bold text-slate-800">{crlvPhoto ? 'CRLV ✓' : 'Foto CRLV *'}</span>
                </label>
              </div>

              {driverCategory === 'confort' && (
                <div className={`p-2.5 rounded-xl border text-xs font-bold ${
                  comfortCheck.eligible
                    ? 'bg-purple-100/70 border-purple-300 text-purple-950'
                    : 'bg-amber-100/70 border-amber-300 text-amber-950'
                }`}>
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <Sparkles className="w-3.5 h-3.5 text-purple-700" />
                    <span>Exigência Confort: {comfortCheck.badgeText}</span>
                  </div>
                  <p className="text-[11px] font-normal leading-tight opacity-90">
                    {comfortCheck.ruleDescription}
                  </p>
                </div>
              )}
            </div>
          )}

          {mode === 'register' && (
            <div style={{ display: role === 'passenger' ? 'none' : undefined }}>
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
            </div>
          )}

          {errorMessage && mode === 'register' && (
            <div className="bg-rose-50 border-2 border-rose-400 text-rose-800 text-xs sm:text-sm p-3.5 rounded-2xl font-bold flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
                <span>{errorMessage}</span>
              </div>
              {(errorMessage.includes('cadastrado') || errorMessage.includes('Entrar')) && (
                <div className="flex flex-wrap gap-2 pl-7">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setErrorMessage(null);
                    }}
                    className="text-xs px-3 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold cursor-pointer"
                  >
                    Entrar agora
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsForgotPasswordOpen(true)}
                    className="text-xs px-3 py-1 rounded-lg bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 font-bold cursor-pointer"
                  >
                    Esqueci minha senha
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Submit Action */}
          {(() => {
            const needsLegalDocs =
              mode === 'register' &&
              role !== 'passenger' &&
              (!acceptedContract || !acceptedTerms || !acceptedLgpd || !acceptedPrivacy);
            return (
              <button
                type="submit"
                disabled={isSubmitting}
                className={`w-full font-heading font-black py-4 rounded-xl transition-all text-sm sm:text-base flex items-center justify-center gap-2 mt-4 uppercase tracking-wider ${
                  isSubmitting
                    ? 'bg-slate-300 text-slate-600 cursor-not-allowed opacity-80'
                    : needsLegalDocs
                    ? 'bg-amber-100 hover:bg-amber-200 text-amber-950 border-2 border-amber-500 cursor-pointer'
                    : mode === 'register'
                    ? 'bg-blue-600 hover:bg-blue-500 text-white cursor-pointer shadow-lg shadow-blue-600/25 active:scale-98'
                    : 'bg-[#ff6a00] hover:bg-[#e05e00] text-white cursor-pointer shadow-lg shadow-[#ff6a00]/20 active:scale-98'
                }`}
              >
                <span>
                  {mode === 'login'
                    ? 'ENTRAR DIRETO NA CENTRAL DE ATENDIMENTO'
                    : needsLegalDocs
                    ? 'Marque os 4 documentos para trabalhar'
                    : 'CONCLUIR CADASTRO E ENTRAR NA CENTRAL DE CORRIDAS'}
                </span>
                <ArrowRight className="w-5 h-5" />
              </button>
            );
          })()}

          {mode === 'login' && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setIsForgotPasswordOpen(true)}
                className="text-xs font-bold text-slate-600 hover:text-[#ff6a00] underline underline-offset-4 cursor-pointer transition-colors"
              >
                Esqueci a senha
              </button>
            </div>
          )}
        </form>
      </div>

      <ForgotPasswordModal
        isOpen={isForgotPasswordOpen}
        onClose={() => setIsForgotPasswordOpen(false)}
        initialIdentifier={email}
        onPasswordResetSuccess={(resolvedIdentifier, msg) => {
          setMode('login');
          setEmail(resolvedIdentifier);
          setPassword('');
          setErrorMessage(null);
          setSuccessMessage(msg);
        }}
      />
    </div>
  );
};
