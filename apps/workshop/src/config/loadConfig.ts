import { WorkshopConfigSchema, type WorkshopConfig } from "@little-worlds/schema";
import { ConfigError, applyCommonOverrides, type CommonOverrides } from "@little-worlds/ui-kit";

/**
 * Validates research.config.json and applies the URL overrides every app accepts (`study`,
 * `pid`, `debug`, and `devices=all` in development builds). The workshop has one mode ("W"),
 * so there is no `mode` parameter.
 */
export function resolveConfig(base: unknown, search: URLSearchParams, debugAllowed: boolean): CommonOverrides<WorkshopConfig> {
  const parsed = WorkshopConfigSchema.safeParse(base);
  if (!parsed.success) throw new ConfigError(`research.config.json is invalid: ${parsed.error.message}`);
  return applyCommonOverrides({ ...parsed.data }, search, debugAllowed);
}
