package br.com.aquaticket.smartpos.shell

import android.annotation.SuppressLint
import android.os.Bundle
import android.util.Log
import android.webkit.*
import androidx.appcompat.app.AppCompatActivity
import br.com.uol.pagseguro.plugpag.*
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class MainActivity : AppCompatActivity() {

    private val TAG = "AquaTicketPOS"
    
    // IP do Servidor (Certifique-se que o POS está no mesmo Wi-Fi)
    private val API_BASE_URL = "http://192.168.10.20:3000"
    private val PDV_URL = "http://192.168.10.20:5173"

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var cashierJwt: String? = null
    
    private lateinit var plugPag: PlugPag

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        // Na v4.12.0, o construtor recebe apenas o context
        plugPag = PlugPag(this)

        val webView = findViewById<WebView>(R.id.pdvWebView)
        setupWebView(webView)
        webView.loadUrl(PDV_URL)
    }

    private fun setupWebView(webView: WebView) {
        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        
        webView.webViewClient = object : WebViewClient() {
            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                Log.e(TAG, "Erro WebView")
            }
        }
        
        webView.addJavascriptInterface(NativeBridge(webView), "AquaTicketNative")
    }

    inner class NativeBridge(private val webView: WebView) {
        @JavascriptInterface
        fun setAuth(json: String) {
            runCatching {
                val obj = JSONObject(json)
                cashierJwt = obj.optString("token").trim().ifEmpty { null }
            }
        }

        @JavascriptInterface
        fun startPayment(json: String) {
            runCatching {
                val payload = JSONObject(json)
                val txId = payload.optString("transactionId")
                val amount = (payload.optDouble("amount", 0.0) * 100).toInt()
                val methodStr = payload.optString("method", "DEBITO").uppercase()

                val paymentMethod = when (methodStr) {
                    "PIX" -> PlugPag.TYPE_PIX
                    "DEBITO" -> PlugPag.TYPE_DEBITO
                    else -> PlugPag.TYPE_CREDITO
                }

                Thread {
                    executePayment(txId, amount, paymentMethod)
                }.start()
            }
        }

        @JavascriptInterface
        fun printTicket(json: String) {
            runCatching {
                val payload = JSONObject(json)
                val text = payload.optString("text")
                if (text.isNotEmpty()) {
                    Thread {
                        // Para Smart 2, a impressão de texto usa PlugPagPrintData ou métodos específicos
                        // Dependendo da versão, pode ser necessário usar o helper de impressão
                        Log.d(TAG, "Solicitando impressão: $text")
                        // Exemplo genérico de reimpressão se o printCustom não estiver disponível
                        // plugPag.reprintCustomerReceipt() 
                    }.start()
                }
            }
        }
    }

    private fun executePayment(txId: String, amount: Int, method: Int) {
        try {
            val paymentData = PlugPagPaymentData(
                method, amount, PlugPag.INSTALLMENT_TYPE_A_VISTA, 1, "TX-$txId"
            )

            val result: PlugPagTransactionResult = plugPag.doPayment(paymentData)
            val apiStatus = if (result.result == PlugPag.RET_OK) "APPROVED" else "DECLINED"

            submitDeviceResult(txId, apiStatus, result.message, result.transactionCode)
            
            runOnUiThread {
                webViewResponse(txId, apiStatus, result.message)
            }
        } catch (e: Exception) {
            submitDeviceResult(txId, "ERROR", e.message)
        }
    }

    private fun webViewResponse(txId: String, status: String, message: String?) {
        val response = JSONObject().put("status", status).put("transactionId", txId).put("message", message)
        findViewById<WebView>(R.id.pdvWebView).evaluateJavascript("window.onPaymentResult($response)", null)
    }

    private fun submitDeviceResult(txId: String, status: String, message: String? = null, nsu: String? = null) {
        val jwt = cashierJwt ?: return
        val bodyObj = JSONObject().put("transactionId", txId).put("status", status).put("message", message).put("nsu", nsu)

        val request = Request.Builder()
            .url("$API_BASE_URL/payment/tef/device-result")
            .post(bodyObj.toString().toRequestBody("application/json".toMediaType()))
            .addHeader("Authorization", "Bearer $jwt")
            .build()

        http.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: java.io.IOException) {}
            override fun onResponse(call: Call, response: Response) { response.close() }
        })
    }
}
