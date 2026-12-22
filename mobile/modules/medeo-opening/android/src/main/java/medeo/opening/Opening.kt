// Android-тың ашылу қабаты (Патша, 2026-12-22: «екеуін де бірге енгіз»; «үлкен желектер бірден қалыпты көрінсін, пайда болмай»).
//
// Неге нативті: бұрын гүлді JS салып, Lottie ойнататын. Lottie телефонның негізгі ағынында жүреді, ал сол сәтте дәл сол ағын басты бетті
// салып жатады — гүл 0,4–0,7 секундтан төрт рет қатып қалатын (P30 lite бейнесі). Енді:
// • Қабат терезе ашылған бойда, JS жүктелмей тұрып шығады: гүл телефон қосымшаны жүктеп жатқан уақытта сәлем береді.
// • Гүл — AnimatedVectorDrawable: оны RenderThread деген бөлек ағын ойнатады, негізгі ағын бос болмаса да қатпайды.
// • Үлкен желектер ешқайдан шықпайды: жүйенің ашылу терезесінде (Android 7–11) басынан бар, 12+-те жүйенің экраны ерігенде орнында тұрады.
// • Гүл біреу ғана: «тұрған» және «қозғалатын» деген екі қабат жоқ, сондықтан қабаттаспайды.
// Қай кезде кететінін JS айтады (src/brand/Opening.tsx → release). Суреттері: npm run opening:android.
package medeo.opening

import android.animation.ValueAnimator
import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.drawable.Animatable
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Choreographer
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.window.SplashScreenView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.WindowCompat
import java.lang.ref.WeakReference
import kotlin.concurrent.thread

object Opening {
  private const val PREFS = "medeo_opening"
  private const val GREETS = "greets"
  private var played = false
  private var layer: WeakReference<OpeningLayer>? = null

  /** MainActivity.onCreate-тің ең басында, super.onCreate-тен бұрын (app.plugin.js қояды) */
  @JvmStatic
  fun install(activity: Activity) {
    val splash = activity.installSplashScreen()
    if (played) return // қосымша жадта тұр (жылы ашылу): қабат шықпайды
    played = true
    val view = OpeningLayer(activity, greets(activity))
    layer = WeakReference(view)
    val decor = activity.window.decorView as ViewGroup
    decor.addView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    WindowCompat.getInsetsController(activity.window, decor).isAppearanceLightStatusBars = !view.dark
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      // Жүйенің экраны үлкен желектерді сала алмайды: ол жұмсақ еріп, астындағы біздің қабат ашылады (гүл сол кезде әлі орнында, medeo_opening_lead)
      splash.setOnExitAnimationListener { provider ->
        val old = provider.view
        old.animate().alpha(0f).setDuration(OpeningLayer.MELT_MS).withEndAction { (old as SplashScreenView).remove() }.start()
      }
    }
  }

  fun current(): OpeningLayer? = layer?.get()?.takeIf { it.isUp }

  /** Сәлемдесуді (onboarding) көрген адам ба. Белгі жоқ болса: жаңа орнатылған — жоқ (сәлемді «қара сахна» береді), жаңартылған — иә */
  private fun greets(context: Context): Boolean {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (prefs.contains(GREETS)) return prefs.getBoolean(GREETS, false)
    return runCatching { context.packageManager.getPackageInfo(context.packageName, 0).let { it.firstInstallTime != it.lastUpdateTime } }.getOrDefault(false)
  }

  fun setGreets(context: Context, value: Boolean) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(GREETS, value).apply()
}

class OpeningLayer(context: Context, private val greets: Boolean) : FrameLayout(context) {
  val dark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
  var isUp = true
    private set
  private val petals = View(context)
  private val flower = ImageView(context)
  @Volatile private var hello: Drawable? = null
  @Volatile private var waves = false // бұл жолы сәлем бере ме
  private var drawn = false // бірінші кадр салынуға тақау
  private var greetedAt = 0L
  private var skipped = false
  private var leaving = false
  private var pending: Runnable? = null
  private val done = mutableListOf<() -> Unit>()

  init {
    setBackgroundColor(context.getColor(R.color.medeo_opening_bg))
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
    val big = resources.getDimensionPixelSize(R.dimen.medeo_opening_big)
    petals.setBackgroundResource(R.drawable.medeo_opening_big)
    petals.translationX = resources.getDimension(R.dimen.medeo_opening_dx)
    petals.translationY = resources.getDimension(R.dimen.medeo_opening_dy)
    addView(petals, LayoutParams(big, big, Gravity.CENTER))
    val size = resources.getDimensionPixelSize(R.dimen.medeo_opening_flower)
    flower.setImageResource(R.drawable.medeo_opening_still)
    if (greets && moves()) loadHello()
    addView(flower, LayoutParams(size, size, Gravity.CENTER))
    setOnClickListener { skipped = true; pending?.let { removeCallbacks(it); it.run() } }
    // Не болса да экранды жауып тұрмайды
    postDelayed({ leave(FADE_MS) }, MAX_MS)
  }

