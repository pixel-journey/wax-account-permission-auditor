'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RelatedBlueprints } from '../examples/RelatedBlueprints';
import {
  clearBatchText,
  loadBatchText,
  saveBatchText,
} from '../examples/batchStorage';
import {
  compareAuditResults,
  exportCompareMarkdown,
  riskHistogram,
} from '../examples/compare';
import {
  auditAccountPermissions,
  demoSelfActiveOnOwner,
  demoSocialOwner,
  demoStrongerOwner,
  demoWaitGated,
  demoWeakOwner,
} from '../examples/engines';
import {
  downloadTextFile,
  exportAuditJson,
  exportAuditMarkdown,
  exportBatchAuditCsv,
  exportBatchAuditJson,
  exportBatchAuditMarkdown,
  exportBatchFindingsCsv,
} from '../examples/exportReport';
import {
  fetchAccountPermissionsSafe,
  fetchManyAccountPermissionsSafe,
} from '../examples/live/chain';
import { AUDITOR_MYTHS } from '../examples/myths';
import { DEFAULT_RPC_URL, RPC_ENDPOINTS } from '../examples/rpcEndpoints';
import { riskScoreLabel } from '../examples/severityLabel';
import {
  buildAccountShareParam,
  readAccountFromSearch,
} from '../examples/shareUrl';
import type { PermissionAuditResult } from '../examples/types';

type Mode =
  | 'live'
  | 'batch'
  | 'compare'
  | 'weak'
  | 'strong'
  | 'selfactive'
  | 'social'
  | 'wait';

type SeverityFilter = 'all' | 'critical' | 'warn' | 'info';
type SortDir = 'desc' | 'asc';

