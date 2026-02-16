$body = @{
    email = "sistema@cortesia.local"
    password = "123456"
} | ConvertTo-Json

$response = Invoke-RestMethod -Uri "http://localhost:3000/login" -Method POST -ContentType "application/json" -Body $body

Write-Host "Resposta do servidor:"
$response | ConvertTo-Json
