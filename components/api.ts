async function failure(response: Response): Promise<Error> {
  try {
    const { error } = (await response.json()) as { error?: string };
    if (error) return new Error(error);
  } catch {
    // The body was not JSON, so the general message below is used.
  }
  return new Error("Something went wrong. Try again.");
}

async function request(url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new Error("No connection. Check the internet, then try again.");
  }
  if (!response.ok) throw await failure(response);
  return response;
}

export async function callApi<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await request(url, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  return (await response.json()) as T;
}

export async function fetchAudio(method: string, url: string): Promise<Blob> {
  return (await request(url, { method })).blob();
}

/** Uploads recordings and hands over each progress event as it arrives. */
export async function uploadClips<E extends { type: string }>(
  url: string,
  clips: Blob[],
  extra: Record<string, string>,
  onEvent: (event: E) => void,
): Promise<void> {
  const form = new FormData();
  for (const clip of clips) form.append("audio", clip, "recording");
  for (const [name, value] of Object.entries(extra)) form.set(name, value);
  const response = await request(url, { method: "POST", body: form });
  if (!response.body) throw new Error("Something went wrong. Try again.");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    let part: ReadableStreamReadResult<string>;
    try {
      part = await reader.read();
    } catch {
      throw new Error("The connection dropped. Try again.");
    }
    buffer += part.value ?? "";
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line) as E & { message?: string };
      if (event.type === "error") throw new Error(event.message);
      onEvent(event);
    }
    if (part.done) return;
  }
}

export const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : "Something went wrong. Try again.";
