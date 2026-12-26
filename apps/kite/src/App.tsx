import { DebugConsole, DeviceBlockedScreen, useNdjsonShortcut, type GateStep } from "@little-worlds/ui-kit";
import { KiteProvider, type KiteData } from "./config/AppContext.tsx";
import { KiteFlow } from "./flow/KiteFlow.tsx";

export function App({ data, initialStep }: { data: KiteData; initialStep: GateStep }) {
  useNdjsonShortcut(data.session, "wind-traveller");
  return (
    <KiteProvider value={data}>
      {initialStep === "device-blocked" ? <DeviceBlockedScreen /> : <KiteFlow initialStep={initialStep} />}
      {data.debug && <DebugConsole session={data.session} />}
    </KiteProvider>
  );
}
