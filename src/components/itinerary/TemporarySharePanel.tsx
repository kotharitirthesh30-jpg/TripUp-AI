import React, { useState, useEffect, useCallback } from 'react';
import {
  Link2,
  Clock,
  Copy,
  Check,
  Eye,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  Ban,
  RefreshCw,
  DollarSign,
  Lock,
  Sparkles,
} from 'lucide-react';
import { SharedItineraryRecord, Trip } from '../../types/travel';
import {
  buildShareableUrl,
  formatRemainingShareTime,
  isShareLinkActive,
  SHARE_DURATION_PRESETS,
} from '../../lib/trip-logic';
import {
  createTemporaryShareLink,
  extendTemporaryShareLink,
  listShareLinksForTrip,
  revokeTemporaryShareLink,
} from '../../lib/share-service';

interface TemporarySharePanelProps {
  trip: Trip;
  ownerDisplayName: string;
  onPreviewShare: (shareId: string) => void;
  compact?: boolean;
}

export const TemporarySharePanel: React.FC<TemporarySharePanelProps> = ({
  trip,
  ownerDisplayName,
  onPreviewShare,
  compact = false,
}) => {
  const [selectedHours, setSelectedHours] = useState<number>(24);
  const [includeBudget, setIncludeBudget] = useState<boolean>(true);
  const [label, setLabel] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [links, setLinks] = useState<SharedItineraryRecord[]>([]);
  const [isLoadingLinks, setIsLoadingLinks] = useState<boolean>(true);
  const [latestGeneratedId, setLatestGeneratedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadLinks = useCallback(async () => {
    setIsLoadingLinks(true);
    try {
      const items = await listShareLinksForTrip(trip.id);
      setLinks(items);
    } catch (err) {
      console.warn('Error loading share links:', err);
    } finally {
      setIsLoadingLinks(false);
    }
  }, [trip.id]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsGenerating(true);
    try {
      const { share } = await createTemporaryShareLink(trip, {
        ownerDisplayName,
        expiresInHours: selectedHours,
        includeBudget,
        label: label.trim(),
      });
      setLinks(prev => [share, ...prev.filter(item => item.id !== share.id)]);
      setLatestGeneratedId(share.id);
      setLabel('');

      const url = buildShareableUrl(window.location.origin, share.id);
      try {
        await navigator.clipboard.writeText(url);
        setCopiedId(share.id);
        setTimeout(() => setCopiedId(prev => (prev === share.id ? null : prev)), 2500);
      } catch {
        // Clipboard API may require focus; link is still shown in input
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate temporary share link.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async (shareId: string) => {
    const url = buildShareableUrl(window.location.origin, shareId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(shareId);
      setTimeout(() => setCopiedId(prev => (prev === shareId ? null : prev)), 2500);
    } catch {
      setCopiedId(shareId);
      setTimeout(() => setCopiedId(prev => (prev === shareId ? null : prev)), 2500);
    }
  };

  const handleRevoke = async (shareId: string) => {
    setBusyId(shareId);
    try {
      await revokeTemporaryShareLink(shareId);
      setLinks(prev =>
        prev.map(item =>
          item.id === shareId ? { ...item, revoked: true, updatedAt: new Date().toISOString() } : item
        )
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleExtend = async (shareId: string) => {
    setBusyId(shareId);
    try {
      const updated = await extendTemporaryShareLink(shareId, 24);
      if (updated) {
        setLinks(prev => prev.map(item => (item.id === shareId ? updated : item)));
      }
    } finally {
      setBusyId(null);
    }
  };

  const latestLink = links.find(l => l.id === latestGeneratedId) || links.find(l => isShareLinkActive(l));

  return (
    <div className="space-y-5">
      {/* Generator Card */}
      <form
        onSubmit={handleGenerate}
        className={`${compact ? 'p-4' : 'p-5'} bg-[#182620] border border-[#2b4437] rounded-xl space-y-4`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#52b788]" />
              <span>Generate Temporary Itinerary Link</span>
            </h4>
            <p className="text-xs text-[#8ca395] mt-0.5">
              Create an expiring, read-only link so anyone you share it with can view this trip plan without signing in.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#13221a] border border-[#2d4d3a] text-[#52b788] self-start sm:self-auto">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Zero PII Shared</span>
          </span>
        </div>

        {/* Expiration Duration Selector */}
        <div className="space-y-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#7ea08f] block">
            Link Expiration Window
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SHARE_DURATION_PRESETS.map(preset => {
              const isSelected = selectedHours === preset.hours;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedHours(preset.hours)}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#213b2e] border-[#52b788] text-white ring-1 ring-[#52b788]/40 shadow-sm'
                      : 'bg-[#121c17] border-[#263b2f] text-[#9bb0a4] hover:bg-[#16241c] hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{preset.label}</span>
                    <Clock className={`w-3.5 h-3.5 ${isSelected ? 'text-[#52b788]' : 'text-[#617b6d]'}`} />
                  </div>
                  <div className="text-[10px] text-[#7e9789] mt-0.5">{preset.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Label & Privacy Toggle */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
          <div>
            <label htmlFor="share-link-label" className="block text-xs font-medium text-[#c0d1c7] mb-1">
              Optional Link Label
            </label>
            <input
              id="share-link-label"
              type="text"
              maxLength={120}
              value={label}
              onChange={e => setLabel(e.target.value)}
              placeholder="e.g. Family Preview or Local Driver Copy"
              className="w-full bg-[#121c17] border border-[#2b4437] rounded-lg px-3 py-2 text-xs text-white placeholder-[#5b7467] focus:outline-none focus:border-[#52b788]"
            />
          </div>

          <label
            htmlFor="share-include-budget"
            className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#121c17] border border-[#2b4437] cursor-pointer hover:border-[#3d634f] transition-colors"
          >
            <div className="flex items-center gap-2 text-xs">
              {includeBudget ? (
                <DollarSign className="w-4 h-4 text-[#ffd166] shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-[#52b788] shrink-0" />
              )}
              <div>
                <div className="font-semibold text-white">Include Budget & Costs</div>
                <div className="text-[10px] text-[#8aa395]">
                  {includeBudget ? 'Recipients can view estimated & recorded costs' : 'Financial details hidden from recipients'}
                </div>
              </div>
            </div>
            <input
              id="share-include-budget"
              type="checkbox"
              checked={includeBudget}
              onChange={e => setIncludeBudget(e.target.checked)}
              className="w-4 h-4 accent-[#52b788] rounded cursor-pointer"
            />
          </label>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-[#381a1a] border border-[#782b2b] text-xs text-[#ffb4b4] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-[#ff8080]" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-[11px] text-[#8aa395]">
            Companion emails & account credentials are always stripped automatically.
          </div>
          <button
            type="submit"
            disabled={isGenerating}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#52b788] hover:bg-[#40916c] disabled:opacity-60 text-[#0c120f] font-bold text-xs shadow-md transition-all cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isGenerating ? 'Generating Link...' : 'Generate Temporary Link'}</span>
          </button>
        </div>
      </form>

      {/* Highlighted Latest / Active Link Quick Bar */}
      {latestLink && isShareLinkActive(latestLink) && (
        <div className="p-4 bg-[#13221a] border border-[#52b788]/60 rounded-xl space-y-3 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <span className="w-2 h-2 rounded-full bg-[#52b788]" />
              <span>Ready to Share{latestLink.label ? `: ${latestLink.label}` : ''}</span>
            </div>
            <span className="text-[11px] font-semibold text-[#52b788] flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {formatRemainingShareTime(latestLink.expiresAtMs)}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              readOnly
              aria-label="Generated Temporary Share Link URL"
              value={buildShareableUrl(window.location.origin, latestLink.id)}
              className="flex-1 bg-[#0d1612] border border-[#2b4437] rounded-lg px-3 py-2 text-xs text-[#d6e4dc] font-mono select-all"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(latestLink.id)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2e5d4b] hover:bg-[#3b755f] text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {copiedId === latestLink.id ? (
                  <Check className="w-3.5 h-3.5 text-[#a3e4d7]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedId === latestLink.id ? 'Copied!' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => onPreviewShare(latestLink.id)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1c2f25] hover:bg-[#253f31] border border-[#365746] text-xs font-semibold text-[#d9ede2] transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5 text-[#52b788]" />
                <span>Preview</span>
              </button>
              <a
                href={buildShareableUrl(window.location.origin, latestLink.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-lg bg-[#1c2f25] hover:bg-[#253f31] border border-[#365746] text-[#c0d1c7] hover:text-white transition-colors"
                title="Open temporary link in new tab"
                aria-label="Open temporary link in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Existing Temporary Links Management List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#7ea08f]">
            Temporary Share Links ({links.length})
          </h4>
          {links.length > 0 && (
            <span className="text-[11px] text-[#8aa395]">
              {links.filter(l => isShareLinkActive(l)).length} active
            </span>
          )}
        </div>

        {isLoadingLinks ? (
          <div className="p-4 rounded-xl bg-[#131e18] border border-[#23352b] text-xs text-[#8aa395]">
            Loading temporary links...
          </div>
        ) : links.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#131e18] border border-dashed border-[#2a4235] text-xs text-[#8aa395]">
            No temporary links created for this trip yet. Choose an expiration window above and click{' '}
            <strong className="text-[#c0d1c7]">Generate Temporary Link</strong>.
          </div>
        ) : (
          <div className="space-y-2">
            {links.map(item => {
              const active = isShareLinkActive(item);
              const shareUrl = buildShareableUrl(window.location.origin, item.id);
              return (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
                    active
                      ? 'bg-[#17251f] border-[#294335]'
                      : 'bg-[#131a17] border-[#252e2a] opacity-75'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white truncate">
                        {item.label || `Shared Link (${item.expiresInHours}h)`}
                      </span>
                      {item.revoked ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#381a1a] text-[#ff9999] border border-[#612828]">
                          Revoked
                        </span>
                      ) : active ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#1e3427] text-[#52b788] border border-[#2d4d3a]">
                          {formatRemainingShareTime(item.expiresAtMs)}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#2a2417] text-[#ffd166] border border-[#4d4124]">
                          Expired
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded text-[10px] bg-[#121c17] border border-[#25392e] text-[#9eb2a7]">
                        {item.includeBudget ? 'Budget Visible' : 'Itinerary Only'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#7d9789] font-mono truncate">{shareUrl}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {active && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#22382d] hover:bg-[#2c4a3b] text-white font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3 h-3 text-[#52b788]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPreviewShare(item.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#1a2b22] hover:bg-[#22392d] border border-[#2e4b3b] text-[#c0d1c7] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3 text-[#52b788]" />
                          <span>Open</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleExtend(item.id)}
                          title="Extend expiration by +24 hours (max 30 days)"
                          className="px-2.5 py-1.5 rounded-lg bg-[#1a2b22] hover:bg-[#22392d] border border-[#2e4b3b] text-[#c0d1c7] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className="w-3 h-3 text-[#ffd166]" />
                          <span>+24h</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleRevoke(item.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#2d1818] hover:bg-[#412121] border border-[#5e2a2a] text-[#ff9d9d] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Ban className="w-3 h-3" />
                          <span>Revoke</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
