import { DebugConsole, DeviceBlockedScreen, useNdjsonShortcut, type GateStep } from "@little-worlds/ui-kit";
import { WorkshopProvider, type WorkshopData } from "./config/AppContext.tsx";
import { WorkshopFlow } from "./flow/WorkshopFlow.tsx";

export function App({ data, initialStep }: { data: WorkshopData; initialStep: GateStep }) {
  useNdjsonShortcut(data.session, "little-workshop");
  return (
    <WorkshopProvider value={data}>
      {initialStep === "device-blocked" ? <DeviceBlockedScreen /> : <WorkshopFlow initialStep={initialStep} />}
      {data.debug && <DebugConsole session={data.session} />}
    </WorkshopProvider>
  );
}
