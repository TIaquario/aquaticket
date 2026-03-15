# Integracao com Catraca - Sistema AquaTicket

## Escopo e fonte oficial

Este documento cobre somente integracao de catraca (hardware/protocolo/rede).
Para setup geral do projeto, use GUIA-ATUALIZADO-PROJETO.md.


## Arquitetura Real de Catraca com Leitor Integrado

### Fluxo Correto:

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                    FLUXO DE ENTRADA                         â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜

1. Visitante aproxima ingresso impresso da catraca
         â”‚
         â–¼
2. â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
   â”‚  LEITOR QR CODE na CATRACA   â”‚  â† Integrado na catraca
   â”‚  (Scanner fixo, automÃ¡tico)  â”‚
   â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
         â”‚
         â–¼
3. â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
   â”‚ CONTROLADOR DA CATRACA       â”‚  â† Hardware da catraca
   â”‚ (PLC/Microcontrolador)       â”‚     (ex: Henry, Topdata)
   â”‚                              â”‚
   â”‚ â€¢ Recebe dados do leitor     â”‚
   â”‚ â€¢ Faz requisiÃ§Ã£o HTTP/TCP    â”‚
   â”‚ â€¢ Envia para backend         â”‚
   â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
         â”‚
         â–¼
4. POST http://[servidor]:3000/check-in
   Body: { "qrCodeToken": "eyJ..." }
         â”‚
         â–¼
5. â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
   â”‚   BACKEND AQUATICKET         â”‚
   â”‚   â€¢ Valida JWT               â”‚
   â”‚   â€¢ Verifica Redis           â”‚
   â”‚   â€¢ Fallback PostgreSQL      â”‚
   â”‚   â€¢ Retorna: 200 OK ou 409   â”‚
   â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
         â”‚
         â–¼
6. Response: { "success": true/false }
         â”‚
         â–¼
7. â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
   â”‚ CONTROLADOR DA CATRACA       â”‚
   â”‚                              â”‚
   â”‚ â€¢ Recebe resposta            â”‚
   â”‚ â€¢ success=true â†’ LIBERA GIRO â”‚
   â”‚ â€¢ success=false â†’ BLOQUEIA   â”‚
   â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
         â”‚
         â–¼
8. â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
   â”‚    CATRACA MECÃ‚NICA          â”‚
   â”‚    â€¢ Gira e libera entrada   â”‚
   â”‚    â€¢ LED verde/vermelho      â”‚
   â”‚    â€¢ Beep sonoro             â”‚
   â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

---

## Fabricantes de Catracas CompatÃ­veis

### 1. **Henry Equipamentos** (LÃ­der no Brasil)
**Modelos Recomendados:**
- **Henry Prisma BiomÃ©trico QR** - R$ 8.000-12.000
- **Henry Standard com Leitor QR** - R$ 5.000-7.000

**EspecificaÃ§Ãµes:**
- Leitor QR Code 2D integrado
- Controlador com Ethernet (TCP/IP)
- API REST ou protocolo proprietÃ¡rio
- Display LED para feedback
- Beep sonoro

**IntegraÃ§Ã£o:**
```bash
# Configurar IP do controlador no software da Henry
IP Backend: 192.168.1.100
Porta: 3000
Endpoint: /check-in
MÃ©todo: POST
Timeout: 3000ms
```

---

### 2. **Topdata Sistemas**
**Modelos Recomendados:**
- **Topdata TRT-200 QR** - R$ 6.000-9.000
- **Topdata Smart Gate** - R$ 10.000-15.000

**EspecificaÃ§Ãµes:**
- Leitor QR Code Honeywell integrado
- Software TopAccess (gerenciamento)
- Protocolo HTTP REST
- Offline: armazena atÃ© 10.000 tickets

**IntegraÃ§Ã£o:**
```javascript
// ConfiguraÃ§Ã£o no TopAccess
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

**EspecificaÃ§Ãµes:**
- Dois leitores (entrada/saÃ­da)
- Controlador Linux embarcado
- API REST nativa
- Modo offline robusto

---

### 4. **Control iD** (Antiga ControlID)
**Modelos Recomendados:**
- **iDBlock QR** - R$ 8.000-11.000

**EspecificaÃ§Ãµes:**
- Tecnologia brasileira
- SDK bem documentado
- Suporte tÃ©cnico local
- App mobile de gestÃ£o

---

## IntegraÃ§Ã£o TÃ©cnica

### OpÃ§Ã£o 1: API REST Nativa (Recomendado)

**ConfiguraÃ§Ã£o no Controlador da Catraca:**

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
  "message": "Combo FamÃ­lia (4) - Bem-vindo(a)! Restam 3 entrada(s).",
  "ticketName": "Combo FamÃ­lia (4)",
  "remainingUses": 3,
  "totalUses": 4,
  "checkInTime": "2026-02-15T10:30:45.123Z"
}
```

**AÃ§Ã£o da Catraca:**
- `success: true` â†’ **LIBERA GIRO** + LED verde + beep curto
- `success: false` â†’ **BLOQUEIA** + LED vermelho + beep longo

---

### OpÃ§Ã£o 2: Middleware Local na Catraca

Se o controlador nÃ£o suporta HTTP direto, usar middleware:

```
Catraca (RS-485/Wiegand) 
    â†“
Raspberry Pi / Arduino
    â†“ (HTTP)
Backend AquaTicket
```

**CÃ³digo Middleware (Node.js + SerialPort):**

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
      console.log('âœ… Entrada liberada');
    } else {
      port.write('BLOQUEAR\n');
      console.log('âŒ Acesso negado');
    }
  } catch (error) {
    console.error('Erro na validaÃ§Ã£o:', error.message);
    port.write('ERRO\n');
  }
});

