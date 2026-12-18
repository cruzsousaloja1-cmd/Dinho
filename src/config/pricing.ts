// Configurações de Comissionamento e Precificação da Plataforma RACE
// NOVO MODELO: Motorista NÃO paga nada para trabalhar. O app Race fica com 15% de cada corrida.
// Motorista recebe 85% de cada corrida.

export const RACE_COMMISSION_PERCENT = 15; // Taxa de intermediação Race
export const DRIVER_SHARE_PERCENT = 85;     // Repasse ao Condutor
export const COMMISSION = 0.15;            // Fração padrão

export const WEEKLY_FEE = 0;               // Sem taxa fixa semanal
export const WEEKLY_FEE_TEXT = "Repasse toda sexta-feira diretamente na sua chave PIX";
export const WEEKLY_FEE_SHORT = "85% seu";
export const WEEKLY_FEE_BADGE = "85% seu • 15% Race";
export const WEEKLY_DAYS = 7;
export const ECONOMY_VS_UBER_PERCENT = 25;

// Pagamentos no app processados oficialmente via Asaas (PIX e Cartão)
export const RACE_PIX_KEY = "pagamentos@race.com.br";
export const PIX_KEY_RACE = RACE_PIX_KEY; // compatibilidade
export const RACE_PIX_KEY_TYPE = "Asaas PIX";
export const RACE_PIX_BANK = "Asaas Instituição de Pagamento";
export const RACE_PIX_NAME = "RACE Mobilidade - Asaas";

export const FINAL_RIDE_MESSAGE = "Repasse toda sexta-feira diretamente na sua chave PIX";

export const DEFAULT_SUPPORT_PHONE_DISPLAY = "(19) 92003-2074";
export const SUPPORT_PHONE_STORAGE_KEY = "race_support_phone";

export const formatSupportPhoneDisplay = (raw?: string | null): string => {
  const digits = String(raw || "").replace(/\D/g, "");
  const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return DEFAULT_SUPPORT_PHONE_DISPLAY;
};

export const getSupportPhoneDisplay = (): string => {
  if (typeof window === "undefined") return DEFAULT_SUPPORT_PHONE_DISPLAY;
  try {
    const saved = localStorage.getItem(SUPPORT_PHONE_STORAGE_KEY);
    if (!saved) return DEFAULT_SUPPORT_PHONE_DISPLAY;
    const digits = saved.replace(/\D/g, "");
    if (!digits || digits.includes("992003207") || digits.startsWith("0800")) {
      localStorage.setItem(SUPPORT_PHONE_STORAGE_KEY, DEFAULT_SUPPORT_PHONE_DISPLAY);
      return DEFAULT_SUPPORT_PHONE_DISPLAY;
    }
    return formatSupportPhoneDisplay(saved);
  } catch {
    return DEFAULT_SUPPORT_PHONE_DISPLAY;
  }
};

export const getSupportPhoneDigits = (raw?: string | null): string => {
  const digits = String(raw ?? getSupportPhoneDisplay()).replace(/\D/g, "");
  const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
  if (!local || local === "19992003207" || local.startsWith("0800")) {
    return "19920032074";
  }
  return local;
};

export const saveSupportPhoneDisplay = (nextValue: string): string => {
  const formatted = formatSupportPhoneDisplay(nextValue);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(SUPPORT_PHONE_STORAGE_KEY, formatted);
      window.dispatchEvent(new CustomEvent("race_support_phone_updated", { detail: { phone: formatted } }));
    } catch {
      // ignore storage errors
    }
  }
  return formatted;
};

export const getSupportTelHref = (): string => `tel:+55${getSupportPhoneDigits()}`;

export const getSupportWhatsappUrl = (): string =>
  `https://wa.me/55${getSupportPhoneDigits()}?text=Preciso%20de%20ajuda%20no%20RACE`;
