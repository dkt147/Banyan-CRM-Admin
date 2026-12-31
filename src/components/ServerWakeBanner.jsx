import { useEffect, useState } from "react";

/** "Connecting to the CRM server…" while wakeServer() waits for Render to start the server. */
export default function ServerWakeBanner() {
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    const on = (e) => setWaking(e.detail === "waking");
    window.addEventListener("crm-server", on);
    return () => window.removeEventListener("crm-server", on);
  }, []);
  if (!waking) return null;
  return (
    <div className="server-wake" role="status">
      <span className="server-wake-dot" />
      Connecting to the CRM server… this can take up to a minute after a quiet period. Your data will load on its own.
    </div>
  );
}
