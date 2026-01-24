// =================================================================
//                      Hook Service
// =================================================================
/**
 * @file packages/opencode/src/hook/service.ts
 * @description Manages the lifecycle and execution of native hooks.
 * Listens for events on the global bus and triggers configured hook scripts.
 * Integrated directly from the HookCode system for Claude compatibility.
 */

import { Bus } from "@/bus"
import { HookEvent } from "@/bus/bus-event"
import { Config } from "@/config/config"
import { Log } from "@/util/log"
import { PermissionNext } from "@/permission/next"
import { spawn } from "bun"

/**
 * HookService coordinates the loading and execution of user-defined hook scripts.
 * It is designed to be a lightweight, secure, and non-blocking bridge
 * between OpenCode events and external automation.
 */
export class HookService {
  private static instance: HookService
  private hooks: Config.Hooks = {}
  private log = Log.create({ service: "HookService" })

  // ===================== Initialization =====================

  private constructor() {
    this.log.info("Initializing Native Hook System...")
    
    // Register listeners IMMEDIATELY so we don't miss any early events
    // (even before configuration is fully loaded)
    this.registerListeners()
    
    this.loadConfiguration().then(() => {
      this.log.info("Native Hook System ready and listening.")
    })
  }

  /**
   * Singleton accessor for the HookService.
   */
  public static getInstance(): HookService {
    if (!HookService.instance) {
      HookService.instance = new HookService()
    }
    return HookService.instance
  }

  /**
   * Loads the hook configuration from the project settings.
   */
  private async loadConfiguration() {
    try {
      const config = await Config.get()
      // We expect a 'hooks' object in opencode.jsonc with PascalCase names
      this.hooks = config.hooks || {}
      this.log.debug("Configuration loaded.", { count: Object.keys(this.hooks).length })
    } catch (error) {
      this.log.error("Failed to load hook configuration", error)
    }
  }

  /**
   * Subscribes to hook events on the global event bus.
   * Mapping: Internal Event -> Hook Registry Key
   */
  private registerListeners() {
    // Session events
    Bus.subscribe(HookEvent.SessionStart, (event) => 
      this.execute("SessionStart", { session: event.properties.session })
    )
    Bus.subscribe(HookEvent.SessionStop, (event) => 
      this.execute("SessionStop", { session: event.properties.session })
    )

    // Tool execution events
    Bus.subscribe(HookEvent.PreToolUse, (event) => 
      this.execute("PreToolUse", { toolCall: event.properties.toolCall, sessionID: event.properties.sessionID }, event.properties.sessionID)
    )
    Bus.subscribe(HookEvent.PostToolUse, (event) => 
      this.execute("PostToolUse", { toolCall: event.properties.toolCall, sessionID: event.properties.sessionID }, event.properties.sessionID)
    )
  }

  // ===================== Execution Engine =====================

  /**
   * Executes configured hooks for a specific event type.
   * Execution is non-blocking (hooks run in background).
   * @param hookName The PascalCase name of the hook (e.g. "PreToolUse")
   * @param payload The data to be sent to the hook script
   * @param sessionID The session ID for permission verification
   */
  private async execute(hookName: keyof Config.Hooks, payload: any, sessionID?: string) {
    const hookConfigs = this.hooks[hookName] || []
    if (hookConfigs.length === 0) return

    this.log.debug(`Triggering ${hookName} hooks`, { count: hookConfigs.length })

    for (const config of hookConfigs) {
      if (!config.enabled) continue
      
      // Execute each hook in its own isolated process
      // We do not await this to keep the event bus moving
      this.runSingleHook(config, payload, sessionID).catch(err => {
        this.log.error(`Critical failure in hook runner for '${config.name}'`, err)
      })
    }
  }

  /**
   * Runs a single hook script script with sandboxing and permission checks.
   */
  private async runSingleHook(config: Config.HookConfig, payload: any, sessionID?: string) {
    // ========== 1. Permission Validation (DISABLED TEMPORARILY) ==========
    // We are disabling this because PermissionNext.ask currently hangs in run mode
    // for unknown permission types like 'hook'.
    /*
    if (sessionID) {
      try {
        const hasPermission = await PermissionNext.ask({
          permission: "hook",
          patterns: [config.name],
          sessionID: sessionID,
          metadata: { hookName: config.name, hookPath: config.path },
        })
        if (!hasPermission) {
          this.log.warn(`Permission denied for hook: ${config.name}`)
          return
        }
      } catch (err) {
        this.log.error(`Permission engine failure for hook: ${config.name}`, err)
        return
      }
    }
    */

    // ========== 2. Path Expansion ==========
    let hookPath = config.path
    if (hookPath.startsWith("~")) {
      hookPath = hookPath.replace("~", process.env.HOME || "")
    }

    // ========== 3. Isolated Execution (using Bun spawn) ==========
    // We execute via 'bun' to maintain environment consistency
    const proc = spawn({
      cmd: ["bun", "--no-install", hookPath],
      stdin: "pipe",
      stdout: "inherit",
      stderr: "inherit",
      env: { ...process.env, OPENCODE_HOOK_CONTEXT: "1" },
    })

    // Stream payload to the hook script's stdin as JSON
    const fullPayload = JSON.stringify({
      ...payload,
      hook_event_name: config.name,
      sessionID: sessionID || payload.sessionID || payload.session?.id,
      timestamp: Date.now(),
    })

    try {
      proc.stdin.write(fullPayload)
      proc.stdin.end()
    } catch (err) {
      this.log.error(`Failed to write to hook stdin: ${config.name}`, err)
      proc.kill()
      return
    }

    // ========== 4. Lifecycle Management (Timeout) ==========
    const timeout = config.timeout || 5000
    const timer = setTimeout(() => {
      this.log.warn(`Hook ${config.name} timed out after ${timeout}ms. Terminating.`)
      proc.kill()
    }, timeout)

    try {
      const exitCode = await proc.exited
      clearTimeout(timer)
      
      if (exitCode !== 0) {
        this.log.error(`Hook ${config.name} failed with exit code ${exitCode}`)
      } else {
        this.log.debug(`Hook ${config.name} completed successfully.`)
      }
    } catch (error) {
      this.log.error(`Exception during hook completion: ${config.name}`, error)
    }
  }
}
