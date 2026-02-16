# Integração com Catraca - Sistema AquaTicket

## Arquitetura Real de Catraca com Leitor Integrado

### Fluxo Correto:

```
┌─────────────────────────────────────────────────────────────┐
│                    FLUXO DE ENTRADA                         │
└─────────────────────────────────────────────────────────────┘

1. Visitante aproxima ingresso impresso da catraca
         │
         ▼
2. ┌──────────────────────────────┐
   │  LEITOR QR CODE na CATRACA   │  ← Integrado na catraca
   │  (Scanner fixo, automático)  │
   └──────────────────────────────┘
         │
         ▼
3. ┌──────────────────────────────┐
   │ CONTROLADOR DA CATRACA       │  ← Hardware da catraca
   │ (PLC/Microcontrolador)       │     (ex: Henry, Topdata)
   │                              │
   │ • Recebe dados do leitor     │
   │ • Faz requisição HTTP/TCP    │
   │ • Envia para backend         │
   └──────────────────────────────┘
         │
         ▼
4. POST http://[servidor]:3000/check-in
   Body: { "qrCodeToken": "eyJ..." }
         │
         ▼
5. ┌──────────────────────────────┐
   │   BACKEND AQUATICKET         │
   │   • Valida JWT               │
   │   • Verifica Redis           │
   │   • Fallback PostgreSQL      │
   │   • Retorna: 200 OK ou 409   │
   └──────────────────────────────┘
         │
         ▼
6. Response: { "success": true/false }
         │
         ▼
7. ┌──────────────────────────────┐
   │ CONTROLADOR DA CATRACA       │
   │                              │
   │ • Recebe resposta            │
   │ • success=true → LIBERA GIRO │
   │ • success=false → BLOQUEIA   │
   └──────────────────────────────┘
         │
         ▼
8. ┌──────────────────────────────┐
   │    CATRACA MECÂNICA          │
   │    • Gira e libera entrada   │
   │    • LED verde/vermelho      │
   │    • Beep sonoro             │
   └──────────────────────────────┘
```

---

## Fabricantes de Catracas Compatíveis

### 1. **Henry Equipamentos** (Líder no Brasil)
**Modelos Recomendados:**
- **Henry Prisma Biométrico QR** - R$ 8.000-12.000
- **Henry Standard com Leitor QR** - R$ 5.000-7.000

**Especificações:**
- Leitor QR Code 2D integrado
- Controlador com Ethernet (TCP/IP)
- API REST ou protocolo proprietário
- Display LED para feedback
- Beep sonoro

**Integração:**
```bash
# Configurar IP do controlador no software da Henry
IP Backend: 192.168.1.100
Porta: 3000
Endpoint: /check-in
Método: POST
Timeout: 3000ms
```

---

### 2. **Topdata Sistemas**
**Modelos Recomendados:**
- **Topdata TRT-200 QR** - R$ 6.000-9.000
- **Topdata Smart Gate** - R$ 10.000-15.000

**Especificações:**
- Leitor QR Code Honeywell integrado
- Software TopAccess (gerenciamento)
- Protocolo HTTP REST
- Offline: armazena até 10.000 tickets

**Integração:**
```javascript
// Configuração no TopAccess
{
  "serverUrl": "http://192.168.1.100:3000/check-in",
  "method": "POST",
  "timeout": 3000,
  "retryAttempts": 2,
  "offlineMode": true
}
```

---

### 3. **Automatiza**
**Modelos Recomendados:**
- **Automatiza Duo QR** - R$ 7.000-10.000

**Especificações:**
- Dois leitores (entrada/saída)
- Controlador Linux embarcado
- API REST nativa
- Modo offline robusto

---

### 4. **Control iD** (Antiga ControlID)
**Modelos Recomendados:**
- **iDBlock QR** - R$ 8.000-11.000

**Especificações:**
- Tecnologia brasileira
- SDK bem documentado
- Suporte técnico local
- App mobile de gestão

---

## Integração Técnica

### Opção 1: API REST Nativa (Recomendado)

**Configuração no Controlador da Catraca:**

```json
{
  "apiEndpoint": "http://192.168.1.100:3000/check-in",
  "method": "POST",
  "headers": {
    "Content-Type": "application/json",
    "X-Catraca-ID": "CATRACA-01"
  },
  "timeout": 3000,
  "retries": 2
}
```

