interface ApiOpts {
  method?: string;
  body?: unknown;
  token?: string | null;
  isForm?: boolean;
}

export async function api<T>(path: string, opts: ApiOpts = {}): Promise<T> {
  const config = useRuntimeConfig();
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: BodyInit | undefined;
  if (opts.isForm) {
    body = opts.body as FormData;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${config.public.apiBase}${path}`, {
    method: opts.method || "GET",
    headers,
    body,
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.detail || `Request failed: ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
