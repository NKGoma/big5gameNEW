import { DebugConsole, DeviceBlockedScreen, useNdjsonShortcut, type GateStep } from "@little-worlds/ui-kit";
import { TaxiProvider, type TaxiData } from "./config/AppContext.tsx";
import { TaxiFlow } from "./flow/TaxiFlow.tsx";

export function App({ data, initialStep }: { data: TaxiData; initialStep: GateStep }) {
  useNdjsonShortcut(data.session, "first-shift");
  return (
    <TaxiProvider value={data}>
      {initialStep === "device-blocked" ? <DeviceBlockedScreen /> : <TaxiFlow initialStep={initialStep} />}
      {data.debug && <DebugConsole session={data.session} />}
    </TaxiProvider>
  );
}
