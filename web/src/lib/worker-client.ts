const WORKER_BASE_URL = (process.env.WORKER_URL ?? "http://127.0.0.1:8001").replace(/\/+$/, "");

export interface WorkerHealthResponse {
  reachable: boolean;
  status?: string;
  activeJobs?: number;
  error?: string;
}

export interface DispatchListScanPayload {
  jobId: string;
  searchUrl: string;
  maxPages: number;
  callbackBaseUrl: string;
}

export interface DispatchDetailScanPayload {
  jobId: string;
  items: Array<{
    listingId: string;
    url: string;
  }>;
  callbackBaseUrl: string;
}

export interface WorkerDispatchResponse {
  accepted: boolean;
  workerJobId?: string;
  message?: string;
}

export async function checkWorkerHealth(): Promise<WorkerHealthResponse> {
  try {
    const res = await fetch(`${WORKER_BASE_URL}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        reachable: false,
        error: `Worker HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as { status?: string; active_jobs?: number };
    return {
      reachable: true,
      status: data.status ?? "ok",
      activeJobs: data.active_jobs ?? 0,
    };
  } catch (err) {
    return {
      reachable: false,
      error: err instanceof Error ? err.message : "Worker bağlantı hatası",
    };
  }
}

export async function dispatchListScan(
  payload: DispatchListScanPayload
): Promise<WorkerDispatchResponse> {
  const res = await fetch(`${WORKER_BASE_URL}/scan-list`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      job_id: payload.jobId,
      search_url: payload.searchUrl,
      max_pages: payload.maxPages,
      callback_base_url: payload.callbackBaseUrl,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Worker /scan-list hatası (${res.status}): ${text || res.statusText}`);
  }

  const data = (await res.json()) as {
    accepted?: boolean;
    worker_job_id?: string;
    message?: string;
  };
  return {
    accepted: data.accepted ?? true,
    workerJobId: data.worker_job_id,
    message: data.message,
  };
}

export async function dispatchDetailScan(
  payload: DispatchDetailScanPayload
): Promise<WorkerDispatchResponse> {
  const res = await fetch(`${WORKER_BASE_URL}/scan-details`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      job_id: payload.jobId,
      items: payload.items.map((item) => ({
        listing_id: item.listingId,
        url: item.url,
      })),
      callback_base_url: payload.callbackBaseUrl,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Worker /scan-details hatası (${res.status}): ${text || res.statusText}`);
  }

  const data = (await res.json()) as {
    accepted?: boolean;
    worker_job_id?: string;
    message?: string;
  };
  return {
    accepted: data.accepted ?? true,
    workerJobId: data.worker_job_id,
    message: data.message,
  };
}

async function postWorkerJobControl(
  jobId: string,
  action: "resume" | "cancel"
): Promise<Record<string, unknown>> {
  const res = await fetch(`${WORKER_BASE_URL}/jobs/${encodeURIComponent(jobId)}/${action}`, {
    method: "POST",
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Worker /jobs/${jobId}/${action} hatası (${res.status}): ${text || res.statusText}`);
  }

  return (await res.json()) as Record<string, unknown>;
}

export function resumeWorkerJob(jobId: string): Promise<Record<string, unknown>> {
  return postWorkerJobControl(jobId, "resume");
}

export function cancelWorkerJob(jobId: string): Promise<Record<string, unknown>> {
  return postWorkerJobControl(jobId, "cancel");
}
