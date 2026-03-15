# Integração CliSiTef - Guia de Configuração e Testes

## 📋 Visão Geral

O AquaTicket foi integrado com o **CliSiTef** (biblioteca nativa da Software Express) para processar pagamentos via cartão de crédito e débito através do servidor SiTef.

## 🏗️ Arquitetura

```
PDV (Node.js/Electron)
    ↓ (Koffi FFI)
CliSiTef32I.dll (cliente local)
    ↓ (TCP/IP porta 4096)
Servidor SiTef (127.0.0.1 ou IP remoto)
    ↓
Adquirentes (Cielo, Rede, Stone, Bradesco, etc)
```

## ⚙️ Configuração do .env

Adicione as seguintes variáveis ao arquivo `.env`:

```env
# CLISITEF - Integração com SiTef via DLL
CLISITEF_DLL_PATH=d:\Backup-VRsystem\clisitefwin32\CliSiTef32I.dll
SITEF_IP=127.0.0.1
SITEF_CODIGO_LOJA=00000000
SITEF_TERMINAL=SW000001
```

### Parâmetros:

- **CLISITEF_DLL_PATH**: Caminho completo para `CliSiTef32I.dll`
- **SITEF_IP**: IP do servidor SiTef (127.0.0.1 para testes local)
- **SITEF_CODIGO_LOJA**: Código da loja (8 dígitos, use `00000000` para demonstração)
- **SITEF_TERMINAL**: ID do terminal (formato: `XX000001`, use `SW000001` para testes)

## 🧪 Ambiente de Teste (Demonstração SiTef)

Para testes sem servidor SiTef real, use:

```env
SITEF_IP=127.0.0.1
SITEF_CODIGO_LOJA=00000000
SITEF_TERMINAL=SW000001
```

**Observação:** Você precisa ter o **servidor SiTef de demonstração** rodando localmente ou acessar um servidor de testes fornecido pela Software Express/Bradesco.

## 🚀 Como Testar

### 1. Verificar instalação da DLL

```bash
# No terminal, verifique se o arquivo existe:
dir "d:\Backup-VRsystem\clisitefwin32\CliSiTef32I.dll"
```

### 2. Iniciar o backend

```bash
cd c:\Projetos-Aquario\AquaTicket
npm run dev
```

### 3. Verificar logs de inicialização

Procure no console:
```
[CliSiTef] 📚 Carregando DLL: d:\Backup-VRsystem\clisitefwin32\CliSiTef32I.dll
[CliSiTef] ✅ DLL carregada com sucesso
```

### 4. Testar transação no PDV

1. Abra o PDV frontend
2. Crie uma venda
3. Selecione **Crédito** ou **Débito**
4. O modal CliSiTef será exibido
5. **Siga as instruções no display do PinPad**

## 📡 Endpoints da API

### POST /payment/clisitef/transacao
Realiza uma transação TEF via CliSiTef.

**Request:**
```json
{
  "tipo": "CREDITO",
  "valor": 50.00,
  "cupomFiscal": "000001",
  "operador": "001"
}
```

**Response (Sucesso):**
```json
{
  "sucesso": true,
  "codigo": 0,
  "mensagem": "Transação autorizada",
  "dados": {
    "nsu": "000123456",
    "autorizacao": "ABC123",
    "rede": "001",
    "comprovanteLoja": ["COMPROVANTE", "..."],
    "comprovanteCliente": ["COMPROVANTE", "..."]
  }
}
```

**Response (Erro):**
```json
{
  "sucesso": false,
  "codigo": -5,
  "mensagem": "Sem conexão com servidor SiTef"
}
```

### POST /payment/clisitef/confirmar
Confirma ou desfaz uma transação.

**Request:**
```json
{
  "confirma": true,
  "cupomFiscal": "000001"
}
```

## 🔧 Fluxo da Transação

1. **Configuração** (automática no primeiro uso):
   - Carrega `CliSiTef32I.dll`
   - Conecta ao servidor SiTef (IP configurado)
   - Valida loja e terminal

