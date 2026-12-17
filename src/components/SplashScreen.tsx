import React, { useEffect, useRef } from 'react';
import { getRaceCircleIconUrl } from '../utils/brandAssets';

interface SplashScreenProps {
  onComplete: () => void;
  durationMs?: number;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onComplete,
  durationMs = 3000,
}) => {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const raceLogoUrl = getRaceCircleIconUrl();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      onCompleteRef.current();
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [durationMs]);

  return (
    <div
      className="fixed inset-0 z-[9999] bg-[#000000] flex flex-col items-center justify-center px-4 py-6 select-none overflow-hidden"
      role="status"
      aria-label="RACE - INDAIATUBA - SP"
    >
      <div className="relative flex flex-col items-center justify-center">
        {/* Brilho vermelho suave ao redor do círculo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-[88vw] min-w-[300px] max-w-[560px] aspect-square rounded-full bg-[radial-gradient(circle,rgba(255,16,36,0.5)_0%,rgba(220,0,24,0.2)_48%,transparent_72%)] blur-2xl"
        />

        {/* Logo RACE gigante centralizada (80% da tela, mínimo 280px, proporção 1:1) */}
        <div className="relative w-[80vw] min-w-[280px] max-w-[512px] aspect-square rounded-full bg-[#000000] shadow-[0_0_52px_rgba(255,16,36,0.65),0_0_115px_rgba(220,0,24,0.35)] flex items-center justify-center">
          <img
            src={raceLogoUrl}
            alt="RACE"
            width={512}
            height={512}
            loading="eager"
            decoding="sync"
            className="w-full h-full rounded-full object-contain select-none"
          />
        </div>

        {/* Somente cidade/estado em letras pequenas brancas abaixo da logo */}
        <p className="relative mt-7 text-xs sm:text-sm font-heading font-bold uppercase tracking-[0.32em] text-white text-center">
          INDAIATUBA - SP
        </p>
      </div>
    </div>
  );
};
