import z from "zod"
import type { ZodType } from "zod"
import { Log } from "../util/log"

export namespace BusEvent {
  const log = Log.create({ service: "event" })

  export type Definition = ReturnType<typeof define>

  const registry = new Map<string, Definition>()

  export function define<Type extends string, Properties extends ZodType>(type: Type, properties: Properties) {
    const result = {
      type,
      properties,
    }
    registry.set(type, result)
    return result
  }

  export function payloads() {
    return z
      .discriminatedUnion(
        "type",
        registry
          .entries()
          .map(([type, def]) => {
            return z
              .object({
                type: z.literal(type),
                properties: def.properties,
              })
              .meta({
                ref: "Event" + "." + def.type,
              })
          })
          .toArray() as any,
      )
      .meta({
        ref: "Event",
      })
  }
}

// =================================================================
//                      NATIVE HOOK EVENTS
// =================================================================
/**
 * Namespaced events for the native hook system.
 * These enable external scripts to integrate with OpenCode's lifecycle
 * using Claude Code compatible naming conventions.
 */
export namespace HookEvent {
  /**
   * Fired when a new session is initialized.
   */
  export const SessionStart = BusEvent.define("hook:SessionStart", z.object({ session: z.any() }))

  /**
   * Fired before tool execution begins.
   */
  export const PreToolUse = BusEvent.define("hook:PreToolUse", z.object({ toolCall: z.any(), sessionID: z.string() }))

  /**
   * Fired after tool execution completes (success or failure).
   */
  export const PostToolUse = BusEvent.define("hook:PostToolUse", z.object({ toolCall: z.any(), sessionID: z.string() }))

  /**
   * Fired when a session reaches its final completed state.
   */
  export const SessionStop = BusEvent.define("hook:SessionStop", z.object({ session: z.any() }))
}
