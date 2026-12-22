package medeo.opening

import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS жағы: modules/medeo-opening/index.ts */
class MedeoOpeningModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MedeoOpening")

    Function("isUp") { Opening.current() != null }

    Function("isDark") { Opening.current()?.dark ?: false }

    Function("greetedAgo") { Opening.current()?.greetedAgo() ?: -1.0 }

    Function("setGreets") { value: Boolean -> appContext.reactContext?.let { Opening.setGreets(it, value) } }

    AsyncFunction("release") { stage: Boolean, promise: Promise ->
      val layer = Opening.current()
      if (layer == null) promise.resolve(null) else layer.release(stage) { promise.resolve(null) }
    }.runOnQueue(Queues.MAIN)
  }
}
