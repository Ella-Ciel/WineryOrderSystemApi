# Run from project folder. Outputs only version/hardware information; no secrets.
New-Item -ItemType Directory -Path evidence/environment -Force | Out-Null
& {
 Get-Date -Format o
 Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors
 Get-CimInstance Win32_ComputerSystem | Select-Object @{n='RAM_GB';e={[math]::Round($_.TotalPhysicalMemory/1GB,2)}}
 Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version
 dotnet --info
} | Out-File evidence/environment/environment.txt -Encoding utf8