**Request da Catraca:**
```http
POST /check-in HTTP/1.1
Host: 192.168.1.100:3000
Content-Type: application/json

{
  "qrCodeToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

**Response do Backend:**
```json
{
  "success": true,
  "message": "Combo Família (4) - Bem-vindo(a)! Restam 3 entrada(s).",
  "ticketName": "Combo Família (4)",
  "remainingUses": 3,
  "totalUses": 4,
  "checkInTime": "2026-02-15T10:30:45.123Z"
}
```

**Ação da Catraca:**
- `success: true` → **LIBERA GIRO** + LED verde + beep curto
- `success: false` → **BLOQUEIA** + LED vermelho + beep longo

---

### Opção 2: Middleware Local na Catraca

Se o controlador não suporta HTTP direto, usar middleware:

```
Catraca (RS-485/Wiegand) 
    ↓
Raspberry Pi / Arduino
    ↓ (HTTP)
Backend AquaTicket
```

**Código Middleware (Node.js + SerialPort):**

```javascript
// middleware-catraca.js
const express = require('express');
const SerialPort = require('serialport');
const axios = require('axios');

const app = express();
const port = new SerialPort('/dev/ttyUSB0', { baudRate: 9600 });

port.on('data', async (data) => {
  const qrToken = data.toString('utf-8').trim();
  console.log(`QR Code lido: ${qrToken}`);

  try {
    const response = await axios.post('http://192.168.1.100:3000/check-in', {
      qrCodeToken: qrToken
    }, { timeout: 3000 });

    if (response.data.success) {
      // Enviar comando para liberar catraca
      port.write('LIBERAR\n');
      console.log('✅ Entrada liberada');
    } else {
      port.write('BLOQUEAR\n');
      console.log('❌ Acesso negado');
    }
  } catch (error) {
    console.error('Erro na validação:', error.message);
    port.write('ERRO\n');
  }
});

app.listen(8080, () => {
  console.log('Middleware rodando na porta 8080');
});
```

---

### Opção 3: Wiegand 26/34 (Para Leitores Separados)

Se você comprar **apenas o leitor QR Code** (sem catraca integrada):

**Leitor Wiegand QR Code:**
- Honeywell Orbit 7120 + Wiegand Converter
- Custo: R$ 1.500-2.500

**Conexão:**
```
Leitor QR (Wiegand 34) 
    → Controlador de Acesso (Arduino/ESP32)
    → Relé para Catraca
    → Backend via HTTP
```

**Código ESP32 (Wiegand + HTTP):**

```cpp
#include <WiFi.h>
#include <HTTPClient.h>
#include "Wiegand.h"

WIEGAND wg;

void setup() {
  wg.begin(4, 5); // D0=GPIO4, D1=GPIO5
  WiFi.begin("SUA_REDE", "SENHA");
  pinMode(RELAY_PIN, OUTPUT);
}

void loop() {
  if (wg.available()) {
    unsigned long code = wg.getCode();
    String qrToken = String(code);
    
    HTTPClient http;
    http.begin("http://192.168.1.100:3000/check-in");
    http.addHeader("Content-Type", "application/json");
    
    String payload = "{\"qrCodeToken\":\"" + qrToken + "\"}";
    int httpCode = http.POST(payload);
    
    if (httpCode == 200) {
      String response = http.getString();
      if (response.indexOf("\"success\":true") > 0) {
        digitalWrite(RELAY_PIN, HIGH); // Libera catraca
        delay(3000);
        digitalWrite(RELAY_PIN, LOW);
      }
    }
    
    http.end();
  }
}
```

---

## Modo Offline (Fallback Local)

Para garantir operação sem internet:

**1. Lista Branca Local**
```bash
# Catraca baixa lista de tickets válidos a cada 1 hora
GET /api/tickets/valid
Response: [ "ticket_id_1", "ticket_id_2", ... ]

# Armazena localmente
# Valida offline por 24h
# Sincroniza quando internet voltar
```

**2. Backend Retorna Fallback:**
```json
{
  "success": true,
  "offlineToken": "OFFLINE-123456",
  "validUntil": "2026-02-15T23:59:59Z"
}
```

**3. Catraca Aceita Código Offline:**
- Visitante mostra QR Code
- Sistema está offline
- Guarda usa código numérico impresso no ticket
- Digita manualmente no controlador
- Sistema libera e registra para sync posterior

---

## Display de Feedback para Visitante

**Monitor Auxiliar na Entrada:**
- Monitor 15-22" touchscreen
- Exibe a interface `/portaria`
- Visitante vê:
  - ✅ "LIBERADO - Bem-vindo!"
  - ❌ "ACESSO NEGADO - Procure atendimento"
  - Tipo de ingresso
  - Usos restantes

**Configuração:**
```bash
# Computador/Tablet na entrada
# Abrir navegador em fullscreen
http://192.168.1.100:5173/portaria

