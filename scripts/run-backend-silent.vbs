Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
projectRoot = fso.GetParentFolderName(scriptDir)
serverDir = fso.BuildPath(projectRoot, "apps\server")
serverEntry = fso.BuildPath(serverDir, "dist\index.js")
logsDir = fso.BuildPath(projectRoot, "logs")
logFile = fso.BuildPath(logsDir, "server.log")
errFile = fso.BuildPath(logsDir, "server.err.log")

If Not fso.FolderExists(logsDir) Then
  fso.CreateFolder(logsDir)
End If

shell.CurrentDirectory = serverDir

Do
  cmd = "cmd.exe /c node """ & serverEntry & """ 1>> """ & logFile & """ 2>> """ & errFile & """"
  shell.Run cmd, 0, True
  WScript.Sleep 2000
Loop
