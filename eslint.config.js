import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const noMathRandom = {
  "no-restricted-properties": [
    "error",
    {
      object: "Math",
      property: "random",
      message: "Math.random() is banned in measurement-relevant code: use the seeded PRNG in src/measurement/rng.ts.",
    },
  ],
};

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "test-results/**", "playwright-report/**", "server/data/**", "analysis/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["app/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    files: ["app/src/**/*.{ts,tsx}", "packages/**/*.ts", "server/src/**/*.ts"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: noMathRandom,
  },
);
