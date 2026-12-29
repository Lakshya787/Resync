import { AIResultLog } from "../models/aiResultLog.model.js";

const computeP95 = (sortedAscValues) => {
  if (!Array.isArray(sortedAscValues) || sortedAscValues.length === 0) return 0;
  const idx = Math.min(
    sortedAscValues.length - 1,
    Math.ceil(sortedAscValues.length * 0.95) - 1
  );
  return Math.round(sortedAscValues[Math.max(0, idx)] || 0);
};

export const getObservability = async (req, res) => {
  try {
    const rawDays = parseInt(req.query?.days, 10);
    const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, rawDays)) : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const match = {
      user: req.user._id,
      createdAt: { $gte: since },
    };

    const [aggregated, latencyRows, recentLogs] = await Promise.all([
      AIResultLog.aggregate([
        { $match: match },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  totalCalls: { $sum: 1 },
                  successCount: {
                    $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] },
                  },
                  jsonFailureCount: {
                    $sum: { $cond: [{ $eq: ["$status", "json_error"] }, 1, 0] },
                  },
                  schemaFailureCount: {
                    $sum: { $cond: [{ $eq: ["$status", "schema_error"] }, 1, 0] },
                  },
                  upstreamErrorCount: {
                    $sum: { $cond: [{ $eq: ["$status", "error"] }, 1, 0] },
                  },
                  fallbackCalls: {
                    $sum: { $cond: [{ $eq: ["$usedFallback", true] }, 1, 0] },
                  },
                  avgLatencyMs: { $avg: "$latencyMs" },
                  totalPromptTokens: { $sum: "$promptTokens" },
                  totalOutputTokens: { $sum: "$outputTokens" },
                  totalTokens: { $sum: "$totalTokens" },
                  totalEstimatedCostUsd: { $sum: "$estimatedCostUsd" },
                },
              },
            ],
            byModel: [
              {
                $group: {
                  _id: "$model",
                  calls: { $sum: 1 },
                  fallbackCalls: {
                    $sum: { $cond: [{ $eq: ["$usedFallback", true] }, 1, 0] },
                  },
                  errors: {
                    $sum: { $cond: [{ $ne: ["$status", "success"] }, 1, 0] },
                  },
                  avgLatencyMs: { $avg: "$latencyMs" },
                  totalTokens: { $sum: "$totalTokens" },
                  estimatedCostUsd: { $sum: "$estimatedCostUsd" },
                },
              },
              { $sort: { calls: -1, _id: 1 } },
            ],
            byOperation: [
              {
                $group: {
                  _id: "$operation",
                  calls: { $sum: 1 },
                  errors: {
                    $sum: { $cond: [{ $ne: ["$status", "success"] }, 1, 0] },
                  },
                  avgLatencyMs: { $avg: "$latencyMs" },
                  totalTokens: { $sum: "$totalTokens" },
                  estimatedCostUsd: { $sum: "$estimatedCostUsd" },
                },
              },
              { $sort: { calls: -1, _id: 1 } },
            ],
          },
        },
      ]),
      AIResultLog.find(match)
        .select("latencyMs")
        .sort({ latencyMs: 1 })
        .limit(500)
        .lean(),
      AIResultLog.find(match)
        .select(
          "createdAt operation model keyTier usedFallback attemptCount strategyAttempts latencyMs promptTokens outputTokens totalTokens estimatedCostUsd status errorCode errorMessage"
        )
        .sort({ createdAt: -1 })
        .limit(25)
        .lean(),
    ]);

    const rawSummary = aggregated?.[0]?.summary?.[0] || {};
    const totalCalls = rawSummary.totalCalls || 0;
    const successCount = rawSummary.successCount || 0;
    const fallbackCalls = rawSummary.fallbackCalls || 0;
    const latencies = latencyRows.map((r) => Number(r.latencyMs) || 0);

    const summary = {
      days,
      totalCalls,
      successCount,
      jsonFailureCount: rawSummary.jsonFailureCount || 0,
      schemaFailureCount: rawSummary.schemaFailureCount || 0,
      upstreamErrorCount: rawSummary.upstreamErrorCount || 0,
      fallbackCalls,
      successRate: totalCalls > 0 ? Number(((successCount / totalCalls) * 100).toFixed(1)) : 0,
      fallbackRate: totalCalls > 0 ? Number(((fallbackCalls / totalCalls) * 100).toFixed(1)) : 0,
      avgLatencyMs: Math.round(rawSummary.avgLatencyMs || 0),
      p95LatencyMs: computeP95(latencies),
      totalPromptTokens: rawSummary.totalPromptTokens || 0,
      totalOutputTokens: rawSummary.totalOutputTokens || 0,
      totalTokens: rawSummary.totalTokens || 0,
      totalEstimatedCostUsd: Number((rawSummary.totalEstimatedCostUsd || 0).toFixed(6)),
    };

    const byModel = (aggregated?.[0]?.byModel || []).map((row) => ({
      model: row._id || "unknown",
      calls: row.calls || 0,
      fallbackCalls: row.fallbackCalls || 0,
      errors: row.errors || 0,
      avgLatencyMs: Math.round(row.avgLatencyMs || 0),
      totalTokens: row.totalTokens || 0,
      estimatedCostUsd: Number((row.estimatedCostUsd || 0).toFixed(6)),
    }));

    const byOperation = (aggregated?.[0]?.byOperation || []).map((row) => ({
      operation: row._id || "general",
      calls: row.calls || 0,
      errors: row.errors || 0,
      avgLatencyMs: Math.round(row.avgLatencyMs || 0),
      totalTokens: row.totalTokens || 0,
      estimatedCostUsd: Number((row.estimatedCostUsd || 0).toFixed(6)),
    }));

    return res.status(200).json({
      success: true,
      data: {
        summary,
        byModel,
        byOperation,
        recentLogs,
      },
    });
  } catch (error) {
    console.error("Get AI Observability Error:", error?.message || error);
    return res.status(500).json({
      success: false,
      message: "Failed to load AI observability metrics",
    });
  }
};
