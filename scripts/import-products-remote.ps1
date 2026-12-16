param(
  [string]$BaseUrl = "https://my-emdash-site.hanhuiwang0.workers.dev",
  [string]$CatalogPath = "seed/catalog.json",
  [string]$MediaRoot = "public"
)

$ErrorActionPreference = "Stop"
$BaseUrl = $BaseUrl.TrimEnd("/")
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Net.ServicePointManager]::Expect100Continue = $false
$token = $env:EMDASH_TOKEN
if ([string]::IsNullOrWhiteSpace($token)) {
  $secureToken = Read-Host "请输入本站 API Token（输入内容不会显示）" -AsSecureString
  $tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
  try {
    $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
  } finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer)
  }
}
if ([string]::IsNullOrWhiteSpace($token)) {
  throw "未输入 API Token，已停止。"
}

function Invoke-EmDashApi {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [string]$Method = "GET",
    [object]$Body,
    [string]$ContentType = "application/json"
  )

  $parameters = @{
    Uri = "$BaseUrl/_emdash/api$Path"
    Method = $Method
    Headers = @{ Authorization = "Bearer $token"; Accept = "application/json" }
    TimeoutSec = 60
    UseBasicParsing = $true
    DisableKeepAlive = $true
  }
  if ($null -ne $Body) {
    if ($ContentType -eq "application/json") {
      $json = $Body | ConvertTo-Json -Depth 100 -Compress
      $parameters.Body = $json
      $parameters.ContentType = "application/json; charset=utf-8"
    } else {
      $parameters.Body = $Body
      $parameters.ContentType = $ContentType
    }
  }

  try {
    $response = Invoke-RestMethod @parameters
  } catch {
    $detail = $_.ErrorDetails.Message
    if ([string]::IsNullOrWhiteSpace($detail)) { $detail = $_.Exception.Message }
    throw "EmDash API $Method $Path 失败：$detail"
  }

  if ($ContentType -ne "application/json") { return $response }
  $result = $response
  if ($result.success -ne $true) {
    throw "EmDash API $Method $Path 返回失败：$($response.Content)"
  }
  return $result.data
}

$auth = Invoke-EmDashApi -Path "/auth/me"
Write-Host "已验证线上身份：$($auth.email)"

$catalogFile = (Resolve-Path -LiteralPath $CatalogPath).Path
$mediaRootPath = (Resolve-Path -LiteralPath $MediaRoot).Path
$catalog = Get-Content -LiteralPath $catalogFile -Raw | ConvertFrom-Json
if ($catalog.Count -ne 11) { throw "预期 11 款产品，实际读取到 $($catalog.Count) 款；已停止。" }

$schema = Invoke-EmDashApi -Path "/schema/collections/products?includeFields=true"
$schemaFields = @($schema.item.fields | ForEach-Object { $_.slug })
if ($schemaFields.Count -eq 0) {
  $keys = @($schema.PSObject.Properties | ForEach-Object { $_.Name })
  throw "无法从 schema 响应中读取 products 字段；收到的顶层属性：$($keys -join ', ')。"
}
$requiredFields = @("title", "category", "label", "code", "summary", "application", "image", "alt", "gallery", "specifications", "featured_image", "gallery_images", "product_category")
$missingFields = @($requiredFields | Where-Object { $_ -notin $schemaFields })
if ($missingFields.Count -gt 0) {
  throw "线上 products schema 缺少字段：$($missingFields -join ', ')。线上已存在字段：$($schemaFields -join ', ')。请先在后台/迁移中补齐字段，再重新运行。"
}

$productsResponse = Invoke-EmDashApi -Path "/content/products?limit=100"
$existingSlugs = @{}
foreach ($item in $productsResponse.items) { $existingSlugs[$item.slug] = $true }

$imagePaths = @($catalog | ForEach-Object { $_.gallery } | Select-Object -Unique)
foreach ($imagePath in $imagePaths) {
  $localPath = Join-Path $mediaRootPath ($imagePath.TrimStart("/") -replace "/", [IO.Path]::DirectorySeparatorChar)
  if (-not (Test-Path -LiteralPath $localPath -PathType Leaf)) {
    throw "缺少产品图片：$localPath；预检未通过，没有写入线上内容。"
  }
}

$toCreate = @($catalog | Where-Object { -not $existingSlugs.ContainsKey($_.slug) })
if ($toCreate.Count -eq 0) {
  Write-Host "线上已存在全部 $($catalog.Count) 款产品，没有需要导入的项目。"
  return
}

Write-Host "预检通过：$($catalog.Count) 款产品，$($imagePaths.Count) 张图片；线上已有 $($existingSlugs.Count) 款，将新建 $($toCreate.Count) 款。"
$created = 0
$uploadedImages = 0
$mediaCache = @{}

