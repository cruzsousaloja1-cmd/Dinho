import React, { useEffect, useRef } from 'react';
import { getRaceSplashLogoUrl } from '../utils/brandAssets';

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
  const raceLogoUrl = getRaceSplashLogoUrl();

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
      className="fixed inset-0 z-[9999] bg-[#000000] flex items-center justify-center p-4 select-none overflow-hidden"
      role="status"
      aria-label="RACE"
    >
      <img
        src={raceLogoUrl}
        alt="RACE"
        className="w-64 h-64 sm:w-72 sm:h-72 object-contain"
      />
    </div>
  );
};
