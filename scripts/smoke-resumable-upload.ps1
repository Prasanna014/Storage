param(
  [string]$BaseUrl = 'http://127.0.0.1:3103/api',
  [string]$Username = 'resumable-admin',
  [string]$Password = 'ResumableSmokePassword!'
)

$login = Invoke-RestMethod -Method Post -Uri "$BaseUrl/auth/login" -ContentType 'application/json' -Body (@{ username = $Username; password = $Password } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($login.accessToken)" }
$name = "resumable-smoke-$([guid]::NewGuid().ToString('N')).txt"
$firstPath = Join-Path $env:TEMP 'mynas-resumable-first.bin'
$secondPath = Join-Path $env:TEMP 'mynas-resumable-second.bin'

try {
  [IO.File]::WriteAllBytes($firstPath, [Text.Encoding]::UTF8.GetBytes('resumable '))
  [IO.File]::WriteAllBytes($secondPath, [Text.Encoding]::UTF8.GetBytes('upload smoke content'))
  $expectedSize = (Get-Item $firstPath).Length + (Get-Item $secondPath).Length
  $session = Invoke-RestMethod -Method Post -Uri "$BaseUrl/uploads" -Headers $headers -ContentType 'application/json' -Body (@{ name = $name; expectedSize = $expectedSize; mimeType = 'text/plain' } | ConvertTo-Json)
  $firstSize = (Get-Item $firstPath).Length
  curl.exe -fsS -X PATCH -H "Authorization: Bearer $($login.accessToken)" -H 'Content-Type: application/octet-stream' -H "Content-Range: bytes 0-$($firstSize - 1)/$expectedSize" --data-binary "@$firstPath" "$BaseUrl/uploads/$($session.id)/chunks" | Out-Null
  $status = Invoke-RestMethod -Uri "$BaseUrl/uploads/$($session.id)" -Headers $headers
  if ($status.receivedSize -ne $firstSize) { throw 'Upload status did not retain the first chunk offset.' }
  if (@(Invoke-RestMethod -Uri "$BaseUrl/files?q=$([uri]::EscapeDataString($name))" -Headers $headers).Count -ne 0) { throw 'Incomplete upload appeared in the file list.' }
  curl.exe -fsS -X PATCH -H "Authorization: Bearer $($login.accessToken)" -H 'Content-Type: application/octet-stream' -H "Content-Range: bytes $firstSize-$($expectedSize - 1)/$expectedSize" --data-binary "@$secondPath" "$BaseUrl/uploads/$($session.id)/chunks" | Out-Null
  $file = Invoke-RestMethod -Method Post -Uri "$BaseUrl/uploads/$($session.id)/finalize" -Headers $headers
  $download = Invoke-WebRequest -UseBasicParsing -Uri "$BaseUrl/files/$($file.id)/download" -Headers $headers
  if ([Text.Encoding]::UTF8.GetString($download.Content) -ne 'resumable upload smoke content') { throw 'Downloaded content did not match the uploaded bytes.' }
  $cancelled = Invoke-RestMethod -Method Post -Uri "$BaseUrl/uploads" -Headers $headers -ContentType 'application/json' -Body (@{ name = "cancel-$name"; expectedSize = 3 } | ConvertTo-Json)
  curl.exe -fsS -X DELETE -H "Authorization: Bearer $($login.accessToken)" "$BaseUrl/uploads/$($cancelled.id)" | Out-Null
  $cancelStatus = curl.exe -s -o NUL -w '%{http_code}' -H "Authorization: Bearer $($login.accessToken)" "$BaseUrl/uploads/$($cancelled.id)"
  if ($cancelStatus -ne '404') { throw 'Cancelled upload session is still available.' }
  Invoke-RestMethod -Method Delete -Uri "$BaseUrl/files/$($file.id)" -Headers $headers | Out-Null
  Invoke-WebRequest -UseBasicParsing -Method Delete -Uri "$BaseUrl/trash/$($file.id)" -Headers $headers | Out-Null
  [pscustomobject]@{ receivedSize = $status.receivedSize; finalizedFile = $file.name; cancelledSessionStatus = $cancelStatus; result = 'passed' }
} finally {
  Remove-Item $firstPath, $secondPath -Force -ErrorAction SilentlyContinue
}