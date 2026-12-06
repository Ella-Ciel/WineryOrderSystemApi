$ErrorActionPreference = "Stop"
$cs = "Server=LAPTOP-E3QFUDTV\SQLEXPRESS;Database=WineryDb;Trusted_Connection=True;TrustServerCertificate=True;"
$dir = "$env:USERPROFILE\Downloads"
$users = Get-Content "$dir\more-users.json" -Raw | ConvertFrom-Json
$orders = Get-Content "$dir\more-orders.json" -Raw | ConvertFrom-Json
$items = Get-Content "$dir\more-order-items.json" -Raw | ConvertFrom-Json

$conn = New-Object System.Data.SqlClient.SqlConnection $cs
$conn.Open()
$cmd = $conn.CreateCommand()
$tx = $conn.BeginTransaction()
$cmd.Transaction = $tx

try {
    $cmd.CommandText = "SELECT ProductId, Price FROM Wines ORDER BY ProductId"
    $reader = $cmd.ExecuteReader()
    $wines = New-Object System.Collections.Generic.List[object]
    while ($reader.Read()) {
        $wines.Add([pscustomobject]@{ ProductId = [int]$reader.GetInt32(0); Price = [decimal]$reader.GetDecimal(1) })
    }
    $reader.Close()
    if ($wines.Count -lt 1) { throw "No wines in the database." }

    $userIds = @{}
    foreach ($u in $users) {
        $cmd.CommandText = "INSERT INTO Users (FullName, Email, Phone, Address, CreatedAt, RoleId, PasswordHash, PasswordSalt) OUTPUT INSERTED.UserId VALUES (@name, @email, @phone, @address, SYSUTCDATETIME(), 3, @hash, @salt);"
        $cmd.Parameters.Clear()
        $null = $cmd.Parameters.AddWithValue("@name", [string]$u.fullName)
        $null = $cmd.Parameters.AddWithValue("@email", [string]$u.email)
        $null = $cmd.Parameters.AddWithValue("@phone", [string]$u.phone)
        $null = $cmd.Parameters.AddWithValue("@address", [string]$u.address)
        $null = $cmd.Parameters.AddWithValue("@hash", [string]$u.passwordHash)
        $null = $cmd.Parameters.AddWithValue("@salt", [string]$u.passwordSalt)
        $userIds[[string]$u.email] = [int]$cmd.ExecuteScalar()
    }

    $orderIds = @{}
    foreach ($o in $orders) {
        $uid = $userIds[[string]$o.email]
        if (-not $uid) { throw "Missing user for $($o.email)" }
        $cmd.CommandText = "INSERT INTO Orders (UserId, OrderDate, TotalAmount, Status) OUTPUT INSERTED.OrderId VALUES (@uid, @date, 0, @status);"
        $cmd.Parameters.Clear()
        $null = $cmd.Parameters.AddWithValue("@uid", $uid)
        $null = $cmd.Parameters.AddWithValue("@date", [datetime]$o.orderDate)
        $null = $cmd.Parameters.AddWithValue("@status", [string]$o.status)
        $orderIds[[int]$o.orderIndex] = [int]$cmd.ExecuteScalar()
    }

    foreach ($i in $items) {
        $oid = $orderIds[[int]$i.orderIndex]
        if (-not $oid) { throw "Missing order index $($i.orderIndex)" }
        $wine = $wines[([int]$i.productSlot - 1) % $wines.Count]
        $cmd.CommandText = "INSERT INTO OrderItems (OrderId, ProductId, Quantity, UnitPrice) VALUES (@oid, @pid, @qty, @price);"
        $cmd.Parameters.Clear()
        $null = $cmd.Parameters.AddWithValue("@oid", $oid)
        $null = $cmd.Parameters.AddWithValue("@pid", $wine.ProductId)
        $null = $cmd.Parameters.AddWithValue("@qty", [int]$i.quantity)
        $null = $cmd.Parameters.AddWithValue("@price", $wine.Price)
        $null = $cmd.ExecuteNonQuery()
    }

    $idCsv = ($orderIds.Values | Sort-Object -Unique) -join ","
    $cmd.Parameters.Clear()
    $cmd.CommandText = "UPDATE o SET TotalAmount = x.LineTotal FROM Orders o INNER JOIN (SELECT OrderId, SUM(Quantity * UnitPrice) AS LineTotal FROM OrderItems GROUP BY OrderId) x ON x.OrderId = o.OrderId WHERE o.OrderId IN ($idCsv);"
    $null = $cmd.ExecuteNonQuery()

    $tx.Commit()
    Write-Host "Inserted users: $($users.Count)  orders: $($orders.Count)  items: $($items.Count)"
}
catch {
    $tx.Rollback()
    Write-Host $_.Exception.Message
    throw
}
finally {
    $conn.Close()
}
