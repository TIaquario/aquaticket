$ErrorActionPreference = 'Stop'

function Step($name, [scriptblock]$block){
  try {
    $result = & $block
    return [pscustomobject]@{ step=$name; status='APROVADO'; detail=($result | ConvertTo-Json -Depth 8 -Compress) }
  } catch {
    $msg = $_.Exception.Message
    if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $msg = $_.ErrorDetails.Message }
    return [pscustomobject]@{ step=$name; status='FALHOU'; detail=$msg }
  }
}

$base = 'http://127.0.0.1:3000'
$report = @()

$login = Invoke-RestMethod -Method Post -Uri "$base/login" -ContentType 'application/json' -Body (@{ email='admin@aquaticket.com'; password='admin123' } | ConvertTo-Json -Compress)
$token = $login.token
$userId = $login.user.id
$headers = @{ Authorization = "Bearer $token" }
$report += [pscustomobject]@{ step='login_admin'; status='APROVADO'; detail=("userId=" + $userId) }

$report += Step 'caixa_status' { Invoke-RestMethod -Method Get -Uri "$base/caixa/status" -Headers $headers }
$cx = Invoke-RestMethod -Method Get -Uri "$base/caixa/status" -Headers $headers
if (-not $cx.isOpen) {
  $report += Step 'caixa_abrir' {
    Invoke-RestMethod -Method Post -Uri "$base/caixa/abrir" -Headers $headers -ContentType 'application/json' -Body (@{ climaAbertura='SOL'; suprimentoAbertura=100; observacoes='Homologacao automatizada' } | ConvertTo-Json -Compress)
  }
}

$ticketJson = node -e "const {PrismaClient}=require('@prisma/client');(async()=>{const p=new PrismaClient();const t=await p.ticket.findMany({where:{isActive:true,allowPdv:true,price:{gt:0}},orderBy:{price:'asc'},take:10,select:{id:true,name:true,price:true,code:true}});console.log(JSON.stringify(t));await p.`$disconnect();})().catch(e=>{console.error(e);process.exit(1);});"
$tickets = $ticketJson | ConvertFrom-Json
if (-not $tickets -or $tickets.Count -lt 2) { throw 'Tickets insuficientes para homologacao' }
$tCash = $tickets[0]
$tSplit = $tickets[1]
$report += [pscustomobject]@{ step='tickets_pdv'; status='APROVADO'; detail=("cash=$($tCash.code)-$($tCash.price); split=$($tSplit.code)-$($tSplit.price)") }

$cashOrder = Invoke-RestMethod -Method Post -Uri "$base/orders" -Headers $headers -ContentType 'application/json' -Body (@{
  items=@(@{ticketId=$tCash.id;quantity=1}); userId=$userId; paymentMethod='DINHEIRO'
} | ConvertTo-Json -Compress -Depth 6)
$cashOrderId = $cashOrder.orderId
$report += [pscustomobject]@{ step='venda_dinheiro'; status='APROVADO'; detail=("orderId="+$cashOrderId) }

$report += Step 'reprint_order_cash' { Invoke-RestMethod -Method Get -Uri "$base/orders/$cashOrderId/reprint" -Headers $headers }

$splitTotal = [decimal]$tSplit.price
if ($splitTotal -lt 20) { $splitTotal = 20 }
$pixPart = [decimal]10
$creditPart = [decimal]($splitTotal - $pixPart)

$pixInit = Invoke-RestMethod -Method Post -Uri "$base/payment/initiate" -Headers $headers -ContentType 'application/json' -Body (@{ orderId=('tmp_pix_'+[guid]::NewGuid().ToString('N')); amount=[double]$pixPart; method='PIX'; description='Teste PIX split' } | ConvertTo-Json -Compress)
$pixTx = $pixInit.transactionId
$report += [pscustomobject]@{ step='init_pix'; status='APROVADO'; detail=("tx="+$pixTx+" status="+$pixInit.status) }
$report += Step 'confirm_pix_mock' { Invoke-RestMethod -Method Post -Uri "$base/payment/mock/confirm/$pixTx" -Headers $headers -ContentType 'application/json' -Body '{}' }

$ccInit = Invoke-RestMethod -Method Post -Uri "$base/payment/initiate" -Headers $headers -ContentType 'application/json' -Body (@{ orderId=('tmp_cc_'+[guid]::NewGuid().ToString('N')); amount=[double]$creditPart; method='CREDITO'; description='Teste CREDITO split' } | ConvertTo-Json -Compress)
$ccTx = $ccInit.transactionId
$report += [pscustomobject]@{ step='init_credito'; status='APROVADO'; detail=("tx="+$ccTx+" status="+$ccInit.status+" amount="+$creditPart) }

