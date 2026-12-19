Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)

' Start local server silently if port 5179 is not already listening
WshShell.Run "powershell -NoProfile -WindowStyle Hidden -Command ""if (-not (Test-NetConnection -ComputerName 127.0.0.1 -Port 5179 -InformationLevel Quiet)) { Start-Process node -ArgumentList '""" & dir & "\server.js""' -WindowStyle Hidden; Start-Sleep -Milliseconds 700 }; Start-Process 'http://localhost:5179'""", 0, False
