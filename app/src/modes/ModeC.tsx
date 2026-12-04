import { ModeA } from "./ModeA.tsx";

/** Placeholder until the museum milestone lands. */
export function ModeC({ initialStep }: { initialStep: "consent" | "intro" }) {
  return <ModeA initialStep={initialStep} />;
}
