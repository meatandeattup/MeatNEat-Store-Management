import React from 'react';
import { FileSpreadsheet, Mail, MapPin, Webhook } from 'lucide-react';

interface SignedOutConnectProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export const SignedOutConnect: React.FC<SignedOutConnectProps> = ({
  onSignIn,
  isSigningIn,
  notice,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-6 md:p-10">
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-8 pb-6 border-b border-slate-200">
        <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          Anbu&apos;s Arivu
        </span>
        <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
          Meat N Eat · Tirupur Franchise
        </span>
      </header>

      <main className="max-w-4xl w-full mx-auto my-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="text-xs font-medium text-red-700 tracking-wide">
            Restaurant Operations &amp; Intelligence Agent · Since June 23, 2026
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-slate-900">
            Connect your store data first, then ask Arivu anything.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            Sign in with Google to connect your live Meat N Eat Tirupur sources—Gmail payout
            statements, Google Sheets trackers, 6-month Excel exports, Petpooja POS webhooks, and
            Tirupur Maps competitor intelligence—into one real-time advisor.
          </p>

          {notice && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-900">
              {notice}
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onSignIn}
              disabled={isSigningIn}
              className="gsi-material-button"
            >
              <div className="gsi-material-button-state" />
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {isSigningIn ? 'Connecting Google Workspace...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            What connecting unlocks
          </h2>
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-900">Gmail Statement Scanner</div>
                <p className="text-slate-500 text-xs mt-0.5">
                  Reads Swiggy, Zomato, and Petpooja report emails to audit commission &amp; GST deductions.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-900">Google Sheets &amp; 6-Month Excel</div>
                <p className="text-slate-500 text-xs mt-0.5">
                  Discovers your spreadsheets and normalizes 6-month sales for Saturday indent forecasting.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Webhook className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-900">Petpooja Live Webhook &amp; Cloud History</div>
                <p className="text-slate-500 text-xs mt-0.5">
                  Captures live POS orders and saves your outlet audits securely across sessions.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
              <div>
                <div className="font-medium text-slate-900">Tirupur Competitor Radar</div>
                <p className="text-slate-500 text-xs mt-0.5">
                  Scans live Google Maps data for Tirupur Meat N Eat branches, KFCs, and local QSRs.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto pt-6 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap justify-between gap-4">
        <span>Anbu&apos;s Arivu · Operational Knowledge Agent</span>
        <span>Access tokens remain strictly in browser memory</span>
      </footer>
    </div>
  );
};
