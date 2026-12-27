import { useEffect, useState } from "react";
import { whileUsed } from "./while-used.ts";

export function useWindowInUse(): boolean {
  const [inUse, setInUse] = useState(true);
  useEffect(() => whileUsed({ start: () => setInUse(true), stop: () => setInUse(false) }).end, []);
  return inUse;
}
