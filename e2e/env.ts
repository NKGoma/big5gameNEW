import { tmpdir } from "node:os";
import { join } from "node:path";

export const E2E_APP_PORT = 5174;
export const E2E_SERVER_PORT = 8788;
export const E2E_DATA_DIR = process.env.E2E_DATA_DIR ?? join(tmpdir(), "tiny-museum-e2e-data");
export const E2E_ENDPOINT = `http://127.0.0.1:${E2E_SERVER_PORT}/events`;
