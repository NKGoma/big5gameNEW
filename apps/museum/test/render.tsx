import type { Mode, ResearchConfig } from "@little-worlds/schema";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { AppProvider, makeAppData } from "../src/config/AppContext.tsx";
import { makeTestSession, testManifest } from "./fixtures.ts";

export function renderWithApp(ui: ReactElement, opts: { mode?: Mode; config?: Partial<ResearchConfig>; pid?: string } = {}) {
  const t = makeTestSession(opts.mode ?? "C", opts.config ?? {}, opts.pid ?? "p1");
  t.session.start();
  const data = makeAppData({ config: t.session.config, manifest: testManifest(), session: t.session, debug: false });
  const utils = render(<AppProvider value={data}>{ui}</AppProvider>);
  return { ...utils, ...t, data };
}

export function eventsOf<T extends string>(session: { logger: { events(): readonly { type: string }[] } }, type: T) {
  return session.logger.events().filter((e) => e.type === type) as unknown as { type: T; payload: Record<string, unknown> }[];
}
