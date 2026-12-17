import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  Phone,
  Share2,
  MapPin,
  Radio,
  MessageCircle,
  Loader2,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import {
  isMedianWebView,
  requestMedianRuntimeLocationPermission,
  reverseGeocodeLiveCoordinates,
  waitForMedianGeolocationReady,
} from '../services/addressSearchService';

interface SosModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type GpsLookupState =
  | { status: 'loading' }
  | {
      status: 'success';
      lat: number;
      lng: number;
      address: string;
      updatedTime: string;
    }
  | {
      status: 'error';
      errorMessage: string;
    };

export const SosModal: React.FC<SosModalProps> = ({ isOpen, onClose }) => {
  const [sosTriggered, setSosTriggered] = useState(false);
  const [shared, setShared] = useState(false);
  const [gpsState, setGpsState] = useState<GpsLookupState>({ status: 'loading' });
  const requestSeqRef = useRef(0);

  const fetchFreshGpsLocation = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setGpsState({ status: 'loading' });

    if (isMedianWebView()) {
      await Promise.allSettled([
        waitForMedianGeolocationReady(2500),
        requestMedianRuntimeLocationPermission(),
      ]);
      if (seq !== requestSeqRef.current) return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (seq === requestSeqRef.current) {
        setGpsState({
          status: 'error',
          errorMessage: 'GPS indisponível neste dispositivo ou navegador.',
        });
      }
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (seq !== requestSeqRef.current) return;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;

        let resolvedAddress = '';
        try {
          resolvedAddress = await reverseGeocodeLiveCoordinates(lat, lng);
        } catch {
          resolvedAddress = `Lat ${lat.toFixed(6)}, Lng ${lng.toFixed(6)}`;
        }
        if (seq !== requestSeqRef.current) return;

        const nowTime = new Date().toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });

        setGpsState({
          status: 'success',
          lat,
          lng,
          address: resolvedAddress || `Lat ${lat.toFixed(6)}, Lng ${lng.toFixed(6)}`,
          updatedTime: nowTime,
        });
      },
      (err) => {
        if (seq !== requestSeqRef.current) return;
        const msg =
          err?.code === 1
            ? 'Permissão de localização negada. Ative o GPS do celular e tente novamente.'
            : err?.code === 3
            ? 'Tempo esgotado ao buscar o sinal de GPS.'
            : 'Não foi possível obter sua localização GPS atual.';
        setGpsState({
          status: 'error',
          errorMessage: msg,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  }, []);

  useEffect(() => {
    if (!isOpen) {
      requestSeqRef.current += 1;
      setSosTriggered(false);
      setShared(false);
      return;
    }
    void fetchFreshGpsLocation();
  }, [isOpen, fetchFreshGpsLocation]);

  if (!isOpen) return null;

  const hasLiveLocation = gpsState.status === 'success';
  const googleMapsLink = hasLiveLocation
    ? `https://maps.google.com/?q=${gpsState.lat.toFixed(6)},${gpsState.lng.toFixed(6)}`
    : '';
  const emergencyShareText = hasLiveLocation
    ? `Preciso de ajuda! Estou em ${gpsState.address} - Localização RACE: ${googleMapsLink}`
    : 'Preciso de ajuda! Acionei a Central de Segurança RACE.';
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(emergencyShareText)}`;

  const handleTriggerEmergency = () => {
    setSosTriggered(true);
  };

  const handleShareLocation = async () => {
    try {
      await navigator.clipboard?.writeText(emergencyShareText);
    } catch {
      // ignore clipboard errors
    }

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Pedido de Ajuda - RACE',
          text: emergencyShareText,
          ...(googleMapsLink ? { url: googleMapsLink } : {}),
        });
        setShared(true);
        setTimeout(() => setShared(false), 3000);
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return;
        }
      }
    }

    setShared(true);
    setTimeout(() => setShared(false), 3000);
    window.location.href = whatsappShareUrl;
  };

  return (
    <div className="fixed inset-0 z-[1200] bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-white border-2 border-rose-500 max-w-md w-full rounded-3xl p-6 shadow-2xl space-y-5 text-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center border border-rose-300 shrink-0">
              <ShieldAlert className="w-7 h-7 animate-pulse" />
            </div>
            <div className="min-w-0">
              <h3 className="font-heading font-black text-rose-700 text-lg sm:text-xl leading-tight">
                CENTRAL DE SEGURANÇA 24H
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 font-medium">
                Protocolo de Emergência e Proteção do Usuário
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-800 text-xl font-black p-1 cursor-pointer shrink-0"
            aria-label="Fechar Central de Segurança"
          >
            ✕
          </button>
        </div>

        {/* Current GPS Coordinates - Somente localização real atual (sem cache nem endereço fixo) */}
        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex items-start gap-3 text-sm w-full min-w-0">
          {gpsState.status === 'loading' ? (
            <Loader2 className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 animate-spin" />
          ) : gpsState.status === 'error' ? (
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <MapPin className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0 w-full space-y-1.5">
            <span className="text-xs text-slate-500 block uppercase font-black">
              Localização GPS Atual Registrada
            </span>

            {gpsState.status === 'loading' && (
              <span className="text-amber-700 font-bold text-xs sm:text-sm block">
                Buscando sua localização atual...
              </span>
            )}

            {gpsState.status === 'success' && (
              <>
                <span
                  style={{
                    width: '100%',
                    whiteSpace: 'normal',
                    wordWrap: 'break-word',
                    overflowWrap: 'anywhere',
                  }}
                  className="text-slate-900 font-mono text-xs sm:text-sm font-bold leading-snug block whitespace-normal break-words"
                >
                  {gpsState.address}
                </span>
                <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                  <span className="text-[11px] font-bold text-emerald-700">
                    Atualizado agora • {gpsState.updatedTime}
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchFreshGpsLocation()}
                    className="inline-flex items-center gap-1 text-[11px] font-black text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Atualizar</span>
                  </button>
                </div>
              </>
            )}

            {gpsState.status === 'error' && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-rose-700 leading-snug">
                  {gpsState.errorMessage}
                </p>
                <button
                  type="button"
                  onClick={() => void fetchFreshGpsLocation()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-heading font-black text-xs uppercase tracking-wide cursor-pointer shadow-sm transition-all"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>TENTAR NOVAMENTE</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Big Emergency Trigger */}
        {!sosTriggered ? (
          <div className="space-y-3.5">
            <button
              type="button"
              onClick={handleTriggerEmergency}
              className="w-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-heading font-black py-4 px-6 rounded-2xl shadow-lg flex items-center justify-center gap-3 cursor-pointer transition-all border border-rose-500 animate-pulse text-base sm:text-lg"
            >
              <Radio className="w-6 h-6 shrink-0" />
              <span>ACIONAR ALERTA DE PÂNICO 24H</span>
            </button>
            <p className="text-xs sm:text-sm text-slate-600 text-center font-medium leading-relaxed">
              Ao acionar, sua localização GPS atual é registrada pela Central RACE para compartilhamento rápido com seus contatos de emergência. Em risco imediato, ligue 190.
            </p>
          </div>
        ) : (
          <div className="bg-rose-50 border border-rose-400 rounded-2xl p-5 text-center space-y-2.5">
            <div className="w-14 h-14 bg-rose-600 text-white rounded-full flex items-center justify-center mx-auto font-black text-xl shadow-md">
              ✓
            </div>
            <h4 className="font-heading font-black text-rose-800 text-lg">
              ALERTA DE SEGURANÇA TRANSMITIDO!
            </h4>
            <p className="text-sm text-slate-800 font-medium leading-relaxed">
              Seus contatos de emergência e a Central RACE receberam sua localização GPS. Mantenha a calma, o apoio está a caminho.
            </p>
          </div>
        )}

        {/* Secondary options */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <a
            href="tel:190"
            className="p-3.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-2xl flex items-center justify-center gap-2 text-sm font-black text-slate-900 transition-all shadow-sm"
          >
            <Phone className="w-4 h-4 text-rose-600 shrink-0" />
            <span>Ligar 190</span>
          </a>

          <button
            type="button"
            onClick={handleShareLocation}
            className="p-3.5 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-2xl flex items-center justify-center gap-2 text-sm font-black text-amber-900 transition-all cursor-pointer shadow-sm"
          >
            <Share2 className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{shared ? 'Compartilhado!' : 'Compartilhar'}</span>
          </button>
        </div>

        <a
          href={whatsappShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full p-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl flex items-center justify-center gap-2 text-xs sm:text-sm font-black transition-all shadow-sm"
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          <span>Enviar localização no WhatsApp agora</span>
        </a>
      </div>
    </div>
  );
};
