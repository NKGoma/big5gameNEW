import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react()],
        define: { __APP_VERSION__: JSON.stringify("test") },
        test: {
          name: "museum",
          root: "./apps/museum",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/setup.ts"],
        },
      },
      {
        plugins: [react()],
        define: { __APP_VERSION__: JSON.stringify("test") },
        test: {
          name: "workshop",
          root: "./apps/workshop",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/setup.ts"],
        },
      },
      {
        plugins: [react()],
        define: { __APP_VERSION__: JSON.stringify("test") },
        test: {
          name: "festival",
          root: "./apps/festival",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/setup.ts"],
        },
      },
      {
        plugins: [react()],
        define: { __APP_VERSION__: JSON.stringify("test") },
        test: {
          name: "kite",
          root: "./apps/kite",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/setup.ts"],
        },
      },
      {
        plugins: [react()],
        define: { __APP_VERSION__: JSON.stringify("test") },
        test: {
          name: "taxi",
          root: "./apps/taxi",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
          setupFiles: ["./test/setup.ts"],
        },
      },
      {
        plugins: [react()],
        test: {
          name: "ui-kit",
          root: "./packages/ui-kit",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}"],
          setupFiles: ["./src/testing/jsdom-setup.ts"],
        },
      },
      {
        test: {
          name: "node",
          environment: "node",
          include: ["packages/**/*.test.ts", "server/**/*.test.ts", "scripts/**/*.test.ts"],
          exclude: ["packages/ui-kit/**", "**/node_modules/**"],
        },
      },
    ],
  },
});