export default function PermissionAuditor() {
  const [mode, setMode] = useState<Mode>('live');
  const [account, setAccount] = useState('eosio');
  const [accountB, setAccountB] = useState('atomicassets');
  const [rpcUrl, setRpcUrl] = useState<string>(DEFAULT_RPC_URL);
  const [batchText, setBatchText] = useState('eosio\natomicassets');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [liveResult, setLiveResult] = useState<PermissionAuditResult | null>(
    null
  );
  const [compareA, setCompareA] = useState<PermissionAuditResult | null>(null);
  const [compareB, setCompareB] = useState<PermissionAuditResult | null>(null);
  const [batchResults, setBatchResults] = useState<PermissionAuditResult[]>(
    []
  );
  const [meta, setMeta] = useState<string | null>(null);
  const [sevFilter, setSevFilter] = useState<SeverityFilter>('all');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const shared = readAccountFromSearch(window.location.search);
    if (shared) {
      setAccount(shared);
      setMode('live');
      setStatus(`Account from share URL: ${shared}`);
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }
    const d = loadBatchText();
    if (d.ok) setBatchText(d.value);
  }, []);

  const demoResult = useMemo(() => {
    if (mode === 'weak') return auditAccountPermissions(demoWeakOwner());
    if (mode === 'strong') return auditAccountPermissions(demoStrongerOwner());
    if (mode === 'selfactive')
      return auditAccountPermissions(demoSelfActiveOnOwner());
    if (mode === 'social') return auditAccountPermissions(demoSocialOwner());
    if (mode === 'wait') return auditAccountPermissions(demoWaitGated());
    return null;
  }, [mode]);

  const result =
    mode === 'live'
      ? liveResult
      : mode === 'batch' || mode === 'compare'
        ? null
        : demoResult;

  const filteredBatch = useMemo(() => {
    let list = [...batchResults];
    if (sevFilter !== 'all') {
      list = list.filter((r) =>
        r.findings.some((f) => f.severity === sevFilter)
      );
    }
    list.sort((a, b) =>
      sortDir === 'desc' ? b.riskScore - a.riskScore : a.riskScore - b.riskScore
    );
    return list;
  }, [batchResults, sevFilter, sortDir]);

  const hist = useMemo(
    () => (batchResults.length ? riskHistogram(batchResults) : null),
    [batchResults]
  );

  const cmp =
    compareA && compareB ? compareAuditResults(compareA, compareB) : null;

  const copy = async (text: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(ok);
    } catch {
      setStatus('Clipboard unavailable');
    }
  };

  const copyShare = async () => {
    const param = buildAccountShareParam(account);
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}?${param}`
        : `?${param}`;
    await copy(url, 'Share URL copied');
  };

  const runLive = useCallback(async () => {
    setLoading(true);
    setError(null);
    setMeta(null);
    const r = await fetchAccountPermissionsSafe(account, { rpcBase: rpcUrl });
    setLoading(false);
    if (!r.ok) {
      setError(`Soft-fail (${new URL(rpcUrl).hostname}): ${r.reason}`);
      setLiveResult(null);
      return;
    }
    setLiveResult(auditAccountPermissions(r.permissions));
    setMeta(`get_account · ${r.source}`);
  }, [account, rpcUrl]);

  const runCompare = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCompareA(null);
    setCompareB(null);
    const [ra, rb] = await Promise.all([
      fetchAccountPermissionsSafe(account, { rpcBase: rpcUrl }),
      fetchAccountPermissionsSafe(accountB, { rpcBase: rpcUrl }),
    ]);
    setLoading(false);
    if (!ra.ok || !rb.ok) {
      setError(
        `Soft-fail: ${!ra.ok ? `${account}: ${ra.reason}` : ''} ${!rb.ok ? `${accountB}: ${rb.reason}` : ''}`
      );
      return;
    }
    setCompareA(auditAccountPermissions(ra.permissions));
    setCompareB(auditAccountPermissions(rb.permissions));
    setMeta(`Compared via ${new URL(rpcUrl).hostname}`);
  }, [account, accountB, rpcUrl]);

  const runBatch = useCallback(async () => {
    const names = batchText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) {
      setError('Enter at least one account');
      return;
    }
    setLoading(true);
    setError(null);
    setBatchResults([]);
    const { ok, failed } = await fetchManyAccountPermissionsSafe(names, {
      delayMs: 200,
      rpcBase: rpcUrl,
    });
    const out = ok.map((x) => auditAccountPermissions(x.permissions));
    setBatchResults(out);
    setLoading(false);
    setMeta(
      failed.length
        ? `Audited ${out.length} via ${new URL(rpcUrl).hostname}; soft-fails: ${
            failed.map((f) => `${f.account}: ${f.reason}`).join('; ')
          }`
        : `Audited ${out.length} account(s) via ${new URL(rpcUrl).hostname} (200ms spacing)`
    );
  }, [batchText, rpcUrl]);

  const bar = (n: number, total: number) => {
    const pct = total ? Math.round((n / total) * 100) : 0;
    return (
      <div className="flex items-center gap-2 text-xs font-mono">
        <div className="w-24 h-2 bg-white/10 rounded overflow-hidden">
          <div className="h-full bg-emerald-500/70" style={{ width: `${pct}%` }} />
        </div>
        <span>
          {n} ({pct}%)
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white p-8">
      <div className="max-w-5xl mx-auto">
        <div className="text-2xl tracking-widest text-emerald-400 mb-2 font-bold">
          PERMISSION AUDITOR
        </div>
        <div className="text-xs opacity-60 mb-2">
          Pixel Journey · Passes 1–10 frozen · educational-reference
        </div>
        <p className="text-xs opacity-50 mb-6 max-w-2xl">
          Structure rules only. Compare two accounts · batch histogram · CSV.
          No auto <code>updateauth</code>. Prefer WharfKit for authority changes.
        </p>

        <section
          className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100/90 space-y-1 max-w-2xl mb-6"
          role="note"
        >
          <p className="font-medium text-sm">Scope frozen (Pass 10)</p>
          <p>
            Same-account <code>@active</code> on owner is critical; foreign helpers are
            social recovery. See POLICY.md.
          </p>
        </section>

        <section
          className="rounded-2xl border border-fuchsia-500/25 bg-fuchsia-500/5 p-4 text-xs space-y-3 max-w-2xl mb-6"
          aria-label="Myths"
        >
          <h2 className="text-sm font-semibold text-fuchsia-100">Myths vs reality</h2>
          {AUDITOR_MYTHS.map((m) => (
            <div key={m.myth}>
              <p className="text-red-200/90">
                <span className="opacity-60">Myth: </span>
                {m.myth}
              </p>
              <p className="text-emerald-100/90 mt-0.5">
                <span className="opacity-60">Reality: </span>
                {m.reality}
              </p>
            </div>
          ))}
        </section>

        <div className="flex flex-wrap gap-2 mb-6">
          {(
            [
              ['live', 'Live'],
              ['batch', 'Batch'],
              ['compare', 'Compare'],
              ['weak', 'Weak owner'],
              ['strong', 'Multi-key'],
              ['selfactive', 'Self@active on owner'],
              ['social', 'Social 2-of-3'],
              ['wait', 'Wait-gated'],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-4 py-2 rounded-xl text-sm ${
                mode === m ? 'bg-sky-600' : 'bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void copyShare()}
            className="px-4 py-2 rounded-xl text-sm bg-teal-800"
          >
            Copy share URL
          </button>
        </div>

        {(mode === 'live' || mode === 'batch' || mode === 'compare') && (
          <label className="flex items-center gap-2 text-xs opacity-80 mb-3">
            RPC
            <select
              value={rpcUrl}
              onChange={(e) => setRpcUrl(e.target.value)}
              className="bg-black/60 border border-white/10 px-3 py-2 rounded-xl font-mono text-sm"
            >
              {RPC_ENDPOINTS.map((e) => (
                <option key={e.id} value={e.url}>
                  {e.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {mode === 'live' && (
          <div className="border border-white/10 bg-black/40 p-4 rounded-2xl mb-6 flex flex-col sm:flex-row gap-3">
            <input
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              className="flex-1 bg-black/60 border border-white/10 px-4 py-3 rounded-xl font-mono text-sm"
              placeholder="WAX account"
            />
            <button
              type="button"
              onClick={runLive}
              disabled={loading}
              className="px-6 py-3 rounded-xl bg-sky-600 text-sm disabled:opacity-50"
            >
              {loading ? 'Fetching…' : 'Audit live'}
            </button>
          </div>
        )}

        {mode === 'compare' && (
          <div className="border border-white/10 bg-black/40 p-4 rounded-2xl mb-6 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className="flex-1 bg-black/60 border border-white/10 px-4 py-3 rounded-xl font-mono text-sm"
                placeholder="Account A"
              />
              <input
                value={accountB}
                onChange={(e) => setAccountB(e.target.value)}
                className="flex-1 bg-black/60 border border-white/10 px-4 py-3 rounded-xl font-mono text-sm"
                placeholder="Account B"
              />
              <button
                type="button"
                onClick={runCompare}
                disabled={loading}
                className="px-6 py-3 rounded-xl bg-sky-600 text-sm disabled:opacity-50"
              >
                {loading ? 'Comparing…' : 'Compare'}
              </button>
            </div>
            {cmp && compareA && compareB && (
              <div className="text-sm space-y-3">
                <div className="grid grid-cols-2 gap-4 font-mono">
                  <div>
                    <div className="opacity-60 text-xs">{cmp.accountA}</div>
                    <div className="text-lg">
                      {cmp.scoreA} ({cmp.labelA})
                    </div>
                  </div>
                  <div>
                    <div className="opacity-60 text-xs">{cmp.accountB}</div>
                    <div className="text-lg">
                      {cmp.scoreB} ({cmp.labelB})
                    </div>
                  </div>
                </div>
                <p className="text-xs opacity-70">
                  Delta A−B: {cmp.delta} · Higher risk:{' '}
                  <span className="text-amber-300">{cmp.higherRisk}</span>
                </p>
                <button
                  type="button"
                  className="px-3 py-2 text-xs rounded-lg bg-emerald-900"
                  onClick={() =>
                    copy(
                      exportCompareMarkdown(compareA, compareB),
                      'Compare MD copied'
                    )
                  }
                >
                  Copy compare MD
                </button>
              </div>
            )}
          </div>
        )}

        {mode === 'batch' && (
          <div className="border border-white/10 bg-black/40 p-4 rounded-2xl mb-6 space-y-3">
            <textarea
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              rows={4}
              className="w-full bg-black/60 border border-white/10 px-4 py-3 rounded-xl font-mono text-sm"
              placeholder="One account per line"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={runBatch}
                disabled={loading}
                className="px-6 py-3 rounded-xl bg-sky-600 text-sm disabled:opacity-50"
              >
                {loading ? 'Auditing…' : 'Audit batch'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const r = saveBatchText(batchText);
                  setStatus(r.ok ? 'Batch list saved' : `Save failed: ${r.reason}`);
                }}
                className="px-4 py-3 rounded-xl bg-violet-800 text-sm"
              >
                Save list
              </button>
              <button
                type="button"
                onClick={() => {
                  clearBatchText();
                  setStatus('Batch list cleared from storage');
                }}
                className="px-4 py-3 rounded-xl bg-white/10 text-sm"
              >
                Clear saved list
              </button>
              {batchResults.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      copy(
                        exportBatchAuditMarkdown(batchResults),
                        'Batch MD copied'
                      )
                    }
                    className="px-4 py-3 rounded-xl bg-emerald-800 text-sm"
                  >
                    Copy batch MD
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copy(
                        exportBatchAuditJson(batchResults),
                        'Batch JSON copied'
                      )
                    }
                    className="px-4 py-3 rounded-xl bg-emerald-900 text-sm"
                  >
                    Copy batch JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        'batch-audit-summary.csv',
                        exportBatchAuditCsv(batchResults),
                        'text/csv;charset=utf-8'
                      );
                      setStatus('Summary CSV downloaded');
                    }}
                    className="px-4 py-3 rounded-xl bg-teal-900 text-sm"
                  >
                    Download summary CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadTextFile(
                        'batch-audit-findings.csv',
                        exportBatchFindingsCsv(batchResults),
                        'text/csv;charset=utf-8'
                      );
                      setStatus('Findings CSV downloaded');
                    }}
                    className="px-4 py-3 rounded-xl bg-teal-950 text-sm"
                  >
                    Download findings CSV
                  </button>
                </>
              )}
            </div>
            {hist && (
              <div className="text-xs space-y-1 border-t border-white/10 pt-3">
                <p className="opacity-60 mb-1">RISK HISTOGRAM ({batchResults.length})</p>
                <div>low {bar(hist.low, batchResults.length)}</div>
                <div>moderate {bar(hist.moderate, batchResults.length)}</div>
                <div>high {bar(hist.high, batchResults.length)}</div>
                <div>critical {bar(hist.critical, batchResults.length)}</div>
              </div>
            )}
            {batchResults.length > 0 && (
              <div className="flex flex-wrap gap-3 text-xs items-center pt-2 border-t border-white/10">
                <label className="flex items-center gap-2">
                  Filter
                  <select
                    value={sevFilter}
                    onChange={(e) =>
                      setSevFilter(e.target.value as SeverityFilter)
                    }
                    className="bg-black/60 border border-white/10 px-2 py-1 rounded-lg font-mono"
                  >
                    <option value="all">All accounts</option>
                    <option value="critical">Has critical</option>
                    <option value="warn">Has warn</option>
                    <option value="info">Has info</option>
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  Sort risk
                  <select
                    value={sortDir}
                    onChange={(e) => setSortDir(e.target.value as SortDir)}
                    className="bg-black/60 border border-white/10 px-2 py-1 rounded-lg font-mono"
                  >
                    <option value="desc">High → low</option>
                    <option value="asc">Low → high</option>
                  </select>
                </label>
                <span className="opacity-50">
                  Showing {filteredBatch.length} / {batchResults.length}
                </span>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mb-4 text-sm text-red-400 border border-red-500/30 rounded-xl p-3">
            {error}
          </div>
        )}
        {status && (
          <p className="mb-4 text-xs text-emerald-200/80" role="status">
            {status}
          </p>
        )}
        {meta && (
          <div className="mb-4 text-xs opacity-50 break-all">{meta}</div>
        )}

        {result && (
          <div className="border border-white/10 bg-black/40 p-6 rounded-2xl">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <div className="font-mono text-lg">{result.account}</div>
              <div className="flex gap-2 items-center">
                <button
                  type="button"
                  onClick={() =>
                    copy(exportAuditMarkdown(result), 'Audit MD copied')
                  }
                  className="px-3 py-1 text-xs rounded-lg bg-emerald-900"
                >
                  Copy MD
                </button>
                <button
                  type="button"
                  onClick={() =>
                    copy(exportAuditJson(result), 'Audit JSON copied')
                  }
                  className="px-3 py-1 text-xs rounded-lg bg-sky-900"
                >
                  Copy JSON
                </button>
                <div
                  className={`px-4 py-1 rounded-full text-sm ${
                    result.riskScore > 60
                      ? 'bg-red-500/20 text-red-400'
                      : result.riskScore > 40
                        ? 'bg-amber-500/20 text-amber-400'
                        : 'bg-emerald-500/20 text-emerald-400'
                  }`}
                >
                  Risk: {result.riskScore} ({riskScoreLabel(result.riskScore)})
                </div>
              </div>
            </div>
            <p className="text-sm opacity-70 mb-4">{result.summary}</p>
            <ul className="space-y-3 text-sm">
              {result.findings.map((f) => (
                <li key={f.id} className="border-b border-white/10 pb-2">
                  <span
                    className={
                      f.severity === 'critical'
                        ? 'text-red-400'
                        : f.severity === 'warn'
                          ? 'text-amber-400'
                          : 'text-white/70'
                    }
                  >
                    [{f.severity}] {f.message}
                  </span>
                  <div className="text-xs opacity-60 mt-1">
                    → {f.recommendation}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {mode === 'batch' && filteredBatch.length > 0 && (
          <div className="space-y-4">
            {filteredBatch.map((r) => (
              <div
                key={r.account}
                className="border border-white/10 bg-black/40 p-4 rounded-xl text-sm"
              >
                <div className="flex justify-between font-mono mb-2">
                  <span>{r.account}</span>
                  <span
                    className={
                      r.riskScore > 60 ? 'text-red-400' : 'text-emerald-400'
                    }
                  >
                    risk {r.riskScore} ({riskScoreLabel(r.riskScore)})
                  </span>
                </div>
                <p className="text-xs opacity-70 mb-2">{r.summary}</p>
                <ul className="text-xs space-y-1 opacity-80">
                  {r.findings.slice(0, 5).map((f) => (
                    <li key={f.id}>
                      [{f.severity}] {f.message}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {mode === 'batch' &&
          batchResults.length > 0 &&
          filteredBatch.length === 0 && (
            <p className="text-sm opacity-50">
              No accounts match the current severity filter.
            </p>
          )}

        {!result && mode === 'live' && !loading && !error && (
          <p className="text-sm opacity-50">
            Enter a WAX account and load live permissions from chain RPC.
          </p>
        )}

        <RelatedBlueprints />
      </div>
    </div>
  );
}
