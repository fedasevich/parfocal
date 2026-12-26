import { useEffect, useRef, useState } from "react";

function useReturnFocus() {
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      requestAnimationFrame(() => {
        if (mounted.current || document.activeElement !== document.body) return;
        if (opener?.isConnected) opener.focus();
      });
    };
  }, [opener]);
}

export { useReturnFocus };
