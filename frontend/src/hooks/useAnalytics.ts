import { useEffect, useState } from "react";
import api from "../utils/api";

export interface AnalyticsPeriod {
  date_from?: string;
  date_to?: string;
}

export interface AnalyticsOverview {
  total_ids: number;
  total_orders: number;
  pending_orders: number;
  active_institutions: number;
  active_operators: number;
  avg_turnaround_days: number | null;
}

export interface OrdersPerMonth {
  month: string;
  count: number;
  created: number;
  completed: number;
  ids_produced: number;
}

export interface PipelineMetrics {
  total_attempts: number;
  processed: number;
  manual_review: number;
  unexpected_errors: number;
  success_rate: number | null;
  manual_review_rate: number | null;
  avg_elapsed_ms: number | null;
  qr_detection_known_attempts: number;
  qr_detected: number;
  qr_decode_rate: number | null;
  record_match_known_attempts: number;
  record_matched: number;
  record_match_rate: number | null;
  scored_attempts: number;
  confidence_bins: { range: string; count: number }[];
  by_failure_reason: { fail_reason: string; count: number }[];
  by_detector: { detector: string; count: number; avg_elapsed_ms: number | null }[];
  processing_time_by_batch: {
    order_id: number;
    order__school_name: string;
    order__batch_name: string;
    order__institution__name: string;
    total_attempts: number;
    processed: number;
    total_elapsed_ms: number | null;
    average_elapsed_ms: number | null;
    started_at: string | null;
    finished_at: string | null;
  }[];
}

export interface SlaMetrics {
  completed_with_deadline: number;
  on_time_count: number;
  on_time_rate: number | null;
  average_days_late: number;
  late_order_count: number;
}

export interface QualityMetrics {
  validation_flags: number;
  validation_by_code: { code: string; count: number }[];
  proofing_revision_events: number;
  revised_subjects: number;
  processed_subjects: number;
  revision_rate: number | null;
  preprint_error_count: number;
  errors_by_stage: { stage: string; count: number }[];
}

export interface OperatorProductivity {
  operators: {
    operator_id: number;
    username: string;
    completed_orders: number;
    processing_attempts: number;
    processed_subjects: number;
    approved_subjects: number;
    approval_rate: number | null;
    average_processing_ms: number | null;
  }[];
}

function useAnalyticsRequest<T>(path: string, period: AnalyticsPeriod = {}) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateFrom = period.date_from;
  const dateTo = period.date_to;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api.get(path, {
      params: { date_from: dateFrom, date_to: dateTo },
      signal: controller.signal,
    })
      .then((response) => setData(response.data))
      .catch((err: any) => {
        if (!controller.signal.aborted) {
          setError(err.response?.data?.error || "Could not load analytics data.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, dateFrom, dateTo]);

  return { data, loading, error };
}

export const useAnalyticsOverview = (period?: AnalyticsPeriod) =>
  useAnalyticsRequest<AnalyticsOverview>("/admin/analytics/overview/", period);

export const useOrdersPerMonth = (period?: AnalyticsPeriod) => {
  const result = useAnalyticsRequest<{ orders_per_month: OrdersPerMonth[] }>(
    "/admin/analytics/orders-per-month/", period,
  );
  return { ...result, data: result.data?.orders_per_month ?? [] };
};

export const useManualReviewRate = (period?: AnalyticsPeriod) =>
  useAnalyticsRequest<{ rate: number; manual_review_count: number; total_subjects: number }>(
    "/admin/analytics/manual-review-rate/", period,
  );

export const useAvgTurnaround = (period?: AnalyticsPeriod) =>
  useAnalyticsRequest<{
    avg_turnaround_days: number | null;
    avg_turnaround_hours: number | null;
    completed_order_count: number;
  }>("/admin/analytics/avg-turnaround/", period);

export const usePipelineMetrics = (period?: AnalyticsPeriod) =>
  useAnalyticsRequest<PipelineMetrics>("/admin/analytics/pipeline-metrics/", period);

export const useSlaMetrics = (period?: AnalyticsPeriod) =>
  useAnalyticsRequest<SlaMetrics>("/admin/analytics/sla/", period);

export const useQualityMetrics = (period?: AnalyticsPeriod) =>
  useAnalyticsRequest<QualityMetrics>("/admin/analytics/quality/", period);

export const useOperatorProductivity = (period?: AnalyticsPeriod) =>
  useAnalyticsRequest<OperatorProductivity>("/admin/analytics/operator-productivity/", period);
