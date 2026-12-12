import { useRef, useState } from "react";

export function useAsyncAction(onSuccess?: () => void) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  async function run<T>(label: string, work: () => Promise<T>): Promise<T | undefined> {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setError("");
    setBusy(label);
    try {
      const value = await work();
      onSuccess?.();
      return value;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
      return undefined;
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  }

  return { busy, error, run, clearError: () => setError("") };
}
