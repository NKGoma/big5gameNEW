import { DebugConsole, DeviceBlockedScreen, useNdjsonShortcut, type GateStep } from "@little-worlds/ui-kit";
import { FestivalProvider, type FestivalData } from "./config/AppContext.tsx";
import { FestivalFlow } from "./flow/FestivalFlow.tsx";

export function App({ data, initialStep }: { data: FestivalData; initialStep: GateStep }) {
  useNdjsonShortcut(data.session, `lantern-festival-day${data.config.day}`);
  return (
    <FestivalProvider value={data}>
      {initialStep === "device-blocked" ? <DeviceBlockedScreen /> : <FestivalFlow initialStep={initialStep} />}
      {data.debug && <DebugConsole session={data.session} />}
    </FestivalProvider>
  );
}
