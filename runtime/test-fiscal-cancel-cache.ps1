param(
  [string]$BaseUrl = 'http://127.0.0.1:3000',
  [string]$AdminEmail = 'admin@aquaticket.com',
  [string]$AdminPassword = 'admin123'
)

$ErrorActionPreference = 'Stop'

function Write-Step($msg) {
  Write-Host "[TESTE] $msg"
}

function Invoke-Api($method, $url, $headers = $null, $body = $null) {
  if ($null -eq $body) {
    return Invoke-RestMethod -Method $method -Uri $url -Headers $headers
  }

  return Invoke-RestMethod -Method $method -Uri $url -Headers $headers -ContentType 'application/json' -Body ($body | ConvertTo-Json -Compress -Depth 10)
}

Write-Step "Login admin"
$login = Invoke-Api 'Post' "$BaseUrl/login" $null @{ email = $AdminEmail; password = $AdminPassword }
$token = $login.token
$headers = @{ Authorization = "Bearer $token" }

Write-Step "Garantindo caixa aberto"
$cx = Invoke-Api 'Get' "$BaseUrl/caixa/status" $headers
if (-not $cx.isOpen) {
  [void](Invoke-Api 'Post' "$BaseUrl/caixa/abrir" $headers @{
    climaAbertura = 'SOL'
    suprimentoAbertura = 100
    observacoes = 'Teste cancelamento fiscal'
  })
}

Write-Step "Selecionando ingresso PDV ativo"
$ticketJson = node -e "const {PrismaClient}=require('@prisma/client');(async()=>{const p=new PrismaClient();const t=await p.ticket.findFirst({where:{isActive:true,allowPdv:true,price:{gt:0}},orderBy:{price:'asc'},select:{id:true,name:true,price:true}});console.log(JSON.stringify(t||null));await p.`$disconnect();})().catch(e=>{console.error(e);process.exit(1);});"
$ticket = $ticketJson | ConvertFrom-Json
if (-not $ticket) { throw 'Nao foi encontrado ingresso ativo para PDV.' }

Write-Step "Criando venda de teste (dinheiro)"
$orderResp = Invoke-Api 'Post' "$BaseUrl/orders" $headers @{
  items = @(@{ ticketId = $ticket.id; quantity = 1 })
  userId = $login.user.id
  paymentMethod = 'DINHEIRO'
}
$orderId = $orderResp.orderId
Write-Host "OrderId: $orderId"

Write-Step "Lendo ticket instances do pedido"
$instancesJson = node -e "const {PrismaClient}=require('@prisma/client');(async()=>{const p=new PrismaClient();const o=await p.order.findUnique({where:{id:process.argv[1]},include:{OrderItem:{include:{TicketInstance:true}}}});if(!o){console.log('[]');await p.`$disconnect();return;}const ids=o.OrderItem.flatMap(i=>i.TicketInstance.map(t=>t.id));console.log(JSON.stringify(ids));await p.`$disconnect();})().catch(e=>{console.error(e);process.exit(1);});" $orderId
$instanceIds = $instancesJson | ConvertFrom-Json
$instanceIds = @($instanceIds)
if (-not $instanceIds -or $instanceIds.Count -eq 0) { throw "Pedido $orderId sem ticket instances." }

Write-Step "Cancelando pedido"
[void](Invoke-Api 'Post' "$BaseUrl/orders/$orderId/cancel" $headers @{
  reason = 'Teste automatico cancelamento fiscal'
  adminPassword = $AdminPassword
})

Write-Step "Injetando cache fake no Redis (simula regressao)"
$idsArg = ($instanceIds -join ',')
node -e "const Redis=require('ioredis');const r=new Redis({host:process.env.REDIS_HOST||'localhost',port:parseInt(process.env.REDIS_PORT||'6379',10)});(async()=>{const ids=(process.argv[1]||'').split(',').filter(Boolean);for(const id of ids){await r.set('ticket:'+id,'TEST');await r.set('ticket:'+id+':usedCount','0');}await r.quit();})().catch(async e=>{console.error(e);process.exit(1);});" $idsArg

Write-Step "Enfileirando job fiscal manual para pedido CANCELED"
node -e "const {Queue}=require('bullmq');(async()=>{const q=new Queue('fiscalQueue',{connection:{host:process.env.REDIS_HOST||'localhost',port:parseInt(process.env.REDIS_PORT||'6379',10)}});await q.add('fiscal-job',{orderId:process.argv[1]});await q.close();})().catch(e=>{console.error(e);process.exit(1);});" $orderId

Write-Step "Aguardando worker fiscal limpar/nao recachear"
Start-Sleep -Seconds 4

Write-Step "Validando Redis sem chaves do pedido cancelado"
$checkResult = node -e "const Redis=require('ioredis');const r=new Redis({host:process.env.REDIS_HOST||'localhost',port:parseInt(process.env.REDIS_PORT||'6379',10)});(async()=>{const ids=(process.argv[1]||'').split(',').filter(Boolean);let found=[];for(const id of ids){const a=await r.get('ticket:'+id);const b=await r.get('ticket:'+id+':usedCount');if(a!==null||b!==null){found.push(id);} }await r.quit();console.log(JSON.stringify({foundCount:found.length,found}));})().catch(async e=>{console.error(e);process.exit(1);});" $idsArg
$check = $checkResult | ConvertFrom-Json

if ($check.foundCount -eq 0) {
  Write-Host ""
  Write-Host "PASSOU: pedido cancelado NAO ficou com cache de ingresso no Redis apos job fiscal."
  Write-Host "OrderId: $orderId"
  exit 0
}

Write-Host ""
Write-Host "FALHOU: ainda ha cache Redis para pedido cancelado."
Write-Host "OrderId: $orderId"
Write-Host "Instancias com cache: $($check.found -join ', ')"
exit 1
