import { useMemo } from "react";
export function useTestHook(): string {
  return useMemo(() => "hello", []);
}