  private fun moves() = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || ValueAnimator.areAnimatorsEnabled()

  /**
   * Қимылды қосалқы ағын оқиды: негізгі ағын сол кезде қосымшаны жүктей береді. Бірақ гүл БІРІНШІ кадрдан бұрын қосылуы шарт: RenderThread
   * салынған гүлді ғана ойнатады, ал кейінгі кадрды негізгі ағын босағанша күтуге тура келер еді. Сондықтан бірінші кадр алдында оқып
   * болғанын күтеміз (әдетте дайын тұрады; экранда ол кезде жүйенің дәл осындай терезесі тұр).
   */
  private fun loadHello() {
    waves = true
    val loader = thread(name = "medeo-opening") {
      hello = runCatching { context.getDrawable(R.drawable.medeo_opening_hello) }.getOrNull()
      if (hello == null) waves = false // оқылмады: гүл орнында тұра береді, ешкімді күттірмейді
      Handler(Looper.getMainLooper()).post { play() } // өте баяу телефон: бірінші кадрға үлгермесе, дайын болған бойда
    }
    viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
      override fun onPreDraw(): Boolean {
        viewTreeObserver.removeOnPreDrawListener(this)
        drawn = true
        loader.join(LOAD_MS)
        play()
        return true
      }
    })
  }

  private fun play() {
    val d = hello ?: return
    if (!drawn || greetedAt != 0L || leaving) return
    greetedAt = SystemClock.uptimeMillis()
    flower.setImageDrawable(d)
    (d as? Animatable)?.start()
  }

  /** Гүл неше мс бұрын қозғалды; қозғалмаса −1 (сынақ бетіндегі өлшем үшін) */
  fun greetedAgo(): Double = if (greetedAt == 0L) -1.0 else (SystemClock.uptimeMillis() - greetedAt).toDouble()

  /** Қосымша дайын. stage — алғаш ашқан адам: «қара сахнаға» орын береді. Гүл қолын бұлғап үлгермесе — соны ғана күтеді; экранды басса — күтпейді */
  fun release(stage: Boolean, then: () -> Unit) {
    if (!isUp) { then(); return }
    done.add(then)
    if (leaving || pending != null) return
    val greet = GREET_MS + resources.getInteger(R.integer.medeo_opening_lead)
    val wait = if (stage || skipped || !waves) 0L else (if (greetedAt == 0L) greet else greetedAt + greet - SystemClock.uptimeMillis()).coerceAtLeast(0)
    pending = Runnable { leave(if (stage) STAGE_MS else FADE_MS) }.also { postDelayed(it, wait) }
  }

  private fun leave(ms: Long) {
    if (leaving) return
    leaving = true
    isClickable = false // астындағы бет бірден басылады
    whenCalm { melt(ms) }
  }

  /**
   * Еру негізгі ағында жүреді, ал бет дәл сол сәтте салынып жатса, оның кадрлары түсіп қалып, желектер кілт жоғалады (телефон бейнесі,
   * 2026-12-23). Сондықтан ағын босағанша — екі кадр қатар келгенше — күтеміз, бірақ CALM_MS-тен артық емес.
   */
  private fun whenCalm(then: () -> Unit) {
    val from = SystemClock.uptimeMillis()
    var last = 0L
    val step = object : Choreographer.FrameCallback {
      override fun doFrame(nanos: Long) {
        val now = SystemClock.uptimeMillis()
        if ((last != 0L && now - last < CALM_FRAME_MS) || now - from > CALM_MS) then() else { last = now; Choreographer.getInstance().postFrameCallback(this) }
      }
    }
    Choreographer.getInstance().postFrameCallback(step)
  }

  private fun melt(ms: Long) {
    val soft = PathInterpolator(0.4f, 0f, 0.6f, 1f)
    petals.animate().scaleX(1.5f).scaleY(1.5f).setDuration(ms).setInterpolator(soft).start()
    animate().alpha(0f).setDuration(ms).setInterpolator(soft).withEndAction {
      isUp = false
      (parent as? ViewGroup)?.removeView(this)
      done.forEach { it() }
      done.clear()
    }.start()
  }

  companion object {
    /** Гүл қол бұлғап болатын сәт (үстіне басындағы тыныштық — medeo_opening_lead — қосылады) */
    const val GREET_MS = 900L
    const val FADE_MS = 260L
    const val STAGE_MS = 320L
    const val MELT_MS = 160L
    const val CALM_FRAME_MS = 34L
    const val CALM_MS = 500L
    const val LOAD_MS = 1_000L
    const val MAX_MS = 12_000L
  }
}
