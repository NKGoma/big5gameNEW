import { MeasurementSession } from "@little-worlds/measurement";
import { FakePlatform, FakeTime } from "@little-worlds/measurement/testing";
import type { DeviceClass } from "@little-worlds/schema";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfigError, DEFAULT_CONSENT, applyCommonOverrides, completionUrl, parseConsent } from "./config.ts";
import { ConsentScreen, EndScreen } from "./screens.tsx";
import { startSession, type ShellConfig } from "./session.ts";

const base = { studyId: "dev", allowedDevices: ["desktop"] as DeviceClass[], other: 1 };

describe("applyCommonOverrides", () => {
  it("applies study, pid and debug; keeps other fields", () => {
    const r = applyCommonOverrides(base, new URLSearchParams("study=s_1&pid=P9&debug=1"), true);
    expect(r).toEqual({ config: { ...base, studyId: "s_1" }, participantId: "P9", debug: true });
  });

  it("?devices=all and ?debug=1 work only when debug is allowed", () => {
    expect(applyCommonOverrides(base, new URLSearchParams("devices=all"), true).config.allowedDevices).toEqual([
      "desktop",
      "mobile",
    ]);
    const prod = applyCommonOverrides(base, new URLSearchParams("devices=all&debug=1"), false);
    expect(prod.config.allowedDevices).toEqual(["desktop"]);
    expect(prod.debug).toBe(false);
  });

  it("rejects unsafe study ids and participant ids", () => {
    expect(() => applyCommonOverrides(base, new URLSearchParams("study=../x"), true)).toThrow(ConfigError);
    expect(() => applyCommonOverrides(base, new URLSearchParams(`pid=${"x".repeat(200)}`), true)).toThrow(ConfigError);
  });

  it("parseConsent checks the version; completionUrl fills placeholders", () => {
    expect(parseConsent(DEFAULT_CONSENT, "TO_VERIFY")).toEqual(DEFAULT_CONSENT);
    expect(() => parseConsent(DEFAULT_CONSENT, "other")).toThrow(ConfigError);
    expect(completionUrl("https://x/?p={pid}&s={study}&id={session}", { pid: "a b", study: "s", session: "1" })).toBe(
      "https://x/?p=a%20b&s=s&id=1",
    );
  });
});

function shellSession(over: Partial<ShellConfig & { showConsent: boolean }> = {}) {
  const time = new FakeTime();
  const config = {
    mode: "W" as const,
    studyId: "dev",
    consentVersion: "TO_VERIFY",
    idleThresholdMs: 15000,
    seedPolicy: "participant" as const,
    logEndpoint: "",
    showConsent: true,
    allowedDevices: ["desktop"] as DeviceClass[],
    completionRedirectUrl: "",
    ...over,
  };
  return new MeasurementSession<ShellConfig>({
    config,
    participantId: "p1",
    validation: "warn",
    sessionStart: (seed) =>
      ({
        module: "workshop",
        seed,
        appVersion: "test",
        config: {
          ...config,
          mode: "W",
          modules: { commitments: false, sanding: false, trainSet: false, planningAids: false },
          disciplineWindowMs: 1,
          allowedOrigins: [],
        },
      }) as never,
    clock: time.clock,
    timers: time,
    activityPlatform: () => new FakePlatform(time),
    transportDeps: { storage: null, sendBeacon: null },
    device: () => ({ userAgent: "t", viewportW: 1, viewportH: 1, devicePixelRatio: 1, pointerType: "mouse" }),
  });
}

describe("startSession", () => {
  it("asks for consent on an allowed device, after the app's pre-consent logging", () => {
    const s = shellSession();
    const before = vi.fn();
    expect(startSession(s, { beforeConsent: before, device: () => "desktop" })).toBe("consent");
    expect(before).toHaveBeenCalledOnce();
  });

  it("blocks a device class that is not allowed, logging only session_start and device_info", () => {
    const s = shellSession();
    const before = vi.fn();
    expect(startSession(s, { beforeConsent: before, device: () => "mobile" })).toBe("device-blocked");
    expect(before).not.toHaveBeenCalled();
    expect(s.logger.events().map((e) => e.type)).toEqual(["session_start", "device_info"]);
  });

  it("without a consent screen goes straight to the intro", () => {
    const s = shellSession({ showConsent: false });
    expect(startSession(s, { device: () => "desktop" })).toBe("intro");
    expect(s.logger.events().at(-1)).toMatchObject({ type: "phase_enter", payload: { phase: "intro" } });
  });
});

describe("screens", () => {
  it("consent screen shows the given wording and reports the choice", async () => {
    const accept = vi.fn();
    render(<ConsentScreen consent={DEFAULT_CONSENT} onAccept={accept} onDecline={() => undefined} />);
    expect(screen.getByRole("heading", { name: DEFAULT_CONSENT.title })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: DEFAULT_CONSENT.agreeLabel }));
    expect(accept).toHaveBeenCalledOnce();
  });

  it("the debrief appears only after saving", () => {
    const consent = { ...DEFAULT_CONSENT, debrief: ["About this study."] };
    const { rerender } = render(<EndScreen state="saving" consent={consent} redirect={false} />);
    expect(screen.queryByText("About this study.")).toBeNull();
    rerender(<EndScreen state="saved" consent={consent} redirect={false} />);
    expect(screen.getByText("About this study.")).toBeInTheDocument();
  });
});
