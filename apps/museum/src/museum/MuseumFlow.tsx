import { useState } from "react";
import { useApp } from "../config/AppContext.tsx";
import { EndScreen, finishSession, useFinish } from "../modes/screens.tsx";
import { MuseumBuilder } from "./MuseumBuilder.tsx";
import { MuseumProvider } from "./MuseumContext.tsx";
import { Opening } from "./Opening.tsx";
import { createMuseumStore } from "./store.ts";
import { Walkthrough } from "./Walkthrough.tsx";

type Step = "museum" | "opening" | "walkthrough" | "end";

/**
 * Museum building → Opening → Walkthrough → End (Modes B and C).
 * The store's only inputs are the participant's archive order and the logger: nothing from
 * a rating phase can reach it (guardrail 12).
 */
export function MuseumFlow() {
  const { order, session } = useApp();
  const [store] = useState(() => createMuseumStore(order, session.logger));
  const [step, setStep] = useState<Step>("museum");
  const finish = useFinish();

  let body;
  switch (step) {
    case "museum":
      body = (
        <MuseumBuilder
          onOpened={() => {
            session.enterPhase("opening");
            setStep("opening");
          }}
        />
      );
      break;
    case "opening":
      body = (
        <Opening
          onDone={() => {
            session.enterPhase("walkthrough");
            setStep("walkthrough");
          }}
        />
      );
      break;
    case "walkthrough":
      body = (
        <Walkthrough
          onKeepDecorating={() => {
            session.logger.log("revisit_customize", {});
            store.getState().unlock();
            session.enterPhase("museum");
            setStep("museum");
          }}
          onFinish={() => {
            setStep("end");
            void finishSession(session, finish.setState);
          }}
        />
      );
      break;
    case "end":
      return <EndScreen state={finish.state} />;
  }
  return <MuseumProvider store={store}>{body}</MuseumProvider>;
}
