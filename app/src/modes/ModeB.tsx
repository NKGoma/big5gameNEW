import { ModeA } from "./ModeA.tsx";

/** Placeholder until the museum milestone lands. */
export function ModeB({ initialStep }: { initialStep: "consent" | "intro" }) {
  return <ModeA initialStep={initialStep} />;
}
