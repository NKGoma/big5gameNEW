import { useEffect } from "react";
import { AppProvider, type AppData } from "./config/AppContext.tsx";
import { ModeA } from "./modes/ModeA.tsx";
import { ModeB } from "./modes/ModeB.tsx";
import { ModeC } from "./modes/ModeC.tsx";
import { DeviceBlockedScreen } from "./modes/screens.tsx";
import { DebugConsole, downloadNdjson } from "./ui/DebugConsole.tsx";

export type InitialStep = "consent" | "intro" | "device-blocked";

export function App({ data, initialStep }: { data: AppData; initialStep: InitialStep }) {
  const { session } = data;

  useEffect(() => {
    if (!session.transport.consoleOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === "L" || e.key === "l") && !(e.target instanceof HTMLInputElement)) downloadNdjson(session);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [session]);

  let body;
  if (initialStep === "device-blocked") body = <DeviceBlockedScreen />;
  else if (data.config.mode === "A") body = <ModeA initialStep={initialStep} />;
  else if (data.config.mode === "B") body = <ModeB initialStep={initialStep} />;
  else body = <ModeC initialStep={initialStep} />;

  return (
    <AppProvider value={data}>
      {body}
      {data.debug && <DebugConsole session={session} />}
    </AppProvider>
  );
}
