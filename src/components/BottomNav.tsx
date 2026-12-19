import React from 'react';
import {
  Car,
  MoreHorizontal,
  Clock,
  User,
} from 'lucide-react';

import { AppUser, Driver } from '../types';
import { isAppUserAdmin, isAppUserDriver } from '../services/userService';

export type TabType =
  | 'rides'
  | 'delivery'
  | 'driver_portal'
  | 'history'
  | 'admin'
  | 'admin_rides'
  | 'admin_drivers'
  | 'passenger_options'
  | 'passenger_account';

interface BottomNavProps {
  activeTab: TabType;
  onChangeTab: (tab: TabType) => void;
  isDriverOnline?: boolean;
  currentUser?: AppUser | null;
  currentDriver?: Driver | null;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChangeTab,
  currentUser,
}) => {
  // Identifica se é Motorista/Motoboy ou Administrador
  const isDriverOrMotoboy = isAppUserDriver(currentUser);
  const isAdmin = isAppUserAdmin(currentUser);
  const isPassenger = !isDriverOrMotoboy && !isAdmin;

  // 1. BARRA UNIFICADA PARA PASSAGEIRO, MOTORISTA E MOTOBOY:
  // CORRIDA | OPÇÃO | ATIVIDADE | CONTA (mesmos ícones, tamanho, maiúsculas e cor laranja)
  if (isPassenger || (isDriverOrMotoboy && !isAdmin)) {
    const unifiedTabs = [
      {
        id: (isDriverOrMotoboy ? 'driver_portal' : 'rides') as TabType,
        label: 'CORRIDA',
        icon: Car,
      },
      {
        id: 'passenger_options' as TabType,
        label: 'OPÇÃO',
        icon: MoreHorizontal,
      },
      {
        id: 'history' as TabType,
        label: 'ATIVIDADE',
        icon: Clock,
      },
      {
        id: 'passenger_account' as TabType,
        label: 'CONTA',
        icon: User,
      },
    ];

    return (
      <nav className="fixed bottom-0 left-0 right-0 z-[100] h-[70px] flex items-center pointer-events-auto bg-white border-t border-slate-200 px-1 pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-8px_20px_rgba(0,0,0,0.08)] w-full max-w-[100vw] box-border">
        <div className="w-full max-w-md mx-auto flex flex-row items-stretch">
          {unifiedTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.label}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`relative pointer-events-auto touch-manipulation flex flex-col items-center justify-center w-1/4 shrink-0 box-border py-2 px-0.5 rounded-2xl transition-colors duration-200 cursor-pointer ${
                  isActive
                    ? 'text-[#ff6a00] bg-orange-50 font-black border border-[#ff6a00]/30 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                }`}
              >
                <div
                  className={`flex items-center justify-center ${
                    isActive ? 'text-[#ff6a00]' : 'text-slate-600'
                  }`}
                >
                  <Icon className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.25]" />
                </div>

                <span className="text-[12px] font-heading font-black mt-1 uppercase whitespace-nowrap shrink-0 leading-tight tracking-normal">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  // 1B. BARRA EXCLUSIVA DO ADM: 4 BOTÕES (Corridas, Condutores, ADM, CONTA)
  const adminTabs = [
    {
      id: 'admin_rides' as TabType,
      emoji: '🏁',
      label: 'Corridas',
    },
    {
      id: 'admin_drivers' as TabType,
      emoji: '🚗',
      label: 'Condutores',
    },
    {
      id: 'admin' as TabType,
      emoji: '🛡️',
      label: 'ADM',
    },
    {
      id: 'passenger_account' as TabType,
      emoji: '👤',
      label: 'CONTA',
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-[100] h-[70px] flex items-center pointer-events-auto bg-white border-t border-slate-200 px-1 pb-[env(safe-area-inset-bottom,0px)] shadow-[0_-8px_20px_rgba(0,0,0,0.08)] w-full max-w-[100vw] box-border">
      <div className="w-full max-w-md mx-auto flex flex-row items-stretch">
        {adminTabs.map((tab) => {
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`relative pointer-events-auto touch-manipulation flex flex-col items-center justify-center w-1/4 shrink-0 box-border py-2 px-0.5 rounded-2xl transition-colors duration-200 cursor-pointer ${
                isActive
                  ? 'text-[#ff6a00] bg-orange-50 font-black border border-[#ff6a00]/30 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
              }`}
            >
              <span className="text-lg sm:text-xl leading-none" aria-hidden="true">
                {tab.emoji}
              </span>
              <span className="text-[12px] font-heading font-black mt-1 whitespace-nowrap shrink-0 leading-tight tracking-normal">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
