# PlugPag Windows - Checklist da Estação PDV

Objetivo: preparar a estação PDV para simular e validar a comunicação real com a POS PagBank via Bluetooth usando a `PlugPag Windows Bridge`.

Este material cobre apenas a **estação PDV**.

## 1. O que instalar na estação

### 1.1. Python 32 bits

Instalar uma versão `x86 (32 bits)` do Python.

Recomendação prática para começar:

- `Python 3.6.x 32-bit`

Observação:

- o Python `64 bits` **não serve** para a demo oficial que estamos usando com as DLLs `x86`.

### 1.2. Bluetooth funcionando no Windows

A estação precisa:

- ter Bluetooth ativo
- ou usar um adaptador USB Bluetooth funcional

### 1.3. Projeto AquaTicket disponível na máquina

Confirmar que a estação possui estes caminhos:

- `C:\Projetos-Aquario\AquaTicket\plugpag-windows-bridge`
- `C:\Projetos-Aquario\AquaTicket\_vendor\plugpag`

### 1.4. DLLs do PlugPag Windows

Confirmar a existência destes arquivos:

- `C:\Projetos-Aquario\AquaTicket\_vendor\plugpag\1.x\windows\1.3.3\x86\PPPagSeguro.dll`
- `C:\Projetos-Aquario\AquaTicket\_vendor\plugpag\1.x\windows\1.3.3\x86\BTSerial.dll`
- `C:\Projetos-Aquario\AquaTicket\_vendor\plugpag\1.x\windows\1.3.3\x86\PlugPag.dll`

## 2. Parear a POS no Windows

1. Abrir as configurações de Bluetooth do Windows
2. Colocar a POS em modo de pareamento
3. Parear a POS com a estação
4. Identificar a porta `COM` atribuída

Exemplo esperado:

- `COM12`

## 3. Comandos para validar a estação

### 3.1. Validar Python 32 bits

Substituir `C:\Caminho\Do\Python32\python.exe` pelo caminho real instalado.

```powershell
"C:\Caminho\Do\Python32\python.exe" -c "import struct,sys; print(sys.executable); print(struct.calcsize('P')*8)"
```

Resultado esperado:

```text
C:\...\python.exe
32
```

### 3.2. Descobrir a porta COM

```powershell
Get-WmiObject Win32_SerialPort | Select-Object DeviceID,Name
```

Se preferir, também pode verificar no:

- Gerenciador de Dispositivos

### 3.3. Validar as DLLs

```powershell
Test-Path "C:\Projetos-Aquario\AquaTicket\_vendor\plugpag\1.x\windows\1.3.3\x86\PPPagSeguro.dll"
Test-Path "C:\Projetos-Aquario\AquaTicket\_vendor\plugpag\1.x\windows\1.3.3\x86\BTSerial.dll"
Test-Path "C:\Projetos-Aquario\AquaTicket\_vendor\plugpag\1.x\windows\1.3.3\x86\PlugPag.dll"
```

Resultado esperado:

```text
True
True
True
```

### 3.4. Rodar o diagnóstico direto do adaptador PlugPag

Substituir:

- caminho do Python 32 bits
- porta COM real

```powershell
"C:\Caminho\Do\Python32\python.exe" "C:\Projetos-Aquario\AquaTicket\plugpag-windows-bridge\python_adapter\plugpag_sdk_adapter.py" --dll-dir "C:\Projetos-Aquario\AquaTicket\_vendor\plugpag\1.x\windows\1.3.3\x86" --bluetooth-port COM12 --app-name AquaTicket --app-version 1.0.0 diagnostics
```

Resultado esperado:

- saída em `JSON`
- sem erro de arquitetura `32 bits`

## 4. Exemplo de configuração da bridge local

Arquivo:

- `C:\Projetos-Aquario\AquaTicket\runtime\plugpag-windows-bridge\config.json`

Exemplo:

```json
{
  "port": 3051,
  "host": "127.0.0.1",
  "mode": "sdk",
  "pythonExecutable": "C:\\Python36-32\\python.exe",
  "bluetoothPort": "COM12",
  "dllDirectory": "C:\\Projetos-Aquario\\AquaTicket\\_vendor\\plugpag\\1.x\\windows\\1.3.3\\x86",
  "appName": "AquaTicket",
  "appVersion": "1.0.0",
  "activationCode": "",
  "terminalSerial": "",
  "terminalName": "Terminal PlugPag Windows",
  "paired": true,
  "printReceipt": true,
  "autoApproveMs": 2500
}
```

## 5. Subir a bridge local na estação

Na raiz do projeto:

```powershell
npm run dev:plugpag-bridge
```

## 6. Validar a bridge pela estação

### 6.1. Health

```powershell
Invoke-RestMethod http://127.0.0.1:3051/health
```

### 6.2. Configuração

```powershell
Invoke-RestMethod http://127.0.0.1:3051/config
```

## 7. O que me retornar depois

Depois de fazer essa etapa na estação, me envie:

1. caminho do Python 32 bits
2. porta COM encontrada
3. resultado do teste de `32 bits`
4. resultado do comando `diagnostics`
5. resultado do `/health`

Com isso seguimos para:

- validação da bridge no AquaTicket
- e depois o primeiro teste real de pagamento
