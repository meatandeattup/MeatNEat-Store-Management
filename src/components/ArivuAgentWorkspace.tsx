import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  FileSpreadsheet,
  Send,
  Sparkles,
} from 'lucide-react';
import { MarkdownMessage } from './MarkdownMessage';
import type {
  AgentMessage,
  CommissionAudit,
  CompetitorPlace,
  OutletProfile,
  PetpoojaOrder,
  PurchaseOrder,
  SalesBatch,
  SheetFile,
} from '../types/arivu';

interface ArivuAgentWorkspaceProps {
  outlet: OutletProfile | null;
  salesBatches: SalesBatch[];
  commissionAudits: CommissionAudit[];
  competitorPlaces: CompetitorPlace[];
  petpoojaOrders: PetpoojaOrder[];
  purchaseOrders: PurchaseOrder[];
  selectedSheet: SheetFile | null;
  messages: AgentMessage[];
  isThinking: boolean;
  isLoadingData: boolean;
  onSendMessage: (text: string) => void;
  onRequestWriteIndent: (draft: NonNullable<AgentMessage['draftIndent']>) => void;
}

const PROACTIVE_PROMPTS = [
  'Analyze our weekly Franchise Purchase Orders vs sales & Saturday indent',
  'Audit Swiggy & Zomato commissions from my synced data',
  'Draft this Saturday indent order for Sunday morning delivery',
  'Compare Meat N Eat outlets and KFC branches across Tirupur',
];

