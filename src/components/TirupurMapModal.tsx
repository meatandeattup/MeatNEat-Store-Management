import React, { useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import { ExternalLink, RefreshCw, X } from 'lucide-react';
import type { CompetitorPlace } from '../types/arivu';

interface TirupurMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  places: CompetitorPlace[];
  isScanning: boolean;
  scanError: string | null;
  onRescan: () => void;
}

const TIRUPUR_CENTER = { lat: 11.1085, lng: 77.3411 };

export const TirupurMapModal: React.FC<TirupurMapModalProps> = ({
  isOpen,
  onClose,
  places,
  isScanning,
  scanError,
  onRescan,
}) => {
  const [filter, setFilter] = useState<'all' | 'meat_n_eat' | 'kfc' | 'local_qsr'>('all');
  const [selectedPlace, setSelectedPlace] = useState<CompetitorPlace | null>(null);

  if (!isOpen) return null;

  const filtered =
    filter === 'all' ? places : places.filter((p) => p.brandGroup === filter);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Tirupur Competitor &amp; Branch Map
            </h2>
            <p className="text-xs text-slate-500">
              Live Google Maps Places data · Meat N Eat outlets, KFCs, and local QSRs in Tirupur
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRescan}
              disabled={isScanning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              {isScanning ? 'Scanning Places...' : 'Refresh Tirupur Scan'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close map"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                ['all', `All (${places.length})`],
                [
                  'meat_n_eat',
                  `Meat N Eat (${places.filter((p) => p.brandGroup === 'meat_n_eat').length})`,
                ],
                ['kfc', `KFC (${places.filter((p) => p.brandGroup === 'kfc').length})`],
                [
                  'local_qsr',
                  `Local QSR (${places.filter((p) => p.brandGroup === 'local_qsr').length})`,
                ],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setFilter(key);
                  setSelectedPlace(null);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span>Red: Meat N Eat</span>
            <span aria-hidden="true">·</span>
            <span>Amber: KFC</span>
            <span aria-hidden="true">·</span>
            <span>Slate: Local QSR</span>
          </div>
        </div>

        {scanError && (
          <div className="px-6 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-800">
            {scanError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 flex-1 min-h-0">
          <div className="lg:col-span-8 h-[440px] lg:h-[480px] relative">
            <GoogleMap
              defaultCenter={TIRUPUR_CENTER}
              defaultZoom={13}
              mapId="DEMO_MAP_ID"
              gestureHandling="greedy"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              {filtered.map((place) => {
                const pinColor =
                  place.brandGroup === 'meat_n_eat'
                    ? '#B91C1C'
                    : place.brandGroup === 'kfc'
                      ? '#D97706'
                      : '#334155';
                return (
                  <AdvancedMarker
                    key={place.id}
                    position={{ lat: place.lat, lng: place.lng }}
                    title={place.name}
                    onClick={() => setSelectedPlace(place)}
                  >
                    <Pin background={pinColor} borderColor="#FFFFFF" glyphColor="#FFFFFF" />
                  </AdvancedMarker>
                );
              })}

              {selectedPlace && (
                <InfoWindow
                  position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
                  onCloseClick={() => setSelectedPlace(null)}
                  maxWidth={260}
                >
                  <div className="p-1 space-y-1.5 text-slate-900">
                    <div className="font-semibold text-sm">{selectedPlace.name}</div>
                    <div className="text-xs text-slate-600">{selectedPlace.formattedAddress}</div>
                    {selectedPlace.rating !== undefined && (
                      <div className="text-xs font-mono tabular-nums text-slate-700">
                        Rating: {selectedPlace.rating} ({selectedPlace.userRatingCount ?? 0} reviews)
                      </div>
                    )}
                    {selectedPlace.googleMapsUri && (
                      <a
                        href={selectedPlace.googleMapsUri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
                      >
                        Open in Google Maps <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </InfoWindow>
              )}
            </GoogleMap>
          </div>

          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-slate-200 overflow-y-auto max-h-[480px] divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <div className="p-6 text-sm text-slate-500">
                No Tirupur places loaded yet. Click Refresh Tirupur Scan to fetch live locations.
              </div>
            ) : (
              filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlace(p)}
                  className={`w-full text-left p-4 hover:bg-slate-50 transition-colors ${
                    selectedPlace?.id === p.id ? 'bg-red-50/50' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900">{p.name}</span>
                    {p.rating !== undefined && (
                      <span className="text-xs font-mono tabular-nums text-slate-700 shrink-0">
                        {p.rating} ★
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">{p.formattedAddress}</div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
