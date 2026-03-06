param(
  [Parameter(Mandatory = $true)]
  [string]$Version,
  [string]$Branch = "homologacao",
  [string]$Remote = "origin",
  [switch]$ForceTag,
  [switch]$SkipVersionUpdate,
  [switch]$AllowDirty
)

$ErrorActionPreference = "Stop"

function Write-Step {
  param([string]$Message)
  Write-Host "[release] $Message"
}

function Run-Git {
  param([string]$Args)
  $output = & git $Args 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "git $Args`n$output"
  }
  return $output
}

function Set-VersionInFile {
  param(
    [string]$FilePath,
    [string]$NewVersion
  )

  $content = Get-Content -Path $FilePath -Raw
  $updated = [System.Text.RegularExpressions.Regex]::Replace(
    $content,
    '"version"\s*:\s*"[^"]+"',
    ('"version": "{0}"' -f $NewVersion),
    [System.Text.RegularExpressions.RegexOptions]::None
  )

  if ($updated -ne $content) {
    [System.IO.File]::WriteAllText($FilePath, $updated, [System.Text.UTF8Encoding]::new($false))
    return $true
  }
  return $false
}

if ($Version -notmatch '^\d+\.\d+\.\d+$') {
  throw "Versao invalida '$Version'. Use formato semver simples: 1.0.2"
}

Write-Step "Validando repositorio git"
Run-Git "rev-parse --is-inside-work-tree" | Out-Null

Write-Step "Garantindo branch $Branch"
$currentBranch = (Run-Git "branch --show-current").Trim()
if ($currentBranch -ne $Branch) {
  Run-Git "checkout $Branch" | Out-Null
}

if (-not $AllowDirty) {
  $dirty = (Run-Git "status --porcelain")
  if ($dirty -and $dirty.Trim().Length -gt 0) {
    throw "Workspace com alteracoes pendentes. Commit/stash antes de rodar release ou use -AllowDirty."
  }
}

$versionFiles = @(
  "package.json",
  "pdv-frontend/package.json"
)

$changedVersionFiles = @()
if (-not $SkipVersionUpdate) {
  Write-Step "Atualizando versao para $Version"
  foreach ($file in $versionFiles) {
    if (-not (Test-Path $file)) { throw "Arquivo nao encontrado: $file" }
    if (Set-VersionInFile -FilePath $file -NewVersion $Version) {
      $changedVersionFiles += $file
    }
  }
}

Write-Step "Preparando commit de release"
$commitFiles = @()
$candidateFiles = @("package.json", "pdv-frontend/package.json", "CHANGELOG.md")
foreach ($f in $candidateFiles) {
  if (Test-Path $f) {
    $status = (& git status --porcelain -- $f)
    if ($status) {
      $commitFiles += $f
    }
  }
}

if ($commitFiles.Count -gt 0) {
  Run-Git ("add " + ($commitFiles -join " ")) | Out-Null
  $msg = "release: v$Version"
  Run-Git ("commit -m `"$msg`"") | Out-Null
  Write-Step "Commit criado: $msg"
} else {
  Write-Step "Nenhuma mudanca para commit (seguindo para tag/push)"
}

Write-Step "Enviando branch $Branch para $Remote"
Run-Git "push $Remote $Branch" | Out-Null

$tagName = "v$Version"
$tagExists = $false
try {
  Run-Git "rev-parse --verify refs/tags/$tagName" | Out-Null
  $tagExists = $true
} catch {
  $tagExists = $false
}

if ($tagExists -and -not $ForceTag) {
  throw "Tag $tagName ja existe. Use -ForceTag para sobrescrever."
}

if ($tagExists -and $ForceTag) {
  Write-Step "Atualizando tag existente $tagName (force)"
  Run-Git ("tag -fa $tagName -m `"Release $tagName`" HEAD") | Out-Null
  Run-Git "push --force $Remote $tagName" | Out-Null
} else {
  Write-Step "Criando tag $tagName"
  Run-Git ("tag -a $tagName -m `"Release $tagName`" HEAD") | Out-Null
  Run-Git "push $Remote $tagName" | Out-Null
}

Write-Step "Release concluida com sucesso."
