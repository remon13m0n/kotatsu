export type Polled = { dir: string; out?: string; error?: string };

export function startPolling(
  dir: string,
  load: (dir: string) => Promise<string>,
  publish: (result: Polled) => void,
  delay: number,
): () => void {
  let live = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const run = async () => {
    try {
      const out = await load(dir);
      if (live) publish({ dir, out });
    } catch (error) {
      if (live) publish({ dir, error: String(error) });
    } finally {
      if (live) timer = setTimeout(run, delay);
    }
  };

  void run();
  return () => {
    live = false;
    clearTimeout(timer);
  };
}
