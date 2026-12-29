import { Ride } from '../types';
import { calculateRideSplitForDriver } from './promoService';

export type NormalizedPaymentMethod =
  | 'dinheiro'
  | 'credit_card'
  | 'pix'
  | 'race_pay'
  | 'nao_informado';

export function normalizePaymentMethodValue(raw?: string | null): NormalizedPaymentMethod {
  const pm = String(raw || '').toLowerCase().trim();
  if (!pm || pm === 'nao_informado' || pm === 'não informado') {
    return 'nao_informado';
  }
  if (pm === 'dinheiro' || pm === 'money' || pm === 'cash') {
    return 'dinheiro';
  }
  if (pm === 'credit_card' || pm === 'card' || pm === 'cartao' || pm === 'cartão' || pm.includes('cart')) {
    return 'credit_card';
  }
  if (pm === 'race_pay' || pm === 'credito' || pm === 'crédito') {
    return 'race_pay';
  }
  if (pm === 'pix') {
    return 'pix';
  }
  return 'nao_informado';
}

export function serializePaymentMethodForDb(raw?: string | null): string {
  const norm = normalizePaymentMethodValue(raw);
  if (norm === 'dinheiro') return 'dinheiro';
  if (norm === 'credit_card') return 'cartao';
  if (norm === 'pix') return 'pix';
  if (norm === 'race_pay') return 'race_pay';
  return '';
}

export function formatPaymentMethodUpper(raw?: string | null): string {
  const norm = normalizePaymentMethodValue(raw);
  if (norm === 'dinheiro') return 'DINHEIRO';
  if (norm === 'credit_card') return 'CARTÃO';
  if (norm === 'pix') return 'PIX';
  if (norm === 'race_pay') return 'CRÉDITO RACE';
  return 'NÃO INFORMADO';
}

export function formatPaymentMethodLabel(raw?: string | null): string {
  const norm = normalizePaymentMethodValue(raw);
  if (norm === 'dinheiro') return 'Dinheiro';
  if (norm === 'credit_card') return 'Cartão';
  if (norm === 'pix') return 'PIX';
  if (norm === 'race_pay') return 'Race Pay';
  return 'NÃO INFORMADO';
}

export function isCashPaymentMethod(raw?: string | null): boolean {
  return normalizePaymentMethodValue(raw) === 'dinheiro';
}

export function isDigitalPixOrCardPaymentMethod(raw?: string | null): boolean {
  const norm = normalizePaymentMethodValue(raw);
  return norm === 'pix' || norm === 'credit_card';
}

export function isFinalizedRideStatus(status?: string | null): boolean {
  const st = String(status || '').toLowerCase().trim();
  return st === 'finalizada' || st === 'completed';
}

export function getRideCashSplit(ride: Ride): {
  total: number;
  commission15: number;
  driverNet85: number;
} {
  const total = Number(Number(ride.price || 0).toFixed(2));
  const fallback = calculateRideSplitForDriver(total, ride.driver, ride.createdAt);
  const storedFee =
    typeof ride.platformFee === 'number' && ride.platformFee > 0
      ? Number(ride.platformFee.toFixed(2))
      : 0;
  const storedNet =
    typeof ride.driverEarnings === 'number' && ride.driverEarnings > 0
      ? Number(ride.driverEarnings.toFixed(2))
      : 0;
  if (storedFee > 0 && storedNet > 0 && Math.abs(storedFee + storedNet - total) <= 0.03) {
    return {
      total,
      commission15: storedFee,
      driverNet85: storedNet,
    };
  }
  return {
    total,
    commission15: fallback.platformFee,
    driverNet85: fallback.driverEarnings,
  };
}

/**
 * Semana fecha quinta 23:59, acerto sexta.
 * Retorna a sexta-feira de acerto correspondente à data da corrida:
 * - Sexta (dia 5) abre a nova semana -> acerto na sexta seguinte (+7 dias)
 * - Sábado..Quinta (até 23:59) -> acerto na próxima sexta (1..6 dias)
 */
export function getRideSettlementFridayDate(rideDateIso?: string): Date {
  const base = rideDateIso ? new Date(rideDateIso) : new Date();
  const safeDate = Number.isNaN(base.getTime()) ? new Date() : base;
  const daysToFriday = (5 - safeDate.getDay() + 7) % 7 || 7;
  const friday = new Date(
    safeDate.getFullYear(),
    safeDate.getMonth(),
    safeDate.getDate() + daysToFriday,
    18,
    0,
    0,
    0
  );
  return friday;
}

