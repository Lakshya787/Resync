import { useCallback, useEffect, useState } from "react";
import { Activity, Clock, Coins, RefreshCw, ShieldAlert } from "lucide-react";
import api from "../Api";
import Card from "../components/Card";
import Button from "../components/Button";

const formatCost = (usd) => {
  const num = Number(usd) || 0;
  if (num === 0) return "$0.0000";
  if (num < 0.0001) return `<$0.0001`;
  return `$${num.toFixed(4)}`;
};

const formatOperation = (op) =>
  String(op || "general")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const STATUS_BADGE = {
  success: "bg-secondary/15 text-secondary border-secondary/30",
  json_error: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  schema_error: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  error: "bg-danger/15 text-error border-danger/30",
};

const Observability = () => {
  const [days, setDays] = useState(30);
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchMetrics = useCallback(async (selectedDays) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`/observability?days=${selectedDays}`);
      if (res.data?.success) {
        setMetrics(res.data.data);
      } else {
        setError("Failed to load AI observability metrics.");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load AI observability metrics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMetrics(days);
  }, [days, fetchMetrics]);

  const summary = metrics?.summary || {
    totalCalls: 0,
    successCount: 0,
    jsonFailureCount: 0,
    schemaFailureCount: 0,
    upstreamErrorCount: 0,
    fallbackCalls: 0,
    successRate: 0,
    fallbackRate: 0,
    avgLatencyMs: 0,
    p95LatencyMs: 0,
    totalPromptTokens: 0,
    totalOutputTokens: 0,
    totalTokens: 0,
    totalEstimatedCostUsd: 0,
  };

  const totalFailures =
    summary.jsonFailureCount + summary.schemaFailureCount + summary.upstreamErrorCount;

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="bg-primary text-white p-6 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            AI Observability
          </h1>
          <p className="text-white/80 text-sm mt-1">
            Latency, token usage, estimated cost, schema failures, and Gemini fallback routing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-white/15 p-1 rounded-lg">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors ${
                  days === d
                    ? "bg-white text-primary"
                    : "text-white/85 hover:text-white"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => fetchMetrics(days)}
            disabled={loading}
            className="bg-white/15 border-white/25 text-white hover:bg-white/25 text-xs px-3 py-2 h-auto flex items-center gap-1.5"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Card className="border-danger/40 bg-danger/10 text-error flex items-center justify-between gap-4">
          <p className="text-sm font-semibold">{error}</p>
          <Button type="button" variant="outline" onClick={() => fetchMetrics(days)}>
            Retry
          </Button>
        </Card>
      )}

      {loading && !metrics ? (
        <div className="p-10 text-center text-sm font-bold uppercase tracking-widest text-foreground/60">
          Loading AI telemetry…
        </div>
      ) : (
        <>
          {/* TOP KPI CARDS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 border border-border rounded-xl bg-background">
              <div className="flex items-center justify-between text-foreground/60 text-xs font-bold uppercase tracking-wider">
                <span>AI Calls</span>
                <Activity size={16} className="text-primary" />
              </div>
              <p className="text-2xl font-extrabold mt-2 tabular-nums">
                {summary.totalCalls.toLocaleString()}
              </p>
              <p className="text-xs text-foreground/60 mt-1">
                {summary.successRate}% success · {totalFailures} failed
              </p>
            </Card>

            <Card className="p-5 border border-border rounded-xl bg-background">
              <div className="flex items-center justify-between text-foreground/60 text-xs font-bold uppercase tracking-wider">
                <span>Latency</span>
                <Clock size={16} className="text-primary" />
              </div>
              <p className="text-2xl font-extrabold mt-2 tabular-nums">
                {summary.avgLatencyMs.toLocaleString()} ms
              </p>
              <p className="text-xs text-foreground/60 mt-1">
                P95: {summary.p95LatencyMs.toLocaleString()} ms
              </p>
            </Card>

            <Card className="p-5 border border-border rounded-xl bg-background">
              <div className="flex items-center justify-between text-foreground/60 text-xs font-bold uppercase tracking-wider">
                <span>Tokens & Cost</span>
                <Coins size={16} className="text-secondary" />
              </div>
              <p className="text-2xl font-extrabold mt-2 tabular-nums">
                {formatCost(summary.totalEstimatedCostUsd)}
              </p>
              <p className="text-xs text-foreground/60 mt-1 tabular-nums">
                {summary.totalTokens.toLocaleString()} tok ({summary.totalPromptTokens.toLocaleString()} in /{" "}
                {summary.totalOutputTokens.toLocaleString()} out)
              </p>
            </Card>

            <Card className="p-5 border border-border rounded-xl bg-background">
              <div className="flex items-center justify-between text-foreground/60 text-xs font-bold uppercase tracking-wider">
                <span>Fallback Usage</span>
                <ShieldAlert size={16} className="text-amber-500" />
              </div>
              <p className="text-2xl font-extrabold mt-2 tabular-nums">
                {summary.fallbackRate}%
              </p>
              <p className="text-xs text-foreground/60 mt-1">
                {summary.fallbackCalls} fallback · {summary.jsonFailureCount} JSON /{" "}
                {summary.schemaFailureCount} schema errs
              </p>
            </Card>
          </div>

          {/* MODEL & OPERATION BREAKDOWNS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="p-5 border border-border rounded-xl bg-background space-y-4">
              <h2 className="text-base font-extrabold uppercase tracking-tight">
                By Model & Fallback
              </h2>
              {metrics?.byModel?.length > 0 ? (
                <div className="space-y-2.5">
                  {metrics.byModel.map((m) => (
                    <div
                      key={m.model}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-border bg-muted/40 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">{m.model}</p>
                        <p className="text-xs text-foreground/60">
                          {m.calls} calls · {m.fallbackCalls} fallback · {m.errors} errors
                        </p>
                      </div>
                      <div className="text-right tabular-nums text-xs">
                        <p className="font-bold">{m.avgLatencyMs} ms avg</p>
                        <p className="text-foreground/60">
                          {m.totalTokens.toLocaleString()} tok · {formatCost(m.estimatedCostUsd)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-foreground/60">No model calls recorded in this window.</p>
              )}
            </Card>

            <Card className="p-5 border border-border rounded-xl bg-background space-y-4">
              <h2 className="text-base font-extrabold uppercase tracking-tight">
                By Operation
              </h2>
              {metrics?.byOperation?.length > 0 ? (
                <div className="space-y-2.5">
                  {metrics.byOperation.map((op) => (
                    <div
                      key={op.operation}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-border bg-muted/40 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">{formatOperation(op.operation)}</p>
                        <p className="text-xs text-foreground/60">
                          {op.calls} calls · {op.errors} errors
                        </p>
                      </div>
                      <div className="text-right tabular-nums text-xs">
                        <p className="font-bold">{op.avgLatencyMs} ms avg</p>
                        <p className="text-foreground/60">
                          {op.totalTokens.toLocaleString()} tok · {formatCost(op.estimatedCostUsd)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-foreground/60">No operations recorded in this window.</p>
              )}
            </Card>
          </div>

          {/* RECENT LOGS */}
          <Card className="p-5 border border-border rounded-xl bg-background space-y-4">
            <h2 className="text-base font-extrabold uppercase tracking-tight">
              Recent AI Calls
            </h2>
            {metrics?.recentLogs?.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-border text-foreground/60 text-xs uppercase tracking-wider">
                      <th className="py-2 pr-4">Operation</th>
                      <th className="py-2 pr-4">Model / Key</th>
                      <th className="py-2 pr-4">Latency</th>
                      <th className="py-2 pr-4">Tokens</th>
                      <th className="py-2 pr-4">Est. Cost</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {metrics.recentLogs.map((log) => (
                      <tr key={log._id} className="hover:bg-muted/30">
                        <td className="py-2.5 pr-4 font-semibold whitespace-nowrap">
                          {formatOperation(log.operation)}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          <span className="font-medium">{log.model}</span>
                          <span className="ml-1.5 text-xs text-foreground/60">
                            ({log.keyTier}
                            {log.usedFallback ? " · fallback" : ""})
                          </span>
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                          {log.latencyMs} ms
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                          {(log.totalTokens || 0).toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-4 tabular-nums whitespace-nowrap">
                          {formatCost(log.estimatedCostUsd)}
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap">
                          <span
                            className={`inline-block text-xs font-bold px-2 py-0.5 rounded-full border ${
                              STATUS_BADGE[log.status] || STATUS_BADGE.error
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-xs text-foreground/60 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-foreground/60">
                No AI calls logged yet. Create a goal, step, daily action, or video quiz to populate live metrics.
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
};

export default Observability;
