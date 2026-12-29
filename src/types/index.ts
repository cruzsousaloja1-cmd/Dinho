export type VehicleCategory = 'economica' | 'confort' | 'moto_entrega';

export type UserRole = 'passenger' | 'driver' | 'motoboy' | 'admin';
export type UserTipo = 
  | 'driver' 
  | 'motorista'
  | 'motoboy' 
  | 'passenger' 
  | 'passageiro'
  | 'motorista_economico' 
  | 'motorista_confort' 
  | 'motoboy_entregas'
  | 'ADM'
  | 'admin'
  | 'Administrador';

export interface AppUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  whatsapp?: string;
  login?: string;
  role: UserRole;
  tipo?: UserTipo;
  categoria?: string;
  placa?: string;
  avatar?: string;
  rating?: number;
  password?: string;
  driverData?: Driver;
  isAdmin?: boolean;
  debtAmount?: number;
  isBlockedDebt?: boolean;
  debtRideId?: string;
  createdAt?: string;
  indicadoPor?: string;
  codigoIndicacao?: string;
  indicadoPorCodigo?: string;
  bonusPago?: boolean;
  creditBalance?: number;
}

export interface CategoryInfo {
  id: VehicleCategory;
  name: string;
  tagline: string;
  basePrice: number;
  pricePerKm: number;
  iconName: string;
  estimatedTimeMin: number;
  description: string;
  capacity: string;
  recommendedFor: string;
}

export interface PendingPayment {
  status: 'pending' | 'approved' | 'rejected';
  amount: number;
  sentAt: string; // ISO date
  comprovanteId: string;
  comprovanteUrl?: string;
  driverName?: string;
  driverPhone?: string;
}

export type DriverApprovalStatus = 'pendente' | 'aprovado' | 'reprovado';

export interface Driver {
  id: string;
  name: string;
  avatar: string;
  phone: string;
  email: string;
  cpf: string;
  cnh: string;
  category: VehicleCategory;
  vehicleModel: string;
  vehiclePlate: string;
  vehicleColor: string;
  vehicleYear: number;
  vehiclePhoto?: string;
  cnhPhoto?: string;
  cnhFrontPhoto?: string;
  cnhBackPhoto?: string;
  crlvPhoto?: string;
  approvalStatus?: DriverApprovalStatus;
  rejectionReason?: string;
  approvedAt?: string;
  hasTrunk?: boolean;
  requirementsConfirmed?: boolean;
  requirementsConfirmedAt?: string;
  documentosAceitos?: boolean;
  dataAceite?: string;
  rating: number;
  totalRides: number;
  status: 'online' | 'offline' | 'in_ride' | 'pending_approval';
  lat: number;
  lng: number;
  weeklyPlanActive: boolean;
  weeklyPlanExpiresAt?: string | null;
  weeklyFeePaidAt?: string | null; // ISO date
  weeklyFeeExpiresAt?: string | null; // ISO date
  weeklyPlanPrice?: number;
  pixKey?: string; // chave pix do motorista pra receber corrida
  pendingPayment?: PendingPayment | null;
  earningsToday: number;
  earningsWeek: number;
  cnhVerified: boolean;
  vehicleVerified: boolean;
  criminalRecordClear: boolean;
  registrationDate: string;
  password?: string;
  walletBalance?: number; // Saldo da carteira do motorista (85% líquido)
  weeklyFeeDeductedThisWeek?: boolean; // Desativado no modelo 85% / 15%
  comfortEligible?: boolean;
  comfortEligibilityReason?: string;
  trunkType?: string; // Tipo de baú para motoboy de entregas
  categoryConfigured?: boolean; // Indica se o motorista já escolheu sua categoria e preencheu os dados do veículo dentro do app
  createdAt?: string;
  indicadoPor?: string;
  codigoIndicacao?: string;
  indicadoPorCodigo?: string;
  bonusPago?: boolean;
}

export interface WithdrawalRequest {
  id: string;
  driverId: string;
  driverName: string;
  driverEmail?: string;
  driverPhone?: string;
  grossAmount: number; // Saldo acumulado (85%)
  weeklyFeeDeducted: number; // R$ 0,00 (sem taxa fixa)
  netAmount: number; // Valor líquido a sacar via PIX
  pixKey: string;
  status: 'pending' | 'paid';
  requestedAt: string;
  paidAt?: string;
}

export interface LocationPoint {
  address: string;
  lat: number;
  lng: number;
  complement?: string;
  contactName?: string;
  contactPhone?: string;
}

export type RideStatus = 
  | 'idle' 
  | 'searching' 
  | 'pendente'
  | 'procurando'
  | 'procurando_motorista'
  | 'accepted'
  | 'aceita'
  | 'em_andamento'
  | 'driver_assigned' 
  | 'driver_arriving' 
  | 'in_progress' 
  | 'completed' 
  | 'finalizada'
  | 'cancelled'
  | 'cancelada'
  | 'expirada';

export interface RideModalityDetails {
  passengerCount?: number;
  helmetConfirmed?: boolean;
  noLargeLuggageConfirmed?: boolean;
  deliveryDescription?: string;
  deliveryWeight?: string;
  recipientName?: string;
  recipientPhone?: string;
  whoPays?: 'remetente' | 'destinatario';
}

export interface Ride {
  id: string;
  passengerId?: string;
  passengerEmail?: string;
  passengerName: string;
  passengerPhone: string;
  passengerAvatar?: string;
  passengerRating: number;
  driver?: Driver;
  category: VehicleCategory;
  pickup: LocationPoint;
  destination: LocationPoint;
  distanceKm: number;
  durationMinutes: number;
  price: number;
  originalPrice?: number;
  creditUsed?: number;
  driverEarnings: number; // 85% do valor da corrida
  platformFee: number;    // Taxa da plataforma
  paymentMethod: 'pix' | 'credit_card' | 'cartao' | 'race_pay' | 'money' | 'dinheiro' | 'nao_informado';
  paymentStatus: 'pending' | 'paid';
  asaasPaymentId?: string;
  asaasStatus?: 'PENDING' | 'RECEIVED' | 'CONFIRMED' | 'OVERDUE' | 'REFUNDED';
  cashPaidByPassenger?: boolean;
  nonPaymentReported?: boolean;
  status: RideStatus;
  confirmationCode?: string;
  createdAt: string;
  completedAt?: string;
  repassado?: boolean;
  comissaoRecebida?: boolean;
  ratingGivenToDriver?: number;
  ratingComment?: string;
  issueComment?: string;
  modalityDetails?: RideModalityDetails;
  deliveryDetails?: {
    packageType: string;
    instructions: string;
    deliveryCode: string;
    recipientName: string;
  };
}

export interface WeeklySubscription {
  driverId: string;
  driverName: string;
  amount: number; // 0 (sem taxa fixa, modelo 15% Race / 85% motorista)
  status: 'active' | 'expiring_soon' | 'expired' | 'pending_payment';
  startedAt: string;
  expiresAt: string;
  paymentMethod: string;
  autoRenew: boolean;
}

export interface PushNotification {
  id: string;
  title: string;
  message: string;
  time: string;
  type: 'ride' | 'financial' | 'safety' | 'system';
  read: boolean;
}

export interface SupportTicket {
  id: string;
  userName: string;
  userType: 'driver' | 'passenger';
  subject: string;
  status: 'open' | 'in_progress' | 'resolved';
  priority: 'normal' | 'urgent' | 'emergency';
  createdAt: string;
  messages: {
    sender: 'user' | 'support';
    text: string;
    timestamp: string;
  }[];
}