export function getNextFridaySettlementInfo(ridesForDue?: Ride[], refDate: Date = new Date()): {
  settlementFriday: Date;
  settlementFridayLabel: string;
  closeThursdayLabel: string;
  isDueToday: boolean;
} {
  let targetFriday: Date | null = null;

  if (ridesForDue && ridesForDue.length > 0) {
    for (const r of ridesForDue) {
      const f = getRideSettlementFridayDate(r.completedAt || r.createdAt);
      if (!targetFriday || f.getTime() < targetFriday.getTime()) {
        targetFriday = f;
      }
    }
  }

  if (!targetFriday) {
    const daysToFriday = (5 - refDate.getDay() + 7) % 7 || 7;
    targetFriday = new Date(
      refDate.getFullYear(),
      refDate.getMonth(),
      refDate.getDate() + daysToFriday,
      18,
      0,
      0,
      0
    );
  }

  const closeThursday = new Date(
    targetFriday.getFullYear(),
    targetFriday.getMonth(),
    targetFriday.getDate() - 1,
    23,
    59,
    0,
    0
  );

  const isDueToday =
    targetFriday.getFullYear() === refDate.getFullYear() &&
    targetFriday.getMonth() === refDate.getMonth() &&
    targetFriday.getDate() === refDate.getDate();

  return {
    settlementFriday: targetFriday,
    settlementFridayLabel: targetFriday.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }),
    closeThursdayLabel: closeThursday.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
    }),
    isDueToday,
  };
}

export interface CashCommissionReceiptMeta {
  kind?: string;
  rideIds?: string[];
  weekClosingDate?: string;
  markedAt?: string;
}

export function extractPaidCashCommissionRideIds(
  pagamentos: Array<{
    tipo?: string;
    status?: string;
    comprovante_url?: string;
    chave_pix?: string;
  }>,
  rides?: Ride[]
): Set<string> {
  const paidIds = new Set<string>();

  if (Array.isArray(rides)) {
    for (const r of rides) {
      if (r.comissaoRecebida && r.id) {
        paidIds.add(String(r.id));
      }
    }
  }

  if (Array.isArray(pagamentos)) {
    for (const p of pagamentos) {
      const tipo = String(p.tipo || '').toLowerCase().trim();
      const st = String(p.status || '').toLowerCase().trim();
      const isCommissionReceipt =
        tipo === 'comissao_dinheiro_recebida' ||
        String(p.chave_pix || '').toUpperCase().trim() === 'ACERTO_DINHEIRO_SEXTA';
      const isPaid =
        st === 'pago' || st === 'paid' || st === 'approved' || st === 'confirmed' || st === 'aprovado';
      if (!isCommissionReceipt || !isPaid) continue;

      const rawMeta = String(p.comprovante_url || '').trim();
      if (rawMeta.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawMeta) as CashCommissionReceiptMeta;
          if (Array.isArray(parsed?.rideIds)) {
            parsed.rideIds.forEach((id) => {
              if (id !== undefined && id !== null && String(id).trim()) {
                paidIds.add(String(id).trim());
              }
            });
          }
        } catch {}
      }
    }
  }

  return paidIds;
}

export function buildWhatsAppDebtChargeUrl(params: {
  phone?: string;
  driverName: string;
  totalOwed: number;
  ridesCount: number;
  dueDateLabel: string;
}): string {
  const digits = String(params.phone || '').replace(/\D/g, '');
  const formattedDigits =
    digits.length >= 10 && !digits.startsWith('55') ? `55${digits}` : digits;
  const formattedValue = params.totalOwed.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
  const firstName = (params.driverName || 'Condutor').trim();
  const message =
    `Olá ${firstName}! Segue o resumo do seu acerto semanal RACE (corridas em dinheiro - 15%):\n` +
    `• Corridas da semana em dinheiro: ${params.ridesCount}\n` +
    `• Comissão total devida: ${formattedValue}\n` +
    `• Fechamento: quinta 23:59 • Vencimento: sexta-feira (${params.dueDateLabel})\n\n` +
    `Por favor, realize o acerto até sexta-feira. Qualquer dúvida estou à disposição!`;

  const encoded = encodeURIComponent(message);
  return formattedDigits.length >= 12
    ? `https://wa.me/${formattedDigits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
