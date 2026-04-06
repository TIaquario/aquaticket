package br.com.aquaticket.smartpos.shell

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    private val http = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .build()

    /**
     * Ajuste conforme seu deployment:
     * - API_BASE_URL: backend AquaTicket acessível pela Smart POS
     * - PDV_URL: URL do PDV web (pode ser o mesmo host da API, ex.: https://host:5173 ou https://host/pdv)
     */
    private val API_BASE_URL = "https://SEU_HOST:3000"
    private val PDV_URL = "https://SEU_HOST:5173"

    /**
     * Placeholder: injete/guarde o JWT do caixa de forma segura.
     * Este token é o mesmo usado pelo PDV web (Authorization Bearer) para chamar as rotas do backend.
     */
    @Volatile
    private var cashierJwt: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        val webView = findViewById<WebView>(R.id.pdvWebView)

        webView.webViewClient = WebViewClient()
        webView.webChromeClient = WebChromeClient()

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW

        webView.addJavascriptInterface(NativeBridge(), "AquaTicketNative")

        webView.loadUrl(PDV_URL)
    }

    inner class NativeBridge {
        /**
         * Permite o JS informar o JWT após login no PDV (opcional).
         * Espera JSON: { \"token\": \"...\" }
         */
        @JavascriptInterface
        fun setAuth(json: String) {
            runCatching {
                val obj = JSONObject(json)
                val token = obj.optString("token").trim()
                cashierJwt = token.ifEmpty { null }
            }
        }

        /**
         * Chamada do JS para iniciar pagamento no hardware.
         * Espera JSON: { transactionId, orderId, amount, method, deviceSecret? }
         *
         * Neste esqueleto a chamada ao PlugPag NÃO está implementada. Você deve:
         * - chamar o SDK PlugPag (doPayment)
         * - ao final, montar status/recibo e chamar submitDeviceResult(...)
         */
        @JavascriptInterface
        fun startPayment(json: String) {
            // Placeholder: implementar PlugPag aqui.
            // Exemplo de fallback: marcar como ERROR no backend para testar pipeline.
            runCatching {
                val payload = JSONObject(json)
                val txId = payload.optString("transactionId").trim()
                val orderId = payload.optString("orderId").trim()
                val secret = payload.optString("deviceSecret").trim().ifEmpty { null }
                if (txId.isNotEmpty() && orderId.isNotEmpty()) {
                    submitDeviceResult(
                        transactionId = txId,
                        orderId = orderId,
                        status = "ERROR",
                        message = "Pagamento não implementado no app (esqueleto).",
                        deviceSecret = secret
                    )
                }
            }
        }

        /**
         * JS pode chamar diretamente para postar o resultado do pagamento.
         * Espera JSON com os mesmos campos do endpoint do backend:
         * { transactionId, orderId, status, message?, authorizationCode?, receipt?, receiptStore?, receiptCustomer?, nsuHost?, metadata?, deviceSecret? }
         */
        @JavascriptInterface
        fun postDeviceResult(json: String) {
            runCatching {
                val obj = JSONObject(json)
                submitDeviceResult(
                    transactionId = obj.optString("transactionId").trim(),
                    orderId = obj.optString("orderId").trim(),
                    status = obj.optString("status").trim(),
                    message = obj.optString("message").takeIf { it.isNotBlank() },
                    authorizationCode = obj.optString("authorizationCode").takeIf { it.isNotBlank() },
                    receipt = obj.optString("receipt").takeIf { it.isNotBlank() },
                    receiptStore = obj.optString("receiptStore").takeIf { it.isNotBlank() },
                    receiptCustomer = obj.optString("receiptCustomer").takeIf { it.isNotBlank() },
                    nsuHost = obj.optString("nsuHost").takeIf { it.isNotBlank() },
                    deviceSecret = obj.optString("deviceSecret").trim().ifEmpty { null },
                    metadata = obj.optJSONObject("metadata")
                )
            }
        }
    }

    private fun submitDeviceResult(
        transactionId: String,
        orderId: String,
        status: String,
        message: String? = null,
        providerTransactionId: String? = null,
        authorizationCode: String? = null,
        receipt: String? = null,
        receiptStore: String? = null,
        receiptCustomer: String? = null,
        nsuHost: String? = null,
        transactionDateTime: String? = null,
        deviceSecret: String? = null,
        metadata: JSONObject? = null
    ) {
        val jwt = cashierJwt
        if (jwt.isNullOrBlank()) return
        if (transactionId.isBlank() || orderId.isBlank() || status.isBlank()) return

        val bodyObj = JSONObject()
            .put("transactionId", transactionId)
            .put("orderId", orderId)
            .put("status", status)

        message?.let { bodyObj.put("message", it) }
        providerTransactionId?.let { bodyObj.put("providerTransactionId", it) }
        authorizationCode?.let { bodyObj.put("authorizationCode", it) }
        receipt?.let { bodyObj.put("receipt", it) }
        receiptStore?.let { bodyObj.put("receiptStore", it) }
        receiptCustomer?.let { bodyObj.put("receiptCustomer", it) }
        nsuHost?.let { bodyObj.put("nsuHost", it) }
        transactionDateTime?.let { bodyObj.put("transactionDateTime", it) }
        metadata?.let { bodyObj.put("metadata", it) }

        val json = bodyObj.toString()
        val mediaType = "application/json; charset=utf-8".toMediaType()
        val requestBody = json.toRequestBody(mediaType)

        val reqBuilder = Request.Builder()
            .url("${API_BASE_URL.trimEnd('/')}/payment/tef/device-result")
            .post(requestBody)
            .addHeader("Authorization", "Bearer $jwt")
            .addHeader("Content-Type", "application/json")

        if (!deviceSecret.isNullOrBlank()) {
            reqBuilder.addHeader("x-plugpag-android-secret", deviceSecret)
        }

        val request = reqBuilder.build()

        Thread {
            runCatching { http.newCall(request).execute().use { } }
        }.start()
    }
}