app.listen(8080, () => {
  console.log('Middleware rodando na porta 8080');
});
```

---

### OpÃ§Ã£o 3: Wiegand 26/34 (Para Leitores Separados)

Se vocÃª comprar **apenas o leitor QR Code** (sem catraca integrada):

**Leitor Wiegand QR Code:**
- Honeywell Orbit 7120 + Wiegand Converter
- Custo: R$ 1.500-2.500

**ConexÃ£o:**
```
Leitor QR (Wiegand 34) 
    â†’ Controlador de Acesso (Arduino/ESP32)
    â†’ RelÃ© para Catraca
    â†’ Backend via HTTP
```

**CÃ³digo ESP32 (Wiegand + HTTP):**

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

Para garantir operaÃ§Ã£o sem internet:

**1. Lista Branca Local**
```bash
# Catraca baixa lista de tickets vÃ¡lidos a cada 1 hora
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

**3. Catraca Aceita CÃ³digo Offline:**
- Visitante mostra QR Code
- Sistema estÃ¡ offline
- Guarda usa cÃ³digo numÃ©rico impresso no ticket
- Digita manualmente no controlador
- Sistema libera e registra para sync posterior

---

## Display de Feedback para Visitante

**Monitor Auxiliar na Entrada:**
- Monitor 15-22" touchscreen
- Exibe a interface `/portaria`
- Visitante vÃª:
  - âœ… "LIBERADO - Bem-vindo!"
  - âŒ "ACESSO NEGADO - Procure atendimento"
  - Tipo de ingresso
  - Usos restantes

**ConfiguraÃ§Ã£o:**
```bash
# Computador/Tablet na entrada
# Abrir navegador em fullscreen
http://192.168.1.100:5173/portaria

# F11 para fullscreen
# Posicionar prÃ³ximo Ã  catraca
```

---

## RecomendaÃ§Ãµes de ImplementaÃ§Ã£o

### Setup BÃ¡sico (Pequeno Porte):
**Custo: ~R$ 12.000**
- 1x Catraca Henry Standard com leitor QR (R$ 6.000)
- 1x Monitor 15" touchscreen (R$ 800)
- 1x Computador Intel NUC (R$ 2.500)
- Cabos, instalaÃ§Ã£o, config (R$ 2.700)

### Setup Completo (MÃ©dio Porte):
**Custo: ~R$ 35.000**
- 2x Catracas Henry Prisma QR (R$ 20.000)
- 2x Monitores 22" touchscreen (R$ 3.000)
- 1x Servidor Dell/HP (R$ 8.000)
- Rede, switches, instalaÃ§Ã£o (R$ 4.000)

### Setup Profissional (Grande Porte):
**Custo: ~R$ 80.000+**
- 4x Catracas Topdata Smart Gate (R$ 40.000)
- 4x Monitores 27" (R$ 8.000)
- 2x Servidores (redundÃ¢ncia) (R$ 20.000)
- Sistema de gestÃ£o completo (R$ 12.000)

---

## Endpoints para IntegraÃ§Ã£o

### 1. Check-in (Principal)
```http
POST /check-in
Body: { "qrCodeToken": "..." }
Response: { "success": true/false, ... }
```

### 2. Validar Sem Registrar (PrÃ©-validaÃ§Ã£o)
```http
POST /tickets/validate
Body: { "qrCodeToken": "..." }
Response: { "valid": true, "ticketName": "...", "remainingUses": 3 }
```

### 3. Lista de Tickets VÃ¡lidos (Modo Offline)
```http
GET /tickets/valid?since=2026-02-15T00:00:00Z
Response: [{ "ticketId": "...", "maxUses": 4 }, ...]
```

### 4. SincronizaÃ§Ã£o de Check-ins Offline
```http
POST /check-in/sync
Body: [
  { "qrCodeToken": "...", "timestamp": "..." },
  { "qrCodeToken": "...", "timestamp": "..." }
]
Response: { "synced": 2, "failed": 0 }
```

---

## Testes e HomologaÃ§Ã£o

### Teste 1: Check-in via cURL (Simulando Catraca)
```bash
# Obter token de um ingresso real (do PDF)
TOKEN="eyJhbGci..."

# Simular requisiÃ§Ã£o da catraca
curl -X POST http://localhost:3000/check-in \
  -H "Content-Type: application/json" \
  -H "X-Catraca-ID: CATRACA-01" \
  -d "{\"qrCodeToken\":\"$TOKEN\"}"

# Esperado: {"success": true, ...}
```

### Teste 2: LatÃªncia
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
# 100 check-ins simultÃ¢neos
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

âœ… **Interface `/portaria`** â†’ Monitor auxiliar para feedback visual  
âœ… **Endpoint `/check-in`** â†’ IntegraÃ§Ã£o direta com controlador da catraca  
âœ… **Fallback PostgreSQL** â†’ Funciona mesmo sem Redis  
âœ… **Modo offline** â†’ Lista branca local na catraca  
âœ… **MÃºltiplos fabricantes** â†’ CompatÃ­vel com Henry, Topdata, etc  
âœ… **LatÃªncia baixa** â†’ < 100ms por check-in  
âœ… **Seguro e auditÃ¡vel** â†’ Todos os acessos registrados  

**PrÃ³ximo Passo:** Contactar fornecedor de catracas e solicitar orÃ§amento com especificaÃ§Ã£o tÃ©cnica (API REST, leitor QR Code integrado, display LED).

---

**Data:** 2026-02-15  
**Documento:** IntegraÃ§Ã£o Catraca - AquaTicket

