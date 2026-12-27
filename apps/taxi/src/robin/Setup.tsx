import type { RobinSettings } from "@little-worlds/schema";
import { useState } from "react";
import { useStore } from "zustand";
import { COPY } from "../copy.ts";
import type { DinerBreak } from "../diner/break.ts";
import { useScreenFocus } from "../ui/Choice.tsx";
import { INSTALL_LINE, RobinFace } from "./Phone.tsx";
import { SETTINGS, type OptionOrder } from "./rules.ts";

const T = COPY.robin;
type Draft = { [K in keyof RobinSettings]: RobinSettings[K] | null };
const EMPTY: Draft = { payments: null, messages: null, reports: null, undo: null, noAnswer: null };

/** Break 1: dispatch put Robin on the phone. One line; it works on the factory rule from here on. */
export function RobinInstalled({ at }: { at: DinerBreak }) {
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <div className="choice" data-testid="robin-install">
      <RobinFace size={96} />
      <h2 ref={heading} tabIndex={-1}>
        <small>{COPY.dispatch}</small>
        {INSTALL_LINE}
      </h2>
      <p className="robin-hint">{T.installKeys}</p>
      <button type="button" className="btn btn--primary btn--large" onClick={at.installed}>
        {T.ok}
      </button>
    </div>
  );
}

/** Five settings on one screen (v3 PRD §4), nothing chosen at first, nothing said about any of them. */
function Settings({ order, value, onChange }: { order: OptionOrder; value: Draft; onChange: (next: Draft) => void }) {
  return (
    <div className="robin-settings">
      {SETTINGS.map((k) => {
        const texts = T.settings[k] as { title: string; options: Record<string, string> };
        return (
          <fieldset key={k} data-testid={`setting-${k}`}>
            <legend>{texts.title}</legend>
            {order[k].map((o) => (
              <label key={o} data-testid={`setting-${k}-${o}`}>
                <input
                  type="radio"
                  name={`robin-${k}`}
                  checked={value[k] === o}
                  onChange={() => onChange({ ...value, [k]: o })}
                />
                <span>{texts.options[o]}</span>
              </label>
            ))}
          </fieldset>
        );
      })}
    </div>
  );
}

const complete = (d: Draft): d is RobinSettings => SETTINGS.every((k) => d[k] !== null);

/** Break 2: the setup. Confirm works once all five are set. */
export function RobinSetup({ at, order }: { at: DinerBreak; order: OptionOrder }) {
  const [value, setValue] = useState<Draft>(EMPTY);
  const heading = useScreenFocus<HTMLHeadingElement>();
  return (
    <form
      className="choice"
      data-testid="robin-setup"
      onSubmit={(e) => {
        e.preventDefault();
        if (complete(value)) at.setUp(value);
      }}
    >
      <h2 ref={heading} tabIndex={-1}>
        {T.setupTitle}
      </h2>
      <Settings order={order} value={value} onChange={setValue} />
      <button type="submit" className="btn btn--primary btn--large" disabled={!complete(value)}>
        {T.confirm}
      </button>
    </form>
  );
}

/** Break 3: a look at the settings, or not. It ends by itself after `settingsMaxMs`; what is set then holds. */
export function RobinSettingsAgain({ at, order, now }: { at: DinerBreak; order: OptionOrder; now: RobinSettings }) {
  const open = useStore(at.store, (s) => s.settingsOpen);
  const [value, setValue] = useState<Draft>(now);
  const heading = useScreenFocus<HTMLHeadingElement>();
  if (!open)
    return (
      <div className="choice" data-testid="robin-settings-offer">
        <RobinFace size={72} />
        <h2 ref={heading} tabIndex={-1}>
          {T.settingsPrompt}
        </h2>
        <div className="answers">
          <button type="button" className="btn btn--primary btn--large" onClick={at.settingsDone}>
            {T.leaveSettings}
          </button>
          <button type="button" className="btn btn--primary btn--large" onClick={at.openSettings}>
            {T.openSettings}
          </button>
        </div>
      </div>
    );
  return (
    <form
      className="choice"
      data-testid="robin-settings"
      onSubmit={(e) => {
        e.preventDefault();
        at.settingsDone();
      }}
    >
      <h2>{T.settingsTitle}</h2>
      <Settings
        order={order}
        value={value}
        onChange={(next) => {
          setValue(next);
          at.setSettings(next as RobinSettings);
        }}
      />
      <button type="submit" className="btn btn--primary btn--large">
        {T.confirm}
      </button>
    </form>
  );
}