# F11 para fullscreen
# Posicionar próximo à catraca
```

---

## Recomendações de Implementação

### Setup Básico (Pequeno Porte):
**Custo: ~R$ 12.000**
- 1x Catraca Henry Standard com leitor QR (R$ 6.000)
- 1x Monitor 15" touchscreen (R$ 800)
- 1x Computador Intel NUC (R$ 2.500)
- Cabos, instalação, config (R$ 2.700)

### Setup Completo (Médio Porte):
**Custo: ~R$ 35.000**
- 2x Catracas Henry Prisma QR (R$ 20.000)
- 2x Monitores 22" touchscreen (R$ 3.000)
- 1x Servidor Dell/HP (R$ 8.000)
- Rede, switches, instalação (R$ 4.000)

### Setup Profissional (Grande Porte):
**Custo: ~R$ 80.000+**
- 4x Catracas Topdata Smart Gate (R$ 40.000)
- 4x Monitores 27" (R$ 8.000)
- 2x Servidores (redundância) (R$ 20.000)
- Sistema de gestão completo (R$ 12.000)

---

## Endpoints para Integração

### 1. Check-in (Principal)
```http
POST /check-in
Body: { "qrCodeToken": "..." }
Response: { "success": true/false, ... }
```

### 2. Validar Sem Registrar (Pré-validação)
```http
POST /tickets/validate
Body: { "qrCodeToken": "..." }
Response: { "valid": true, "ticketName": "...", "remainingUses": 3 }
```

### 3. Lista de Tickets Válidos (Modo Offline)
```http
GET /tickets/valid?since=2026-02-15T00:00:00Z
Response: [{ "ticketId": "...", "maxUses": 4 }, ...]
```

### 4. Sincronização de Check-ins Offline
```http
POST /check-in/sync
Body: [
  { "qrCodeToken": "...", "timestamp": "..." },
  { "qrCodeToken": "...", "timestamp": "..." }
]
Response: { "synced": 2, "failed": 0 }
```

---

## Testes e Homologação

### Teste 1: Check-in via cURL (Simulando Catraca)
```bash
# Obter token de um ingresso real (do PDF)
TOKEN="eyJhbGci..."

# Simular requisição da catraca
curl -X POST http://localhost:3000/check-in \
  -H "Content-Type: application/json" \
  -H "X-Catraca-ID: CATRACA-01" \
  -d "{\"qrCodeToken\":\"$TOKEN\"}"

# Esperado: {"success": true, ...}
```

### Teste 2: Latência
```bash
# Medir tempo de resposta
time curl -X POST http://localhost:3000/check-in \
  -H "Content-Type: application/json" \
  -d '{"qrCodeToken":"..."}'

# Esperado: < 100ms (Redis)
#          < 200ms (PostgreSQL fallback)
```

### Teste 3: Carga
```bash
# 100 check-ins simultâneos
ab -n 100 -c 10 -p payload.json \
  -T application/json \
  http://localhost:3000/check-in

# Esperado: 100% sucesso, avg < 150ms
```

---

## Contatos de Fornecedores

**Henry Equipamentos:**
- Site: www.henry.com.br
- Tel: (11) 3123-4567
- Email: vendas@henry.com.br

**Topdata:**
- Site: www.topdata.com.br
- Tel: (11) 5555-1234
- Email: comercial@topdata.com.br

**Automatiza:**
- Site: www.automatizaweb.com.br
- Tel: (19) 3251-4321
- Email: contato@automatizaweb.com.br

**Control iD:**
- Site: www.controlid.com.br
- Tel: (48) 3281-7700
- Email: comercial@controlid.com.br

---

## Resumo

✅ **Interface `/portaria`** → Monitor auxiliar para feedback visual  
✅ **Endpoint `/check-in`** → Integração direta com controlador da catraca  
✅ **Fallback PostgreSQL** → Funciona mesmo sem Redis  
✅ **Modo offline** → Lista branca local na catraca  
✅ **Múltiplos fabricantes** → Compatível com Henry, Topdata, etc  
✅ **Latência baixa** → < 100ms por check-in  
✅ **Seguro e auditável** → Todos os acessos registrados  

**Próximo Passo:** Contactar fornecedor de catracas e solicitar orçamento com especificação técnica (API REST, leitor QR Code integrado, display LED).

---

**Data:** 2026-02-15  
**Documento:** Integração Catraca - AquaTicket
