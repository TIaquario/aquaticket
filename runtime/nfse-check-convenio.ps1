$ErrorActionPreference = 'Stop'

param(
  [string]$ApiBaseUrl = 'http://localhost:3000',
  [string]$Email = '',
  [string]$Password = '',
  [string]$CodigoMunicipio = '3555406',
  [switch]$ShowToken
)

function Read-PlainPassword {
  param([string]$Prompt)

  $secure = Read-Host -Prompt $Prompt -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  }
  finally {
    if ($ptr -ne [IntPtr]::Zero) {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
  }
}

if ([string]::IsNullOrWhiteSpace($Email)) {
  $Email = Read-Host 'Email do usuario ADMIN'
}

if ([string]::IsNullOrWhiteSpace($Password)) {
  $Password = Read-PlainPassword 'Senha'
}

if ([string]::IsNullOrWhiteSpace($Email) -or [string]::IsNullOrWhiteSpace($Password)) {
  throw 'Email e senha sao obrigatorios.'
}

$ApiBaseUrl = $ApiBaseUrl.TrimEnd('/')
$loginUrl = "$ApiBaseUrl/login"
$convenioUrl = "$ApiBaseUrl/fiscal/nfse/adn/parametros-municipais/$CodigoMunicipio/convenio"

Write-Host "Realizando login em $loginUrl ..." -ForegroundColor Cyan

$loginBody = @{
  email = $Email
  password = $Password
} | ConvertTo-Json

$loginResponse = Invoke-RestMethod -Method POST -Uri $loginUrl -ContentType 'application/json' -Body $loginBody
$token = [string]$loginResponse.token

if ([string]::IsNullOrWhiteSpace($token)) {
  throw 'Login concluido sem token JWT.'
}

$tokenPreview =
  if ($token.Length -gt 32) {
    '{0}...{1}' -f $token.Substring(0, 16), $token.Substring($token.Length - 8)
  } else {
    $token
  }

Write-Host "Token JWT obtido: $tokenPreview" -ForegroundColor Green
if ($ShowToken) {
  Write-Host "Token completo: $token" -ForegroundColor Yellow
}

Write-Host "Consultando convenio municipal em $convenioUrl ..." -ForegroundColor Cyan

$headers = @{
  Authorization = "Bearer $token"
}

try {
  $response = Invoke-RestMethod -Method GET -Uri $convenioUrl -Headers $headers
  $response | ConvertTo-Json -Depth 20
}
catch {
  $statusCode = $null
  $responseText = $null

  if ($_.Exception.Response) {
    $statusCode = [int]$_.Exception.Response.StatusCode
    $reader = New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())
    $responseText = $reader.ReadToEnd()
    $reader.Close()
  }

  if ($statusCode) {
    Write-Error "Falha HTTP $statusCode ao consultar convenio municipal."
  }
  if ($responseText) {
    Write-Host $responseText
  }
  throw
}