export const ArivuAgentWorkspace: React.FC<ArivuAgentWorkspaceProps> = ({
  salesBatches,
  commissionAudits,
  competitorPlaces,
  petpoojaOrders,
  purchaseOrders,
  selectedSheet,
  messages,
  isThinking,
  isLoadingData,
  onSendMessage,
  onRequestWriteIndent,
}) => {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isThinking]);

  const totalBatchGross = salesBatches.reduce((s, b) => s + (b.totalGross || 0), 0);
  const totalLiveGross = petpoojaOrders.reduce((s, o) => s + (o.grossTotal || 0), 0);
  const totalGross = totalBatchGross + totalLiveGross;

  const totalDineIn =
    salesBatches.reduce((s, b) => s + (b.dineInSales || 0), 0) +
    petpoojaOrders.filter((o) => o.channel === 'dine_in').reduce((s, o) => s + o.grossTotal, 0);
  const totalAgg =
    salesBatches.reduce((s, b) => s + (b.swiggySales || 0) + (b.zomatoSales || 0), 0) +
    petpoojaOrders
      .filter((o) => o.channel === 'swiggy' || o.channel === 'zomato')
      .reduce((s, o) => s + o.grossTotal, 0);
  const totalTakeaway =
    salesBatches.reduce((s, b) => s + (b.takeawaySales || 0), 0) +
    petpoojaOrders.filter((o) => o.channel === 'takeaway').reduce((s, o) => s + o.grossTotal, 0);

  const channelBase = totalDineIn + totalAgg + totalTakeaway;
  const dineInPct = channelBase > 0 ? Math.round((totalDineIn / channelBase) * 100) : null;
  const aggPct = channelBase > 0 ? Math.round((totalAgg / channelBase) * 100) : null;

  const auditGross = commissionAudits.reduce((s, a) => s + a.grossSales, 0);
  const auditNet = commissionAudits.reduce((s, a) => s + a.netPayout, 0);
  const effectiveDeductionPct =
    auditGross > 0 ? Math.round(((auditGross - auditNet) / auditGross) * 1000) / 10 : null;

  const mneCount = competitorPlaces.filter((p) => p.brandGroup === 'meat_n_eat').length;
  const kfcCount = competitorPlaces.filter((p) => p.brandGroup === 'kfc').length;
  const localCount = competitorPlaces.filter((p) => p.brandGroup === 'local_qsr').length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isThinking) return;
    setInput('');
    onSendMessage(trimmed);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-slate-50 h-full overflow-hidden">
      {/* Live Synced Context Strip */}
      <div className="bg-white border-b border-slate-200 px-5 py-3 grid grid-cols-2 lg:grid-cols-4 gap-4 shrink-0">
        {isLoadingData ? (
          <>
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
            <div className="h-10 bg-slate-100 rounded animate-pulse" />
          </>
        ) : (
          <>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Synced Sales Volume</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 mt-0.5 truncate">
                {totalGross > 0 ? `₹${Math.round(totalGross).toLocaleString('en-IN')}` : 'Not synced'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                {dineInPct !== null && aggPct !== null
                  ? `Dine-In ${dineInPct}% · Aggregator ${aggPct}%`
                  : `${salesBatches.length} batches · Upload Excel or Sheet`}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Swiggy / Zomato Deduction</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 mt-0.5 truncate">
                {effectiveDeductionPct !== null ? `${effectiveDeductionPct}%` : 'No statements'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                {auditGross > 0
                  ? `₹${Math.round(auditGross - auditNet).toLocaleString('en-IN')} deducted`
                  : 'Scan Gmail for payout PDFs/emails'}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Franchise POs &amp; POS</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 mt-0.5 truncate">
                {purchaseOrders.length > 0
                  ? `${purchaseOrders.length} POs · ${petpoojaOrders.length} bills`
                  : `${petpoojaOrders.length} live bills`}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                {purchaseOrders.length > 0
                  ? `Spend ₹${Math.round(purchaseOrders.reduce((s, p) => s + p.totalAmount, 0)).toLocaleString('en-IN')}`
                  : selectedSheet
                    ? `Sheet: ${selectedSheet.name}`
                    : 'Upload PO or scan Gmail'}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Tirupur Maps Radar</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 mt-0.5 truncate">
                {competitorPlaces.length > 0
                  ? `${competitorPlaces.length} outlets mapped`
                  : 'Not scanned'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                {competitorPlaces.length > 0
                  ? `MNE ${mneCount} · KFC ${kfcCount} · QSR ${localCount}`
                  : 'Click Scan Places to load Tirupur'}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Main Conversation Stream */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="max-w-3xl mx-auto space-y-5">
          {messages.length === 0 && !isLoadingData && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-red-700">
                <Sparkles className="w-4 h-4 shrink-0" />
                <h1 className="font-display text-base font-semibold text-slate-900">
                  Welcome to Anbu&apos;s Arivu — Meat N Eat Tirupur
                </h1>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Connect your live store sources in the left panel first, or ask Arivu directly. Every
                calculation uses your synced Petpooja POS bills, 6-month Excel exports, Gmail
                Swiggy/Zomato statements, Google Sheets, and live Tirupur Google Maps data.
              </p>

              {salesBatches.length === 0 && petpoojaOrders.length === 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs text-slate-700">
                  <div className="font-semibold text-slate-900">
                    How to connect billing.petpooja.com right away:
                  </div>
                  <ol className="list-decimal pl-4 space-y-1">
                    <li>
                      <strong>Real-time bills:</strong> Copy the Petpooja Webhook URL in the left
                      panel and ask Petpooja Support / Integrations to enable order push for your
                      Tirupur outlet.
                    </li>
                    <li>
                      <strong>Daily POS digests:</strong> Turn on Petpooja&apos;s scheduled
                      Day-End report email to your Gmail and click{' '}
                      <em>Scan Swiggy, Zomato &amp; Petpooja</em>.
                    </li>
                    <li>
                      <strong>6-month history:</strong> Export Sales / Item-wise reports from{' '}
                      <code>billing.petpooja.com</code> as Excel and upload them in the left panel.
                    </li>
                  </ol>
                </div>
              )}

              <div className="pt-1">
                <div className="text-xs font-medium text-slate-500 mb-2">
                  Suggested operational questions
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PROACTIVE_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onSendMessage(prompt)}
                      disabled={isThinking}
                      className="text-left text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg px-3.5 py-2.5 transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'user' ? (
                <div className="max-w-[85%] bg-slate-900 text-white rounded-xl px-4 py-3 text-sm leading-relaxed">
                  {msg.content}
                </div>
              ) : (
                <div className="w-full bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-2">
                    <span className="font-display text-xs font-semibold text-red-700">
                      Anbu&apos;s Arivu
                    </span>
                    {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                      <span className="font-mono text-[11px] text-slate-500 truncate">
                        Checked: {msg.toolsUsed.join(' · ')}
                      </span>
                    )}
                  </div>

                  <MarkdownMessage content={msg.content} />

                  {msg.draftIndent && msg.draftIndent.itemLines.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-slate-600 font-mono tabular-nums">
                        Draft Saturday Indent ({msg.draftIndent.orderDate} →{' '}
                        {msg.draftIndent.deliveryDate}) ·{' '}
                        {msg.draftIndent.itemLines.length} items · ₹
                        {msg.draftIndent.totalEstimatedCost.toLocaleString('en-IN')}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRequestWriteIndent(msg.draftIndent!)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        Write Draft Indent to Google Sheets...
                      </button>
                    </div>
                  )}

                  {msg.groundingSources && msg.groundingSources.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1">
                      <div className="text-[11px] font-medium text-slate-500">Web Sources</div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {msg.groundingSources.slice(0, 6).map((src, i) => (
                          <a
                            key={i}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline"
                          >
                            {src.title}
                            <ArrowUpRight className="w-3 h-3" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {isThinking && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-600">
              Arivu is analyzing your synced store records and Tirupur context...
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Bottom Prompt Composer */}
      <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-3.5 shrink-0">
        <div className="max-w-3xl mx-auto space-y-2">
          {messages.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {PROACTIVE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSendMessage(prompt)}
                  disabled={isThinking}
                  className="text-[11px] text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md px-2.5 py-1 whitespace-nowrap shrink-0 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-2.5">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder="Ask Anbu's Arivu about Petpooja sales, Swiggy/Zomato commissions, Saturday indent, or Tirupur KFC competition..."
              className="flex-1 resize-none text-sm bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-700/20 focus:border-red-700"
            />
            <button
              type="submit"
              disabled={isThinking || !input.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-red-700 text-white rounded-xl hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 h-[44px]"
            >
              <Send className="w-4 h-4" />
              Ask Arivu
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
