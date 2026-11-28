package expo.modules.smsuserconsent

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android SMS User Consent API (#378).
 * 개인정보: SMS 원문은 onSmsMessage 이벤트 payload 로만 전달한다. 원문·코드를 로그로 남기지 않는다.
 */
class SmsUserConsentModule : Module() {
  // generation·receiver·pendingConsentGeneration 의 검사→변경은 모두 lock 안에서 한다(메인/바인더/Task 콜백 스레드 경합).
  // lock 안에서는 상태 결정만 하고 sendEvent·startActivityForResult 는 lock 밖에서 호출한다 → 외부 코드가 lock 을 잡을 수 없어 데드락 없음.
  private val lock = Any()
  private var receiver: BroadcastReceiver? = null
  private var receiverContext: Context? = null
  private var generation = 0
  private var pendingConsentGeneration = -1

  override fun definition() = ModuleDefinition {
    Name("SmsUserConsent")

    Events(EVENT_MESSAGE, EVENT_DENIED, EVENT_TIMEOUT, EVENT_ERROR)

    Function("start") { start() }

    Function("stop") { stop() }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_CODE) return@OnActivityResult
      // C2(잔여 위험 수용): 동의 Activity 가 앱 위를 덮는 동안 화면 조작(재전송/재요청)이 불가해
      // A 결과 보류 중 B 동의 실행 경로는 현 단일 화면 흐름에서 도달 불가로 판단한다.
      // requestCode 고정(37801)으로 원본 구분 불가 — 다중 소비자 도입 시 재검토.
      val current = synchronized(lock) {
        val consentGeneration = pendingConsentGeneration
        pendingConsentGeneration = -1
        consentGeneration == generation
      }
      if (!current) return@OnActivityResult
      if (payload.resultCode == Activity.RESULT_OK) {
        val message = payload.data?.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE)
        if (message != null) {
          sendEvent(EVENT_MESSAGE, mapOf("message" to message))
        } else {
          sendEvent(EVENT_ERROR, mapOf("code" to "EMPTY_MESSAGE"))
        }
      } else {
        sendEvent(EVENT_DENIED)
      }
    }

    OnDestroy { stop() }
  }

  private fun start() {
    // 멱등: 이전 리스너를 정리하고 다시 시작한다.
    val activity = appContext.currentActivity
    if (activity == null) {
      stop()
      sendEvent(EVENT_ERROR, mapOf("code" to "NO_ACTIVITY"))
      return
    }
    val context = activity.applicationContext
    val filter = IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION)
    var gen = 0
    var registerFailed = false
    // stop→세대 캡처→등록을 한 임계구역으로(synchronized 는 재진입 가능).
    synchronized(lock) {
      stopLocked()
      gen = generation
      val newReceiver = createReceiver(gen)
      try {
      // Android 13+(API 33): 비시스템 브로드캐스트 리시버는 EXPORTED/NOT_EXPORTED 플래그 필수(34 에서 미지정 시 SecurityException).
      // Play 서비스(외부 앱)가 보내므로 EXPORTED + SEND_PERMISSION 으로 발신자를 Play 서비스로 제한한다.
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          context.registerReceiver(newReceiver, filter, SmsRetriever.SEND_PERMISSION, null, Context.RECEIVER_EXPORTED)
        } else {
          context.registerReceiver(newReceiver, filter, SmsRetriever.SEND_PERMISSION, null)
        }
        receiver = newReceiver
        receiverContext = context
      } catch (e: Exception) {
        registerFailed = true
      }
    }
    if (registerFailed) {
      sendEvent(EVENT_ERROR, mapOf("code" to "REGISTER_FAILED"))
      return
    }
    SmsRetriever.getClient(activity)
      .startSmsUserConsent(null)
      .addOnFailureListener {
        val current = synchronized(lock) {
          if (gen != generation) {
            false
          } else {
            unregisterLocked()
            true
          }
        }
        if (current) sendEvent(EVENT_ERROR, mapOf("code" to "START_FAILED"))
      }
  }

  private fun createReceiver(gen: Int): BroadcastReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      if (intent.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
      val extras = intent.extras ?: return
      @Suppress("DEPRECATION")
      val status = extras.get(SmsRetriever.EXTRA_STATUS) as? Status ?: return
      // 1회성: 결과를 받으면 리시버를 해제한다(재수신은 start() 재호출). 세대 검사+해제는 원자적으로.
      val current = synchronized(lock) {
        if (gen != generation) {
          false
        } else {
          unregisterLocked()
          true
        }
      }
      if (!current) return
      when (status.statusCode) {
        CommonStatusCodes.SUCCESS -> launchConsent(extras, gen)
        CommonStatusCodes.TIMEOUT -> sendEvent(EVENT_TIMEOUT)
        else -> sendEvent(EVENT_ERROR, mapOf("code" to "STATUS_" + status.statusCode))
      }
    }
  }

  private fun launchConsent(extras: android.os.Bundle, gen: Int) {
    @Suppress("DEPRECATION")
    val consentIntent = extras.getParcelable<Intent>(SmsRetriever.EXTRA_CONSENT_INTENT)
    val activity = appContext.currentActivity
    if (consentIntent == null || activity == null) {
      sendEvent(EVENT_ERROR, mapOf("code" to "NO_CONSENT_INTENT"))
      return
    }
    // Intent redirection 방지: 동의 화면은 Play 서비스 소유 컴포넌트여야 한다.
    val component = consentIntent.resolveActivity(activity.packageManager)
    if (component == null || component.packageName != GMS_PACKAGE) {
      sendEvent(EVENT_ERROR, mapOf("code" to "UNTRUSTED_CONSENT_INTENT"))
      return
    }
    consentIntent.flags = consentIntent.flags and
      (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION).inv()
    // 세대 검사+보류 기록은 원자적으로, Activity 시작은 lock 밖에서.
    val current = synchronized(lock) {
      if (gen != generation) {
        false
      } else {
        pendingConsentGeneration = gen
        true
      }
    }
    if (!current) return
    try {
      activity.startActivityForResult(consentIntent, REQUEST_CODE)
    } catch (e: Exception) {
      synchronized(lock) {
        if (pendingConsentGeneration == gen) pendingConsentGeneration = -1
      }
      sendEvent(EVENT_ERROR, mapOf("code" to "LAUNCH_FAILED"))
    }
  }

  private fun stop() {
    synchronized(lock) { stopLocked() }
  }

  // lock 보유 상태에서만 호출.
  private fun stopLocked() {
    generation += 1
    pendingConsentGeneration = -1
    unregisterLocked()
  }

  // lock 보유 상태에서만 호출.
  private fun unregisterLocked() {
    val r = receiver ?: return
    receiver = null
    val ctx = receiverContext
    receiverContext = null
    try {
      ctx?.unregisterReceiver(r)
    } catch (e: IllegalArgumentException) {
      // 이미 해제됨 — 중복 해제 안전.
    }
  }

  companion object {
    private const val REQUEST_CODE = 37801
    private const val GMS_PACKAGE = "com.google.android.gms"
    private const val EVENT_MESSAGE = "onSmsMessage"
    private const val EVENT_DENIED = "onConsentDenied"
    private const val EVENT_TIMEOUT = "onTimeout"
    private const val EVENT_ERROR = "onError"
  }
}
