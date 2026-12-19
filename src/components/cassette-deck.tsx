"use client";

import React, { useState } from "react";
import {
  Disc3,
  Radio,
  Search,
  Check,
  Copy,
  Zap,
  ExternalLink,
  Loader2,
  X,
  Play,
  Trash2,
  Download,
} from "lucide-react";
import type { DiscoveredTool, SignalReceipt } from "@/lib/monid-radio";
import type { RecordedTape } from "@/lib/tape-rack";

interface CassetteDeckProps {
  open: boolean;
  onClose: () => void;
  receipts: SignalReceipt[];
  openuiSource: string;
  isStreaming: boolean;
  modelName: string;
  tapes: RecordedTape[];
  onPlayTape: (tape: RecordedTape) => void;
  onDeleteTape: (id: string) => void;
  onPatchDiscovered: (payload: {
    provider: string;
    endpoint: string;
    body?: Record<string, unknown>;
    queryParams?: Record<string, unknown>;
    pathParams?: Record<string, unknown>;
  }) => void;
}

type DeckTab = "receipts" | "rack" | "scanner" | "tape";

export function CassetteDeck({
  open,
  onClose,
  receipts,
  openuiSource,
  isStreaming,
  modelName,
  tapes,
  onPlayTape,
  onDeleteTape,
  onPatchDiscovered,
}: CassetteDeckProps) {
  const [tab, setTab] = useState<DeckTab>("receipts");
  const [scanQuery, setScanQuery] = useState("reddit news crypto search");
  const [freeOnly, setFreeOnly] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [tools, setTools] = useState<DiscoveredTool[]>([]);
  const [copied, setCopied] = useState(false);

  const [inspectingKey, setInspectingKey] = useState<string | null>(null);
  const [selectedTool, setSelectedTool] = useState<DiscoveredTool | null>(null);
  const [paramJson, setParamJson] = useState('{"query":"breaking AI hardware"}');
  const [paramPlacement, setParamPlacement] = useState<"queryParams" | "body" | "pathParams">(
    "queryParams"
  );

  if (!open) return null;

  const totalCost = receipts.reduce((sum, r) => sum + r.costUsd, 0);
  const maxLatency = Math.max(1000, ...receipts.map((r) => r.latencyMs));

  const runScan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!scanQuery.trim()) return;
    setScanning(true);
    setScanError(null);
    try {
      const res = await fetch("/api/scanner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discover",
          query: scanQuery.trim(),
          freeOnly,
        }),
      });
      const data = (await res.json()) as { tools?: DiscoveredTool[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Scanner search failed");
      setTools(data.tools ?? []);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Scanner search failed");
    } finally {
      setScanning(false);
    }
  };

  const inspectAndPrepare = async (tool: DiscoveredTool) => {
    const key = `${tool.provider}:${tool.endpoint}`;
    setInspectingKey(key);
    setSelectedTool(tool);
    setScanError(null);
    try {
      const res = await fetch("/api/scanner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "inspect",
          provider: tool.provider,
          endpoint: tool.endpoint,
        }),
      });
      const data = (await res.json()) as { detail?: Record<string, unknown>; error?: string };
      if (!res.ok) throw new Error(data.error || "Inspect failed");

      const inputSpec = (data.detail?.input ?? data.detail) as Record<string, unknown> | undefined;
      if (inputSpec?.pathParams) {
        setParamPlacement("pathParams");
        setParamJson('{"coins":"coingecko:bitcoin,coingecko:ethereum,coingecko:solana"}');
      } else if (inputSpec?.queryParams) {
        setParamPlacement("queryParams");
        setParamJson('{"query":"major technology breakthroughs today","domain_type":"news"}');
      } else {
        setParamPlacement("body");
        setParamJson('{"query":"open source AI hardware","limit":6}');
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Inspect failed");
    } finally {
      setInspectingKey(null);
    }
  };

  const handlePatchSubmit = () => {
    if (!selectedTool) return;
    try {
      const parsed = JSON.parse(paramJson) as Record<string, unknown>;
      onPatchDiscovered({
        provider: selectedTool.provider,
        endpoint: selectedTool.endpoint,
        [paramPlacement]: parsed,
      });
      onClose();
    } catch {
      setScanError("Input parameters must be valid JSON.");
    }
  };

  const copyTape = () => {
    if (!openuiSource) return;
    void navigator.clipboard.writeText(openuiSource);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const downloadTapeFile = (tape: RecordedTape) => {
    const blob = new Blob([tape.openuiMessage], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tape.callSign.toLowerCase()}-${tape.frequency.toFixed(1)}mhz.openui`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="cassette-drawer" aria-label="Cassette telemetry and Monid band scanner">
      <div className="cassette-drawer-head">
        <div className="cassette-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "receipts"}
            className={`cassette-tab ${tab === "receipts" ? "is-active" : ""}`}
            onClick={() => setTab("receipts")}
          >
            MONID RECEIPTS ({receipts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "rack"}
            className={`cassette-tab ${tab === "rack" ? "is-active" : ""}`}
            onClick={() => setTab("rack")}
          >
            C-90 TAPE RACK ({tapes.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "scanner"}
            className={`cassette-tab ${tab === "scanner" ? "is-active" : ""}`}
            onClick={() => {
              setTab("scanner");
              if (tools.length === 0) void runScan();
            }}
          >
            BAND SCANNER (/v1/discover)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "tape"}
            className={`cassette-tab ${tab === "tape" ? "is-active" : ""}`}
            onClick={() => setTab("tape")}
          >
            OPENUI LANG TAPE
          </button>
        </div>

        <div className="cassette-head-right">
          <span className="cassette-spend">
            MONID SPEND: <strong>${totalCost.toFixed(4)}</strong>
          </span>
          <button
            type="button"
            className="cassette-close"
            onClick={onClose}
            aria-label="Close cassette deck"
          >
            <X className="w-4 h-4" /> LOAD TAPE
          </button>
        </div>
      </div>

      {tab === "receipts" && (
        <div className="cassette-body">
          {receipts.length === 0 ? (
            <div className="cassette-empty">
              No live Monid carriers locked yet. Spin the FM dial or press a preset (1–6).
            </div>
          ) : (
            <div className="receipt-list">
              {receipts.map((r) => {
                const widthPct = Math.max(
                  6,
                  Math.min(100, Math.round((r.latencyMs / maxLatency) * 100))
                );
                return (
                  <div key={`${r.id}-${r.timestamp}`} className="receipt-card">
                    <div className="receipt-row-top">
                      <span className="receipt-ep">
                        <Radio className="w-3.5 h-3.5 shrink-0" />
                        <strong>{r.provider}</strong>
                        <span>{r.endpoint}</span>
                      </span>
                      <span className="receipt-pills">
                        <span className="receipt-pill is-ok">
                          {r.httpStatus ? `HTTP ${r.httpStatus}` : r.status}
                        </span>
                        <span className="receipt-pill">
                          {r.cached ? "CACHED" : `${r.latencyMs}ms`}
                        </span>
                        <span className="receipt-pill is-cost">${r.costUsd.toFixed(4)}</span>
                      </span>
                    </div>
                    <div className="receipt-bar-track">
                      <div className="receipt-bar-fill" style={{ width: `${widthPct}%` }} />
                    </div>
                    <div className="receipt-row-bot">
                      <span>{r.summary}</span>
                      <span className="receipt-run-id">RUN {r.runId.slice(0, 14)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "rack" && (
        <div className="cassette-body">
          {tapes.length === 0 ? (
            <div className="cassette-empty">
              Your C-90 mixtape rack is empty. Press the red <strong>REC ●</strong> button on the
              headunit while locked onto any live broadcast to record it onto a physical C-90 tape
              for instant offline playback.
            </div>
          ) : (
            <div className="tape-rack-grid">
              {tapes.map((tape) => (
                <div key={tape.id} className="c90-shell">
                  <div className="c90-label-strip">
                    <span className="c90-type">DEADAIR C-90 · TYPE II CrO2</span>
                    <span className="c90-freq">{tape.frequency.toFixed(1)} MHz</span>
                  </div>
                  <div className="c90-title">{tape.label}</div>
                  <div className="c90-window">
                    <Disc3 className="w-4 h-4 c90-spool" />
                    <span>
                      {tape.callSign} · {tape.receipts.length} MONID RX ·{" "}
                      {new Date(tape.recordedAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <Disc3 className="w-4 h-4 c90-spool" />
                  </div>
                  <div className="c90-actions">
                    <button
                      type="button"
                      className="vfd-keycap is-primary"
                      onClick={() => {
                        onPlayTape(tape);
                        onClose();
                      }}
                    >
                      <Play className="w-3 h-3" /> PLAY TAPE (OFFLINE)
                    </button>
                    <button
                      type="button"
                      className="vfd-keycap"
                      onClick={() => downloadTapeFile(tape)}
                      title="Export raw OpenUI Lang tape file"
                    >
                      <Download className="w-3 h-3" /> .OPENUI
                    </button>
                    <button
                      type="button"
                      className="vfd-keycap is-ghost"
                      onClick={() => onDeleteTape(tape.id)}
                      title="Erase tape"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "scanner" && (
        <div className="cassette-body">
          <form className="scanner-form" onSubmit={runScan}>
            <input
              type="text"
              value={scanQuery}
              onChange={(e) => setScanQuery(e.target.value)}
              placeholder="Search Monid live catalog (e.g. reddit, news, crypto, tiktok)..."
              className="scanner-input"
            />
            <label className="scanner-check">
              <input
                type="checkbox"
                checked={freeOnly}
                onChange={(e) => setFreeOnly(e.target.checked)}
              />
              FREE ($0) ONLY
            </label>
            <button type="submit" disabled={scanning} className="vfd-keycap is-primary">
              {scanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              SCAN BAND
            </button>
          </form>

          {scanError && <div className="scanner-error">{scanError}</div>}

          <div className="scanner-grid">
            {tools.map((t) => {
              const k = `${t.provider}:${t.endpoint}`;
              const isSel =
                selectedTool?.provider === t.provider && selectedTool?.endpoint === t.endpoint;
              return (
                <div key={k} className={`scanner-item ${isSel ? "is-selected" : ""}`}>
                  <div className="scanner-item-top">
                    <span className="scanner-ep">
                      <strong>{t.provider}</strong> {t.endpoint}
                    </span>
                    <span className={`receipt-pill ${t.isFree ? "is-cost" : ""}`}>
                      {t.priceLabel}
                    </span>
                  </div>
                  <p className="scanner-desc">{t.description}</p>
                  <div className="scanner-item-foot">
                    <span className="scanner-health">
                      {t.healthStatus.toUpperCase()}
                      {t.medianLatencyMs ? ` · ${(t.medianLatencyMs / 1000).toFixed(1)}s` : ""}
                    </span>
                    <button
                      type="button"
                      className="vfd-keycap"
                      disabled={inspectingKey === k}
                      onClick={() => void inspectAndPrepare(t)}
                    >
                      {inspectingKey === k ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Zap className="w-3 h-3" />
                      )}
                      INSPECT & PATCH
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedTool && (
            <div className="scanner-patch-box">
              <div className="scanner-patch-head">
                <span>
                  PATCH CARRIER: <strong>{selectedTool.provider}</strong> {selectedTool.endpoint}
                </span>
                <select
                  value={paramPlacement}
                  onChange={(e) =>
                    setParamPlacement(e.target.value as "queryParams" | "body" | "pathParams")
                  }
                  className="scanner-select"
                >
                  <option value="queryParams">queryParams</option>
                  <option value="body">body (JSON)</option>
                  <option value="pathParams">pathParams</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={paramJson}
                onChange={(e) => setParamJson(e.target.value)}
                className="scanner-textarea"
              />
              <div className="scanner-patch-actions">
                <span className="vfd-meta">
                  Executes live via Monid and streams straight into DeadAir FM OpenUI Lang
                </span>
                <button
                  type="button"
                  className="vfd-keycap is-primary"
                  onClick={handlePatchSubmit}
                >
                  <Radio className="w-3.5 h-3.5" /> BROADCAST THIS ENDPOINT
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "tape" && (
        <div className="cassette-body">
          <div className="tape-transport">
            <div className="tape-reels">
              <Disc3 className={`w-6 h-6 tape-reel ${isStreaming ? "is-spinning" : ""}`} />
              <div className="tape-window">
                <span>DEADAIR-C90 · OPENUI LANG</span>
                <span className="tape-model">
                  {modelName} · {openuiSource.split("\n").filter(Boolean).length} LINES
                </span>
              </div>
              <Disc3 className={`w-6 h-6 tape-reel ${isStreaming ? "is-spinning" : ""}`} />
            </div>
            <div className="tape-actions">
              <button type="button" className="vfd-keycap" onClick={copyTape}>
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "COPIED" : "COPY LANG"}
              </button>
              <a
                href="https://www.openui.com/docs/openui-lang/syntax"
                target="_blank"
                rel="noreferrer"
                className="vfd-keycap is-ghost"
              >
                <ExternalLink className="w-3.5 h-3.5" /> SPEC
              </a>
            </div>
          </div>
          <pre className="tape-code">
            {openuiSource || "// Waiting for carrier lock to stream OpenUI Lang..."}
          </pre>
        </div>
      )}
    </section>
  );
}