foreach ($product in $toCreate) {
  $images = @()
  foreach ($imagePath in $product.gallery) {
    $localPath = Join-Path $mediaRootPath ($imagePath.TrimStart("/") -replace "/", [IO.Path]::DirectorySeparatorChar)
    if (-not $mediaCache.ContainsKey($imagePath)) {
      $file = Get-Item -LiteralPath $localPath
      $extension = $file.Extension.ToLowerInvariant()
      $mimeType = switch ($extension) {
        ".webp" { "image/webp" }
        ".png" { "image/png" }
        ".jpg" { "image/jpeg" }
        ".jpeg" { "image/jpeg" }
        ".avif" { "image/avif" }
        default { throw "不支持的图片格式：$extension ($localPath)" }
      }
      $hash = (Get-FileHash -LiteralPath $localPath -Algorithm SHA1).Hash.ToLowerInvariant()
      $mediaId = $null
      $mediaUrl = $null
      $lastUploadError = $null
      for ($attempt = 1; $attempt -le 4 -and [string]::IsNullOrWhiteSpace($mediaUrl); $attempt++) {
        try {
          $uploadPlan = Invoke-EmDashApi -Path "/media/upload-url" -Method "POST" -Body @{
            filename = $file.Name
            contentType = $mimeType
            size = $file.Length
            contentHash = "sha1:$hash"
          }
        } catch {
          $lastUploadError = $_.Exception.Message
          if ($attempt -eq 4) { break }
          Start-Sleep -Milliseconds 800
          continue
        }

        if ($uploadPlan.existing -eq $true) {
          $mediaId = $uploadPlan.mediaId
          $mediaUrl = $uploadPlan.url
          break
        }

        $mediaId = $uploadPlan.mediaId
        $uploadUri = [Uri]::new([Uri]$BaseUrl, [string]$uploadPlan.uploadUrl).AbsoluteUri
        $uploadHeaders = @{}
        foreach ($entry in $uploadPlan.headers.PSObject.Properties) { $uploadHeaders[$entry.Name] = [string]$entry.Value }
        if ($uploadUri.StartsWith($BaseUrl, [StringComparison]::OrdinalIgnoreCase)) {
          $uploadHeaders["Authorization"] = "Bearer $token"
        }

        try {
          Invoke-WebRequest -Uri $uploadUri -Method PUT -Headers $uploadHeaders -InFile $localPath -ContentType $mimeType -TimeoutSec 120 -UseBasicParsing -DisableKeepAlive | Out-Null
        } catch {
          $lastUploadError = $_.ErrorDetails.Message
          if ([string]::IsNullOrWhiteSpace($lastUploadError)) { $lastUploadError = $_.Exception.Message }
          try {
            $confirmation = Invoke-EmDashApi -Path "/media/$mediaId/confirm" -Method "POST" -Body @{}
            $mediaUrl = $confirmation.item.url
            break
          } catch {
            $lastUploadError = "$lastUploadError；确认上传状态失败：$($_.Exception.Message)"
            if ($attempt -lt 4) {
              Start-Sleep -Milliseconds 800
              continue
            }
          }
        }

        if ([string]::IsNullOrWhiteSpace($mediaUrl)) {
          try {
            $confirmation = Invoke-EmDashApi -Path "/media/$mediaId/confirm" -Method "POST" -Body @{}
            $mediaUrl = $confirmation.item.url
          } catch {
            $lastUploadError = $_.Exception.Message
          }
        }
      }
      if ([string]::IsNullOrWhiteSpace($mediaUrl)) {
        throw "上传图片 $imagePath 连续尝试 4 次仍未成功：$lastUploadError"
      }
      if ($uploadPlan.existing -ne $true) { $uploadedImages++ }

      $absoluteMediaUrl = [Uri]::new([Uri]$BaseUrl, [string]$mediaUrl).AbsoluteUri
      $mediaCache[$imagePath] = @{
        id = $mediaId
        src = $absoluteMediaUrl
        alt = [string]$product.alt
      }
    }
    $images += $mediaCache[$imagePath]
  }

  $data = [ordered]@{}
  foreach ($property in $product.PSObject.Properties) {
    if ($property.Name -notin @("slug", "hasConfigurationSheet")) {
      $data[$property.Name] = $property.Value
    }
  }
  $data.product_category = $product.category
  $data.featured_image = $images[0]
  $data.gallery_images = @($images | Select-Object -Skip 1 | ForEach-Object { @{ image = $_ } })

  $null = Invoke-EmDashApi -Path "/content/products" -Method "POST" -Body @{
    slug = $product.slug
    data = $data
  }
  $created++
  Write-Host "已导入 $($product.title)（$created/$($toCreate.Count)）"
}

$verified = Invoke-EmDashApi -Path "/content/products?limit=100"
Write-Host "导入完成：本次新建 $created 款，上传 $uploadedImages 张图片；线上当前可见产品 $($verified.total) 款。"