$splitOrderResult = Step 'venda_split_pix_credito' {
  Invoke-RestMethod -Method Post -Uri "$base/orders" -Headers $headers -ContentType 'application/json' -Body (@{
    items=@(@{ticketId=$tSplit.id;quantity=1});
    userId=$userId;
    paymentMethod='CREDITO';
    splitPayments=@(
      @{ paymentMethod='PIX'; amount=[double]$pixPart; transactionId=$pixTx },
      @{ paymentMethod='CREDITO'; amount=[double]$creditPart; transactionId=$ccTx }
    )
  } | ConvertTo-Json -Compress -Depth 10)
}
$report += $splitOrderResult
$splitOrderId = $null
if ($splitOrderResult.status -eq 'APROVADO') {
  $splitOrderObj = $splitOrderResult.detail | ConvertFrom-Json
  $splitOrderId = $splitOrderObj.orderId
}

$report += Step 'tef_reprint_credito' {
  Invoke-RestMethod -Method Post -Uri "$base/payment/tef/reprint" -Headers $headers -ContentType 'application/json' -Body (@{ transactionId=$ccTx } | ConvertTo-Json -Compress)
}

if ($splitOrderId) {
  try {
    $badCancel = Invoke-RestMethod -Method Post -Uri "$base/orders/$splitOrderId/cancel" -Headers $headers -ContentType 'application/json' -Body (@{ reason='teste senha errada'; adminPassword='xxxxxx' } | ConvertTo-Json -Compress)
    $report += [pscustomobject]@{ step='cancel_senha_errada'; status='FALHOU'; detail='Cancelou com senha errada (nao esperado)' }
  } catch {
    $msg = $_.Exception.Message
    if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $msg = $_.ErrorDetails.Message }
    if ($msg -match 'Senha gerencial invalida|403') {
      $report += [pscustomobject]@{ step='cancel_senha_errada'; status='APROVADO'; detail=$msg }
    } else {
      $report += [pscustomobject]@{ step='cancel_senha_errada'; status='FALHOU'; detail=$msg }
    }
  }

  $report += Step 'cancel_senha_correta' {
    Invoke-RestMethod -Method Post -Uri "$base/orders/$splitOrderId/cancel" -Headers $headers -ContentType 'application/json' -Body (@{ reason='homologacao cancelamento'; adminPassword='admin123' } | ConvertTo-Json -Compress)
  }

  $report += Step 'cancel_receipt' { Invoke-RestMethod -Method Get -Uri "$base/orders/$splitOrderId/cancel-receipt" -Headers $headers }
}

try {
  $reuse = Invoke-RestMethod -Method Post -Uri "$base/orders" -Headers $headers -ContentType 'application/json' -Body (@{
    items=@(@{ticketId=$tSplit.id;quantity=1}); userId=$userId; paymentMethod='PIX'; transactionId=$pixTx
  } | ConvertTo-Json -Compress -Depth 6)
  $report += [pscustomobject]@{ step='reuso_tx_pix'; status='FALHOU'; detail='Permitiu reutilizar transacao PIX (nao esperado)' }
} catch {
  $msg = $_.Exception.Message
  if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $msg = $_.ErrorDetails.Message }
  if ($msg -match 'ja utilizado|409|captura') {
    $report += [pscustomobject]@{ step='reuso_tx_pix'; status='APROVADO'; detail=$msg }
  } else {
    $report += [pscustomobject]@{ step='reuso_tx_pix'; status='FALHOU'; detail=$msg }
  }
}

$dualTotal = [decimal]$tSplit.price
if ($dualTotal -lt 20) { $dualTotal = 20 }
$halfA = [decimal]([math]::Round(($dualTotal/2),2))
$halfB = [decimal]($dualTotal - $halfA)
$cc2 = Invoke-RestMethod -Method Post -Uri "$base/payment/initiate" -Headers $headers -ContentType 'application/json' -Body (@{ orderId=('tmp_cc2_'+[guid]::NewGuid().ToString('N')); amount=[double]$halfA; method='CREDITO'; description='Teste CC2' } | ConvertTo-Json -Compress)
$db2 = Invoke-RestMethod -Method Post -Uri "$base/payment/initiate" -Headers $headers -ContentType 'application/json' -Body (@{ orderId=('tmp_db2_'+[guid]::NewGuid().ToString('N')); amount=[double]$halfB; method='DEBITO'; description='Teste DB2' } | ConvertTo-Json -Compress)
$report += [pscustomobject]@{ step='init_credito2_debito2'; status='APROVADO'; detail=("cc="+$cc2.transactionId+" db="+$db2.transactionId+" total="+$dualTotal) }
$report += Step 'venda_split_credito_debito' {
  Invoke-RestMethod -Method Post -Uri "$base/orders" -Headers $headers -ContentType 'application/json' -Body (@{
    items=@(@{ticketId=$tSplit.id;quantity=1}); userId=$userId; paymentMethod='CREDITO'; splitPayments=@(
      @{paymentMethod='CREDITO';amount=[double]$halfA;transactionId=$cc2.transactionId},
      @{paymentMethod='DEBITO';amount=[double]$halfB;transactionId=$db2.transactionId}
    )
  } | ConvertTo-Json -Compress -Depth 10)
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$path = "docs/homologacao-api-vendas-$stamp.json"
$report | ConvertTo-Json -Depth 10 | Out-File -FilePath $path -Encoding utf8
Write-Output "REPORT_PATH=$path"
$report | Format-Table -AutoSize | Out-String | Write-Output
