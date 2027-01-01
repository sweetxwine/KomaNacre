# Runs a script in a website tab. ExecuteScriptAsync counts as a click by the person, which lets
# adverts open windows, so this uses the DevTools call that does not.
function Invoke-PageScript($core, $script) {
    $request = ConvertTo-Json -InputObject @{ expression = [string]$script; returnByValue = $true; userGesture = $false } -Compress
    return $core.CallDevToolsProtocolMethodAsync('Runtime.evaluate', $request)
}
function Read-PageResult($task) {
    $reply = $task.Result | ConvertFrom-Json
    if ($reply.exceptionDetails) { throw 'The page script failed.' }
    return $reply.result.value
}
