# Writes a file so that a crash or power cut leaves either the old or the new version, never half.
function Write-FileSafely($path, $text) {
    $temporary = "$path.new"
    [System.IO.File]::WriteAllText($temporary, $text)
    if ([System.IO.File]::Exists($path)) {
        [System.IO.File]::Replace($temporary, $path, [NullString]::Value)
    } else {
        [System.IO.File]::Move($temporary, $path)
    }
}
function Get-WebAddress($value) {
    $uri = $null
    if ([Uri]::TryCreate([string]$value, [UriKind]::Absolute, [ref]$uri) -and $uri.Scheme -in @('https','http')) { return $uri }
    return $null
}
