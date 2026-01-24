import { InstanceBootstrap } from "../project/bootstrap"
import { Instance } from "../project/instance"
import { HookService } from "../hook/service"

export async function bootstrap<T>(directory: string, cb: () => Promise<T>) {
  return Instance.provide({
    directory,
    init: InstanceBootstrap,
    fn: async () => {
      // =================================================================
      //                      INITIALIZE HOOK SYSTEM
      // =================================================================
      // Start the HookService singleton with project context.
      HookService.getInstance()
      // =================================================================

      try {
        const result = await cb()
        return result
      } finally {
        await Instance.dispose()
      }
    },
  })
}