2. **Transação**:
   - Chama `IniciaFuncaoSiTefInterativo`
   - Loop de `ContinuaFuncaoSiTefInterativo`:
     - CliSiTef gerencia PinPad automaticamente
     - Exibe mensagens no display do PinPad
     - Coleta senha no PinPad
     - Processa com adquirente
   - Retorna resultado

3. **Finalização**:
   - Auto-confirma se aprovado
   - Retorna comprovantes para impressão

## 🐛 Resolução de Problemas

### Erro: "Falha ao carregar CliSiTef DLL"

**Causa:** Arquivo `CliSiTef32I.dll` não encontrado.

**Solução:**
1. Verifique o caminho em `CLISITEF_DLL_PATH`
2. Certifique-se que todas as DLLs estão no mesmo diretório:
   - `CliSiTef32I.dll`
   - `CliSiTef.dll` (dependência)
   - `libcurl32.dll`
   - `libemv.dll`

### Erro: "Sem conexão com servidor SiTef" (código -5)

**Causa:** Servidor SiTef não está acessível.

**Soluções:**
1. Verifique se o servidor SiTef está rodando
2. Teste conectividade: `ping 127.0.0.1` (ou IP configurado)
3. Verifique firewall na porta 4096
4. Confirme IP/Loja/Terminal no `.env`

### Erro: "Código da loja inválido" (código 2)

**Causa:** `SITEF_CODIGO_LOJA` incorreto.

**Solução:**
- Para testes: use `00000000`
- Para produção: use o código fornecido pelo Bradesco/Software Express

### Erro: "Código de terminal inválido" (código 3)

**Causa:** `SITEF_TERMINAL` fora do padrão.

**Solução:**
- Formato obrigatório: `XX000001` (2 letras + 6 dígitos)
- Evite faixa 000900-000999 (reservada SiTef)
- Cada terminal deve ter código único

### PinPad não responde

**Causa:** PinPad pode estar em modo incorreto ou desconectado.

**Soluções:**
1. Verifique conexão USB do PinPad
2. Garanta que PinPad está ligado
3. O CliSiTef gerencia automaticamente o modo (não precisa Modo Passthrough)
4. Reinicie o PinPad se necessário

## 📝 Códigos de Retorno Importantes

| Código | Significado |
|--------|-------------|
| 0 | Sucesso |
| 10000 | Continua (loop interno) |
| -1 | Parâmetros inválidos |
| -2 | Cancelado pelo operador |
| -4 | Erro genérico |
| -5 | Sem conexão SiTef |
| -6 | Timeout |

## 🔐 Segurança

- ✅ PAN do cartão é criptografado automaticamente (AES 128 bits)
- ✅ Senha digitada apenas no PinPad (nunca no PC)
- ✅ Comunicação com servidor SiTef é criptografada
- ✅ Comprovantes contêm PAN mascarado (6 primeiros + 4 últimos)

## 📚 Documentação de Referência

- **SiTef - Interface Simplificada (VRS-253)**: Manual completo das funções da DLL
- **Guia PCI-SSS**: Normas de segurança implementadas
- **CliSiTef - Carteiras Digitais**: Funcionalidades avançadas (PIX, carteiras)

## 🎯 Próximos Passos para Produção

1. **Obter credenciais reais:**
   - Código da Loja (fornecido pelo Bradesco)
   - IP do servidor SiTef de produção
   - Código de Terminal único para cada PDV

2. **Configurar servidor SiTef:**
   - Instalar SiTef Server em servidor dedicado (Windows Server)
   - Configurar conexões com adquirentes
   - Gerar chaves de criptografia

3. **Homologação:**
   - Testar transações reais com valores baixos
   - Validar comprovantes
   - Testar cancelamentos
   - Testar fechamento de lote

4. **Certificação:**
   - Seguir processo de homologação da Software Express
   - Validar com adquirentes (Cielo, Rede, etc)

## 📞 Suporte

- **Software Express:** https://dev.softwareexpress.com.br/
- **Bradesco:** Contate seu gerente de conta
- **Documentação AquaTicket:** Veja `INTEGRACAO-CLISITEF.md`

---

**Versão:** 1.0  
**Data:** 2026-02-15  
**Autor:** Sistema AquaTicket
